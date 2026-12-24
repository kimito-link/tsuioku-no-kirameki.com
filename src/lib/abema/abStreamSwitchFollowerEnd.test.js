/** @vitest-environment happy-dom */
// 同じタブで ABEMA のチャンネル A → チャンネル B へ移ったとき、B のフォロワー数が画面に出ていないまま B のページを離れても、
//   A の画面で読んだフォロワー数を B の記録の終わりの1回(force)に入れない。
//   入口(ab-content-entry.js)を本物のまま読み込み、写し役(ab-main-entry.js)の postMessage と画面の DOM だけを用意する。
//   TikTok(tt-content-entry.js)と同じ決まり: 配信の鍵が変わったら、前の配信で読んだ数は持ち越さない。
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { appendFollowerSample } from '../platform/followerCountSample.js';

const ORIGIN = 'https://abema.tv';
/** @type {any[]} */
let sent = [];

/** 写し役が送るコメントの束(onBatch が読む形) @param {string} chatId */
function postBatch(chatId) {
  const now = Date.now();
  window.dispatchEvent(
    new MessageEvent('message', {
      data: { source: 'nl-ab-main', t: 'batch', body: { chatId, messages: [] }, sinceMs: now - 5000, untilMs: now },
      origin: location.origin,
      source: /** @type {any} */ (window),
    }),
  );
}

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-24T02:00:00Z') });
  vi.resetModules();
  sent = [];
  /** @type {any} */ (window).happyDOM.setURL(`${ORIGIN}/now-on-air/abema-news`);
  document.title = 'ABEMAニュースチャンネル | ABEMA';
  // A の画面にはフォロワー数が出ている
  document.body.innerHTML = '<div class="com-tv-ChannelHeader"><span class="com-tv-ChannelHeader__FollowerCount">フォロワー 12,345</span></div>';
  Object.assign(globalThis, {
    chrome: {
      runtime: { id: 'x', lastError: undefined, sendMessage: (/** @type {any} */ m, /** @type {any} */ cb) => { sent.push(m); if (typeof cb === 'function') cb(); }, onMessage: { addListener() {} } },
      storage: { local: { get: async () => ({}), set: async () => {} }, onChanged: { addListener() {} } },
    },
  });
});
afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

/** @param {string} key */
const metaOf = (key) => sent.filter((m) => m.type === 'YT_STREAM_META' && m.payload?.videoId === key);
/** @param {string} key */
const countsOf = (key) => {
  let samples = /** @type {any[]} */ ([]);
  for (const m of metaOf(key)) if (m.payload.followerSample) samples = appendFollowerSample(samples, m.payload.followerSample, Date.now());
  return samples.map((s) => s.count);
};

async function startOnA() {
  await import('../../../extension-youtube/src/ab-content-entry.js');
  await vi.advanceTimersByTimeAsync(1500);
  postBatch('abema-news-20261224a');
  await vi.advanceTimersByTimeAsync(500);
  const keyA = sent.find((m) => m.type === 'YT_STREAM_META' && /^ab\./.test(String(m.payload?.videoId)) && m.payload?.followerSample)?.payload?.videoId;
  expect(String(keyA)).toContain('abema-news');
  expect(metaOf(keyA).some((m) => m.payload?.followerSample?.count === 12345)).toBe(true);
  return keyA;
}

describe('ABEMA: ページ内でチャンネル A → チャンネル B へ移り、B のフォロワー数が画面に出ていない', () => {
  it('B のページを離れても、B の記録に A の 12345 人を入れない', async () => {
    const keyA = await startOnA();
    // B の画面へ(フォロワー数の欄が無い)
    document.body.innerHTML = '<div class="com-tv-ChannelHeader"></div>';
    history.pushState({}, '', '/now-on-air/abema-anime');
    await vi.advanceTimersByTimeAsync(1500);
    postBatch('abema-anime-20261224b');
    await vi.advanceTimersByTimeAsync(500);
    const keyB = sent.find((m) => m.type === 'YT_STREAM_META' && /^ab\./.test(String(m.payload?.videoId)) && m.payload.videoId !== keyA && !m.payload.endedAt)?.payload?.videoId;
    expect(String(keyB)).toContain('abema-anime');
    window.dispatchEvent(new Event('pagehide'));
    expect(metaOf(keyB).some((m) => m.payload?.endedAt)).toBe(true);
    expect(countsOf(keyB)).not.toContain(12345);
    expect(metaOf(keyB).filter((m) => m.payload?.followerSample?.force === true)).toEqual([]);
  });

  it('移らずに A のページを離れたときは、今までどおり A の記録の終わりの1回に A の 12345 人を force で入れる', async () => {
    const keyA = await startOnA();
    window.dispatchEvent(new Event('pagehide'));
    const ended = metaOf(keyA).filter((m) => m.payload?.endedAt);
    expect(ended.length).toBe(1);
    expect(ended[0].payload.followerSample).toMatchObject({ count: 12345, force: true });
  });
});
