import { describe, it, expect } from 'vitest';
import { createGiftStorageRmw } from './giftStorageRmw.js';
import { appendGiftEvents } from './giftEventStore.js';
import { mergeGiftUsers } from './giftRecord.js';
import { claimGiftCommentThrowKeys } from './giftCommentThrowKey.js';
import { STORAGE_OP_TIMED_OUT } from './storageOpTimeout.js';
import { buildYtGiftBags } from '../../extension-youtube/src/ytGiftToNico.js';

// 2026-12-24: 保存先がいっぱい(Chrome の容量切れ)で書き込みが失敗している間に届いたギフトは、
//   以前は onError で「保存に失敗しました」に出すだけで、二度と書かれなかった(NDGR は同じ番号を二度送らない)。
//   書けなかった分は覚えておき、次に書けたときに一緒に書く。番号(messageId)・通知の回(noticeKey)で二重にしない。

/** Chrome が容量切れのときに set を断る文言そのもの。 */
const QUOTA_MESSAGE = 'Resource::kQuotaBytes quota exceeded';
const LV = 'lv345678901';
const EVENTS_KEY = `nls_gift_events_${LV}`;
const USERS_KEY = `nls_gift_users_${LV}`;
const T0 = 1_800_000_000_000;

/** chrome.storage.local の代わり。failing の間は set が容量切れで断られる(何も書かれない)。 */
function makeQuotaStore() {
  /** @type {Record<string, unknown>} */
  const data = {};
  const tick = () => new Promise((r) => setTimeout(r, 0));
  const store = {
    data,
    failing: false,
    sets: 0,
    /** @param {string} key */
    get: async (key) => {
      await tick();
      return { [key]: structuredClone(data[key]) };
    },
    /** @param {Record<string, unknown>} items */
    set: async (items) => {
      await tick();
      if (store.failing) throw new Error(QUOTA_MESSAGE);
      store.sets += 1;
      Object.assign(data, structuredClone(items));
    }
  };
  return store;
}

/** NDGR のギフト(page-intercept-entry が送る形: 番号 messageId・投げた時刻 thrownAt 付き)。 */
function ndgrGift(/** @type {string} */ messageId, /** @type {string} */ userId, /** @type {string} */ nickname, /** @type {number} */ point) {
  return { userId, nickname, itemId: 'stamp_heart', itemName: 'ハート', point, messageId, thrownAt: T0 };
}

/** コメント欄のギフト通知(番号無し・通知の回 noticeKey 付き)。content-entry の recordGiftCommentObservation と同じ作り(更新の外で作る)。 */
function noticeGifts(/** @type {Map<string, any>} */ seen, /** @type {string} */ text, /** @type {string} */ commentNo) {
  return claimGiftCommentThrowKeys(seen, text, commentNo, 1).map((noticeKey) => ({
    userId: '', nickname: 'あかね', itemName: '花束', point: 500, noticeKey
  }));
}

/** YouTube のスーパーチャット1件を、ニコ生版のギフトの形に直したもの(番号も通知の回も無い)。 */
function ytSuperChatEvent() {
  const bags = buildYtGiftBags([
    { id: 'sc1', userId: '8000000001', nickname: '@yuki', ytKind: 'superchat', ytAmount: 500, ytCurrency: 'JPY', capturedAt: T0, text: 'おめでとう' }
  ], LV, { now: T0 });
  return /** @type {any[]} */ (bags.giftEvents);
}

describe('ギフトの保存が容量切れで失敗している間に届いたギフトを、書けるようになったら書く', () => {
  it('失敗中に届いた NDGR・コメント通知・YouTube のギフトが、回復後の次の書き込みで全部残る(二重にしない)', async () => {
    const store = makeQuotaStore();
    const errors = /** @type {unknown[]} */ ([]);
    const onError = (/** @type {unknown} */ e) => errors.push(e);
    const rmw = createGiftStorageRmw({ get: store.get, set: store.set, timeoutMs: 5000, unwrittenRetryDelaysMs: [60_000] });
    const seen = new Map();

    // 回復前に1件は書けている
    await rmw(EVENTS_KEY, (ex) => appendGiftEvents(ex, [ndgrGift('EhoKEm1', '21', 'あかね', 100)], T0), onError);

    store.failing = true;
    await rmw(EVENTS_KEY, (ex) => appendGiftEvents(ex, [ndgrGift('EhoKEm2', '22', 'みどり', 300)], T0 + 1), onError);
    const notice = noticeGifts(seen, 'あかねさんがギフト「花束（500pt）」を贈りました', '101');
    await rmw(EVENTS_KEY, (ex) => appendGiftEvents(ex, notice, T0 + 2), onError);
    const superChat = ytSuperChatEvent();
    await rmw(EVENTS_KEY, (ex) => appendGiftEvents(ex, superChat, T0 + 3), onError);
    // 失敗は今までどおり onError に知らせる(ポップアップの「保存に失敗しました」)
    expect(errors.map((e) => String(/** @type {any} */ (e)?.message))).toEqual([QUOTA_MESSAGE, QUOTA_MESSAGE, QUOTA_MESSAGE]);

    store.failing = false;
    // 回復後に届いたギフト。NDGR の再接続で失敗中の1件(EhoKEm2)がもう一度届いても二重にしない
    await rmw(EVENTS_KEY, (ex) => appendGiftEvents(ex, [ndgrGift('EhoKEm3', '23', 'そら', 50), ndgrGift('EhoKEm2', '22', 'みどり', 300)], T0 + 4), onError);

    const saved = /** @type {any[]} */ (store.data[EVENTS_KEY]);
    expect(saved.map((e) => e.nickname)).toEqual(['あかね', 'みどり', 'あかね', '@yuki', 'そら']);
    expect(saved.filter((e) => e.messageId === 'EhoKEm2')).toHaveLength(1);
    expect(saved.filter((e) => e.noticeKey)).toHaveLength(1);
    expect(saved.filter((e) => e.nickname === '@yuki')).toHaveLength(1);
    expect(errors).toHaveLength(3);

    // その後にもう1回書いても、前に書けた分を足し直さない
    await rmw(EVENTS_KEY, (ex) => appendGiftEvents(ex, [ndgrGift('EhoKEm4', '24', 'うみ', 10)], T0 + 5), onError);
    expect(/** @type {any[]} */ (store.data[EVENTS_KEY]).map((e) => e.nickname)).toEqual(['あかね', 'みどり', 'あかね', '@yuki', 'そら', 'うみ']);
  });

  it('次のギフトが来なくても、少し待って書き直す(送り主一覧も)', async () => {
    const store = makeQuotaStore();
    const errors = /** @type {unknown[]} */ ([]);
    const rmw = createGiftStorageRmw({ get: store.get, set: store.set, timeoutMs: 5000, unwrittenRetryDelaysMs: [5, 5] });
    const users = [ndgrGift('EhoKEm9', '31', 'ほし', 1000)];

    store.failing = true;
    await rmw(USERS_KEY, (ex) => mergeGiftUsers(ex, /** @type {any} */ (users)), (e) => errors.push(e));
    await rmw(EVENTS_KEY, (ex) => appendGiftEvents(ex, users, T0), (e) => errors.push(e));
    expect(store.data[EVENTS_KEY]).toBeUndefined();

    // まだいっぱいの間の書き直しも失敗する(消さずに持ち続ける)
    await new Promise((r) => setTimeout(r, 30));
    expect(store.data[EVENTS_KEY]).toBeUndefined();

    store.failing = false;
    await new Promise((r) => setTimeout(r, 40));
    expect(/** @type {any[]} */ (store.data[USERS_KEY]).map((u) => u.userId)).toEqual(['31']);
    expect(/** @type {any[]} */ (store.data[EVENTS_KEY]).map((e) => e.messageId)).toEqual(['EhoKEm9']);

    // 書けたあとは書き直しを止める(何度も書かない)
    const setsAfter = store.sets;
    await new Promise((r) => setTimeout(r, 40));
    expect(store.sets).toBe(setsAfter);
  });

  it('書き込みの timeout は今までどおり持ち越さない(Chrome は後で書くことがあり、やり直すと二重になる)', async () => {
    const store = makeQuotaStore();
    let hangNext = true;
    const rmw = createGiftStorageRmw({
      get: store.get,
      set: async (items) => {
        if (hangNext) {
          hangNext = false;
          // 時間切れのあとで本当に書かれる
          setTimeout(() => Object.assign(store.data, structuredClone(items)), 30);
          return new Promise(() => {});
        }
        return store.set(items);
      },
      timeoutMs: 10,
      unwrittenRetryDelaysMs: [5]
    });
    const sc = ytSuperChatEvent();
    await rmw(EVENTS_KEY, (ex) => appendGiftEvents(ex, sc, T0));
    await new Promise((r) => setTimeout(r, 50));
    await rmw(EVENTS_KEY, (ex) => appendGiftEvents(ex, [ndgrGift('EhoKEm5', '25', 'かぜ', 10)], T0 + 1));
    expect(/** @type {any[]} */ (store.data[EVENTS_KEY]).map((e) => e.nickname)).toEqual(['@yuki', 'かぜ']);
  });

  it('読み込みが何度も時間切れで書けなかった分も、次に書けたときに書く', async () => {
    const store = makeQuotaStore();
    let stalled = true;
    const errors = /** @type {unknown[]} */ ([]);
    const rmw = createGiftStorageRmw({
      get: async (key) => {
        if (stalled) throw STORAGE_OP_TIMED_OUT;
        return store.get(key);
      },
      set: store.set,
      timeoutMs: 5000,
      readRetryDelaysMs: [0],
      unwrittenRetryDelaysMs: [60_000]
    });
    await rmw(EVENTS_KEY, (ex) => appendGiftEvents(ex, [ndgrGift('EhoKEm6', '26', 'つき', 20)], T0), (e) => errors.push(e));
    expect(errors).toHaveLength(1);
    stalled = false;
    await rmw(EVENTS_KEY, (ex) => appendGiftEvents(ex, [ndgrGift('EhoKEm7', '27', 'ひかり', 30)], T0 + 1), (e) => errors.push(e));
    expect(/** @type {any[]} */ (store.data[EVENTS_KEY]).map((e) => e.messageId)).toEqual(['EhoKEm6', 'EhoKEm7']);
  });
});
