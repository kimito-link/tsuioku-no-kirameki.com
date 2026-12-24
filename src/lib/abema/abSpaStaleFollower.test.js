/** @vitest-environment happy-dom */
// 同じタブで ABEMA のチャンネル A → チャンネル B へページ内で移った直後、画面のフォロワー数の欄がまだ A のままのことがある。
//   そのあいだに B のコメントの束が届いても、A のフォロワー数を B の記録(開始の数・推移・終わりの force)に入れない。
//   入口(ab-content-entry.js)を本物のまま読み込み、写し役(ab-main-entry.js)の postMessage と画面の DOM だけを用意する。
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { appendFollowerSample } from '../platform/followerCountSample.js';

const ORIGIN = 'https://abema.tv';
/** @type {any[]} */
let sent = [];
/** 前のテストで読み込んだ入口が window に残した受け口(次のテストの束を拾わないよう外す) @type {[EventTarget, string, any][]} */
let added = [];
const header = (/** @type {string} */ count) => `<div class="com-tv-ChannelHeader"><span class="com-tv-ChannelHeader__FollowerCount">フォロワー ${count}</span></div>`;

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
  added = [];
  for (const target of [window, document]) {
    const orig = target.addEventListener.bind(target);
    vi.spyOn(target, 'addEventListener').mockImplementation((type, fn, opts) => {
      added.push([target, type, fn]);
      orig(type, fn, opts);
    });
  }
  /** @type {any} */ (window).happyDOM.setURL(`${ORIGIN}/now-on-air/abema-news`);
  document.title = 'ABEMAニュースチャンネル | ABEMA';
  document.body.innerHTML = header('12,345');
  Object.assign(globalThis, {
    chrome: {
      runtime: { id: 'x', lastError: undefined, sendMessage: (/** @type {any} */ m, /** @type {any} */ cb) => { sent.push(m); if (typeof cb === 'function') cb(); }, onMessage: { addListener() {} } },
      storage: { local: { get: async () => ({}), set: async () => {} }, onChanged: { addListener() {} } },
    },
  });
});
afterEach(() => {
  window.dispatchEvent(new Event('pagehide'));
  for (const [target, type, fn] of added) target.removeEventListener(type, fn);
  vi.restoreAllMocks();
  const hist = /** @type {any} */ (history);
  for (const k of ['pushState', 'replaceState', '__nlAbpushState', '__nlAbreplaceState']) delete hist[k];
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
/** @param {RegExp} re */
const keyMatching = (re) => String(sent.find((m) => m.type === 'YT_STREAM_META' && re.test(String(m.payload?.videoId)) && !m.payload.endedAt)?.payload?.videoId || '');

async function startOnA() {
  await import('../../../extension-youtube/src/ab-content-entry.js');
  await vi.advanceTimersByTimeAsync(1500);
  postBatch('abema-news-20261224a');
  await vi.advanceTimersByTimeAsync(500);
  const keyA = keyMatching(/abema-news-20261224a/);
  expect(countsOf(keyA)).toContain(12345);
  return keyA;
}

/** A の画面のまま B へ移り、B の最初の束が届く */
async function moveToBWhileDomShowsA() {
  await startOnA();
  history.pushState({}, '', '/now-on-air/abema-anime');
  await vi.advanceTimersByTimeAsync(1500);
  postBatch('abema-anime-20261224b');
  await vi.advanceTimersByTimeAsync(500);
  const keyB = keyMatching(/abema-anime/);
  expect(keyB).toContain('abema-anime');
  return keyB;
}

describe('ABEMA: ページ内で A → B へ移った直後、画面がまだ A のフォロワー数を出している', () => {
  it('A の 12345 人を B の記録に入れない。B の数に変わったら B の 678 人を入れ、終わりの1回も 678 人', async () => {
    const keyB = await moveToBWhileDomShowsA();
    expect(countsOf(keyB)).not.toContain(12345);
    document.body.innerHTML = header('678');
    await vi.advanceTimersByTimeAsync(31_000);
    expect(countsOf(keyB)).toEqual([678]);
    window.dispatchEvent(new Event('pagehide'));
    const forced = metaOf(keyB).filter((m) => m.payload?.followerSample?.force === true);
    expect(forced.map((m) => m.payload.followerSample.count)).toEqual([678]);
  });

  it('A の画面のまま B のページを離れても、B の終わりの1回に A の 12345 人を入れない', async () => {
    const keyB = await moveToBWhileDomShowsA();
    window.dispatchEvent(new Event('pagehide'));
    expect(countsOf(keyB)).not.toContain(12345);
    expect(metaOf(keyB).filter((m) => m.payload?.followerSample?.force === true)).toEqual([]);
  });

  it('同じチャンネルで番組(コメントの部屋)が変わったときは、今までどおり同じ 12345 人を次の番組の記録に入れる', async () => {
    await startOnA();
    postBatch('abema-news-20261224c');
    await vi.advanceTimersByTimeAsync(500);
    const keyNext = keyMatching(/abema-news-20261224c/);
    expect(keyNext).toContain('abema-news-20261224c');
    expect(countsOf(keyNext)).toContain(12345);
  });
});
