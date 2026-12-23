/**
 * ニコ生の視聴ページで読み上げ ON のとき、開く前に書かれたコメントを読まない e2e(2026-12-23)。
 *   判定の部品だけを試すと、画面側が時刻を渡していなくても合格してしまう(0.1.2571 で起きた)ので、本物の拡張で通す。
 *   過去のコメントは、裏方の取り込みと同じ知らせ(nls_backfill_sw_rows)で何束かに分けて視聴ページへ送る。
 * 音は鳴らさない: 127.0.0.1:50021 に手元の偽 VOICEVOX を立て、/audio_query に来た text を記録する。
 */
import http from 'node:http';
import { test, expect, waitExtensionStorageReady } from './fixtures.js';
import { E2E_MOCK_WATCH_URL } from './constants.js';
import { openInlineVenue } from './venueProbe.js';

/** 偽 VOICEVOX に届いた読み上げ文 @type {string[]} */
const audioQueries = [];
/** @type {http.Server | null} */
let server = null;

/** 0.05 秒の無音 WAV(16kHz・16bit・モノラル) */
function tinyWav() {
  const samples = 800;
  const buf = Buffer.alloc(44 + samples * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + samples * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(16000, 24); buf.writeUInt32LE(32000, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(samples * 2, 40);
  return buf;
}
const WAV = tinyWav();

test.beforeAll(async () => {
  server = http.createServer((req, res) => {
    const u = new URL(String(req.url || '/'), 'http://127.0.0.1:50021');
    const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
    const json = (/** @type {any} */ v, status = 200) => { res.writeHead(status, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify(v)); };
    req.resume();
    if (req.method === 'OPTIONS') { res.writeHead(204, cors); res.end(); return; }
    switch (u.pathname) {
      case '/version': return json('0.25.0');
      case '/speakers': return json([{ name: 'テスト', speaker_uuid: 'x', version: '0.25.0', styles: [{ name: 'ノーマル', id: 3 }] }]);
      case '/is_initialized_speaker': return json(true);
      case '/initialize_speaker': res.writeHead(204, cors); res.end(); return;
      case '/supported_devices': return json({ cpu: true, cuda: false, dml: false });
      case '/audio_query':
        audioQueries.push(String(u.searchParams.get('text') || ''));
        return json({ accent_phrases: [], speedScale: 1, pitchScale: 0, intonationScale: 1, volumeScale: 1, prePhonemeLength: 0.1, postPhonemeLength: 0.1, outputSamplingRate: 24000, outputStereo: false, kana: '' });
      case '/synthesis': res.writeHead(200, { ...cors, 'Content-Type': 'audio/wav' }); res.end(WAV); return;
      default: return json({ detail: 'Not Found' }, 404);
    }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(50021, '127.0.0.1', () => resolve(undefined)); });
});

test.afterAll(async () => {
  if (server) await new Promise((r) => server.close(() => r(undefined)));
});

const LV = 'lv888888888';

for (const venue of ['閉じた会場', '開いた会場']) {
  test(`${venue}: 開く前に書かれたコメントを読まず、開いた後のコメントは読む`, async ({ context }) => {
    test.setTimeout(120_000);
    audioQueries.length = 0;
    let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
    if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
    await waitExtensionStorageReady(sw);
    await sw.evaluate(() => chrome.storage.local.set({ nls_recording_consent_v1: 'agreed', nls_voice_reading_enabled_v1: true }));
    const page = await context.newPage();
    await page.goto(E2E_MOCK_WATCH_URL, { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.nlsb-toggle')).toBeVisible({ timeout: 30_000 });
    if (venue === '開いた会場') await openInlineVenue(page);
    await page.mouse.click(5, 5); // 音の解錠

    const openedAt = Date.now();
    /** @param {Array<[number, string, number | undefined]>} list 番号・本文・書かれた時刻 */
    const send = (list) => sw.evaluate(async ({ lid, rows }) => {
      const tabs = await chrome.tabs.query({});
      const replies = await Promise.all(tabs.map((t) => chrome.tabs.sendMessage(t.id, { type: 'nls_backfill_sw_rows', lid, rows }).catch(() => null)));
      return replies.some((r) => r?.ok === true);
    }, { lid: LV, rows: list.map(([no, text, capturedAt]) => ({ commentNo: String(no), text, userId: String(10000000 + no), capturedAt })) });

    // 開いた会場は、最初の束の直近3件だけは吹き出しに出す決まり(声は出さない)
    await expect.poll(() => send([[100, 'むかしのはなし一', openedAt - 600_000]]), { timeout: 30_000 }).toBe(true);
    await send([[150, 'むかしのはなし二', openedAt - 900_000], [151, 'むかしのはなし三', openedAt - 30_000]]);
    await page.waitForTimeout(1000);
    await send([[160, 'むかしのはなし四', openedAt - 400_000]]);
    await page.waitForTimeout(1000);
    await send([[170, 'あたらしいはなし一', Date.now()]]);
    await expect.poll(() => audioQueries.some((t) => t.includes('あたらしいはなし一')), { timeout: 40_000, message: '開いた後のコメントを読まない' }).toBe(true);
    await page.waitForTimeout(8000);
    await send([[165, 'むかしのはなし五', openedAt - 300_000]]);
    await send([[171, 'あたらしいはなし二', Date.now()]]);
    await expect.poll(() => audioQueries.some((t) => t.includes('あたらしいはなし二')), { timeout: 40_000 }).toBe(true);
    expect(audioQueries.filter((t) => t.includes('むかしのはなし'))).toEqual([]);
  });
}
