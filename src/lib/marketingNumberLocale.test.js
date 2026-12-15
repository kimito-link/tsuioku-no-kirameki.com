import { afterEach, describe, expect, it, vi } from 'vitest';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';

/**
 * レポートは日本語なので、件数の区切りは Chrome の言語がドイツ語などでも「1,234」にする。
 * 言語を指定しない toLocaleString() だけをドイツ語の区切り（1.234）に変えて確かめる。
 */
const T0 = Date.parse('2026-03-01T03:00:00.000Z');

function bigReportHtml() {
  const comments = Array.from({ length: 1234 }, (_, i) => ({
    id: `c${i}`,
    liveId: 'lv1',
    commentNo: String(1000 + i),
    text: `こんにちは ${i}`,
    userId: String(100000 + (i % 8)),
    nickname: `viewer-${i % 8}`,
    avatarUrl: '',
    capturedAt: T0 + (i % 60) * 60_000,
    vpos: 1000 + i * 40,
    is184: false,
    accountStatus: 1
  }));
  const report = aggregateMarketingReport(comments, 'lv1', { broadcasterUserId: '999' });
  return buildMarketingDashboardHtml(report, { commentsForAnalytics: comments, broadcastTitle: 't', programStartAtMs: T0 });
}

describe('マーケレポートの件数の区切りはブラウザの言語に左右されない', () => {
  afterEach(() => vi.restoreAllMocks());

  it('ドイツ語のブラウザでも総コメント数は「1,234」', () => {
    const orig = Number.prototype.toLocaleString;
    vi.spyOn(Number.prototype, 'toLocaleString').mockImplementation(function (locales, opts) {
      return orig.call(this, locales === undefined ? 'de-DE' : locales, opts);
    });
    const html = bigReportHtml();
    expect(html).toContain('1,234');
    expect(html).not.toMatch(/1\.234(件|<)/);
  });
});
