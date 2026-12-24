// 同じタブでツイキャスの配信 A → 配信 B へ移ったとき、B のサポーター数がページに出ていないまま B が終わっても
//   (または B のページを離れても)、A で読んだサポーター数を B の記録の force の1回に入れない。
//   入口(tc-content-entry.js)を本物のまま読み込み、ページ(location・document・fetch・chrome)だけを差し替える。
//   TikTok(tt-content-entry.js)と同じ決まり: 配信の鍵が変わったら、前の配信で読んだ数は持ち越さない。
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { appendFollowerSample } from '../platform/followerCountSample.js';

const ORIGIN = 'https://twitcasting.tv';
/** streamserver.php の応答の形(tcParse.parseTcStreamServer が読む形) */
const servers = () => /** @type {Record<string, any>} */ ({
  alpha: { movie: { id: 800000001, live: true }, hls: { host: 'twitcasting.tv', proto: 'https', source: false }, fmp4: { host: 'twitcasting.tv', proto: 'wss', source: false, mobilesource: false } },
  bravo: { movie: { id: 800000002, live: true }, hls: { host: 'twitcasting.tv', proto: 'https', source: false }, fmp4: { host: 'twitcasting.tv', proto: 'wss', source: false, mobilesource: false } },
});
let SERVERS = servers();
/** 配信者ページの上の欄(.tw-user-nav-stat)。A はサポーター数が出ている。B は出ていない */
const NAV = /** @type {Record<string, string[]>} */ ({ alpha: ['フォロワー 10', 'サポーター 1,234', 'サポート中 3'], bravo: ['フォロワー 4'] });

/** @type {any[]} */
let sent = [];
/** @type {Record<string, Function[]>} */
let winListeners = {};
const loc = { href: `${ORIGIN}/alpha`, hostname: 'twitcasting.tv', pathname: '/alpha', origin: ORIGIN };
const userNow = () => loc.pathname.slice(1);

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-24T02:00:00Z') });
  vi.resetModules();
  sent = [];
  winListeners = {};
  SERVERS = servers();
  loc.href = `${ORIGIN}/alpha`;
  loc.pathname = '/alpha';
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
      querySelector: () => null,
      querySelectorAll: (/** @type {string} */ sel) =>
        /tw-user-nav-stat li/.test(sel) ? (NAV[userNow()] || []).map((t) => ({ textContent: t, getAttribute: () => null })) : [],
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

/** @param {string} key */
const metaOf = (key) => sent.filter((m) => m.type === 'YT_STREAM_META' && m.payload?.videoId === key);
/** @param {string} key */
const countsOf = (key) => {
  let samples = /** @type {any[]} */ ([]);
  for (const m of metaOf(key)) if (m.payload.followerSample) samples = appendFollowerSample(samples, m.payload.followerSample, Date.now());
  return samples.map((s) => s.count);
};

async function startOnAThenMoveToB() {
  await import('../../../extension-youtube/src/tc-content-entry.js');
  await vi.advanceTimersByTimeAsync(3000);
  expect(metaOf('tc.alpha.800000001').some((m) => m.payload?.followerSample?.count === 1234)).toBe(true);
  loc.href = `${ORIGIN}/bravo`;
  loc.pathname = '/bravo';
  await vi.advanceTimersByTimeAsync(3000);
  expect(metaOf('tc.bravo.800000002').length).toBeGreaterThan(0);
}

describe('ツイキャス: ページ内で配信 A → 配信 B へ移り、B のサポーター数が読めない', () => {
  it('B が終わっても、B の記録に A の 1234 人を入れない', async () => {
    await startOnAThenMoveToB();
    SERVERS.bravo = { ...SERVERS.bravo, movie: { id: 800000002, live: false } };
    await vi.advanceTimersByTimeAsync(40_000);
    expect(metaOf('tc.bravo.800000002').some((m) => m.payload?.endedAt)).toBe(true);
    expect(countsOf('tc.bravo.800000002')).not.toContain(1234);
    expect(metaOf('tc.bravo.800000002').filter((m) => m.payload?.followerSample?.force === true)).toEqual([]);
  });

  it('B のページを離れても、B の記録に A の 1234 人を入れない', async () => {
    await startOnAThenMoveToB();
    for (const f of winListeners.pagehide || []) f({ persisted: false });
    expect(countsOf('tc.bravo.800000002')).not.toContain(1234);
  });

  it('移らずに A のページを離れたときは、今までどおり A の記録に A の 1234 人を force で入れる', async () => {
    await import('../../../extension-youtube/src/tc-content-entry.js');
    await vi.advanceTimersByTimeAsync(3000);
    for (const f of winListeners.pagehide || []) f({ persisted: false });
    expect(metaOf('tc.alpha.800000001').some((m) => m.payload?.followerSample?.count === 1234 && m.payload.followerSample.force === true)).toBe(true);
  });
});
