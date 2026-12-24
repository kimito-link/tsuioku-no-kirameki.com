// 同じタブで Kick の配信 A → 配信 B へ移ったとき、B の人数が読めないまま B が終わっても、
//   A で読んだフォロワー数を B の記録の「終わりの1回」(force)に入れない。
//   入口(kick-content-entry.js)を本物のまま読み込み、ページ(location・fetch・chrome)だけを差し替える。
//   TikTok(tt-content-entry.js)と同じ決まり: 配信の鍵が変わったら、前の配信で読んだ数は持ち越さない。
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { appendFollowerSample } from '../platform/followerCountSample.js';

const ORIGIN = 'https://kick.com';
/** /api/v2/channels/<slug> の応答の形(kickApi.parseKickChannel・followerSampleFromKickChannel が読む形) */
const channels = () => /** @type {Record<string, any>} */ ({
  alpha: {
    id: 1111111, user_id: 2222222, slug: 'alpha', followers_count: 24960,
    chatroom: { id: 3333333 },
    user: { id: 2222222, username: 'Alpha', profile_pic: '' },
    livestream: { id: 40000001, slug: 'alpha-stream', session_title: 'Alphaの配信', is_live: true, viewer_count: 321, start_time: '2026-12-24 01:00:00' },
  },
  // B の応答には人数が無い(読めない)。ページにも人数の欄が無い
  bravo: {
    id: 4444444, user_id: 5555555, slug: 'bravo',
    chatroom: { id: 6666666 },
    user: { id: 5555555, username: 'Bravo', profile_pic: '' },
    livestream: { id: 40000002, slug: 'bravo-stream', session_title: 'Bravoの配信', is_live: true, viewer_count: 45, start_time: '2026-12-24 01:30:00' },
  },
});
let CHANNELS = channels();

/** @type {any[]} */
let sent = [];
const loc = { href: `${ORIGIN}/alpha`, hostname: 'kick.com', pathname: '/alpha', origin: ORIGIN };

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-24T02:00:00Z') });
  sent = [];
  CHANNELS = channels();
  loc.href = `${ORIGIN}/alpha`;
  loc.pathname = '/alpha';
  vi.resetModules();
  const listeners = () => ({ addEventListener() {}, removeEventListener() {} });
  Object.assign(globalThis, {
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
      runtime: { id: 'x', lastError: undefined, sendMessage: (/** @type {any} */ m, /** @type {any} */ cb) => { sent.push(m); if (typeof cb === 'function') cb(); }, onMessage: { addListener() {} } },
      storage: { local: { get: async () => ({}), set: async () => {} }, onChanged: { addListener() {} } },
    },
    fetch: async (/** @type {string} */ url) => {
      const m = /^https:\/\/kick\.com\/api\/v2\/channels\/([a-z0-9_-]+)$/.exec(String(url));
      if (m && CHANNELS[m[1]]) {
        const json = CHANNELS[m[1]];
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

describe('Kick: ページ内で配信 A → 配信 B へ移り、B の人数が読めないまま B が終わる', () => {
  it('B の記録に A の 24960 人を入れない', async () => {
    await import('../../../extension-youtube/src/kick-content-entry.js');
    await vi.advanceTimersByTimeAsync(3000);
    const keyA = sent.find((m) => m.type === 'YT_STREAM_META' && m.payload?.broadcasterHandle === 'alpha')?.payload?.videoId;
    expect(keyA).toBeTruthy();
    expect(metaOf(keyA).some((m) => m.payload?.followerSample?.count === 24960)).toBe(true);
    loc.href = `${ORIGIN}/bravo`;
    loc.pathname = '/bravo';
    await vi.advanceTimersByTimeAsync(3000);
    const keyB = sent.find((m) => m.type === 'YT_STREAM_META' && m.payload?.broadcasterHandle === 'bravo')?.payload?.videoId;
    expect(keyB).toBeTruthy();
    expect(keyB).not.toBe(keyA);
    // B の配信が終わる
    CHANNELS.bravo = { ...CHANNELS.bravo, livestream: null };
    await vi.advanceTimersByTimeAsync(12_000);
    expect(metaOf(keyB).some((m) => m.payload?.endedAt)).toBe(true);
    let samples = /** @type {any[]} */ ([]);
    for (const m of metaOf(keyB)) if (m.payload.followerSample) samples = appendFollowerSample(samples, m.payload.followerSample, Date.now());
    expect(samples.map((s) => s.count)).not.toContain(24960);
    expect(metaOf(keyB).filter((m) => m.payload?.followerSample?.force === true)).toEqual([]);
  });

  it('移らずに A が終わったときは、A の記録の終わりの1回は今までどおり A の 24960 人', async () => {
    await import('../../../extension-youtube/src/kick-content-entry.js');
    await vi.advanceTimersByTimeAsync(3000);
    const keyA = sent.find((m) => m.type === 'YT_STREAM_META' && m.payload?.broadcasterHandle === 'alpha')?.payload?.videoId;
    expect(keyA).toBeTruthy();
    CHANNELS.alpha = { ...CHANNELS.alpha, livestream: null };
    await vi.advanceTimersByTimeAsync(12_000);
    const ended = metaOf(keyA).filter((m) => m.payload?.endedAt);
    expect(ended.length).toBe(1);
    expect(ended[0].payload.followerSample).toMatchObject({ count: 24960, force: true });
  });
});
