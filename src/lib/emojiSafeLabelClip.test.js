import { describe, expect, it } from 'vitest';
import { buildOfficialNicoStatsStripDigest } from './officialNicoStatsStripDigest.js';
import { buildExternalLinksSectionHtml } from './externalLinksSectionHtml.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { aggregateMarketingReport } from './marketingAggregate.js';

/** 上位サロゲートの後ろに下位サロゲートが無い(=絵文字が途中で切れた)か */
const hasBrokenPair = (s) => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);

describe('イベント名・リンク名を短くしても絵文字を割らない', () => {
  it('本家寄せの帯: イベント名チップ・短い要約・全体の要約', () => {
    // 12・49 文字目でちょうど絵文字が切れる長さにする
    const title = `${'あ'.repeat(11)}🎉${'い'.repeat(36)}🎉${'う'.repeat(10)}`;
    const d = buildOfficialNicoStatsStripDigest({ liveId: 'lv1', officialNicoEventTitle: title });
    expect(d).not.toBeNull();
    expect(hasBrokenPair(d.eventTitle.text)).toBe(false);
    expect(hasBrokenPair(d.summaryText)).toBe(false);
    const d2 = buildOfficialNicoStatsStripDigest({ liveId: 'lv1', officialNicoEventTitle: `${'あ'.repeat(48)}🎉${'い'.repeat(10)}` });
    expect(hasBrokenPair(d2.eventTitle.text)).toBe(false);
  });

  it('外部リンクのチップ名(60文字超)', () => {
    const text = `${'あ'.repeat(56)}🎁${'い'.repeat(10)}`;
    const html = buildExternalLinksSectionHtml([{ text, href: 'https://example.com/a' }]);
    expect(html).toContain('…');
    expect(hasBrokenPair(html)).toBe(false);
  });

  it('分析ページの配信者の外部リンク(60文字超)', () => {
    const text = `${'あ'.repeat(56)}🎁${'い'.repeat(10)}`;
    const comments = [{ id: 'c1', liveId: 'lv900000000123', text: 'こんにちは', userId: 'u1', nickname: 'a', capturedAt: 1_700_000_000_000 }];
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'lv900000000123'), {
      commentsForAnalytics: comments,
      noopenerLinks: [{ text, href: 'https://example.com/a' }]
    });
    const i = html.indexOf('class="mkt-ext-link-chip"');
    expect(i).toBeGreaterThan(-1);
    expect(hasBrokenPair(html.slice(i, i + 400))).toBe(false);
  });
});
