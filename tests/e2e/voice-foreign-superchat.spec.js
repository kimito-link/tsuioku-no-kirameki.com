/**
 * 一言の無いスーパーチャットを、円以外の通貨でも耳で分かる金額で読むかを実ブラウザで確かめる e2e(2026-12-23)。
 *
 *   YouTube の会場(yt-venue.html)に、チャット欄の入口(ytChatParse.js)が作るのと同じ形の行
 *   (本文「$5.00のスーパーチャット」・kind superchat)を YT_CHAT_ITEMS で送る。読み上げ文は
 *   src/lib/voicevoxClient.js の buildVoiceReadingText → src/lib/voiceReadingNormalize.js → src/lib/voiceForeignAmount.js で作られる。
 *   前は記号のまま「$5.00のスーパーチャット」が VOICEVOX / PC の声に渡っていた。円(「￥1,000」→「1,000円」)は対照。
 *
 * 音は鳴らさない: 127.0.0.1:50021 に手元の偽 VOICEVOX を立て、/audio_query に来た text を記録する(voice-all-platforms.spec.js と同じ形)。
 *   speechSynthesis(PC の声)も init script で記録だけする=どちらの声の道を通っても分かる。
 */
import http from 'node:http';
import { test, expect } from './fixtures.js';
import { computePseudoLvForVideoId } from '../../src/lib/youtube/ytPseudoLv.js';
import { readStreamSummary } from './readStreamSummary.js';

/** 偽 VOICEVOX に届いた読み上げ文 @type {string[]} */
const audioQueries = [];
/** 届いた URL の道 @type {string[]} */
const hits = [];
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
    hits.push(u.pathname);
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

const KEY = 'vFxSuPeRcHt';

/**
 * チャット欄の入口が YT_CHAT_ITEMS に入れる1行と同じ形(ytChatParse.js)。人は行ごとに別(初めての人として読まれる)。
 * @param {number} i @param {string} text @param {{ kind?: string, amount?: number, currency?: string }} [paid]
 */
function chatItem(i, text, paid = {}) {
  const ch = `UCforeignsuperchat00000${String(i).padStart(2, '0')}`;
  return { id: `fx-${i}`, channelId: ch, name: `ファン${i}`, iconUrl: '', badges: [], ts: '', text, kind: 'text', amount: 0, currency: '', postedAtMs: Date.now(), ...paid };
}

/** @param {import('@playwright/test').Page} helper @param {any[]} items */
async function sendChatItems(helper, items) {
  const res = await helper.evaluate(({ key, items }) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId: key, chatFilterLabel: '', items, claimActive: false } }), { key: KEY, items });
  expect(res?.ok, `YT_CHAT_ITEMS の返事: ${JSON.stringify(res)}`).toBe(true);
}

test('YouTube の会場: 一言の無いスーパーチャットの「$5.00」「€2,00」「₩10,000」「CA$5.00」を記号のまま読まない', async ({ context }) => {
  await context.addInitScript(() => {
    /** @type {any} */ (window).__pcSpoken = [];
    try {
      const ss = window.speechSynthesis;
      if (ss) {
        ss.speak = (/** @type {any} */ u) => {
          /** @type {any} */ (window).__pcSpoken.push(String(u?.text || ''));
          setTimeout(() => { try { u.onstart?.(); u.onend?.(); } catch { /* no-op */ } }, 10);
        };
      }
    } catch { /* no-op */ }
  });
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  const id = new URL(sw.url()).hostname;
  const lv = computePseudoLvForVideoId(KEY);

  const helper = await context.newPage();
  await helper.goto(`chrome-extension://${id}/status.html`, { waitUntil: 'domcontentloaded' });
  await sendChatItems(helper, Array.from({ length: 4 }, (_, i) => chatItem(90 + i, `むかしのコメント${i + 1}`)));
  await expect.poll(async () => !!(await readStreamSummary(sw, KEY)), { timeout: 30_000, message: '配信のまとめが書かれない' }).toBe(true);

  const hitsBefore = hits.length;
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`chrome-extension://${id}/yt-venue.html?lv=${lv}`, { waitUntil: 'domcontentloaded' });
  await page.mouse.click(640, 400).catch(() => {}); // 音の解錠
  await expect.poll(() => hits.slice(hitsBefore).includes('/speakers'), { timeout: 40_000, message: '会場が偽 VOICEVOX の /speakers を聞きに来ない(読み上げが ON にならない)' }).toBe(true);
  await new Promise((r) => setTimeout(r, 2500));

  const CASES = [
    { amountText: '$5.00', amount: 5, currency: 'USD', spoken: '5ドルのスーパーチャット' },
    { amountText: '€2,00', amount: 2, currency: 'EUR', spoken: '2ユーロのスーパーチャット' },
    { amountText: '₩10,000', amount: 10000, currency: 'KRW', spoken: '10,000ウォンのスーパーチャット' },
    { amountText: 'CA$5.00', amount: 5, currency: 'CAD', spoken: '5カナダドルのスーパーチャット' },
    { amountText: '￥1,000', amount: 1000, currency: 'JPY', spoken: '1,000円のスーパーチャット' }, // 対照(前から読めていた)
  ];
  await sendChatItems(helper, CASES.map((c, i) => chatItem(i + 1, `${c.amountText}のスーパーチャット`, { kind: 'superchat', amount: c.amount, currency: c.currency })));

  /** 読み上げに来た文(偽 VOICEVOX と PC の声) */
  const spokenAll = async () => {
    const pc = await page.evaluate(() => /** @type {any} */ (window).__pcSpoken || []).catch(() => []);
    return /** @type {string[]} */ ([...audioQueries, ...pc]);
  };
  try {
    for (const c of CASES) {
      await expect.poll(async () => (await spokenAll()).some((t) => t.includes(c.spoken)), { timeout: 30_000, message: `「${c.spoken}」が読み上げに来ない` }).toBe(true);
    }
  } finally {
    console.log(`[voice-foreign-superchat] spoken=${JSON.stringify((await spokenAll()).filter((t) => t.includes('スーパーチャット')))}`);
  }
  const paidSpoken = (await spokenAll()).filter((t) => t.includes('スーパーチャット'));
  expect(paidSpoken.filter((t) => /[$€₩￥¥]/.test(t)), '記号のまま読み上げに渡った文').toEqual([]);
  await page.close();
});
