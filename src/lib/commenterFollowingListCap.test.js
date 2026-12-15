import { describe, expect, it } from 'vitest';
import {
  FOLLOWING_LIST_FORBIDDEN_MAX_ENTRIES,
  FOLLOWING_LIST_FORBIDDEN_TTL_MS,
  FOLLOWING_LIST_FULL_MAX_ENTRIES,
  FOLLOWING_LIST_FULL_MAX_TOTAL_IDS,
  FOLLOWING_LIST_FULL_TTL_MS,
  FOLLOWING_LIST_RETRY_TTL_MS,
  capFollowingListMap
} from './commenterFollowingListCap.js';
import {
  COMMENTER_FOLLOWING_LIST_TTL_MS,
  normalizeFollowingListMap,
  pickFollowingListUidsToFetch,
  upsertFollowingListEntry
} from './commenterFollowingListCache.js';

const NOW = 1_800_000_000_000;
const HOUR = 60 * 60 * 1000;

/** @param {number} n @param {number} seed */
const ids = (n, seed = 1) => Array.from({ length: n }, (_, i) => String(seed * 1000 + i + 1));
/** @param {number} at @param {number} [n] */
const ok = (at, n = 200) => ({ userIds: ids(n), fetchedAt: at, status: 'ok', truncated: n >= 200, pageCount: 1 });
/** @param {number} at @param {string} [status] */
const marker = (at, status = 'forbidden') => ({ userIds: [], fetchedAt: at, status, truncated: false, pageCount: 0 });

describe('capFollowingListMap — フォロー先リストの横断キャッシュの上限', () => {
  it('中身のある行は新しい順に名数の上限まで(古い方から捨てる)', () => {
    /** @type {Record<string, any>} */
    const map = {};
    for (let i = 0; i < FOLLOWING_LIST_FULL_MAX_ENTRIES + 20; i++) map[String(100 + i)] = ok(NOW - i * 1000, 10);
    const r = capFollowingListMap(map, { nowMs: NOW });
    expect(r.keptFull).toBe(FOLLOWING_LIST_FULL_MAX_ENTRIES);
    expect(r.dropped).toBe(20);
    expect(Object.keys(map)).toHaveLength(FOLLOWING_LIST_FULL_MAX_ENTRIES);
    expect(map['100']).toBeTruthy(); // いちばん新しい
    expect(map[String(100 + FOLLOWING_LIST_FULL_MAX_ENTRIES + 19)]).toBeUndefined(); // いちばん古い
  });

  it('中身のある行は ID の合計の上限にも収める', () => {
    /** @type {Record<string, any>} */
    const map = {};
    const fit = FOLLOWING_LIST_FULL_MAX_TOTAL_IDS / 200;
    for (let i = 0; i < fit + 5; i++) map[String(100 + i)] = ok(NOW - i * 1000, 200);
    const r = capFollowingListMap(map, { nowMs: NOW });
    expect(r.keptFull).toBe(fit);
    const total = Object.values(map).reduce((s, e) => s + e.userIds.length, 0);
    expect(total).toBeLessThanOrEqual(FOLLOWING_LIST_FULL_MAX_TOTAL_IDS);
  });

  it('forbidden の印は中身の行とは別枠で残る(中身の行が上限いっぱいでも押し出されない)', () => {
    /** @type {Record<string, any>} */
    const map = {};
    for (let i = 0; i < FOLLOWING_LIST_FULL_MAX_ENTRIES + 50; i++) map[String(100000 + i)] = ok(NOW - i, 5);
    map['42'] = marker(NOW - 90 * 24 * HOUR); // 中身のどの行よりずっと古い印
    const r = capFollowingListMap(map, { nowMs: NOW });
    expect(map['42']).toEqual(marker(NOW - 90 * 24 * HOUR)); // 形も変えない(読む側が userIds を数える)
    expect(r.keptForbidden).toBe(1);
    expect(r.keptFull).toBe(FOLLOWING_LIST_FULL_MAX_ENTRIES);
  });

  it('forbidden の印にも別の上限と長い TTL がある', () => {
    /** @type {Record<string, any>} */
    const map = {};
    for (let i = 0; i < FOLLOWING_LIST_FORBIDDEN_MAX_ENTRIES + 7; i++) map[String(500 + i)] = marker(NOW - i * 1000);
    map['9'] = marker(NOW - FOLLOWING_LIST_FORBIDDEN_TTL_MS - 1);
    const r = capFollowingListMap(map, { nowMs: NOW });
    expect(r.keptForbidden).toBe(FOLLOWING_LIST_FORBIDDEN_MAX_ENTRIES);
    expect(map['9']).toBeUndefined();
    expect(map['500']).toBeTruthy();
    expect(map[String(500 + FOLLOWING_LIST_FORBIDDEN_MAX_ENTRIES + 6)]).toBeUndefined();
  });

  it('TTL: 中身の行は 30 日、error / login_required は取り直しの鮮度(12h)を過ぎたら捨てる。時刻が壊れた行も捨てる', () => {
    const map = {
      1: ok(NOW - FOLLOWING_LIST_FULL_TTL_MS + 1000),
      2: ok(NOW - FOLLOWING_LIST_FULL_TTL_MS - 1),
      3: marker(NOW - FOLLOWING_LIST_RETRY_TTL_MS + 1000, 'error'),
      4: marker(NOW - FOLLOWING_LIST_RETRY_TTL_MS - 1, 'login_required'),
      5: { ...ok(NOW), fetchedAt: 'broken' },
      6: { ...marker(NOW), status: 'weird' }
    };
    const r = capFollowingListMap(map, { nowMs: NOW });
    expect(Object.keys(map).sort()).toEqual(['1', '3']);
    expect(r).toEqual({ keptFull: 1, keptForbidden: 0, keptRetry: 1, dropped: 4 });
  });

  it('error / login_required を残す長さの既定は取り直しの鮮度と同じ', () => {
    expect(FOLLOWING_LIST_RETRY_TTL_MS).toBe(COMMENTER_FOLLOWING_LIST_TTL_MS);
  });

  it('上限内なら何も捨てない・壊れた入力でも投げない', () => {
    const map = { 1: ok(NOW - HOUR), 2: marker(NOW - HOUR) };
    expect(capFollowingListMap(map, { nowMs: NOW }).dropped).toBe(0);
    expect(Object.keys(map)).toEqual(['1', '2']);
    expect(capFollowingListMap(/** @type {any} */ (null)).dropped).toBe(0);
  });
});

describe('upsertFollowingListEntry — 書くときに上限がかかる', () => {
  it('膨らんだ保存値も 1 回の書き込みで上限に収まり、入れた行と forbidden の印は残る', () => {
    /** @type {Record<string, any>} */
    const raw = {};
    for (let i = 0; i < 2000; i++) raw[String(10000 + i)] = ok(NOW - (i + 1) * HOUR);
    raw['77'] = marker(NOW - 100 * 24 * HOUR);
    const map = normalizeFollowingListMap(raw);
    expect(upsertFollowingListEntry(map, '5', /** @type {any} */ (ok(NOW, 30)))).toBe(true);
    const full = Object.values(map).filter((e) => e.status === 'ok');
    expect(full.length).toBeLessThanOrEqual(FOLLOWING_LIST_FULL_MAX_ENTRIES);
    expect(full.reduce((s, e) => s + e.userIds.length, 0)).toBeLessThanOrEqual(FOLLOWING_LIST_FULL_MAX_TOTAL_IDS);
    expect(map['5']?.userIds).toHaveLength(30);
    // forbidden の印が残るので、その人には聞き直さない
    expect(pickFollowingListUidsToFetch([{ userId: '77' }, { userId: '78' }], map, { nowMs: NOW, limit: 5 })).toEqual(['78']);
  });

  it('nowMs を渡さなければ入れた行の取得時刻で古さを測る', () => {
    const map = normalizeFollowingListMap({ 1: ok(NOW - FOLLOWING_LIST_FULL_TTL_MS - HOUR) });
    upsertFollowingListEntry(map, '2', /** @type {any} */ (marker(NOW)));
    expect(Object.keys(map)).toEqual(['2']);
  });
});
