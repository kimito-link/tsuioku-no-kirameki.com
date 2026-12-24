// 同じタブでミクチャの配信 A → 配信 B へ移ったとき、B のファン数が応答に無いまま B が終わっても
//   (または B のページを離れても)、A で読んだファン数を B の記録の force の1回に入れない。
//   入口(mx-content-entry.js)を本物のまま読み込み、ページ(location・fetch・chrome)だけを差し替える。
//   TikTok(tt-content-entry.js)と同じ決まり: 配信の鍵が変わったら、前の配信で読んだ数は持ち越さない。
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { appendFollowerSample } from '../platform/followerCountSample.js';

const ORIGIN = 'https://mixch.tv';
/** /api-web/users/<番号>/live の応答の形(mxParse.parseMxLive・followerSampleFromMixch が読む形) */
const lives = () => /** @type {Record<string, any>} */ ({
  11111111: {
    liveInfo: { id: 11111111, chat: 'wss://chat.mixch.tv/torte/room/11111111', live_session_id: 90000001, title: 'Aのざつだん', viewer: 120, created: 1766538000 },
    broadcasterInfo: { id: 11111111, name: 'はいしんしゃA', profile_image_url: 'https://d2jtsb989t238a.cloudfront.net/a.jpg', live_status: 1, fan: 5678 },
  },
  // B の応答にはファン数が無い(読めない)
  22222222: {
    liveInfo: { id: 22222222, chat: 'wss://chat.mixch.tv/torte/room/22222222', live_session_id: 90000002, title: 'Bのざつだん', viewer: 15, created: 1766539800 },
    broadcasterInfo: { id: 22222222, name: 'はいしんしゃB', profile_image_url: 'https://d2jtsb989t238a.cloudfront.net/b.jpg', live_status: 1 },
  },
});
let LIVES = lives();
const KEY_A = 'mx.11111111.90000001';
const KEY_B = 'mx.22222222.90000002';

/** @type {any[]} */
let sent = [];
/** @type {Record<string, Function[]>} */
let winListeners = {};
const loc = { href: `${ORIGIN}/u/11111111/live`, hostname: 'mixch.tv', pathname: '/u/11111111/live', origin: ORIGIN };

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-24T02:00:00Z') });
  vi.resetModules();
  sent = [];
  winListeners = {};
  LIVES = lives();
  loc.href = `${ORIGIN}/u/11111111/live`;
  loc.pathname = '/u/11111111/live';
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
      querySelectorAll: () => [],
      getElementById: () => null,
      documentElement: { getAttribute: () => null },
    }),
    chrome: {
      runtime: { id: 'x', lastError: undefined, sendMessage: (/** @type {any} */ m, /** @type {any} */ cb) => { sent.push(m); if (typeof cb === 'function') cb(); }, onMessage: { addListener() {} } },
      storage: { local: { get: async () => ({}), set: async () => {} }, onChanged: { addListener() {} } },
    },
    fetch: async (/** @type {string} */ url) => {
      const m = /^https:\/\/mixch\.tv\/api-web\/users\/(\d+)\/live$/.exec(String(url));
      if (m && LIVES[m[1]]) {
        const json = LIVES[m[1]];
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
  await import('../../../extension-youtube/src/mx-content-entry.js');
  await vi.advanceTimersByTimeAsync(3000);
  expect(metaOf(KEY_A).some((m) => m.payload?.followerSample?.count === 5678)).toBe(true);
  loc.href = `${ORIGIN}/u/22222222/live`;
  loc.pathname = '/u/22222222/live';
  await vi.advanceTimersByTimeAsync(3000);
  expect(metaOf(KEY_B).length).toBeGreaterThan(0);
}

describe('ミクチャ: ページ内で配信 A → 配信 B へ移り、B のファン数が読めない', () => {
  it('B が終わっても、B の記録に A の 5678 人を入れない', async () => {
    await startOnAThenMoveToB();
    LIVES['22222222'] = { ...LIVES['22222222'], liveInfo: null };
    await vi.advanceTimersByTimeAsync(40_000);
    expect(metaOf(KEY_B).some((m) => m.payload?.endedAt)).toBe(true);
    expect(countsOf(KEY_B)).not.toContain(5678);
    expect(metaOf(KEY_B).filter((m) => m.payload?.followerSample?.force === true)).toEqual([]);
  });

  it('B のページを離れても、B の記録に A の 5678 人を入れない', async () => {
    await startOnAThenMoveToB();
    for (const f of winListeners.pagehide || []) f({ persisted: false });
    expect(countsOf(KEY_B)).not.toContain(5678);
  });

  it('移らずに A が終わったときは、今までどおり A の記録の終わりの1回に A の 5678 人を force で入れる', async () => {
    await import('../../../extension-youtube/src/mx-content-entry.js');
    await vi.advanceTimersByTimeAsync(3000);
    LIVES['11111111'] = { ...LIVES['11111111'], liveInfo: null };
    await vi.advanceTimersByTimeAsync(40_000);
    const ended = metaOf(KEY_A).filter((m) => m.payload?.endedAt);
    expect(ended.length).toBe(1);
    expect(ended[0].payload.followerSample).toMatchObject({ count: 5678, force: true });
  });
});
