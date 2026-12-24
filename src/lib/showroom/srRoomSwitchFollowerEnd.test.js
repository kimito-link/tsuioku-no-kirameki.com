// 同じタブで SHOWROOM の部屋を移ったとき、前の部屋の記録の「終わりのフォロワー数」を、移った先の部屋で読まない。
//   入口(sr-content-entry.js)を本物のまま読み込み、ページ(location・fetch・chrome)だけを差し替えて、
//   部屋 A(配信中)→ 部屋 B(配信中)へページ内で移る。終わりの読みは A の部屋の番号で頼むこと。
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { srRoomKeyOfStreamKey } from './srParse.js';
import { normalizeFollowerEndArm, followerEndReadForEvent, fetchFollowerEndSample } from '../platform/followerEndRead.js';

const ORIGIN = 'https://www.showroom-live.com';
/** 2026-11-08 の PC 実測の形(/api/room/status・/api/live/live_info・/api/live/polling) */
const ROOMS = {
  roomA: { room_id: 61576, live_id: 21000001, name: 'へやA', host: 'online.showroom-live.com', key: '61576:aaaa', started: 1766530000 },
  roomB: { room_id: 77777, live_id: 21000002, name: 'へやB', host: 'online.showroom-live.com', key: '77777:bbbb', started: 1766540000 },
};

/** @param {string} url */
function respond(url) {
  const u = new URL(url);
  const byKey = Object.entries(ROOMS).find(([k]) => u.searchParams.get('room_url_key') === k);
  const byId = Object.entries(ROOMS).find(([, r]) => u.searchParams.get('room_id') === String(r.room_id));
  if (u.pathname === '/api/room/status' && byKey) {
    const [k, r] = byKey;
    return { room_id: r.room_id, room_url_key: k, live_id: r.live_id, is_live: true, started_at: r.started, room_name: r.name, broadcast_host: r.host, broadcast_key: r.key };
  }
  if (u.pathname === '/api/live/live_info' && byId) {
    const [, r] = byId;
    return { bcsvr_host: r.host, bcsvr_key: r.key, live_id: r.live_id, telop: `${r.name}の配信` };
  }
  if (u.pathname === '/api/live/polling' && byId) return { online_user_num: 120 };
  if (u.pathname === '/api/room/profile' && byId) return { follower_num: byId[1].room_id === 61576 ? 24960 : 3725 };
  return null;
}

/** @type {any[]} */
let sent = [];
const loc = { href: `${ORIGIN}/r/roomA`, hostname: 'www.showroom-live.com' };

beforeEach(() => {
  vi.useFakeTimers();
  sent = [];
  const listeners = () => ({ addEventListener() {}, removeEventListener() {} });
  Object.assign(globalThis, {
    location: loc,
    window: Object.assign(listeners(), { location: loc }),
    document: Object.assign(listeners(), { hidden: false, visibilityState: 'visible', querySelector: () => null, querySelectorAll: () => [], getElementById: () => null, documentElement: {} }),
    chrome: {
      runtime: { id: 'x', lastError: undefined, sendMessage: (/** @type {any} */ m, /** @type {any} */ cb) => { sent.push(m); if (typeof cb === 'function') cb(); }, onMessage: { addListener() {} } },
      storage: { local: { get: async () => ({}), set: async () => {} }, onChanged: { addListener() {} } },
    },
    fetch: async (/** @type {string} */ url) => {
      const json = respond(String(url));
      return { ok: !!json, status: json ? 200 : 404, json: async () => json };
    },
    WebSocket: class { constructor() { this.readyState = 0; } send() {} close() {} addEventListener() {} },
  });
  globalThis.window.top = globalThis.window;
});
afterEach(() => {
  vi.useRealTimers();
});

describe('SHOWROOM: ページ内で部屋 A → 部屋 B へ移る', () => {
  it('A の記録の終わりのフォロワー数は、A の部屋(61576)で読ませる。B の部屋の番号で頼まない', async () => {
    await import('../../../extension-youtube/src/sr-content-entry.js');
    await vi.advanceTimersByTimeAsync(3000);
    const keyA = 'sr.roomA.21000001';
    expect(sent.some((m) => m.type === 'YT_STREAM_META' && m.payload?.videoId === keyA)).toBe(true);
    loc.href = `${ORIGIN}/r/roomB`;
    await vi.advanceTimersByTimeAsync(5000);
    const keyB = 'sr.roomB.21000002';
    expect(sent.some((m) => m.type === 'YT_STREAM_META' && m.payload?.videoId === keyB)).toBe(true);
    const forA = sent.filter((m) => /^YT_FOLLOWER_END_/.test(m.type) && m.videoKey === keyA);
    expect(forA.some((m) => m.type === 'YT_FOLLOWER_END_NOW')).toBe(true);
    for (const m of forA) {
      expect(srRoomKeyOfStreamKey(m.videoKey)).toBe(m.roomKey);
      expect(m.roomId).toBe('61576');
    }
    // 裏方が同じ知らせで読む人数(background-entry.js と同じ口)= A の部屋の 24960 人。B の 3725 人を A の記録に入れない
    const now = forA.find((m) => m.type === 'YT_FOLLOWER_END_NOW');
    const arm = normalizeFollowerEndArm(now, 7);
    expect(arm).not.toBeNull();
    const picked = followerEndReadForEvent([/** @type {any} */ (arm)], new Set(), { type: 'stream-end', tabId: 7, videoKey: keyA });
    const sample = await fetchFollowerEndSample(/** @type {any} */ (picked), { fetch: /** @type {any} */ (globalThis.fetch), now: () => 1 });
    expect(sample?.count).toBe(24960);
    // ページが自分で読む人数も、A の記録には A の部屋の数だけ
    const countsForA = sent.filter((m) => m.type === 'YT_STREAM_META' && m.payload?.videoId === keyA && m.payload.followerSample).map((m) => m.payload.followerSample.count);
    expect(countsForA.length).toBeGreaterThan(0);
    expect(new Set(countsForA)).toEqual(new Set([24960]));
  });
});
