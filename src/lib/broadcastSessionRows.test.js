import { describe, expect, it, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import {
  BROADCAST_SUMMARY_MAX_PER_LIVE,
  appendBroadcastSessionSummarySample,
  listBroadcastSessionSummaryForLive,
  openBroadcastSessionSummaryDb
} from './broadcastSessionSummaryDb.js';
import {
  BROADCAST_CH_SESSION_GAP_MS,
  isOldestBroadcastSessionCut,
  latestBroadcastSessionComments,
  latestBroadcastSessionRows,
  splitBroadcastSessionRows
} from './broadcastSessionRows.js';
import { loadLastBroadcastSession } from './loadLastBroadcastSummary.js';
import { analyzeAudienceEngagementGap } from './audienceEngagementGap.js';
import { buildMediaKitStats } from './mediaKitStats.js';

// ch…(チャンネル放送)の行は同じ ch… に毎週別の番組が積まれる(chStorageLiveId.js の前の記録・番組が決まらないときの退避)。
//   popup の「前回の配信」カード(#1733)は今週の番組の行だけを見るが、HTML レポート・マーケ・メディアキットは ch… の全部の行を読み、
//   先週の番組の来場者数 9,999 を今週の値(320)として出していた。

const T0 = new Date('2026-12-20T21:00:00').getTime();
const MIN = 60_000;
const WEEK = 7 * 24 * 60 * MIN;
const CH = 'ch2600001';

/**
 * @param {number} at
 * @param {number|null} visitors
 * @param {number|null} official
 * @param {number} stored
 */
function row(at, visitors, official, stored) {
  return {
    liveId: CH,
    capturedAt: at,
    watchUrl: `https://live.nicovideo.jp/watch/${CH}`,
    recording: true,
    commentStorageCount: stored,
    uniqueKnownCommenters: 12,
    giftUserCount: 0,
    officialCommentCount: official,
    officialCaptureRatio: null,
    peakConcurrentEstimate: null,
    officialViewerCount: null,
    viewerCountFromDom: visitors
  };
}

// 書き込まれた順(先週の番組 → 今週の番組)。手元の記録件数は ch… の保存キーに積み上がる。
const LAST_WEEK = [row(T0 - WEEK, 4000, 50, 40), row(T0 - WEEK + 60 * MIN, 9999, 58, 60)];
const THIS_WEEK = [row(T0, 300, 10, 70), row(T0 + MIN, 320, 20, 75)];

describe('splitBroadcastSessionRows / latestBroadcastSessionRows', () => {
  it('lv… は 1 番組 1 ID なので切らない(間が 1 週間空いても 1 回)', () => {
    const rows = [{ capturedAt: 3 * WEEK }, { capturedAt: WEEK }];
    expect(splitBroadcastSessionRows(rows, 'lv1')).toEqual([[{ capturedAt: WEEK }, { capturedAt: 3 * WEEK }]]);
  });

  it('ch… は前の行から 6 時間より空いたところで切る(ちょうど 6 時間は同じ配信)', () => {
    const a = { capturedAt: 1 };
    const b = { capturedAt: 1 + BROADCAST_CH_SESSION_GAP_MS };
    const c = { capturedAt: 2 + 2 * BROADCAST_CH_SESSION_GAP_MS };
    expect(splitBroadcastSessionRows([c, a, b], 'CH5')).toEqual([[a, b], [c]]);
    expect(latestBroadcastSessionRows([c, a, b], 'ch5')).toEqual([c]);
  });

  it('時刻の無い行は落とす・行が無ければ空', () => {
    expect(splitBroadcastSessionRows([null, { capturedAt: 0 }, { capturedAt: NaN }, {}], CH)).toEqual([]);
    expect(latestBroadcastSessionRows(null, CH)).toEqual([]);
  });
});

describe('ch… の HTML レポート・メディアキットが先週の番組の行を混ぜない(IDB から読む本番の順)', () => {
  beforeEach(() => {
    globalThis.indexedDB = new IDBFactory();
  });

  it('レポートの来場者数・公式コメント数が popup の前回の配信カードと同じ今週の値', async () => {
    const db = await openBroadcastSessionSummaryDb();
    for (const r of [...LAST_WEEK, ...THIS_WEEK]) await appendBroadcastSessionSummarySample(db, /** @type {any} */ (r));
    const popup = await loadLastBroadcastSession(db, CH, async () => ({}));
    const stored = await listBroadcastSessionSummaryForLive(db, CH, BROADCAST_SUMMARY_MAX_PER_LIVE);
    db.close();

    /** @param {unknown[]} samples */
    const report = (samples) => analyzeAudienceEngagementGap({ liveId: CH, comments: [], samples, snapshot: null }, { liveId: CH });
    // 直す前のレポートは ch… の全部の行を読んでいた
    expect(report(stored).totalVisitors).toBe(9999);
    expect(report(stored).officialCommentCount).toBe(58);

    const fixed = report(latestBroadcastSessionRows(stored, CH));
    expect(popup.visitors).toBe(320);
    expect(fixed.totalVisitors).toBe(popup.visitors);
    expect(fixed.officialCommentCount).toBe(popup.officialCommentCount);
    expect(fixed.officialCommentCount).toBe(20);
  });

  it('メディアキットは先週と今週を別の配信として数える(来場は足し算・配信時間は 1 週間にしない・記録件数は二重に数えない)', async () => {
    const db = await openBroadcastSessionSummaryDb();
    for (const r of [...LAST_WEEK, ...THIS_WEEK]) await appendBroadcastSessionSummarySample(db, /** @type {any} */ (r));
    const stored = await listBroadcastSessionSummaryForLive(db, CH, 200);
    db.close();

    const kit = buildMediaKitStats({ summaryRows: stored, nowMs: T0 + 60 * MIN, windowsDays: [30] }).windows[0];
    expect(kit.liveCount).toBe(2);
    expect(kit.visitors).toEqual({ total: 9999 + 320, average: (9999 + 320) / 2 });
    // 先週 max(公式58, 記録60)=60、今週 max(公式20, 記録75-60=15)=20
    expect(kit.comments).toBe(80);
    // 配信時間は先週 60 分 + 今週 1 分(直す前は 1 週間ぶんで割っていた)
    expect(kit.chatRatePerMin).toBeCloseTo(80 / 61, 10);
  });

  it('lv… のメディアキットは今までどおり(1 回の配信・記録件数をそのまま使う)', () => {
    const lvRows = [...LAST_WEEK, ...THIS_WEEK].map((r) => ({ ...r, liveId: 'lv349876543' }));
    const kit = buildMediaKitStats({ summaryRows: lvRows, nowMs: T0 + 60 * MIN, windowsDays: [30] }).windows[0];
    expect(kit.liveCount).toBe(1);
    expect(kit.visitors).toEqual({ total: 9999, average: 9999 });
    expect(kit.comments).toBe(75);
  });
});

describe('配線: HTML レポートとマーケが IDB の行を最新の配信に切ってから使う', () => {
  it('htmlReportDocument.js', () => {
    const src = readFileSync(new URL('../extension/popup/report/htmlReportDocument.js', import.meta.url), 'utf8');
    expect(src).toContain('return latestBroadcastSessionRows(await listBroadcastSessionSummaryForLive(db, lidForSummary, BROADCAST_SUMMARY_MAX_PER_LIVE), lidForSummary);');
    expect(src).toContain("samples: sessionSummaryRows,");
  });

  it('marketing-export-entry.js', () => {
    const src = readFileSync(new URL('../extension/marketing-export-entry.js', import.meta.url), 'utf8');
    expect(src).toContain('return latestBroadcastSessionRows(await listBroadcastSessionSummaryForLive(db, lid, BROADCAST_SUMMARY_MAX_PER_LIVE), lid);');
  });
});

describe('前回の配信カードの切り方の定数', () => {
  it('LAST_BROADCAST_CH_SESSION_GAP_MS は正本と同じ 6 時間', async () => {
    const { LAST_BROADCAST_CH_SESSION_GAP_MS } = await import('./loadLastBroadcastSummary.js');
    expect(LAST_BROADCAST_CH_SESSION_GAP_MS).toBe(BROADCAST_CH_SESSION_GAP_MS);
    expect(BROADCAST_CH_SESSION_GAP_MS).toBe(6 * 60 * 60 * 1000);
  });
});

describe('latestBroadcastSessionComments(書き出しのコメントを今の番組だけにする)', () => {
  /** @param {number} at @param {string} text */
  const c = (at, text) => ({ text, capturedAt: at });

  it('ch… は前の行から 6 時間より空いたところで切り、今の番組の行だけを保存の順のまま返す', () => {
    const rows = [c(T0 - WEEK, '先週1'), c(T0 - WEEK + MIN, '先週2'), c(T0 + 2 * MIN, '今週2'), c(T0, '今週1')];
    expect(latestBroadcastSessionComments(rows, CH).map((r) => r.text)).toEqual(['今週2', '今週1']);
  });

  it('番組の途中で 6 時間までの間が空いても、今の番組の行は落とさない', () => {
    const rows = [c(T0, '始め'), c(T0 + BROADCAST_CH_SESSION_GAP_MS, 'ちょうど 6 時間後'), c(T0 + BROADCAST_CH_SESSION_GAP_MS + MIN, '最後')];
    expect(latestBroadcastSessionComments(rows, CH)).toBe(rows);
  });

  it('時刻の読めない行はどの番組か決められないので残す', () => {
    const rows = [c(T0 - WEEK, '先週'), { text: '「ゲーム」が好きな1人が来場しました' }, c(T0, '今週')];
    expect(latestBroadcastSessionComments(rows, CH).map((r) => r.text)).toEqual(['「ゲーム」が好きな1人が来場しました', '今週']);
  });

  it('lv… や放送 ID が無いときは受け取った配列をそのまま返す', () => {
    const rows = [c(T0 - WEEK, '先週'), c(T0, '今週')];
    expect(latestBroadcastSessionComments(rows, 'lv349876543')).toBe(rows);
    expect(latestBroadcastSessionComments(rows, '')).toBe(rows);
    expect(latestBroadcastSessionComments([], CH)).toEqual([]);
  });
});

describe('isOldestBroadcastSessionCut(記録の上限で前の方が消えたいちばん古い番組)', () => {
  it('ch… で上限まで読めて番組が 2 つ以上のときだけ true', () => {
    expect(isOldestBroadcastSessionCut('ch2525', 4, 720, 720)).toBe(true);
    expect(isOldestBroadcastSessionCut('CH2525', 2, 721, 720)).toBe(true);
    expect(isOldestBroadcastSessionCut('ch2525', 1, 720, 720)).toBe(false); // 12 時間を超えた 1 回の配信
    expect(isOldestBroadcastSessionCut('ch2525', 3, 630, 720)).toBe(false); // 上限に届いていない
    expect(isOldestBroadcastSessionCut('lv349876543', 2, 720, 720)).toBe(false); // lv… は切らない
    expect(isOldestBroadcastSessionCut('ch2525', 4, 720, undefined)).toBe(false); // 上限が分からなければ外さない
  });
});
