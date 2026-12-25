// 同じタブで Kick の配信を何度も移ったとき、前の配信の「順位表の読み直し」の見張り(1分おき)を止めずに残さない。
//   入口(kick-content-entry.js)を本物のまま読み込み、ページ(location・fetch・chrome)だけを差し替える。
//   配信ごとの読み取りの片付けで、Twitch(socketWatchSched)・SHOWROOM・ミクチャ(boardSched)と同じく見張りも止める。
//   以前は止めずに放っていたので、移るたびに 1 本ずつ増え、最長 1 分残った(100 回移ると数十本)。
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const ORIGIN = 'https://kick.com';
/** /api/v2/channels/<slug> の応答の形(kickApi.parseKickChannel が読む形) */
const CHANNELS = /** @type {Record<string, any>} */ ({
  alpha: {
    id: 1111111, user_id: 2222222, slug: 'alpha', followers_count: 100,
    chatroom: { id: 3333333 },
    user: { id: 2222222, username: 'Alpha', profile_pic: '' },
    livestream: { id: 40000001, slug: 'alpha-stream', session_title: 'Alphaの配信', is_live: true, viewer_count: 321, start_time: '2026-12-24 01:00:00' },
  },
  bravo: {
    id: 4444444, user_id: 5555555, slug: 'bravo', followers_count: 200,
    chatroom: { id: 6666666 },
    user: { id: 5555555, username: 'Bravo', profile_pic: '' },
    livestream: { id: 40000002, slug: 'bravo-stream', session_title: 'Bravoの配信', is_live: true, viewer_count: 45, start_time: '2026-12-24 01:30:00' },
  },
});

/** @type {string[]} */
let fetched = [];
/** いま動いている setInterval の数 */
/** @type {Set<unknown>} */
let liveIntervals = new Set();
const loc = { href: `${ORIGIN}/alpha`, hostname: 'kick.com', pathname: '/alpha', origin: ORIGIN };

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-24T02:00:00Z') });
  vi.resetModules();
  fetched = [];
  liveIntervals = new Set();
  loc.href = `${ORIGIN}/alpha`;
  loc.pathname = '/alpha';
  const fakeSetInterval = globalThis.setInterval;
  const fakeClearInterval = globalThis.clearInterval;
  const listeners = () => ({ addEventListener() {}, removeEventListener() {} });
  Object.assign(globalThis, {
    setInterval: (/** @type {any[]} */ ...args) => {
      const id = fakeSetInterval(.../** @type {[any, any]} */ (args));
      liveIntervals.add(id);
      return id;
    },
    clearInterval: (/** @type {any} */ id) => {
      liveIntervals.delete(id);
      return fakeClearInterval(id);
    },
    location: loc,
    window: Object.assign(listeners(), { location: loc }),
    document: Object.assign(listeners(), {
      hidden: false,
      visibilityState: 'visible',
      cookie: '',
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
      documentElement: { getAttribute: () => null },
    }),
    chrome: {
      runtime: { id: 'x', lastError: undefined, sendMessage: (/** @type {any} */ _m, /** @type {any} */ cb) => { if (typeof cb === 'function') cb(); }, onMessage: { addListener() {} } },
      storage: { local: { get: async () => ({}), set: async () => {} }, onChanged: { addListener() {} } },
    },
    fetch: async (/** @type {string} */ url) => {
      fetched.push(String(url));
      const m = /^https:\/\/kick\.com\/api\/v2\/channels\/([a-z0-9_-]+)(\/leaderboards)?$/.exec(String(url));
      if (m && CHANNELS[m[1]]) {
        // 順位表(ギフトサブ・今週)は 1 行ある。読めたので、次は 5 分後に読み直す
        const json = m[2] ? { gifts_week: [{ user_id: 7777777, username: 'fan', quantity: 3 }] } : CHANNELS[m[1]];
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

/** @param {string} slug */
async function moveTo(slug) {
  loc.href = `${ORIGIN}/${slug}`;
  loc.pathname = `/${slug}`;
  await vi.advanceTimersByTimeAsync(1500);
}

/** ギフトサブの順位表を読みに行った回数 @param {string} slug */
const subBoardReads = (slug) => fetched.filter((u) => u === `${ORIGIN}/api/v2/channels/${slug}/leaderboards`).length;

describe('Kick: ページ内で配信を何度も移る', () => {
  it('100 回移っても、動いている setInterval の数は 2 回目に移ったときと同じ(前の配信の見張りが残らない)', async () => {
    await import('../../../extension-youtube/src/kick-content-entry.js');
    await vi.advanceTimersByTimeAsync(3000);
    await moveTo('bravo');
    await moveTo('alpha');
    const base = liveIntervals.size;
    for (let i = 0; i < 100; i += 1) await moveTo(i % 2 ? 'alpha' : 'bravo');
    expect(liveIntervals.size).toBe(base);
  });

  it('移らずに見ている配信は、今までどおり 5 分たつと順位表を読み直す', async () => {
    await import('../../../extension-youtube/src/kick-content-entry.js');
    await vi.advanceTimersByTimeAsync(3000);
    expect(subBoardReads('alpha')).toBe(1);
    await vi.advanceTimersByTimeAsync(4 * 60_000);
    expect(subBoardReads('alpha')).toBe(1);
    await vi.advanceTimersByTimeAsync(2 * 60_000);
    expect(subBoardReads('alpha')).toBe(2);
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(subBoardReads('alpha')).toBe(3);
  });

  it('移ったあとは、前の配信の順位表は読み直さない(移った先の分だけ)', async () => {
    await import('../../../extension-youtube/src/kick-content-entry.js');
    await vi.advanceTimersByTimeAsync(3000);
    await moveTo('bravo');
    const alphaBefore = subBoardReads('alpha');
    await vi.advanceTimersByTimeAsync(11 * 60_000);
    expect(subBoardReads('alpha')).toBe(alphaBefore);
    expect(subBoardReads('bravo')).toBeGreaterThanOrEqual(3);
  });
});
