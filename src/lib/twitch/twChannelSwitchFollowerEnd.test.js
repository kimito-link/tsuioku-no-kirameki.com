// 同じタブで Twitch のチャンネルを移ったとき、前のチャンネルの記録の「終わりのフォロワー数」を、移った先のチャンネルで読まない。
//   入口(tw-content-entry.js)を本物のまま読み込み、ページ(location・fetch・chrome)だけを差し替えて、
//   チャンネル A(配信中)→ チャンネル B(配信していない)へページ内で移る。A の記録の終わりの1回は A のチャンネルで読むこと
//   (SHOWROOM の #1991 と同じ決まり: 前の記録の分は、その記録を始めたチャンネルで頼む)。
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { appendFollowerSample } from '../platform/followerCountSample.js';

const ORIGIN = 'https://www.twitch.tv';
/** GQL の応答の形(twGql.js の問い合わせ・parseTwStreamInfo / parseTwFollowerCount が読む形) */
const CHANNELS = {
  alpha: { id: '11111111', displayName: 'Alpha', followers: 24960, stream: { id: '40000000001', createdAt: '2026-12-24T01:00:00Z', viewersCount: 321 } },
  bravo: { id: '22222222', displayName: 'Bravo', followers: 3725, stream: null },
};

/** @param {any} body */
function gqlRespond(body) {
  const one = Array.isArray(body) ? body[0] : body;
  if (one?.operationName === 'ChannelPage_ChannelFollowerCount') {
    const c = CHANNELS[/** @type {'alpha' | 'bravo'} */ (one.variables?.login)];
    return [{ data: { user: c ? { followers: { totalCount: c.followers } } : null } }];
  }
  const q = String(one?.query || '');
  const m = /user\(login:"([a-z0-9_]+)"\)/.exec(q);
  if (m && !q.includes('users(')) {
    const c = CHANNELS[/** @type {'alpha' | 'bravo'} */ (m[1])];
    if (!c) return { data: { user: null } };
    return { data: { user: { id: c.id, login: m[1], displayName: c.displayName, profileImageURL: '', broadcastSettings: { title: `${c.displayName}の配信` }, stream: c.stream } } };
  }
  return { data: {} };
}

/** @type {any[]} */
let sent = [];
const loc = { href: `${ORIGIN}/alpha`, hostname: 'www.twitch.tv', pathname: '/alpha' };

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-24T02:00:00Z') });
  sent = [];
  const listeners = () => ({ addEventListener() {}, removeEventListener() {} });
  Object.assign(globalThis, {
    location: loc,
    window: Object.assign(listeners(), { location: loc }),
    document: Object.assign(listeners(), {
      hidden: false,
      visibilityState: 'visible',
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
      documentElement: { getAttribute: () => null },
    }),
    chrome: {
      runtime: { id: 'x', lastError: undefined, sendMessage: (/** @type {any} */ m, /** @type {any} */ cb) => { sent.push(m); if (typeof cb === 'function') cb(); }, onMessage: { addListener() {} } },
      storage: { local: { get: async () => ({}), set: async () => {} }, onChanged: { addListener() {} } },
    },
    fetch: async (/** @type {string} */ url, /** @type {any} */ init) => {
      if (String(url).startsWith('https://gql.twitch.tv/')) {
        const json = gqlRespond(JSON.parse(String(init?.body || '{}')));
        return { ok: true, status: 200, json: async () => json };
      }
      return { ok: false, status: 404, json: async () => null };
    },
    WebSocket: class { constructor() { this.readyState = 0; } send() {} close() {} addEventListener() {} },
  });
  globalThis.window.top = globalThis.window;
});
afterEach(() => {
  vi.useRealTimers();
});

describe('Twitch: ページ内でチャンネル A(配信中)→ チャンネル B(配信していない)へ移る', () => {
  it('A の記録の終わりのフォロワー数は A のチャンネル(24960 人)。B の 3725 人を A の記録に入れない', async () => {
    await import('../../../extension-youtube/src/tw-content-entry.js');
    await vi.advanceTimersByTimeAsync(3000);
    const keyA = sent.find((m) => m.type === 'YT_STREAM_META' && /alpha/.test(String(m.payload?.videoId)) && m.payload?.broadcasterHandle === 'alpha')?.payload?.videoId;
    expect(keyA).toBeTruthy();
    // 始まりの1回は A の人数
    expect(sent.some((m) => m.type === 'YT_STREAM_META' && m.payload?.videoId === keyA && m.payload?.followerSample?.count === 24960)).toBe(true);
    // 終わりの1回が「直近に読んだばかり」で間引かれない間をあける
    await vi.advanceTimersByTimeAsync(20_000);
    loc.href = `${ORIGIN}/bravo`;
    loc.pathname = '/bravo';
    await vi.advanceTimersByTimeAsync(5000);
    // A の記録は終わった
    expect(sent.some((m) => m.type === 'YT_STREAM_META' && m.payload?.videoId === keyA && m.payload?.endedAt)).toBe(true);
    const forced = sent.filter((m) => m.type === 'YT_STREAM_META' && m.payload?.videoId === keyA && m.payload?.followerSample?.force === true);
    expect(forced.length).toBeGreaterThan(0);
    for (const m of forced) expect(m.payload.followerSample.count).toBe(24960);
    // 裏方が記録に足す口(appendFollowerSample)を通しても、A の記録の人数は A の数だけ
    let samples = /** @type {any[]} */ ([]);
    for (const m of sent) {
      if (m.type === 'YT_STREAM_META' && m.payload?.videoId === keyA && m.payload.followerSample) samples = appendFollowerSample(samples, m.payload.followerSample, Date.now());
    }
    expect(samples.length).toBeGreaterThan(0);
    expect(new Set(samples.map((s) => s.count))).toEqual(new Set([24960]));
  });
});
