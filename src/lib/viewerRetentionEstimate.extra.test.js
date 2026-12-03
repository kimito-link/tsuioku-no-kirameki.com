import { describe, it, expect } from 'vitest';
import { estimateViewerRetention, formatRecordingWindowNote } from './viewerRetentionEstimate.js';
import { buildViewerRetentionSectionHtml } from './viewerRetentionSectionHtml.js';
const T0 = 1800000000000;
const MIN = 60000;
const row = (at, userId = 'fictional') => ({ userId, nickname: '架空の人', text: '架空のテスト文', capturedAt: at });
const estimate = (prefix, span, known = true) => estimateViewerRetention([row(T0 + prefix), row(T0 + prefix + span)], known ? { programStartAtMs: T0 } : {});

describe('記録窓の境界と未計測', () => {
  it.each([null, undefined, [], [row(NaN)], [row(Infinity)], [row(null)]])('有効なコメントが無い場合は判定しない', (comments) => {
    const e = estimateViewerRetention(comments);
    expect(e.ok).toBe(false);
    expect(e.totalUsers).toBe(0);
    expect(e.users).toEqual([]);
    expect([e.stayedPct, e.avgRetentionPct, e.fromStartStayedPct]).toEqual([0, 0, 0]);
    expect(buildViewerRetentionSectionHtml(e)).toBe('');
  });
  it.each([[6 * MIN - 1, false], [6 * MIN, true], [6 * MIN + 1, true]])('未知の番組開始では記録の6分境界 %s', (span, ok) => {
    const e = estimate(0, span, false);
    expect(e.ok).toBe(ok);
    expect(e.startSource).toBe('first_comment');
    expect(e.durationMs).toBe(span);
    if (!ok) expect(buildViewerRetentionSectionHtml(e)).toContain('—（記録が短いため判定できません）');
  });
  it.each([[12 * MIN - 1, false], [12 * MIN, true], [12 * MIN + 1, true]])('2時間番組の記録窓10%%境界 %s', (span, ok) => {
    const e = estimate(120 * MIN - span, span);
    expect(e.partialRecording).toBe(true);
    expect(e.startSource).toBe('recording');
    expect(e.ok).toBe(ok);
    expect(e.durationMs).toBe(span);
    if (!ok) {
      const html = buildViewerRetentionSectionHtml(e);
      expect(html.match(/—（記録が短いため判定できません）/g)).toHaveLength(3);
      expect(html).not.toMatch(/>100%<|NaN|Infinity/);
    }
  });
  it('途中記録の6分境界と、静かな序盤の扱いを維持する', () => {
    expect(estimate(6 * MIN - 1, 6 * MIN).startSource).toBe('program');
    expect(estimate(6 * MIN, 6 * MIN).startSource).toBe('recording');
    expect(estimate(10 * MIN, 60 * MIN).startSource).toBe('program');
    const e = estimate(120 * MIN, 120 * MIN);
    expect(e.ok).toBe(true);
    expect(e.startSource).toBe('recording');
    expect(e.stayedPct).toBe(100);
    expect(e.avgRetentionPct).toBe(100);
    expect(e.recordingNote).toBe('記録は2時間〜の約2時間です');
  });
  it('1件だけ・同時刻は判定せず、入力順を変えても結果は同じ', () => {
    expect(estimate(60 * MIN, 0).ok).toBe(false);
    const comments = [row(T0), row(T0 + 60 * MIN)];
    expect(estimateViewerRetention(comments)).toEqual(estimateViewerRetention([...comments].reverse()));
  });
  it('巨大な有限時刻でも割合は有限で0〜100に収まる', () => {
    const e = estimateViewerRetention([row(1), row(Number.MAX_VALUE)]);
    expect(e.ok).toBe(true);
    expect(e.durationMs).toBe(Number.MAX_VALUE);
    for (const pct of [e.stayedPct, e.avgRetentionPct, e.fromStartStayedPct, ...e.users.map((u) => u.retentionPct)]) {
      expect(Number.isFinite(pct)).toBe(true);
      expect(pct).toBeGreaterThanOrEqual(0);
      expect(pct).toBeLessThanOrEqual(100);
    }
  });
  it.each([[1, Infinity, Infinity], [Infinity, Infinity, Infinity], [1, 2, Infinity], [NaN, 2, 3], [1, NaN, 3], [1, 2, NaN], [null, 2, 3], [1, 0, 3], [1, 3, 2]])('無効な記録時刻 %s/%s/%s の説明は出さない', (program, start, end) => {
    expect(formatRecordingWindowNote(program, start, end)).toBe('');
  });
  it('正常な記録窓の文言を維持する', () => {
    expect(formatRecordingWindowNote(T0, T0 + 353 * MIN, T0 + 360 * MIN)).toBe('記録は5時間53分〜の約7分です');
  });
});
