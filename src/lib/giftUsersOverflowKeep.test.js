import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeGiftUsers, MAX_GIFT_USERS_PER_LIVE } from './giftRecord.js';
import { createGiftStorageRmw } from './giftStorageRmw.js';
import { giftUsersStorageKey } from './storageKeys.js';
import { giftThrowerSourcesFromBag, giftThrowerStorageKeys } from './giftThrowerSources.js';
import { resolveMarketingSupportParticipationCounts } from './marketingSupportParticipationCounts.js';
import { STORAGE_OP_TIMED_OUT } from './storageOpTimeout.js';
import {
  appendGiftUsersArchive,
  giftUsersArchiveKey,
  giftUsersArchiveKeyForUsersKey,
  giftUsersKeysWithArchive,
  readFullStoredGiftUsers,
  readFullStoredGiftUsersFromBag
} from './giftUsersArchive.js';

/**
 * 送り主一覧(nls_gift_users_<lv>)は 1 配信 2,000 人まで。以前は 2,001 人目から古い人を黙って捨てていた。
 * 大きな配信で、HTML レポート・マーケ分析・ポップアップの「アイテムを投げた人 N 人」、
 * 過去の配信と比べる表の「ギフト人数」から最初の方の人が消えていた。
 * 匿名の人(ID 無し・名前ごとに1人)は個別ギフトからは数えないので、送り主一覧から消えると戻らない。
 */
const LV = 'lv901';
const KEY = giftUsersStorageKey(LV);

/** chrome.storage.local 相当(get は1鍵または鍵の配列、set は複数鍵を一度に)。 */
function makeStore(initial = {}) {
  /** @type {Record<string, unknown>} */
  const data = { ...initial };
  return {
    data,
    /** @param {string|string[]} keys */
    get: async (keys) => {
      await Promise.resolve();
      const list = Array.isArray(keys) ? keys : [keys];
      return Object.fromEntries(list.map((k) => [k, data[k]]));
    },
    /** @param {Record<string, unknown>} items */
    set: async (items) => {
      await Promise.resolve();
      Object.assign(data, structuredClone(items));
    }
  };
}

/** 偶数は番号IDの人、奇数は匿名(ID 無し・名前だけ)の人。 @param {number} n */
const giver = (n) => (n % 2 === 0 ? { userId: String(10_000_000 + n), nickname: `N${n}` } : { userId: '', nickname: `名無し${n}` });

/** 2,100 人が 1 人ずつ投げたのを、配信中と同じ書き込み(giftStorageRmw + mergeGiftUsers)で保存する。 */
async function save2100Givers() {
  const store = makeStore();
  const rmw = createGiftStorageRmw({ get: store.get, set: store.set, timeoutMs: 5000 });
  const writes = [];
  for (let i = 1; i <= 2100; i++) writes.push(rmw(KEY, (ex) => mergeGiftUsers(ex, [giver(i)])));
  await Promise.all(writes);
  return store;
}

describe('★送り主一覧は 2,000 人を超えても黙って捨てない', () => {
  it('2,100 人が投げた配信: レポート・書き出し・ポップアップの「アイテムを投げた人」は 2,100 人', async () => {
    const store = await save2100Givers();
    // 会場・コメビュ・ポップアップへ毎ギフト届く新しい側は 2,000 人以内のまま(重くしない)
    expect(/** @type {any[]} */ (store.data[KEY]).length).toBeLessThanOrEqual(MAX_GIFT_USERS_PER_LIVE);
    const bag = await store.get(giftThrowerStorageKeys(LV));
    const src = giftThrowerSourcesFromBag(bag, LV);
    const ids = new Set(src.giftUsers.map((u) => u.userId));
    expect(ids.size).toBe(2100);
    expect(ids.has(String(10_000_000 + 2))).toBe(true); // 最初の方の人も残る
    expect(ids.has('__anon_名無し1')).toBe(true);
    const counts = resolveMarketingSupportParticipationCounts({ ...src, comments: [] });
    expect(counts.uniqueGiftThrowers).toBe(2100);
    expect(counts.anonymousGiftThrowers).toBe(1050);
  });
});

describe('置き場(nls_giftusr_old_<lv>)の決まり', () => {
  const ARCHIVE = giftUsersArchiveKey(LV);

  it('鍵: 送り主一覧の鍵からだけ置き場の鍵を作る(nls_gift_users_ で始めない)', () => {
    expect(ARCHIVE).toBe('nls_giftusr_old_lv901');
    expect(giftUsersArchiveKeyForUsersKey(KEY)).toBe(ARCHIVE);
    expect(giftUsersArchiveKeyForUsersKey('nls_gift_events_lv901')).toBe('');
    expect(giftUsersArchiveKeyForUsersKey('nls_gift_users_')).toBe('');
    expect(giftUsersKeysWithArchive(' LV901 ')).toEqual([KEY, ARCHIVE]);
  });

  it('上限を超えたら古い人から 400 人をまとめて返す(置き場の書き直しは新しい人 400 人に 1 回)', () => {
    const existing = Array.from({ length: MAX_GIFT_USERS_PER_LIVE }, (_, i) => ({ userId: `u${i}`, nickname: '', capturedAt: 1000 + i }));
    const r = mergeGiftUsers(existing, [{ userId: 'new1', nickname: 'X' }]);
    expect(r.overflow?.map((u) => u.userId)).toEqual(Array.from({ length: 401 }, (_, i) => `u${i}`));
    expect(r.next).toHaveLength(1600);
    expect(r.next.at(-1)?.userId).toBe('new1');
    // 上限以内なら overflow は無い・既にいる人がまた投げても増えない
    expect(mergeGiftUsers(r.next, [{ userId: 'u500' }]).overflow).toBeUndefined();
  });

  it('置き場へ移した人がまた投げても1人と数える(最初に見た時刻を残し、名前は新しい方)', () => {
    const archive = [{ userId: '12345', nickname: '', capturedAt: 10 }];
    const hot = [{ userId: '12345', nickname: 'あとの名前', capturedAt: 99 }, { userId: '67890', nickname: 'B', capturedAt: 100 }];
    const full = readFullStoredGiftUsers(hot, archive);
    expect(full).toEqual([{ userId: '12345', nickname: 'あとの名前', capturedAt: 10 }, hot[1]]);
    expect(appendGiftUsersArchive(archive, [{ userId: '12345', capturedAt: 200 }, { userId: '' }])).toBe(archive);
    expect(readFullStoredGiftUsersFromBag({ [KEY]: hot }, LV)).toBe(hot); // 置き場が無ければ今までどおり
  });

  it('置き場が読めない(時間切れ)ときは新しい側を削らずに書く(捨てない)', async () => {
    const store = makeStore({ [KEY]: Array.from({ length: MAX_GIFT_USERS_PER_LIVE }, (_, i) => ({ userId: `u${i}`, nickname: '', capturedAt: 1000 + i })) });
    const rmw = createGiftStorageRmw({
      get: async (key) => {
        if (key === ARCHIVE) throw STORAGE_OP_TIMED_OUT;
        return store.get(key);
      },
      set: store.set,
      timeoutMs: 5000,
      readRetryDelaysMs: []
    });
    await rmw(KEY, (ex) => mergeGiftUsers(ex, [{ userId: 'new1', nickname: 'X' }]));
    expect(/** @type {any[]} */ (store.data[KEY])).toHaveLength(MAX_GIFT_USERS_PER_LIVE + 1);
    expect(store.data[ARCHIVE]).toBeUndefined();
  });
});

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/** @param {string} rel */
const read = (rel) => readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');

describe('全部を数える読み手は、置き場(2,000 人からあふれた古い人)と合わせて読む', () => {
  it('過去の配信と比べる表の「ギフト人数」(セッション要約)', () => {
    const src = read('src/lib/broadcastSessionSummaryFlush.js');
    expect(src).toContain('giftUsersKeysWithArchive(lid)');
    expect(src).toContain('readFullStoredGiftUsersFromBag(');
    expect(src).not.toMatch(/giftUserCount = Array\.isArray\(raw\) \? raw\.length/);
  });

  it('マーケ分析の書き出し(送り主の一覧・応援の分析・データの揃い具合)', () => {
    const src = read('src/extension/marketing-export-entry.js');
    expect(src).toContain('giftUsersArchiveKey(lid)');
    expect(src).toMatch(/giftUsersForMarketing = sameSenderIds\(readFullStoredGiftUsers\(/);
  });

  it('HTML レポートの次回メモ', () => {
    const src = read('src/extension/popup/report/htmlReportDocument.js');
    expect(src).toContain('giftUsersKeysWithArchive(lidKey)');
    expect(src).toContain('readFullStoredGiftUsersFromBag(giftBag, lidKey)');
  });
});
