import { describe, it, expect } from 'vitest';
import { summarizeBroadcastTiming } from './broadcastReportSummary.js';
import { aggregateMarketingReport } from './marketingAggregate.js';
import {
  isViewerCommentRow,
  paceFromViewerComments,
  summarizeViewerCommentPace
} from './viewerCommentPace.js';

const LV = 'lv350000001';
const t0 = Date.UTC(2026, 11, 15, 12, 0, 0);

/** @param {number} sec @param {string} text @param {object} [extra] */
function row(sec, text, extra = {}) {
  return { liveId: LV, capturedAt: t0 + sec * 1000, text, userId: `u${sec}`, ...extra };
}

// 視聴者コメント 7 件は 1分〜4分24秒(3分24秒の区間)。来場通知は 0秒と 10分、ギフトは 12分に置き、
// 数えてしまうと区間と CPM がはっきり変わる並びにする。
const rows = [
  row(0, '「ニコニコ生放送」が好きな1人が来場しました'),
  row(60, 'こんばんは'),
  row(90, 'わこつ'),
  row(120, '888'),
  row(150, 'きたー'),
  row(200, 'かわいい'),
  row(230, 'ｗｗｗ'),
  row(264, 'またね'),
  row(600, '放送者のサポーターが1人来場しました'),
  row(720, 'ギフト', { ytKind: 'gift', ytAmountMicros: 1000000 })
];

describe('記録できた区間の長さと CPM（HTML レポートとマーケ分析で同じ決まり）', () => {
  it('同じ行なら、HTML レポートとマーケ分析の区間と CPM が一致する', () => {
    const report = summarizeBroadcastTiming({ snapshot: null, comments: rows });
    const mkt = aggregateMarketingReport(rows, LV);
    expect(Math.max(1, Math.round(report.durationMs / 60_000))).toBe(mkt.durationMinutes);
    expect(report.commentsPerMinute).toBe(mkt.commentsPerMinute);
  });

  it('来場通知とギフトの行は区間にも CPM にも入らない', () => {
    const report = summarizeBroadcastTiming({ snapshot: null, comments: rows });
    expect(report.firstCapturedAt).toBe(t0 + 60_000);
    expect(report.lastCapturedAt).toBe(t0 + 264_000);
    expect(report.durationMs).toBe(204_000);
    // 7 件 ÷ 3.4 分 = 2.058… → 小数1桁
    expect(report.commentsPerMinute).toBe(2.1);
    const mkt = aggregateMarketingReport(rows, LV);
    expect(mkt.durationMinutes).toBe(3);
    expect(mkt.commentsPerMinute).toBe(2.1);
  });

  it('1分未満の区間は1分として割る（一瞬に2件で 120 件/分 のような数字にしない）', () => {
    const p = paceFromViewerComments([row(0, 'a'), row(1, 'b')]);
    expect(p.durationMs).toBe(1000);
    expect(p.durationWholeMinutes).toBe(1);
    expect(p.commentsPerMinute).toBe(2);
  });

  it('空の行・来場通知・ギフトは視聴者コメントではない', () => {
    expect(isViewerCommentRow(row(1, 'こんばんは'))).toBe(true);
    expect(isViewerCommentRow(row(1, '   '))).toBe(false);
    expect(isViewerCommentRow(row(1, '放送者のサポーターが1人来場しました'))).toBe(false);
    expect(isViewerCommentRow(row(1, 'ギフト', { ytKind: 'gift' }))).toBe(false);
  });

  it('記録時刻の無い行は区間にも件数にも入らない・0件なら 0', () => {
    const p = summarizeViewerCommentPace([{ text: 'a', capturedAt: 0 }, row(30, 'b')]);
    expect(p.commentCount).toBe(1);
    expect(p.durationMs).toBe(0);
    expect(summarizeViewerCommentPace([]).commentsPerMinute).toBe(0);
  });
});
