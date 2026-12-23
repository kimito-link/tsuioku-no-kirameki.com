import { describe, expect, it } from 'vitest';
import {
  buildMarketingEmbedScriptInnerText,
  slimMarketingReportForHeavyEmbed
} from './marketingReportEmbed.js';

describe('marketingReportEmbed heavy slim', () => {
  it('slimMarketingReportForHeavyEmbed は allNumericCommenters を cap する', () => {
    const numeric = Array.from({ length: 300 }, (_, i) => ({
      userId: String(1000 + i),
      nickname: `u${i}`,
      count: 300 - i,
      avatarUrl: ''
    }));
    const slim = slimMarketingReportForHeavyEmbed(
      { liveId: 'lv1', topUsers: [], allNumericCommenters: numeric },
      { maxNumericCommenters: 200 }
    );
    expect(slim.allNumericCommenters).toHaveLength(200);
  });

  it('buildMarketingEmbedScriptInnerText に slimForHeavyExport フラグ', () => {
    const json = buildMarketingEmbedScriptInnerText(
      {
        liveId: 'lv350663807',
        topUsers: [],
        allNumericCommenters: Array.from({ length: 250 }, (_, i) => ({
          userId: String(i),
          nickname: 'n',
          count: 1
        }))
      },
      { slimForHeavyExport: true, maxNumericCommenters: 50 }
    );
    const parsed = JSON.parse(json);
    expect(parsed.slimForHeavyExport).toBe(true);
    expect(parsed.report.allNumericCommenters.length).toBe(50);
  });

  it('縮めて人が減ったときだけ CSV 用の全員分(commenterFollowCsv)を足す。共有向けと縮めないときは足さない', () => {
    const report = {
      liveId: 'lv1',
      topUsers: [],
      allNumericCommenters: Array.from({ length: 30 }, (_, i) => ({ userId: String(100 + i), nickname: 'n', count: 30 - i }))
    };
    const slim = JSON.parse(buildMarketingEmbedScriptInnerText(report, { slimForHeavyExport: true, maxNumericCommenters: 10 }));
    expect(slim.report.allNumericCommenters).toHaveLength(10);
    expect(slim.commenterFollowCsv.columns[0]).toBe('userId');
    expect(slim.commenterFollowCsv.rows).toHaveLength(30);
    const notCut = JSON.parse(buildMarketingEmbedScriptInnerText(report, { slimForHeavyExport: true, maxNumericCommenters: 50 }));
    expect(notCut.commenterFollowCsv).toBeUndefined();
    const masked = JSON.parse(
      buildMarketingEmbedScriptInnerText(report, { slimForHeavyExport: true, maxNumericCommenters: 10, maskShareLabels: true })
    );
    expect(masked.commenterFollowCsv).toBeUndefined();
  });
});
