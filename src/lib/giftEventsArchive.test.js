import { describe, it, expect } from 'vitest';
import { appendGiftEvents } from './giftEventStore.js';
import { createGiftStorageRmw } from './giftStorageRmw.js';
import { STORAGE_OP_TIMED_OUT } from './storageOpTimeout.js';
import {
  appendGiftEventsArchive,
  giftEventsArchiveKey,
  giftEventsArchiveKeyForEventsKey,
  giftEventsKeysWithArchive,
  readFullStoredGiftEvents,
  readFullStoredGiftEventsFromBag
} from './giftEventsArchive.js';
import { giftThrowerSourcesFromBag, giftThrowerStorageKeys } from './giftThrowerSources.js';

const LV = 'lv900';
const KEY = `nls_gift_events_${LV}`;
const ARCHIVE = `nls_giftev_old_${LV}`;

/** chrome.storage.local 相当(get は1鍵または鍵の配列、set は複数鍵を一度に)。 */
function makeStore(initial = {}) {
  /** @type {Record<string, unknown>} */
  const data = { ...initial };
  return {
    data,
    /** @param {string|string[]} keys */
    get: async (keys) => {
      await new Promise((r) => setTimeout(r, 0));
      const list = Array.isArray(keys) ? keys : [keys];
      return Object.fromEntries(list.map((k) => [k, data[k]]));
    },
    /** @param {Record<string, unknown>} items */
    set: async (items) => {
      await new Promise((r) => setTimeout(r, 0));
      Object.assign(data, structuredClone(items));
    }
  };
}

/** @param {number} n */
const ndgrGift = (n) => ({ userId: `u${n}`, nickname: `N${n}`, itemId: 'heart', itemName: 'ハート', point: 10, messageId: `m${n}` });

describe('★個別ギフトは 500 件を超えても黙って捨てない(古い分は置き場へ)', () => {
  it('600 件のギフトを 1 件ずつ保存しても、置き場と合わせて 600 件すべて読める', async () => {
    const store = makeStore();
    const rmw = createGiftStorageRmw({ get: store.get, set: store.set, timeoutMs: 5000 });
    const writes = [];
    for (let i = 1; i <= 600; i++) {
      writes.push(rmw(KEY, (ex) => appendGiftEvents(ex, [ndgrGift(i)], 1_000_000 + i)));
    }
    await Promise.all(writes);
    const hot = /** @type {any[]} */ (store.data[KEY]);
    // 画面が見る新しい側は 500 件以内のまま(毎ギフトの書き直し・配達を重くしない)
    expect(hot.length).toBeLessThanOrEqual(500);
    const full = readFullStoredGiftEventsFromBag(store.data, LV);
    expect(full).toHaveLength(600);
    expect(full.map((e) => e.messageId)).toEqual(Array.from({ length: 600 }, (_, i) => `m${i + 1}`));
  });

  it('置き場へ移すのは 100 件ずつ(置き場の書き直しは毎ギフトではない)', async () => {
    const store = makeStore();
    let archiveWrites = 0;
    const rmw = createGiftStorageRmw({
      get: store.get,
      set: async (items) => {
        if (ARCHIVE in items) archiveWrites += 1;
        await store.set(items);
      },
      timeoutMs: 5000
    });
    for (let i = 1; i <= 800; i++) await rmw(KEY, (ex) => appendGiftEvents(ex, [ndgrGift(i)], 1_000_000 + i));
    expect(archiveWrites).toBeLessThanOrEqual(4);
    expect(readFullStoredGiftEventsFromBag(store.data, LV)).toHaveLength(800);
  });

  it('置き場が読めない(時間切れ)ときは、新しい側を削らずに書く(捨てない)', async () => {
    const store = makeStore();
    const rmw = createGiftStorageRmw({
      get: (keys) => ((Array.isArray(keys) ? keys : [keys]).includes(ARCHIVE) ? Promise.reject(STORAGE_OP_TIMED_OUT) : store.get(keys)),
      set: store.set,
      timeoutMs: 5000,
      readRetryDelaysMs: []
    });
    for (let i = 1; i <= 501; i++) await rmw(KEY, (ex) => appendGiftEvents(ex, [ndgrGift(i)], 1_000_000 + i));
    expect(store.data[ARCHIVE]).toBeUndefined();
    expect(/** @type {any[]} */ (store.data[KEY])).toHaveLength(501);
  });

  it('送り主一覧・レポート・マーケが読む共通口(giftThrowerSources)も置き場を合わせて読む', async () => {
    expect(giftThrowerStorageKeys(LV)).toContain(ARCHIVE);
    const bag = { [KEY]: [ndgrGift(3)], [ARCHIVE]: [ndgrGift(1), ndgrGift(2)] };
    expect(giftThrowerSourcesFromBag(bag, LV).giftEvents.map((e) => e.messageId)).toEqual(['m1', 'm2', 'm3']);
  });
});

describe('giftEventsArchive の小さな決まり', () => {
  it('鍵: 置き場は nls_gift_events_ で始めない(配信 ID と取り違えない)', () => {
    expect(giftEventsArchiveKey(' LV900 ')).toBe(ARCHIVE);
    expect(giftEventsKeysWithArchive(LV)).toEqual([KEY, ARCHIVE]);
    expect(giftEventsArchiveKeyForEventsKey(KEY)).toBe(ARCHIVE);
    expect(giftEventsArchiveKeyForEventsKey(`nls_gift_users_${LV}`)).toBe('');
    expect(giftEventsArchiveKeyForEventsKey('nls_gift_events_')).toBe('');
  });

  it('置き場へ足すとき、同じ番号の投げは2回入れない(番号の無い本文由来は両方残す)', () => {
    const text = { userId: '', nickname: 'A', itemName: 'ハート', point: 10 };
    const next = appendGiftEventsArchive([ndgrGift(1)], [ndgrGift(1), ndgrGift(2), text, text]);
    expect(next.map((e) => /** @type {any} */ (e).messageId ?? '')).toEqual(['m1', 'm2', '', '']);
  });

  it('置き場へ移したあとの再送が新しい側に入っていても、2回と数えない', () => {
    const full = readFullStoredGiftEvents([ndgrGift(1), ndgrGift(3)], [ndgrGift(1), ndgrGift(2)]);
    expect(full.map((e) => e.messageId)).toEqual(['m1', 'm2', 'm3']);
  });

  it('置き場が無ければ従来どおり新しい側だけ', () => {
    expect(readFullStoredGiftEvents([ndgrGift(1)], undefined).map((e) => e.messageId)).toEqual(['m1']);
    expect(readFullStoredGiftEvents(null, null)).toEqual([]);
  });
});
