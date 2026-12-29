import { Window } from 'happy-dom';
import { describe, it, expect } from 'vitest';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { aggregateMarketingReport } from './marketingAggregate.js';

/**
 * マーケ分析「コメント本文・属性の傾向」のカードに、開発用の名前(selfPosted・trim)を出さない。
 * 自分で送ったコメントは、HTML レポートの「自分のコメント」・横の欄の「自分のコメント」と同じ言葉で書く。
 */

/** @param {string} [platform] */
function sectionText(platform) {
  const base = Date.parse('2026-03-01T06:00:00.000Z');
  const comments = Array.from({ length: 40 }, (_, i) => ({
    id: `c${i}`,
    liveId: 'lv1',
    commentNo: String(100 + i),
    text: `  こんにちは ${i}  `,
    userId: `u${i % 8}`,
    nickname: `n${i % 8}`,
    capturedAt: base + i * 30_000,
    selfPosted: i % 10 === 0,
    ...(platform ? { platform } : {}),
  }));
  const report = aggregateMarketingReport(comments, 'lv1', { contentKind: 'live' });
  const html = buildMarketingDashboardHtml(report, {
    ...(platform ? { platform } : {}),
    commentsForAnalytics: comments,
    contentKind: 'live',
  });
  const w = new Window();
  w.document.write(html);
  const sec = w.document.getElementById('mkt-content');
  const text = sec ? sec.textContent.replace(/\s+/g, ' ').trim() : '';
  const labels = sec
    ? [...sec.querySelectorAll('.mkt-kpi__label')].map((el) => String(el.textContent))
    : [];
  return { text, labels };
}

describe('マーケ「コメント本文・属性の傾向」に開発用の名前を出さない', () => {
  it.each([undefined, 'youtube', 'twitch', 'tiktok', 'abema', 'showroom', 'kick', 'twitcasting'])(
    '%s: 自分で送ったコメントは「自分のコメント」と書き、selfPosted・trim を出さない',
    (platform) => {
      const { text, labels } = sectionText(platform);
      expect(text).toContain('コメント本文・属性の傾向');
      expect(labels).toContain('自分のコメント');
      expect(labels).toContain('平均文字数');
      expect(text).toContain('10%（4件）');
      expect(text).not.toContain('selfPosted');
      expect(text).not.toContain('自分投稿');
      expect(text).not.toContain('trim');
      // かっこの中に英字の開発用の名前(camelCase・小文字だけの語)を出さない
      expect(text).not.toMatch(/[（(][a-z][A-Za-z0-9_]*[）)]/);
    },
  );
});
