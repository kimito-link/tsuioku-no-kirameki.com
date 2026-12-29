import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import {
  appendBroadcastSessionSummarySample,
  BROADCAST_SUMMARY_STORE,
  listBroadcastSessionSummaryForLive,
  openBroadcastSessionSummaryDb
} from './broadcastSessionSummaryDb.js';
import { createCommentEntry } from './commentRecord.js';
import { appendGiftEvents } from './giftEventStore.js';
import { giftEventsStorageKey, readFullStoredGiftEvents } from './giftEventsArchive.js';
import { buildMediaKitDocument } from './mediaKitExport.js';
import { buildMediaKitStats } from './mediaKitStats.js';
import { splitPastBroadcastPrograms } from './broadcastSessionRows.js';
import { sortProgramsNewestFirst } from './pastSameBroadcasterLiveIds.js';

// ch…(チャンネル放送)の保存キー(例 ch2525)には毎週の番組の記録・コメント・ギフトが同じキーに積まれる(chStorageLiveId.js の退避)。
//   メディアキットの数字(来場・コメント数・配信数)は番組ごとに分けていた(#1776)が、
//   「この配信を支えた応援者たち」のコメント応援は ch… を丸ごと 1 配信として数え(毎週来る人が「1 配信」・常連さんに入らない)、
//   ギフトは ch… のどれかの番組が期間に入ると、何週も前の番組のギフトまで「直近 30 日」に足していた。

const CH = 'ch2525';
const PAGE = 'https://ch.nicovideo.jp/ch2525';
const MIN = 60_000;
const DAY = 24 * 60 * MIN;
const WEEK = 7 * DAY;
const NOW = new Date('2026-12-22T23:00:00+09:00').getTime();
/** 3 つの番組の始まり(21:00 日本時間): 50 日前・10 日前・3 日前 */
const P1 = NOW - 50 * DAY - 2 * 60 * MIN;
const P2 = NOW - 10 * DAY - 2 * 60 * MIN;
const P3 = NOW - 3 * DAY - 2 * 60 * MIN;

/** popup が 60 秒ごとに書く記録の行(nls_broadcast_summary_v1)。 @param {string} liveId @param {number} at */
const summaryRow = (liveId, at) => ({
  liveId,
  capturedAt: at,
  watchUrl: `https://live.nicovideo.jp/watch/${liveId}`,
  recording: true,
  commentStorageCount: 0,
  viewerCommentCount: 2,
  uniqueKnownCommenters: 2,
  giftUserCount: 0,
  peakConcurrentEstimate: 10,
  officialCommentCount: 5,
  officialViewerCount: 10,
  viewerCountFromDom: 30,
  broadcasterPageUrl: PAGE
});

/** 保存コメント(nls_comments_<key> の行)。 @param {string} liveId @param {string} no @param {string} uid @param {string} name @param {number} at */
const comment = (liveId, no, uid, name, at) =>
  createCommentEntry({ liveId, commentNo: no, text: `コメント${no}`, userId: uid, nickname: name, capturedAt: at });

/** @param {Record<string, unknown>} store @param {string} liveId @param {string} uid @param {number} point @param {number} at */
function giftAt(store, liveId, uid, point, at) {
  const key = giftEventsStorageKey(liveId);
  const users = [{ userId: uid, nickname: `なまえ${uid}`, itemId: 'i1', itemName: 'ハート', point, messageId: `m${uid}-${at}` }];
  store[key] = appendGiftEvents(/** @type {any} */ (store[key] || []), users, at).next;
}

/** @param {Array<{ liveId: string, at: number }>} programs 番組ごとに 3 行(始まり・1 分後・2 分後) */
async function writeSummaryRows(programs) {
  const db = await openBroadcastSessionSummaryDb();
  for (const p of programs) {
    for (let i = 0; i < 3; i += 1) await appendBroadcastSessionSummarySample(db, /** @type {any} */ (summaryRow(p.liveId, p.at + i * MIN)));
  }
  db.close();
}

/** @param {Record<string, unknown[]>} commentsByKey @param {Record<string, unknown>} store */
const kitDeps = (commentsByKey, store) => ({
  nowMs: NOW,
  storageGet: async (/** @type {string[]} */ keys) => Object.fromEntries(keys.filter((k) => k in store).map((k) => [k, store[k]])),
  readAllCommentsForLive: async (/** @type {string} */ lid) => commentsByKey[lid] || [],
  withTimeout: async (/** @type {Promise<any>} */ p) => p,
  resolveProfileMap: async () => ({}),
  currentLiveId: CH
});

describe('メディアキット: ch… の毎週の番組を 1 配信にまとめない', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('コメント応援: 毎週来る人は番組の数だけ「配信」に数え、常連さんに入る(直近 N 配信も番組の数)', async () => {
    await writeSummaryRows([P1, P2, P3].map((at) => ({ liveId: CH, at })));
    const comments = [
      comment(CH, '1', '501', 'たろう', P1 + MIN),
      comment(CH, '2', '503', 'じろう', P1 + 2 * MIN),
      comment(CH, '3', '501', 'たろう', P2 + MIN),
      comment(CH, '4', '501', 'たろう', P3 + MIN),
      comment(CH, '5', '502', 'はなこ', P3 + 2 * MIN)
    ];
    const { html } = await buildMediaKitDocument(kitDeps({ [CH]: comments }, {}));
    // 直す前は「常連さん 0人」「直近1配信」「たろう 3 件・1 配信」(3 週分を 1 配信として数えていた)
    expect(html).toContain('🔁 常連さん(2配信以上): <strong>1人</strong> / 集計できた応援者 3人');
    expect(html).toContain('直近3配信のコメントから');
    expect(html).toContain('3 件・3 配信');
  });

  it('コメント応援の上限 12 配信は番組の数で数え、始まった時刻の新しい順に選ぶ(別のキーの新しい配信を落とさない)', async () => {
    // ch2525 に 14 週分。lv900 は 2 週半前(ch2525 の古い週より新しい)
    const weeks = Array.from({ length: 14 }, (_, i) => NOW - DAY - i * WEEK); // [0] がいちばん新しい
    const LV = 'lv900';
    const lvAt = NOW - 2.5 * WEEK;
    await writeSummaryRows([...weeks.map((at) => ({ liveId: CH, at })), { liveId: LV, at: lvAt }]);
    const chComments = weeks.flatMap((at, i) => [
      comment(CH, `${i}a`, '501', 'たろう', at + MIN),
      comment(CH, `${i}b`, `70${i}`, `週の人${i}`, at + 2 * MIN)
    ]);
    const lvComments = [comment(LV, '1', '801', 'lvの人1', lvAt + MIN), comment(LV, '2', '802', 'lvの人2', lvAt + 2 * MIN)];
    const { html } = await buildMediaKitDocument({ ...kitDeps({ [CH]: chComments, [LV]: lvComments }, {}), currentLiveId: undefined });
    // 新しい順に 12 番組 = ch2525 の 11 週 + lv900。応援者 = たろう + 週の人 11 人 + lvの人 2 人 = 14 人
    //   (直す前は「直近2配信」で 14 週ぶん全部の 17 人。並べ直さないと ch2525 の 12 週だけで lv900 が落ちて 13 人)
    expect(html).toContain('直近12配信のコメントから');
    expect(html).toContain('集計できた応援者 14人');
  });

  it('コメント応援: 1 年前の同じ日付の番組で今年の番組のコメントを上書きしない', async () => {
    // ch… の保存コメントは消さずに積まれる。記録の行(上限 720 行)は今年の番組の分だけ残っている
    const thisYear = new Date('2026-12-22T21:00:00+09:00').getTime();
    const lastYear = new Date('2025-12-22T21:00:00+09:00').getTime();
    await writeSummaryRows([{ liveId: CH, at: thisYear }]);
    const comments = [
      comment(CH, '1', '501', 'たろう', lastYear + MIN),
      comment(CH, '2', '502', 'はなこ', thisYear + MIN),
      comment(CH, '3', '503', 'じろう', thisYear + 2 * MIN)
    ];
    const { html } = await buildMediaKitDocument({ ...kitDeps({ [CH]: comments }, {}), currentLiveId: undefined });
    // 直す前は 2 つの番組が同じ名前「ch2525 12/22 21:00」になり、新しい順に入れた今年の番組を 1 年前の番組が上書きして
    //   「直近1配信」「集計できた応援者 1人」(たろうだけ・今年のはなこ・じろうが消える)
    expect(html).toContain('直近2配信のコメントから');
    expect(html).toContain('集計できた応援者 3人');
  });

  it('ギフト: 期間に入った番組で投げられた分だけ数える(何週も前の番組・読めていない古い番組のギフトを直近 30 日に足さない)', async () => {
    await writeSummaryRows([P1, P2, P3].map((at) => ({ liveId: CH, at })));
    /** @type {Record<string, unknown>} */
    const store = {};
    giftAt(store, CH, '600', 3000, NOW - 120 * DAY); // 記録の行が残っていない古い番組
    giftAt(store, CH, '601', 1000, P1 + MIN);
    giftAt(store, CH, '602', 500, P3 + MIN);
    const db = await openBroadcastSessionSummaryDb();
    const stored = await listBroadcastSessionSummaryForLive(db, CH, 200);
    db.close();
    const giftEventsByLive = { [CH]: readFullStoredGiftEvents(store[giftEventsStorageKey(CH)], undefined) };
    const [d30, d60, d90] = buildMediaKitStats({ summaryRows: stored, giftEventsByLive, nowMs: NOW, windowsDays: [30, 60, 90] }).windows;
    // 直す前は 30・60・90 日のどれも 4,500pt・3 件(ch2525 の全部のギフト)
    expect([d30.liveCount, d30.giftPoints, d30.giftCount]).toEqual([2, 500, 1]);
    expect([d60.liveCount, d60.giftPoints, d60.giftCount]).toEqual([3, 1500, 2]);
    expect([d90.liveCount, d90.giftPoints, d90.giftCount]).toEqual([3, 1500, 2]);
  });

  it('ギフト: lv… は今までどおりキーのギフトを全部その配信に数える(時刻の無いギフトも)', async () => {
    const LV = 'lv901';
    await writeSummaryRows([{ liveId: LV, at: P3 }]);
    const db = await openBroadcastSessionSummaryDb();
    const stored = await listBroadcastSessionSummaryForLive(db, LV, 200);
    db.close();
    const events = [{ userId: '1', point: 100, capturedAt: P3 - 10 * DAY }, { userId: '2', point: 50 }];
    const [d30] = buildMediaKitStats({ summaryRows: stored, giftEventsByLive: { [LV]: events }, nowMs: NOW, windowsDays: [30] }).windows;
    expect([d30.giftPoints, d30.giftCount]).toEqual([150, 2]);
  });
});

describe('sortProgramsNewestFirst(番組に分けた過去の配信を始まった時刻の新しい順に)', () => {
  it('ch… の古い週より新しい lv… を前に出す・始まりの分からない配信は後ろ・記録の配列は書き換えない', () => {
    const ch = { liveId: CH, comments: [P1, P2, P3].map((at, i) => comment(CH, String(i), '501', 'たろう', at)) };
    const lv = { liveId: 'lv100', comments: [comment('lv100', '1', '9', 'x', P2 + DAY)] };
    const none = { liveId: 'lv101', comments: [] };
    const input = [ch, lv, none];
    const before = JSON.stringify(input);
    const programs = splitPastBroadcastPrograms(input, '');
    expect(sortProgramsNewestFirst(programs).map((b) => b.liveId)).toEqual([
      'ch2525 12/19',
      'lv100',
      'ch2525 12/12',
      'ch2525 11/2',
      'lv101'
    ]);
    expect(JSON.stringify(input)).toBe(before);
  });

  it('マーケ出力の「前の配信が無いとき」の代わりの道も、番組に分けた後に始まった時刻で並べてから上限で切る', () => {
    const src = readFileSync(new URL('../extension/marketing-export-entry.js', import.meta.url), 'utf8');
    expect(src).toContain('sortProgramsNewestFirst(splitPastBroadcastPrograms(out, lid)).slice(0, pastLimit)');
  });
});

describe('メディアキット: 記録の上限(1 キー 720 行)で古い行が消えた ch… のいちばん古い番組', () => {
  // 1 分に 1 行・1 キー 720 行まで(broadcastSessionSummaryDb.js)。毎週 210 行(3 時間半)の番組が 4 週積まれると 840 行になり、
  //   古い 120 行が消される。いちばん古い番組は後ろの 90 行(同接が下がった終わりの方)しか残らず、
  //   直す前は短い 1 配信として数えていた(配信数・平均同接・ギフトがずれる)。
  const ROWS = 210;
  const weeks = Array.from({ length: 4 }, (_, i) => NOW - DAY - (3 - i) * WEEK); // 古い順
  /** 始まりの 120 分は同接 100、あとは 10 @param {string} liveId @param {number} start @param {number} i */
  const row = (liveId, start, i) => {
    const viewers = i < 120 ? 100 : 10;
    return { ...summaryRow(liveId, start + i * MIN), officialViewerCount: viewers, peakConcurrentEstimate: viewers };
  };

  /**
   * 最後の 1 行だけ本番の書き手(appendBroadcastSessionSummarySample)で足し、上限を超えた古い行を本番どおり消させる
   * (1 行ずつ足すと 1 行ごとに 720 行を読み直して遅いので、手前の行はまとめて入れる)。
   * @param {string} liveId @param {number[]} starts @param {number} rows
   */
  async function writePrograms(liveId, starts, rows) {
    const all = starts.flatMap((start) => Array.from({ length: rows }, (_, i) => row(liveId, start, i)));
    const last = /** @type {any} */ (all.pop());
    const db = await openBroadcastSessionSummaryDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(BROADCAST_SUMMARY_STORE, 'readwrite');
      for (const r of all) tx.objectStore(BROADCAST_SUMMARY_STORE).add(r);
      tx.oncomplete = () => resolve(undefined);
      tx.onerror = () => reject(tx.error);
    });
    await appendBroadcastSessionSummarySample(db, last);
    db.close();
  }

  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('上限まで読めた ch… は、途中から先しか残っていないいちばん古い番組を配信数・平均・ギフトに入れない', async () => {
    await writePrograms(CH, weeks, ROWS);
    /** @type {Record<string, unknown>} */
    const store = {};
    giftAt(store, CH, '611', 700, weeks[0] + 200 * MIN); // 残った 90 行の中で投げられた
    giftAt(store, CH, '612', 300, weeks[3] + MIN);
    const { liveCount, html } = await buildMediaKitDocument(kitDeps({}, store));
    // 直す前は 4 配信(古い番組の 90 行を 1 配信)
    expect(liveCount).toBe(3);

    const db = await openBroadcastSessionSummaryDb();
    const stored = await listBroadcastSessionSummaryForLive(db, CH, 720);
    db.close();
    expect(stored).toHaveLength(720);
    const giftEventsByLive = { [CH]: readFullStoredGiftEvents(store[giftEventsStorageKey(CH)], undefined) };
    const [d30] = buildMediaKitStats({ summaryRows: stored, giftEventsByLive, nowMs: NOW, windowsDays: [30], rowCapPerLive: 720 }).windows;
    const full = (120 * 100 + 90 * 10) / ROWS;
    // 直す前は平均同接 (3×61.4+10)/4 ≈ 48.6・ギフト 1,000pt・2 件
    expect(d30.liveCount).toBe(3);
    expect(d30.avgConcurrent).toBeCloseTo(full, 10);
    expect([d30.giftPoints, d30.giftCount]).toEqual([300, 1]);
    expect(html).not.toContain('1,000');
  });

  it('上限に届いても番組が 1 つだけなら外さない(12 時間を超えた 1 回の配信)', async () => {
    await writePrograms(CH, [weeks[3]], 800);
    const { liveCount } = await buildMediaKitDocument(kitDeps({}, {}));
    expect(liveCount).toBe(1);
  });

  it('上限に届いていない ch… は今までどおり全部の番組を数える(3 週 × 210 行 = 3 配信)', async () => {
    await writePrograms(CH, weeks.slice(1), ROWS);
    const { liveCount } = await buildMediaKitDocument(kitDeps({}, {}));
    expect(liveCount).toBe(3);
  });

  it('lv… は上限に届いても今までどおり(切らない・外さない)', () => {
    const rows = Array.from({ length: 720 }, (_, i) => row('lv902', weeks[3] - 9 * 60 * MIN, i));
    const [d30] = buildMediaKitStats({ summaryRows: rows, nowMs: NOW, windowsDays: [30], rowCapPerLive: 720 }).windows;
    expect(d30.liveCount).toBe(1);
  });
});
