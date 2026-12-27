/**
 * 会場(会場モード)が【全サービスで】新しいコメントを読み上げるかを実ブラウザで確かめる e2e(2026-12-05)。
 *
 *   ・ニコ生: venue.html?lv=lv… 。会場の読み上げはテール(nls_ctail_<lv>)を読む(venueBar.js pollSpeech / handleStorageChange)。
 *   ・YouTube・Twitch・Kick・ふわっち・SHOWROOM・ミクチャ・TikTok・ツイキャス・ABEMA: yt-venue.html?lv=<疑似lv>。
 *     記録はどのサービスも同じ口(裏方の YT_CHAT_ITEMS → IndexedDB)で、会場は ytNicoShim がそこから
 *     nls_ctail_<疑似lv> を組み立てて渡す。ここでは各サービスの入口が送るのと同じ形の行を YT_CHAT_ITEMS で送る。
 *
 * 音は鳴らさない: 127.0.0.1:50021 に手元の偽 VOICEVOX を立て、/audio_query に来た text を記録する。
 *   speechSynthesis(PC の声)も init script で記録だけする=どちらの声の道を通っても分かる。
 */
import http from 'node:http';
import { test, expect } from './fixtures.js';
import { computePseudoLvForVideoId } from '../../src/lib/youtube/ytPseudoLv.js';
import { readStreamSummary } from './readStreamSummary.js';

test.describe.configure({ mode: 'serial' });

/** 偽 VOICEVOX に届いた読み上げ文(warmup の「あ」も入る) @type {string[]} */
const audioQueries = [];
/** 届いた URL の道(/version 等) @type {string[]} */
const hits = [];
/** 混雑の試験で合成をわざと遅くする(待ちを積ませる) */
let synthDelayMs = 0;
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
      case '/synthesis': setTimeout(() => { res.writeHead(200, { ...cors, 'Content-Type': 'audio/wav' }); res.end(WAV); }, synthDelayMs); return;
      default: return json({ detail: 'Not Found' }, 404); // /engine_manifest・/streaming_synthesis は無い=丸ごと /synthesis の道
    }
  });
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(50021, '127.0.0.1', () => resolve(undefined)); });
});

test.afterAll(async () => {
  if (server) await new Promise((r) => server.close(() => r(undefined)));
});

/** @param {import('@playwright/test').BrowserContext} context */
async function extSw(context) {
  let sw = context.serviceWorkers().find((w) => w.url().startsWith('chrome-extension://'));
  if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 60_000 });
  return sw;
}

/** PC の声(speechSynthesis)を鳴らさず記録する @param {import('@playwright/test').BrowserContext} context */
async function stubPcVoice(context) {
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
}

/** 偽 VOICEVOX に届いたか(本文が含まれる audio_query) @param {string} needle */
const voicevoxGot = (needle) => audioQueries.some((t) => t.includes(needle));

/**
 * 声が整う(=/speakers まで来た)のを待つ。そのあと少し置く(prepareVoiceStyleIds→enabled)。
 * @param {number} hitsBefore
 */
async function waitVoiceReady(hitsBefore) {
  await expect.poll(() => hits.slice(hitsBefore).includes('/speakers'), { timeout: 40_000, message: '会場が偽 VOICEVOX の /speakers を聞きに来ない(読み上げが ON にならない)' }).toBe(true);
  await new Promise((r) => setTimeout(r, 2500));
}

/** 声の道の答え(ログ用) @param {import('@playwright/test').Page} page @param {string} needle */
async function engineOf(page, needle) {
  const pc = await page.evaluate(() => /** @type {any} */ (window).__pcSpoken || []).catch(() => []);
  if (voicevoxGot(needle)) return 'voicevox';
  if (pc.some((/** @type {string} */ t) => t.includes(needle))) return 'pc-speechSynthesis';
  return 'none';
}

/**
 * ミュート: 押すと届いたコメントを読まず、もう一度押すとそのあと届いた分から読む。
 * @param {import('@playwright/test').Page} page @param {string} id @param {(text: string) => Promise<unknown>} say
 */
async function checkMute(page, id, say) {
  const mute = page.locator('.nl-mute-btn');
  await expect(mute, `${id}: ミュートボタンが見えない`).toBeVisible();
  await mute.click();
  await expect(mute).toHaveText('ミュート中');
  await say(`消音中${id}`);
  await new Promise((r) => setTimeout(r, 3000));
  expect(await engineOf(page, `消音中${id}`), `${id}: ミュート中に読まれた`).toBe('none');
  await mute.click();
  await expect(mute).toHaveText('ミュート');
  await say(`消音のあと${id}`);
  await expect.poll(() => engineOf(page, `消音のあと${id}`), { timeout: 30_000, message: `${id}: ミュートを解いても読まれない` }).not.toBe('none');
  expect(await engineOf(page, `消音中${id}`), `${id}: 解いたあとに古い分が読まれた`).toBe('none');
}

// ---------------- ニコ生 ----------------
test('ニコ生: 会場(venue.html)が新しいコメントを読み上げる', async ({ context }) => {
  await stubPcVoice(context);
  const sw = await extSw(context);
  const id = new URL(sw.url()).hostname;
  const LV = 'lv348877001';
  const NEEDLE = '読み上げ確認niconico';
  const now = Date.now();
  const mk = (/** @type {number} */ i, /** @type {string} */ text) => ({
    id: `c${i}`, no: i, commentNo: i, text, userId: String(10000000 + (i % 3)), nickname: `なまえ${i % 3}`, liveId: LV, capturedAt: now - 60_000 + i * 1000
  });
  const old = Array.from({ length: 6 }, (_, i) => mk(i + 1, `むかしのコメント${i + 1}`));
  await sw.evaluate(async ({ lv, rows }) => {
    await chrome.storage.local.set({ [`nls_comments_${lv}`]: rows, [`nls_ctail_${lv}`]: rows });
  }, { lv: LV, rows: old });

  const hitsBefore = hits.length;
  const page = await context.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(`chrome-extension://${id}/venue.html?lv=${LV}`, { waitUntil: 'domcontentloaded' });
  await page.mouse.click(640, 400).catch(() => {}); // 音の解錠
  await waitVoiceReady(hitsBefore);

  const rows = [...old, mk(7, `${NEEDLE}いち`), mk(8, `${NEEDLE}に`)];
  await sw.evaluate(async ({ lv, rows }) => {
    await chrome.storage.local.set({ [`nls_comments_${lv}`]: rows, [`nls_ctail_${lv}`]: rows });
  }, { lv: LV, rows });

  await expect.poll(async () => (await engineOf(page, NEEDLE)) !== 'none', { timeout: 30_000, message: `ニコ生: 「${NEEDLE}」が読み上げに来ない` }).toBe(true);
  console.log('[voice-all] niconico engine=', await engineOf(page, NEEDLE));

  await checkMute(page, 'niconico', (text) => {
    rows.push(mk(rows.length + 1, text));
    return sw.evaluate(async ({ lv, rows }) => {
      await chrome.storage.local.set({ [`nls_comments_${lv}`]: rows, [`nls_ctail_${lv}`]: rows });
    }, { lv: LV, rows });
  });

  // 2026-12-05: ニコ生の会場もギフトのお知らせを声で読む(コメビュと同じ)。開く前の古いギフトは読まない。
  const gift = (/** @type {string} */ itemName, /** @type {number} */ at) => ({ userId: '10000001', nickname: 'なまえ1', itemId: '', itemName, point: 30, message: '', contributionRank: null, capturedAt: at });
  await sw.evaluate(async ({ lv, evs }) => { await chrome.storage.local.set({ [`nls_gift_events_${lv}`]: evs }); }, { lv: LV, evs: [gift('ふるいハート', Date.now() - 120_000), gift('しんせんハート', Date.now())] });
  await expect.poll(() => voicevoxGot('しんせんハート'), { timeout: 30_000, message: 'ニコ生: 会場でギフトが読まれない' }).toBe(true);
  expect(audioQueries.find((t) => t.includes('しんせんハート'))).toContain('ギフト');
  expect(voicevoxGot('ふるいハート')).toBe(false);

  // 対照: 会場を閉じたあとのテールは誰も読まない
  await page.close();
  await sw.evaluate(async ({ lv, rows }) => { await chrome.storage.local.set({ [`nls_ctail_${lv}`]: rows }); }, { lv: LV, rows: [...rows, mk(9, '会場なしniconico')] });
  await new Promise((r) => setTimeout(r, 3000));
  expect(voicevoxGot('会場なしniconico')).toBe(false);
});

test('ニコ生: 声を作っている途中でミュートしても、読み上げを OFF・ON しても、すぐ次のコメントを読む', async ({ context }) => {
  await stubPcVoice(context);
  const sw = await extSw(context);
  const LV = 'lv348877002';
  /** @type {any[]} */
  const rows = [];
  const say = (/** @type {string} */ text) => {
    const no = rows.length + 1;
    rows.push({ id: `c${no}`, no, commentNo: no, text, userId: String(10000000 + no), nickname: `なまえ${no}`, liveId: LV, capturedAt: Date.now() });
    return sw.evaluate(({ lv, rows }) => chrome.storage.local.set({ [`nls_comments_${lv}`]: rows, [`nls_ctail_${lv}`]: rows }), { lv: LV, rows });
  };
  await say('さいしょのコメント');
  const hitsBefore = hits.length;
  const page = await context.newPage();
  await page.goto(`chrome-extension://${new URL(sw.url()).hostname}/venue.html?lv=${LV}`, { waitUntil: 'domcontentloaded' });
  await page.mouse.click(640, 400).catch(() => {}); // 音の解錠
  await waitVoiceReady(hitsBefore);
  synthDelayMs = 3000;
  try {
    const mute = page.locator('.nl-mute-btn');
    await say('作っている途中のこえ');
    await expect.poll(() => voicevoxGot('作っている途中'), { timeout: 20_000 }).toBe(true);
    await mute.click();
    await expect(mute).toHaveText('ミュート中');
    await page.waitForTimeout(4000);
    await mute.click();
    await expect(mute).toHaveText('ミュート');
    const at = Date.now();
    await say('解いたあとのこえ');
    await expect.poll(() => engineOf(page, '解いたあと'), { timeout: 20_000, message: 'ミュートを解いても読まれない' }).not.toBe('none');
    console.log('[voice-mute] 解いてから頼むまで', Date.now() - at, 'ms');

    // 読み上げを OFF にしてすぐ ON に戻しても同じ(以前は最大75秒読まなかった)。
    const voice = page.locator('.nlsb-voice-btn');
    // 前の声(3秒かかる)が終わってから送る。後ろに並ぶと、会場は3秒で読むのをあきらめて吹き出しだけにする(venueBubbleVoiceHold.js)。
    await page.waitForTimeout(4000);
    await say('切る前につくるこえ');
    await expect.poll(() => voicevoxGot('切る前につくる'), { timeout: 20_000 }).toBe(true);
    await voice.click();
    await expect(voice).toContainText('OFF');
    const readyHits = hits.length;
    await voice.click();
    await expect(voice).toContainText('ON');
    await waitVoiceReady(readyHits);
    await say('入れ直したあとのこえ');
    await expect.poll(() => engineOf(page, '入れ直したあと'), { timeout: 20_000, message: 'OFF から ON に戻しても読まれない' }).not.toBe('none');
  } finally {
    synthDelayMs = 0;
  }
});

// ---------------- YouTube と他サービス(同じ記録の口) ----------------
/**
 * @typedef {{ id: string, key: string, person: (n: number) => string }} Plat
 * key は各サービスの配信キー(src/lib/platform/streamPlatform.js・*-recording.spec.js と同じ形)。
 */
/** @type {Plat[]} */
const PLATFORMS = [
  { id: 'youtube', key: 'vAbCdEfGh12', person: (n) => `UCtestchannel0000000000${n}` },
  { id: 'twitch', key: 'tw.testlogin.4242424242', person: (n) => `tw:${5000 + n}` },
  { id: 'kick', key: 'kk.testkick.9001', person: (n) => `kk:${1000 + n}` },
  { id: 'whowatch', key: 'ww.24680.13579', person: (n) => `ww:${300 + n}` },
  { id: 'showroom', key: 'sr.test_room.555666', person: (n) => `sr:${700 + n}` },
  { id: 'mixch', key: 'mx.123456.7777', person: (n) => `mx:${800 + n}` },
  { id: 'tiktok', key: 'tt.testtok.7300000001', person: (n) => `tt:${900 + n}` },
  { id: 'twitcasting', key: 'tc.testcaster.8888', person: (n) => `tc:${600 + n}` },
  { id: 'abema', key: 'ab.testabema.sess01', person: (n) => `ab:${400 + n}` },
];

/**
 * 各サービスの入口が YT_CHAT_ITEMS に入れる1行と同じ形(kickChatParse.js / twIrcParse.js / ytChatParse.js)。
 * @param {Plat} p @param {number} i @param {string} text
 */
function chatItem(p, i, text) {
  const n = i % 3;
  return { id: `${p.id}-m-${i}`, channelId: p.person(n), name: `ファン${n}`, login: `fan${n}`, iconUrl: '', badges: [], ts: '', text, kind: 'text', amount: 0, currency: '', postedAtMs: Date.now() };
}

/**
 * 記録の口へ送る(拡張のページから。視聴ページの入口と同じ runtime メッセージ)。
 * @param {import('@playwright/test').Page} helper ニコ生側の拡張ページ(仕切りの外=メッセージがそのまま裏方へ届く)
 * @param {string} key @param {any[]} items
 */
async function sendChatItems(helper, key, items) {
  const res = await helper.evaluate(({ key, items }) => chrome.runtime.sendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId: key, chatFilterLabel: '', items, claimActive: false } }), { key, items });
  expect(res?.ok, `YT_CHAT_ITEMS の返事: ${JSON.stringify(res)}`).toBe(true);
  return res;
}

for (const p of PLATFORMS) {
  test(`${p.id}: 会場(yt-venue.html)が新しいコメントを読み上げる`, async ({ context }) => {
    await stubPcVoice(context);
    const sw = await extSw(context);
    const id = new URL(sw.url()).hostname;
    const lv = computePseudoLvForVideoId(p.key);
    const NEEDLE = `読み上げ確認${p.id}`;

    const helper = await context.newPage();
    await helper.goto(`chrome-extension://${id}/status.html`, { waitUntil: 'domcontentloaded' });
    await sendChatItems(helper, p.key, Array.from({ length: 6 }, (_, i) => chatItem(p, i + 1, `むかしのコメント${i + 1}`)));
    // 配信のまとめ(疑似 lv の逆引きの元)が書かれるまで待つ
    await expect.poll(async () => !!(await readStreamSummary(sw, p.key)), { timeout: 30_000, message: `${p.id}: 配信のまとめが書かれない` }).toBe(true);

    const hitsBefore = hits.length;
    const page = await context.newPage();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`chrome-extension://${id}/yt-venue.html?lv=${lv}`, { waitUntil: 'domcontentloaded' });
    await page.mouse.click(640, 400).catch(() => {});
    await waitVoiceReady(hitsBefore);
    // 席(古いコメントの人)が出る=会場が記録を読めている
    await expect(page.locator('.nl-story-userlane-cell').first()).toBeVisible({ timeout: 30_000 }).catch(() => {});

    await sendChatItems(helper, p.key, [chatItem(p, 7, `${NEEDLE}いち`), chatItem(p, 8, `${NEEDLE}に`)]);

    let engine = 'none';
    try {
      await expect.poll(async () => (engine = await engineOf(page, NEEDLE)) !== 'none', { timeout: 30_000 }).toBe(true);
    } finally {
      const diag = await sw.evaluate(async () => {
        const all = await chrome.storage.local.get(null);
        const out = /** @type {Record<string, any>} */ ({});
        for (const [k, v] of Object.entries(all)) if (/voice_diag|voiceDiag/i.test(k)) out[k] = v;
        return out;
      }).catch(() => ({}));
      console.log(`[voice-all] ${p.id} lv=${lv} engine=${engine} queries=${JSON.stringify(audioQueries.filter((t) => t !== 'あ').slice(-6))} diag=${JSON.stringify(diag).slice(0, 200)}`);
    }
    expect(engine, `${p.id}: 「${NEEDLE}」が読み上げに来ない`).not.toBe('none');

    let no = 100;
    await checkMute(page, p.id, (text) => sendChatItems(helper, p.key, [chatItem(p, (no += 1), text)]));

    // 対照: 会場を閉じたあとのコメントは誰も読まない(=読んだのは会場。裏方の読み手ではない)
    await page.close();
    await sendChatItems(helper, p.key, [chatItem(p, 9, `会場なし${p.id}`)]);
    await new Promise((r) => setTimeout(r, 3000));
    expect(voicevoxGot(`会場なし${p.id}`), `${p.id}: 会場を閉じても読まれた(会場以外が読んでいる)`).toBe(false);
  });
}

/*
 * 混雑時でも応援(スパチャ・ビッツ・名前つきギフト)は読む(2026-12-05 の直し)。
 *   以前は会場の外側で「大事」と分かっていても、中の VoicePlayer が本文だけで判定してふつうのコメント扱いにし、
 *   待ちが積もった配信では捨てていた。合成を遅くして待ちを積ませ、最後に来た応援が読まれるかを見る。
 */
const PAID = [
  { id: 'youtube', extra: { kind: 'superchat', amount: 500, currency: 'JPY' } },
  { id: 'twitch', extra: { kind: 'superchat', amount: 100, currency: 'BITS' } },
  { id: 'showroom', extra: { kind: 'text', giftName: '星', giftCount: 10 } },
];
for (const paid of PAID) {
  const p = /** @type {Plat} */ (PLATFORMS.find((x) => x.id === paid.id));
  test(`${p.id}: 混んでいても応援(${paid.extra.kind}${paid.extra.giftName ? '・ギフト' : ''})は読み上げる`, async ({ context }) => {
    await stubPcVoice(context);
    const sw = await extSw(context);
    const id = new URL(sw.url()).hostname;
    const key = `${p.key}b`;
    const lv = computePseudoLvForVideoId(key);
    const helper = await context.newPage();
    await helper.goto(`chrome-extension://${id}/status.html`, { waitUntil: 'domcontentloaded' });
    await sendChatItems(helper, key, Array.from({ length: 6 }, (_, i) => chatItem(p, i + 1, `むかし${i + 1}`)));
    await expect.poll(async () => !!(await readStreamSummary(sw, key)), { timeout: 30_000 }).toBe(true);
    const hitsBefore = hits.length;
    const page = await context.newPage();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`chrome-extension://${id}/yt-venue.html?lv=${lv}`, { waitUntil: 'domcontentloaded' });
    await page.mouse.click(640, 400).catch(() => {});
    await waitVoiceReady(hitsBefore);
    // 3人とも一度は声で読まれた状態にする(「まだ読まれていない人」は混雑でも読む決まりなので、
    //   それに当たらない=応援だから読まれた、を確かめるため)。3人は開く前に「むかし」を書いた=記録に居るので
    //   「初めての人」ではない(voiceBusyPriority.js seedVoiceSpeakersInLive)。待ちを積ませないよう1件ずつ読ませる。
    for (const n of [0, 1, 2]) {
      await sendChatItems(helper, key, [chatItem(p, 10 + n, `あいさつ${p.id}${n}`)]);
      await expect.poll(() => voicevoxGot(`あいさつ${p.id}${n}`), { timeout: 30_000, message: `${p.id}: あいさつが読まれない` }).toBe(true);
    }
    synthDelayMs = 1500;
    try {
      // ふつうのコメントを一気に(同じ3人)→待ちが積もる
      await sendChatItems(helper, key, Array.from({ length: 12 }, (_, i) => chatItem(p, 20 + i, `ふつう${p.id}${i}`)));
      await new Promise((r) => setTimeout(r, 800));
      const NEEDLE = `応援${p.id}`;
      await sendChatItems(helper, key, [{ ...chatItem(p, 40, `${NEEDLE}ありがとう`), ...paid.extra }]);
      await expect.poll(() => voicevoxGot(NEEDLE), { timeout: 45_000, message: `${p.id}: 混雑中の応援が読まれない` }).toBe(true);
      // 本当に混んでいた(ふつうのコメントの一部は読まずに飛ばした)ことも確かめる
      const skipped = audioQueries.filter((t) => t.includes(`ふつう${p.id}`)).length;
      console.log(`[voice-all] busy ${p.id}: ふつう 12件中 ${skipped}件だけ読まれた`);
      expect(skipped).toBeLessThan(12);
    } finally {
      const crowd = await sw.evaluate(async () => (await chrome.storage.local.get(null)) ).catch(() => ({}));
      console.log(`[voice-all] busy ${p.id} queries=${JSON.stringify(audioQueries.slice(-16))} crowd=${JSON.stringify(crowd.yt_diag_voice_crowd)} busySkip=${crowd['ytm:nls_voice_diag_v1']?.busySkipTotal} busyImp=${crowd['ytm:nls_voice_diag_v1']?.busyImportantTotal} stale=${crowd['ytm:nls_voice_diag_v1']?.staleDropTotal}`);
      synthDelayMs = 0;
      await page.close().catch(() => {});
    }
  });
}
