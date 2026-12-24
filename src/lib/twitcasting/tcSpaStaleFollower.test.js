// 同じタブでツイキャスの配信者 A → 配信者 B へページ内で移った直後、ページの上の欄(.tw-user-nav-stat)がまだ A のままのことがある。
//   そのあいだに読んだ A のサポーター数を、B の記録(開始の数・推移・終わりの force)に入れない。
//   #2035 の逆向き(B の数が A に入る)ではなく、A の数が B に入る向き。
//   入口(tc-content-entry.js)を本物のまま読み込み、ページ(location・document・fetch・chrome)だけを差し替える。
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { appendFollowerSample } from '../platform/followerCountSample.js';

const ORIGIN = 'https://twitcasting.tv';
const live = (/** @type {number} */ id) => ({ movie: { id, live: true }, hls: { host: 'twitcasting.tv', proto: 'https', source: false }, fmp4: { host: 'twitcasting.tv', proto: 'wss', source: false, mobilesource: false } });
/** @type {Record<string, any>} */
let SERVERS = {};
/** ページの上の欄の文字(配信者ごと) */
const NAV = /** @type {Record<string, string[]>} */ ({
  alpha: ['フォロワー 10', 'サポーター 1,234', 'サポート中 3'],
  bravo: ['フォロワー 4', 'サポーター 56'],
});
/** いまページに描かれている配信者(URL とは別に動く) */
let domUser = 'alpha';
/** #comment-list-app の配信者の印を出すか */
let withMarker = true;

/** @type {any[]} */
let sent = [];
/** @type {Record<string, Function[]>} */
let winListeners = {};
const loc = { href: `${ORIGIN}/alpha`, hostname: 'twitcasting.tv', pathname: '/alpha', origin: ORIGIN };
const goTo = (/** @type {string} */ user) => {
  loc.href = `${ORIGIN}/${user}`;
  loc.pathname = `/${user}`;
};
const el = (/** @type {Record<string, string>} */ attrs, text = '') => ({ textContent: text, getAttribute: (/** @type {string} */ n) => (n in attrs ? attrs[n] : null) });

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-24T02:00:00Z') });
  vi.resetModules();
  sent = [];
  winListeners = {};
  SERVERS = { alpha: live(800000001), bravo: live(800000002) };
  domUser = 'alpha';
  withMarker = true;
  goTo('alpha');
  const listeners = () => ({ addEventListener() {}, removeEventListener() {} });
  Object.assign(globalThis, {
    location: loc,
    window: {
      location: loc,
      addEventListener: (/** @type {string} */ t, /** @type {Function} */ f) => { (winListeners[t] ||= []).push(f); },
      removeEventListener() {},
    },
    document: Object.assign(listeners(), {
      hidden: false,
      visibilityState: 'visible',
      cookie: '',
      title: '',
      querySelector: (/** @type {string} */ sel) =>
        sel === '#comment-list-app' && withMarker ? el({ 'data-broadcaster-screen-name': domUser, 'data-broadcaster-name': domUser }) : null,
      querySelectorAll: (/** @type {string} */ sel) =>
        /tw-user-nav-stat li/.test(sel) ? (NAV[domUser] || []).map((t) => el({}, t)) : [],
      getElementById: () => null,
      documentElement: { getAttribute: () => null },
    }),
    chrome: {
      runtime: { id: 'x', lastError: undefined, sendMessage: (/** @type {any} */ m, /** @type {any} */ cb) => { sent.push(m); if (typeof cb === 'function') cb(); }, onMessage: { addListener() {} } },
      storage: { local: { get: async () => ({}), set: async () => {} }, onChanged: { addListener() {} } },
    },
    fetch: async (/** @type {string} */ url) => {
      const u = new URL(String(url));
      const target = u.pathname === '/streamserver.php' ? String(u.searchParams.get('target')) : '';
      if (target && SERVERS[target]) {
        const json = SERVERS[target];
        return { ok: true, status: 200, json: async () => json, text: async () => JSON.stringify(json) };
      }
      return { ok: false, status: 404, json: async () => null, text: async () => '' };
    },
    WebSocket: class { constructor() { this.readyState = 0; } send() {} close() {} addEventListener() {} },
  });
  globalThis.window.top = globalThis.window;
});
afterEach(() => {
  vi.useRealTimers();
});

const KEY_A = 'tc.alpha.800000001';
const KEY_B = 'tc.bravo.800000002';
/** @param {string} key */
const metaOf = (key) => sent.filter((m) => m.type === 'YT_STREAM_META' && m.payload?.videoId === key);
/** @param {string} key */
const countsOf = (key) => {
  let samples = /** @type {any[]} */ ([]);
  for (const m of metaOf(key)) if (m.payload.followerSample) samples = appendFollowerSample(samples, m.payload.followerSample, Date.now());
  return samples.map((s) => s.count);
};

/** A を開いて A の 1234 人を読み、URL だけ B へ移す(ページの欄はまだ A) */
async function moveToBWhileDomShowsA() {
  await import('../../../extension-youtube/src/tc-content-entry.js');
  await vi.advanceTimersByTimeAsync(3000);
  expect(countsOf(KEY_A)).toContain(1234);
  goTo('bravo');
  await vi.advanceTimersByTimeAsync(3000);
  expect(metaOf(KEY_B).length).toBeGreaterThan(0);
}

describe('ツイキャス: ページ内で A → B へ移った直後、欄がまだ A のサポーター数を出している', () => {
  it('配信者の印(#comment-list-app)が A のあいだは、A の 1234 人を B の記録に入れない。B の欄になったら B の 56 人を入れる', async () => {
    await moveToBWhileDomShowsA();
    expect(countsOf(KEY_B)).not.toContain(1234);
    domUser = 'bravo';
    await vi.advanceTimersByTimeAsync(11_000);
    expect(countsOf(KEY_B)).toEqual([56]);
    for (const f of winListeners.pagehide || []) f({ persisted: false });
    const forced = metaOf(KEY_B).filter((m) => m.payload?.followerSample?.force === true);
    expect(forced.map((m) => m.payload.followerSample.count)).toEqual([56]);
  });

  it('配信者の印が無いページでも、A で最後に読んだ数のままのあいだは B に入れない。B の数に変わったら入れる', async () => {
    withMarker = false;
    await moveToBWhileDomShowsA();
    expect(countsOf(KEY_B)).not.toContain(1234);
    domUser = 'bravo';
    await vi.advanceTimersByTimeAsync(11_000);
    expect(countsOf(KEY_B)).toEqual([56]);
  });

  it('A の欄のまま B のページを離れても、B の終わりの1回に A の 1234 人を入れない', async () => {
    await moveToBWhileDomShowsA();
    for (const f of winListeners.pagehide || []) f({ persisted: false });
    expect(countsOf(KEY_B)).not.toContain(1234);
    expect(metaOf(KEY_B).filter((m) => m.payload?.followerSample?.force === true)).toEqual([]);
  });

  it('移らずに同じ配信者が次の配信を始めたときは、今までどおり同じ 1234 人を新しい配信の記録に入れる', async () => {
    await import('../../../extension-youtube/src/tc-content-entry.js');
    await vi.advanceTimersByTimeAsync(3000);
    expect(countsOf(KEY_A)).toContain(1234);
    SERVERS.alpha = live(800000009);
    await vi.advanceTimersByTimeAsync(31_000);
    expect(countsOf('tc.alpha.800000009')).toContain(1234);
  });
});
