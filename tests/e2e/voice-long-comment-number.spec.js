/**
 * 長いコメントを読み上げ用に短くしても、カンマ入りの数(「10,000円」)を「10、000円」に変えないか・
 *   区切りの無いコメントを上限で切っても数の途中で終わらないか(「12,345人」→「12,34」)を実ブラウザで確かめる e2e(2026-12-23)。
 *
 *   ニコ生の会場(venue.html)に、上限(60字)を超える質問コメントを1件入れる。読み上げ文は
 *   src/lib/voicevoxClient.js の buildVoiceReadingText → src/lib/voiceLongCommentShorten.js で作られ、
 *   質問の結びと直前の言い分が残る。前は数字の間のカンマで区切っていたので、つなぎ直すと「10、000円」になった。
 *
 * 音は鳴らさない: 127.0.0.1:50021 に手元の偽 VOICEVOX を立て、/audio_query に来た text を記録する(voice-all-platforms.spec.js と同じ形)。
 */
import http from 'node:http';
import { test, expect } from './fixtures.js';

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

/**
 * 会場を開き、読み上げが ON になってから長いコメントを1件足し、読み上げに来た文を返す。
 * @param {import('@playwright/test').BrowserContext} context
 * @param {{ lv: string, needle: string, long: string }} p
 */
async function speakOneLongComment(context, { lv, needle, long }) {
  // PC の声(speechSynthesis)は鳴らさず記録だけする(どちらの声の道を通っても分かるように)。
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
  const now = Date.now();
  const mk = (/** @type {number} */ i, /** @type {string} */ text) => ({
    id: `c${i}`, no: i, commentNo: i, text, userId: String(10000000 + (i % 3)), nickname: `なまえ${i % 3}`, liveId: lv, capturedAt: now - 60_000 + i * 1000
  });
  const old = Array.from({ length: 4 }, (_, i) => mk(i + 1, `むかしのコメント${i + 1}`));
  await sw.evaluate(async ({ lv, rows }) => {
    await chrome.storage.local.set({ [`nls_comments_${lv}`]: rows, [`nls_ctail_${lv}`]: rows });
  }, { lv, rows: old });

  const hitsBefore = hits.length;
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`chrome-extension://${id}/venue.html?lv=${lv}`, { waitUntil: 'domcontentloaded' });
  await page.mouse.click(640, 400).catch(() => {}); // 音の解錠
  await expect.poll(() => hits.slice(hitsBefore).includes('/speakers'), { timeout: 40_000, message: '会場が偽 VOICEVOX の /speakers を聞きに来ない(読み上げが ON にならない)' }).toBe(true);
  await new Promise((r) => setTimeout(r, 2500));

  const rows = [...old, mk(5, long)];
  await sw.evaluate(async ({ lv, rows }) => {
    await chrome.storage.local.set({ [`nls_comments_${lv}`]: rows, [`nls_ctail_${lv}`]: rows });
  }, { lv, rows });

  /** 読み上げに来た文(偽 VOICEVOX か PC の声) */
  const spoken = async () => {
    const pc = await page.evaluate(() => /** @type {any} */ (window).__pcSpoken || []).catch(() => []);
    return [...audioQueries, ...pc].find((/** @type {string} */ t) => t.includes(needle)) || '';
  };
  await expect.poll(spoken, { timeout: 30_000, message: `「${needle}」のコメントが読み上げに来ない` }).not.toBe('');
  const text = await spoken();
  await page.close();
  return text;
}

test('ニコ生の会場: 長い質問コメントを短くしても「10,000円」をそのまま読む', async ({ context }) => {
  const NEEDLE = '読み上げ確認金額';
  // 71字の質問コメント(本文の上限 40〜60字では、質問の結びと直前の「さっき10,000円の…」が残る)。
  const LONG = `こんばんは、今日も仕事が長引いてしまって途中からになりましたが、さっき10,000円のスパチャが来てましたね。${NEEDLE}は届きましたか？`;
  const text = await speakOneLongComment(context, { lv: 'lv348877123', needle: NEEDLE, long: LONG });
  console.log('[voice-long-comment-number] spoken=', text);
  expect(text).toContain('さっき10,000円のスパチャ');
  expect(text).not.toContain('10、000');
  expect(text.length).toBeLessThan(LONG.length); // 短くする道を通った
});

test('ニコ生の会場: 句読点の無い長いコメントを上限で切っても、数の途中で終わらない(2026-12-23)', async ({ context }) => {
  // 79字・句読点なし。会場の上限(60字・混雑時 30/40/50字)のどれで切っても、前は「12,34」「23,4」「34,」「45,」のように数の途中で終わった。
  const NEEDLE = '読み上げ確認桁数';
  const WHOLE = ['12,345', '23,456', '34,567', '45,678'];
  const LONG = `${NEEDLE}きのうの来場者は全部まとめて合計で12,345人で今日は23,456人に明日は34,567人で次は45,678人までいけたらいいなと思ってます`;
  const text = await speakOneLongComment(context, { lv: 'lv348877124', needle: NEEDLE, long: LONG });
  console.log('[voice-long-comment-number] cut spoken=', text);
  const body = text.slice(text.indexOf(NEEDLE)); // 名前(「なまえ2」)の数字は見ない
  expect(body.length).toBeLessThan(LONG.length); // 上限で切る道を通った
  for (const num of body.match(/[0-9][0-9,]*/g) || []) expect(WHOLE).toContain(num);
  expect(body).toMatch(/[^0-9,]$/);
});
