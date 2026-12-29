// youtube-archive-backfill.spec.js — 終わった YouTube ライブのコメントを裏で補うとき、保存に失敗した分を取りこぼしたまま「済み」にしない。
//   本物の YouTube には繋がない(視聴ページとチャットのリプレイは route で返す)。失敗は裏方の IndexedDB の書き込みを本当に失敗させて作る。
import { test, expect } from './fixtures.js';

const VIDEO = 'ENDEDxxxxxx';
const ARCHIVE = 'DATEDxxxxxx';
const COMMENTS = 450; // 200件ずつ3つの束に分かれる
const POSTED_AT_US = (Date.now() - 3600_000) * 1000;

const watchHtml = `<!doctype html><meta charset="utf-8"><title>テスト - YouTube</title>
<script>var cfg = {"INNERTUBE_CONTEXT_CLIENT_VERSION":"2.20261227","INNERTUBE_API_KEY":"k"};
var data = ${JSON.stringify({ liveChatRenderer: { continuations: [{ reloadContinuationData: { continuation: 'TOP-0' } }], isReplay: true } })};</script>`;
const replay = {
  continuationContents: { liveChatContinuation: {
    continuations: [],
    actions: Array.from({ length: COMMENTS }, (_, i) => ({ replayChatItemAction: { videoOffsetTimeMsec: String(i * 1000), actions: [{ addChatItemAction: { item: { liveChatTextMessageRenderer: {
      id: `c${i}`, authorExternalChannelId: `UCtestperson0000000000${String(i % 9)}a`, authorName: { simpleText: `@人${i % 9}` },
      message: { runs: [{ text: `こんばんは${i}` }] }, timestampUsec: String(POSTED_AT_US + i * 1_000_000),
    } } } }] } })),
  } },
};

/** 最初の束だけ保存できて、そのあと failures 回は書き込みが失敗する配信を用意し、補う動きを始める */
async function startBackfill(context, failures, meta = {}) {
  const sw = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  await context.route(/^https?:/, (r) => r.abort());
  await context.route(/https:\/\/www\.youtube\.com\//, (route) => {
    const url = route.request().url();
    if (url.includes('get_live_chat_replay')) return route.fulfill({ json: replay });
    if (url.includes('/watch')) return route.fulfill({ contentType: 'text/html; charset=utf-8', body: watchHtml });
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>YouTube</title>' });
  });
  const helper = await context.newPage();
  await helper.goto(`${sw.url().replace(/\/[^/]*$/, '')}/status.html`);
  await helper.evaluate(([videoId, extra]) => chrome.runtime.sendMessage({ type: 'YT_STREAM_META', payload: { videoId, title: '終わった配信', endedAt: Date.now() - 600_000, ...extra } }), [VIDEO, meta]);
  await sw.evaluate((n) => {
    const real = IDBObjectStore.prototype.put;
    self.__failedPuts = 0;
    IDBObjectStore.prototype.put = function put(row, ...rest) {
      if (row?.id === 'c200' && self.__failedPuts < n) {
        self.__failedPuts += 1;
        this.transaction.abort(); // 空き不足のときと同じ止まり方
        throw new DOMException('full', 'QuotaExceededError');
      }
      return real.call(this, row, ...rest);
    };
  }, failures);
  const page = await context.newPage();
  await page.goto('https://www.youtube.com/');
  const state = () => helper.evaluate((id) => chrome.storage.local.get('yt_backfill_state').then((b) => b.yt_backfill_state?.[id] || {}), VIDEO);
  const saved = () => helper.evaluate((videoId) => chrome.runtime.sendMessage({ type: 'YT_GET_STREAM_COMMENTS', videoId }).then((r) => new Set((r?.items || []).map((x) => x.id)).size), VIDEO);
  const kind = () => helper.evaluate((id) => chrome.storage.local.get(`ytm:sum:v1:${id}`).then((b) => b[`ytm:sum:v1:${id}`]?.contentKind), VIDEO);
  const readAsVideo = () => helper.evaluate(([videoId, extra]) => chrome.runtime.sendMessage({ type: 'YT_STREAM_META', payload: { videoId, ...extra } }), [VIDEO, meta]);
  return { sw, state, saved, kind, readAsVideo };
}

test('途中の束の保存に失敗しても、送り直して全部保存してから済みにする', async ({ context }) => {
  test.setTimeout(120_000);
  const { sw, state, saved } = await startBackfill(context, 2);
  await expect.poll(async () => (await state()).status, { timeout: 90_000 }).toBe('done');
  expect(await sw.evaluate(() => self.__failedPuts)).toBe(2);
  expect(await saved()).toBe(COMMENTS);
});

test('保存できないままなら済みにせず、失敗として残す', async ({ context }) => {
  test.setTimeout(120_000);
  const { state, saved } = await startBackfill(context, Infinity);
  await expect.poll(async () => (await state()).status, { timeout: 90_000 }).toMatch(/done|error/);
  const last = await state();
  expect(last.status).toBe('error');
  expect(last.reason).toContain('save_failed');
  expect(await saved()).toBe(200);
});

for (const [name, flags] of /** @type {const} */ ([
  ['配信かどうかの印が読めず', {}],
  ['公式の印が両方「配信ではない」で', { isLive: false, isLiveContent: false }],
])) {
  test(`${name}「動画」と見分けたアーカイブでも、読んだチャットを全部渡す`, async ({ context }) => {
    test.setTimeout(120_000);
    const { state, saved, kind, readAsVideo } = await startBackfill(context, 0, { contentKind: 'video', slotViewCount: 12_345, ...flags });
    expect(await kind()).toBe('video');
    await expect.poll(async () => (await state()).status, { timeout: 90_000 }).toBe('done');
    expect(await saved()).toBe(COMMENTS);
    await readAsVideo(); // ページは5秒ごとに同じ見分けを送ってくる
    expect(await kind()).toBe('live_replay');
    expect(await saved()).toBe(COMMENTS);
  });
}

test('「2026/12/28 にライブ配信」と日付で出る録画は、ページを開いたまま取り込みが始まる', async ({ context }) => {
  test.setTimeout(150_000);
  const sw = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
  await context.route(/^https?:/, (r) => r.abort());
  const body = watchHtml
    .replace('</script>', ' var meta = {"endTimestamp":"2026-12-01T12:00:00+00:00"};</script>')
    .concat('<ytd-watch-metadata><h1><yt-formatted-string>録画</yt-formatted-string></h1><ytd-watch-info-text>3,893 回視聴  2026/12/28 にライブ配信</ytd-watch-info-text></ytd-watch-metadata>');
  await context.route(/https:\/\/www\.youtube\.com\//, (route) => (route.request().url().includes('get_live_chat_replay')
    ? route.fulfill({ json: replay })
    : route.fulfill({ contentType: 'text/html; charset=utf-8', body })));
  const helper = await context.newPage();
  await helper.goto(`${sw.url().replace(/\/[^/]*$/, '')}/status.html`);
  const page = await context.newPage();
  await page.goto(`https://www.youtube.com/watch?v=${ARCHIVE}`);
  await expect.poll(() => helper.evaluate((id) => chrome.storage.local.get('yt_backfill_state').then((b) => b.yt_backfill_state?.[id]?.status), ARCHIVE), { timeout: 100_000 }).toBe('done');
});
