/**
 * コメビュの読み上げが、さかのぼって読み足した過去分(skipVoice)を読まないかを実ブラウザで確かめる e2e(2026-12-23)。
 *
 *   Twitch の配信を開くと、録画から配信の最初の方のコメントを読み足す(twGql.js・skipVoice: true)。Kick・ふわっち・
 *   SHOWROOM・ミクチャ・ABEMA も、開いた時に画面に出ていた分を skipVoice で記録する。どれも記録した順で後ろに付き、
 *   番号も新しいので、コメビュは「いま来たコメント」として読んでいた(会場は venueSpeech.js で外していた)。
 *
 * データの入れ方は本物と同じ口(記録の口 YT_CHAT_ITEMS)。読み上げは 127.0.0.1:50021 の偽 VOICEVOX が
 *   /audio_query に来た文を記録する(comeview-all-platforms.spec.js と同じ形)。
 */
import http from 'node:http';
import { test, expect } from './fixtures.js';

/** @type {string[]} */
const voiceHits = [];
/** @type {http.Server | null} */
let fakeVoicevox = null;

function tinyWav() {
  const n = 2400;
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(24000, 24);
  b.writeUInt32LE(48000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  return b;
}

test.beforeAll(async () => {
  const wav = tinyWav();
  fakeVoicevox = http.createServer((req, res) => {
    const u = new URL(String(req.url || '/'), 'http://127.0.0.1:50021');
    const p = u.pathname;
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
    const json = (/** @type {any} */ v, status = 200) => { res.writeHead(status, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify(v)); };
    req.resume();
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
    if (p === '/version') return json('0.25.0');
    if (p === '/speakers') return json([{ name: 'テスト', speaker_uuid: 'x', version: '0.25.0', styles: [{ name: 'ノーマル', id: 3 }] }]);
    if (p === '/is_initialized_speaker') return json(true);
    if (p === '/initialize_speaker') { res.writeHead(204, cors); res.end(); return; }
    if (p === '/supported_devices') return json({ cpu: true, cuda: false, dml: false });
    if (p === '/audio_query') {
      voiceHits.push(String(u.searchParams.get('text') || ''));
      return json({ accent_phrases: [], speedScale: 1, pitchScale: 0, intonationScale: 1, volumeScale: 1, prePhonemeLength: 0.1, postPhonemeLength: 0.1, outputSamplingRate: 24000, outputStereo: false, kana: '' });
    }
    if (p === '/synthesis') { res.writeHead(200, { ...cors, 'Content-Type': 'audio/wav' }); res.end(wav); return; }
    return json({ detail: 'Not Found' }, 404);
  });
  await new Promise((resolve, reject) => { fakeVoicevox?.once('error', reject); fakeVoicevox?.listen(50021, '127.0.0.1', () => resolve(undefined)); });
});

test.afterAll(async () => {
  await new Promise((r) => (fakeVoicevox ? fakeVoicevox.close(() => r(null)) : r(null)));
});

test('コメビュ(Twitch): 録画から読み足した過去分は読み上げず、新しいコメントは読む', async ({ context }) => {
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const base = sw.url().replace(/\/[^/]*$/, '');
  const key = 'tw.testchan.41234567890';
  const page = await context.newPage();
  await page.goto(`${base}/yt-comeview.html`);
  const now = Date.now();
  // Twitch の入口が送る行の形(twIrcParse.js のライブの行 / twGql.js の録画からさかのぼった行)
  const item = (/** @type {string} */ id, /** @type {string} */ uid, /** @type {string} */ name, /** @type {string} */ text, /** @type {number} */ at, extra = {}) => ({
    id, channelId: `tw:${uid}`, name, login: name, iconUrl: '', badges: [], ts: '', postedAtMs: at, channel: 'testchan', roomId: '', color: '', text, kind: 'text', amount: 0, currency: '', ...extra,
  });
  const send = (/** @type {any[]} */ items) => page.evaluate(([k, its]) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId: k, items: its } }), /** @type {const} */ ([key, items]));
  await page.evaluate(([k]) => chrome.storage.local.set({ yt_last_stream_url: { url: 'https://www.twitch.tv/testchan', key: k, at: Date.now() } }), [key]);
  expect(await send([
    item('live-1', '58355428', 'ひと1', 'こんばんは', now - 9000),
    item('live-2', '58355429', 'ひと2', 'きたよ', now - 8000),
  ])).toMatchObject({ ok: true });
  await page.reload();
  await expect.poll(() => page.locator('#cvList .nl-tl-row').count(), { timeout: 30_000, message: '開いた時のコメント2件' }).toBe(2);

  await page.locator('#cvBtnVoice').click();
  await expect(page.locator('#cvBtnVoice')).toContainText('ON');
  await page.waitForTimeout(1500);
  const before = voiceHits.length;
  // 3時間前の発言を録画から読み足す → そのあと新しいコメントが1件
  const threeHoursAgo = now - 3 * 60 * 60 * 1000;
  expect(await send([
    item('vod-1', '70000001', 'はやいひと', 'よまないで過去分その1', threeHoursAgo, { skipVoice: true }),
    item('vod-2', '70000002', 'むかしのひと', 'よまないで過去分その2', threeHoursAgo + 28_000, { skipVoice: true }),
  ])).toMatchObject({ ok: true });
  await page.waitForTimeout(1500);
  expect(await send([item('live-3', '58355430', 'あたらしい', 'よみあげていま来ました', Date.now())])).toMatchObject({ ok: true });

  await expect.poll(() => voiceHits.slice(before).some((t) => t.includes('よみあげていま来ました')), { timeout: 30_000, message: '新しいコメントを読む' }).toBe(true);
  // 過去分は記録には残る(一覧に出る)が、声にはしない
  await expect.poll(() => page.locator('#cvList .nl-tl-row', { hasText: 'よまないで過去分' }).count(), { timeout: 15_000, message: '過去分は一覧には出る' }).toBe(2);
  const spoken = voiceHits.slice(before);
  console.log('[comeview-voice-backfill] spoken=', JSON.stringify(spoken));
  expect(spoken.some((t) => t.includes('よまないで過去分')), '録画から読み足した過去分は読まない').toBe(false);
  await page.locator('#cvBtnVoice').click();
});
