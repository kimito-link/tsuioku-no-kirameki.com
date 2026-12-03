import { describe, it, expect } from 'vitest';
import {
  analyzeAudienceEngagementGap,
  computeCommentParticipationPct,
  formatAudienceShareSubtext,
  formatParticipationPct,
  resolveAudienceWholeSize,
} from './audienceEngagementGap.js';

const t = Date.parse('2026-05-29T12:00:00.000Z');

describe('analyzeAudienceEngagementGap', () => {
  it('来場が多くコメントが少ない状態を silent-crowd と判定する', () => {
    const comments = Array.from({ length: 60 }, (_, i) => ({
      liveId: 'lv1',
      text: `c${i}`,
      userId: String(1000 + (i % 12)),
      capturedAt: t + i
    }));
    const out = analyzeAudienceEngagementGap({
      liveId: 'lv1',
      visitorCount: 1200,
      officialCommentCount: 60,
      comments
    });

    expect(out.level).toBe('silent-crowd');
    expect(out.commentsPer100Visitors).toBe(5);
    expect(out.uniqueCommentersPer100Visitors).toBe(1);
    expect(out.commentParticipationPct).toBe(1);
    expect(out.silentVisitorEstimate).toBe(1188);
    expect(out.insightLines.join('\n')).toContain('静かな観客');
  });

  it('来場に対してコメント反応が十分なら healthy', () => {
    const comments = Array.from({ length: 160 }, (_, i) => ({
      liveId: 'lv1',
      text: `c${i}`,
      userId: String(1000 + (i % 80)),
      capturedAt: t + i
    }));
    const out = analyzeAudienceEngagementGap({
      liveId: 'lv1',
      snapshot: { viewerCountFromDom: 200, officialCommentCount: 180 },
      comments
    });

    expect(out.level).toBe('healthy');
    expect(out.commentsPer100Visitors).toBe(90);
    expect(out.uniqueCommentersPer100Visitors).toBe(40);
  });

  it('時系列サンプルから来場増・コメント伸び悩み区間を返す', () => {
    const out = analyzeAudienceEngagementGap({
      liveId: 'lv1',
      samples: [
        { liveId: 'lv1', capturedAt: t, viewerCountFromDom: 100, officialCommentCount: 20 },
        { liveId: 'lv1', capturedAt: t + 60_000, viewerCountFromDom: 500, officialCommentCount: 25 },
        { liveId: 'lv1', capturedAt: t + 120_000, viewerCountFromDom: 560, officialCommentCount: 70 }
      ]
    });

    expect(out.totalVisitors).toBe(560);
    expect(out.officialCommentCount).toBe(70);
    expect(out.quietAudienceWindows).toEqual([
      {
        startAt: t,
        endAt: t + 60_000,
        visitorDelta: 400,
        commentDelta: 5,
        commentsPer100NewVisitors: 1.25
      }
    ]);
  });

  it('配信者本人と別 liveId のコメントを除外して recorded を計算する', () => {
    const out = analyzeAudienceEngagementGap(
      {
        liveId: 'lv1',
        visitorCount: 100,
        comments: [
          { liveId: 'lv1', text: 'viewer', userId: '111' },
          { liveId: 'lv1', text: 'caster', userId: '999' },
          { liveId: 'lv2', text: 'other', userId: '222' }
        ]
      },
      { broadcasterUserId: '999' }
    );

    expect(out.recordedCommentCount).toBe(1);
    expect(out.uniqueCommenters).toBe(1);
    expect(out.recordedCommentsPer100Visitors).toBe(1);
  });

  it('匿名(a:hash)もコメントした人数に含める・同一 a:hash は1人', () => {
    const out = analyzeAudienceEngagementGap({
      liveId: 'lv1',
      visitorCount: 100,
      comments: [
        { liveId: 'lv1', text: 'c1', userId: 'a:hashA' },
        { liveId: 'lv1', text: 'c2', userId: 'a:hashA' }, // 同一人物
        { liveId: 'lv1', text: 'c3', userId: 'a:hashB' },
        { liveId: 'lv1', text: 'c4', userId: '12345' } // 数値ID
      ]
    });
    // a:hashA(1) + a:hashB(1) + 12345(1) = 3 人(以前は数値の1人だけだった)
    expect(out.uniqueCommenters).toBe(3);
    expect(out.recordedCommentCount).toBe(4);
  });
});

describe('コメント参加率の表示', () => {
  it('分母が 0・NaN・Infinity・未計測なら — を出し、0% と混ぜない', () => {
    expect(formatParticipationPct(568, 0)).toBe('—');
    expect(formatParticipationPct(568, null)).toBe('—');
    expect(formatParticipationPct(568, undefined)).toBe('—');
    expect(formatParticipationPct(568, Number.NaN)).toBe('—');
    expect(formatParticipationPct(1, Number.POSITIVE_INFINITY)).toBe('—');
    expect(formatParticipationPct(Number.POSITIVE_INFINITY, 100)).toBe('—');
    expect(formatParticipationPct(0, 100)).toBe('0%');
    expect(formatAudienceShareSubtext(10, { count: 0, label: '来場', unit: '人' })).toBe('—');
    expect(formatAudienceShareSubtext(10, null)).toBe('—');
  });

  it('来場があれば来場を分母にし、無ければ視聴者数の山を使う', () => {
    expect(resolveAudienceWholeSize({ visitorCount: 6052, concurrentPeak: 67112 })).toEqual({
      count: 6052,
      key: 'visitors',
      label: '来場',
      unit: '人',
    });
    expect(formatAudienceShareSubtext(180, resolveAudienceWholeSize({ visitorCount: 6052 }))).toBe(
      '来場 6,052人のうち 2.97%',
    );
    expect(computeCommentParticipationPct(180, 6052)).toBe(2.97);

    const kick = resolveAudienceWholeSize({ concurrentPeak: 67112, concurrentLabel: '視聴者数' });
    expect(kick).toEqual({ count: 67112, key: 'concurrent', label: '視聴者数の山', unit: '人' });
    expect(formatAudienceShareSubtext(568, kick)).toBe('視聴者数の山 67,112人のうち 0.85%');
    expect(formatParticipationPct(568, 67112)).toBe('0.85%');
  });

  it('再生数などページの数が取れていれば、視聴者数の山より先に使う', () => {
    const whole = resolveAudienceWholeSize({
      pageViews: 12345,
      viewsLabel: '再生数',
      concurrentPeak: 100,
    });
    expect(whole.key).toBe('views');
    expect(formatAudienceShareSubtext(1, whole)).toBe('再生数 12,345のうち 0.01%');
  });
});
