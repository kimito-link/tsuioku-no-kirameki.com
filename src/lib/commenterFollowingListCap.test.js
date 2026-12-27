import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  FOLLOWING_LIST_MAX_ENTRIES,
  FOLLOWING_LIST_MAX_TOTAL_IDS,
  FOLLOWING_LIST_TTL_MS,
  capFollowingListMap
} from './commenterFollowingListCap.js';
import {
  COMMENTER_FOLLOWING_LIST_TTL_MS,
  normalizeFollowingListMap,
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
    for (let i = 0; i < FOLLOWING_LIST_MAX_ENTRIES + 20; i++) map[String(100 + i)] = ok(NOW - i * 1000, 10);
    expect(capFollowingListMap(map, { nowMs: NOW })).toEqual({ kept: FOLLOWING_LIST_MAX_ENTRIES, dropped: 20 });
    expect(map['100']).toBeTruthy(); // いちばん新しい
    expect(map[String(100 + FOLLOWING_LIST_MAX_ENTRIES + 19)]).toBeUndefined(); // いちばん古い
  });

  it('中身のある行は ID の合計の上限にも収める', () => {
    /** @type {Record<string, any>} */
    const map = {};
    const fit = FOLLOWING_LIST_MAX_TOTAL_IDS / 200;
    for (let i = 0; i < fit + 5; i++) map[String(100 + i)] = ok(NOW - i * 1000, 200);
    expect(capFollowingListMap(map, { nowMs: NOW }).kept).toBe(fit);
    const total = Object.values(map).reduce((s, e) => s + e.userIds.length, 0);
    expect(total).toBeLessThanOrEqual(FOLLOWING_LIST_MAX_TOTAL_IDS);
  });

  it('読めた・非公開・失敗のどれも、24時間を過ぎたら捨てる。時刻や状態が壊れた行も捨てる', () => {
    const map = {
      1: ok(NOW - FOLLOWING_LIST_TTL_MS + 1000),
      2: ok(NOW - FOLLOWING_LIST_TTL_MS - 1),
      3: marker(NOW - HOUR),
      4: marker(NOW - FOLLOWING_LIST_TTL_MS - 1),
      5: marker(NOW - FOLLOWING_LIST_TTL_MS - 1, 'login_required'),
      6: { ...ok(NOW), fetchedAt: 'broken' },
      7: { ...marker(NOW), status: 'weird' }
    };
    expect(capFollowingListMap(map, { nowMs: NOW })).toEqual({ kept: 2, dropped: 5 });
    expect(Object.keys(map)).toEqual(['1', '3']);
  });

  it('残す長さは、読み直さない長さ・background.js の片づけと同じ', () => {
    expect(FOLLOWING_LIST_TTL_MS).toBe(COMMENTER_FOLLOWING_LIST_TTL_MS);
    const bg = readFileSync(new URL('../../extension/background.js', import.meta.url), 'utf8');
    expect(bg).toContain('const FOLLOWING_LIST_KEEP_MS = 24 * 60 * 60 * 1000;');
    expect(bg.match(/void purgeExpiredFollowingLists\(\);/g)).toHaveLength(2); // 起動時と5分おき
  });

  it('壊れた入力でも投げない', () => {
    expect(capFollowingListMap(/** @type {any} */ (null)).dropped).toBe(0);
  });
});

describe('upsertFollowingListEntry — 書くときに上限がかかる', () => {
  it('膨らんだ保存値も 1 回の書き込みで上限に収まり、入れた行は残る', () => {
    /** @type {Record<string, any>} */
    const raw = {};
    for (let i = 0; i < 2000; i++) raw[String(10000 + i)] = ok(NOW - (i + 1) * 1000);
    const map = normalizeFollowingListMap(raw);
    expect(upsertFollowingListEntry(map, '5', /** @type {any} */ (ok(NOW, 30)))).toBe(true);
    const left = Object.values(map);
    expect(left.length).toBeLessThanOrEqual(FOLLOWING_LIST_MAX_ENTRIES);
    expect(left.reduce((s, e) => s + e.userIds.length, 0)).toBeLessThanOrEqual(FOLLOWING_LIST_MAX_TOTAL_IDS);
    expect(map['5']?.userIds).toHaveLength(30);
  });

  it('nowMs を渡さなければ入れた行の取得時刻で古さを測る', () => {
    const map = normalizeFollowingListMap({ 1: ok(NOW - FOLLOWING_LIST_TTL_MS - HOUR) });
    upsertFollowingListEntry(map, '2', /** @type {any} */ (marker(NOW)));
    expect(Object.keys(map)).toEqual(['2']);
  });
});
