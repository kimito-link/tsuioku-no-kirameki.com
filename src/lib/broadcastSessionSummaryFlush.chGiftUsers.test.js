import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { listBroadcastSessionSummaryForLive, openBroadcastSessionSummaryDb } from './broadcastSessionSummaryDb.js';
import { countProgramGiftUsers, maybeFlushBroadcastSessionSummarySample } from './broadcastSessionSummaryFlush.js';
import { createCommentEntry } from './commentRecord.js';
import { mergeGiftUsers } from './giftRecord.js';
import { appendGiftEvents } from './giftEventStore.js';
import { giftUsersStorageKey } from './storageKeys.js';
import { giftEventsStorageKey } from './giftEventsArchive.js';

// ch…(チャンネル放送)の保存キーには、毎週の番組のコメントもギフトの送り主も同じキーに積まれる(chStorageLiveId.js の退避)。
//   60 秒ごとの記録(nls_broadcast_summary_v1)の「ギフトユーザー」は送り主一覧の人数をそのまま入れていたので、
//   popup の記録の推移の表で、先週投げた人が今週の番組の人数に入り、週ごとに増えていた(#1779 の応援者数と同じ)。

const CH = 'ch2600002';
const MIN = 60_000;
const WEEK = 7 * 24 * 60 * MIN;
const T0 = new Date('2026-12-20T21:00:00').getTime();

/** @param {string} no @param {string} uid @param {number} at @param {string} [liveId] */
const c = (no, uid, at, liveId = CH) => createCommentEntry({ liveId, commentNo: no, text: `コメント${no}`, userId: uid, capturedAt: at });

/** @type {Record<string, unknown>} */
let store = {};

/** content がギフトを受けたときと同じ書き方で、送り主一覧と個別ギフトへ書く(writeNdgrGiftUsers)。 @param {string} liveId @param {string} uid @param {number} at */
function giftAt(liveId, uid, at) {
  vi.setSystemTime(at);
  const users = [{ userId: uid, nickname: `なまえ${uid}`, itemId: 'i1', itemName: 'ハート', point: 100, messageId: `m${uid}-${at}` }];
  const uk = giftUsersStorageKey(liveId);
  const ek = giftEventsStorageKey(liveId);
  store[uk] = mergeGiftUsers(/** @type {any} */ (store[uk] || []), users).next;
  store[ek] = appendGiftEvents(/** @type {any} */ (store[ek] || []), users, at).next;
}

/** 本番と同じ順に、その時刻の popup が 60 秒ごとの記録を書く。 @param {number} at @param {unknown[]} comments @param {string} [liveId] */
async function flushAt(at, comments, liveId = CH) {
  vi.setSystemTime(at);
  await maybeFlushBroadcastSessionSummarySample({
    liveId,
    watchUrl: `https://live.nicovideo.jp/watch/${liveId}`,
    comments,
    snapshot: {},
    recording: true
  });
}

/** @param {string} liveId */
async function giftCountsOldestFirst(liveId) {
  const db = await openBroadcastSessionSummaryDb();
  const stored = await listBroadcastSessionSummaryForLive(db, liveId, 200);
  db.close();
  return [...stored].sort((a, b) => a.capturedAt - b.capturedAt).map((r) => r.giftUserCount);
}

describe('ch… のギフトユーザーは今の番組で投げた人だけ数える', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
    store = {};
    vi.useFakeTimers({ toFake: ['Date'] }); // 時刻だけ進める(IndexedDB の待ちは本物のまま)
    vi.stubGlobal('chrome', {
      storage: {
        local: {
          get: async (/** @type {string|string[]} */ keys) => {
            /** @type {Record<string, unknown>} */
            const out = {};
            for (const k of Array.isArray(keys) ? keys : [keys]) if (k in store) out[k] = store[k];
            return out;
          }
        }
      }
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('今週の記録に先週だけ投げた人を入れない・先週も今週も投げた人は今週にも数える', async () => {
    // 先週の番組: 601・602 が投げた
    const lastWeek = [c('1', '501', T0 - WEEK), c('2', '502', T0 - WEEK + MIN)];
    giftAt(CH, '601', T0 - WEEK + MIN);
    giftAt(CH, '602', T0 - WEEK + 2 * MIN);
    await flushAt(T0 - WEEK + 3 * MIN, lastWeek);
    // 今週の番組: 602 がまた投げ、603 が初めて投げた(ch… のキーには先週の送り主も残っている)
    const thisWeek = [c('101', '503', T0), c('102', '504', T0 + MIN)];
    giftAt(CH, '602', T0 + MIN);
    giftAt(CH, '603', T0 + 2 * MIN);
    await flushAt(T0 + 3 * MIN, [...lastWeek, ...thisWeek]);
    // 直す前は [2, 3](今週に先週だけの 601 が入る)。一覧の時刻だけで切ると [2, 1](602 が落ちる)
    expect(await giftCountsOldestFirst(CH)).toEqual([2, 2]);
  });

  it('lv… は 1 番組 1 キーなので一覧の全員を今までどおり数える', async () => {
    const lv = 'lv349876544';
    giftAt(lv, '601', T0 - WEEK);
    giftAt(lv, '602', T0);
    await flushAt(T0 + 3 * MIN, [c('1', '501', T0 - WEEK, lv), c('2', '502', T0, lv)], lv);
    expect(await giftCountsOldestFirst(lv)).toEqual([2]);
  });
});

describe('countProgramGiftUsers', () => {
  it('一覧の時刻が番組の始まり以後の人と、番組の中で届いた個別ギフトがある人だけ・一覧に無い人は足さない', () => {
    const users = [
      { userId: 'a', capturedAt: 100 },
      { userId: 'b', capturedAt: 100 },
      { userId: 'c', capturedAt: 500 },
      { userId: '__anon_ななし', capturedAt: 100 }
    ];
    const events = [
      { userId: 'b', capturedAt: 600 },
      { userId: '', nickname: 'ななし', capturedAt: 700 },
      { userId: 'z', capturedAt: 800 },
      { userId: 'a', capturedAt: 200 }
    ];
    expect(countProgramGiftUsers(users, events, 400)).toBe(3);
  });
});
