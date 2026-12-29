// YouTube のマーケ分析レポートで、同じ金額が「スーパーチャット ￥5,000」「約¥8,300」「5,000円」と違う書き方で並んでいた。
//   出すときだけ「5,000円」「5 USD」「約8,300円」にそろえる。保存した行と、視聴者が書いた文は変えない。
import { describe, expect, it } from 'vitest';
import { reportMoneyText, withReportMoneyText } from './reportMoneyText.js';
import { ytRecordToNicoEntry } from '../../extension-youtube/src/ytNicoShim.js';
import { buildYtGiftBags } from '../../extension-youtube/src/ytGiftToNico.js';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';

describe('reportMoneyText', () => {
  it.each([
    ['約¥8,300', '約8,300円'],
    ['約¥56（ほか 1件は金額不明）', '約56円（ほか 1件は金額不明）'],
    ['スーパーチャット ￥5,000', 'スーパーチャット 5,000円'],
    ['スーパーチャット $12.50', 'スーパーチャット 12.5 USD'],
    ['スーパーステッカー ￥320', 'スーパーステッカー 320円'],
    ['￥200のスーパーチャット', '200円のスーパーチャット'],
    ['₩20,000のスーパーチャット', '20,000 KRWのスーパーチャット'],
  ])('%s → %s', (from, to) => expect(reportMoneyText(from)).toBe(to));

  it.each(['¥300のりんごを買った', 'スーパーチャット ありがとう', '最高のスーパーチャット', '—', '約1,500pt', '', 'ギフトサブ 5件'])(
    '追憶が組み立てた金額の文でなければそのまま: %s', (s) => expect(reportMoneyText(s)).toBe(s));

  it('ふつうのコメントは、同じ字でも変えない。元の行は書き換えない', () => {
    const chat = { ytKind: 'text', text: '￥200のスーパーチャット' };
    const paid = { ytKind: 'superchat', text: '￥200のスーパーチャット' };
    const out = withReportMoneyText([chat, paid]);
    expect(out[0]).toBe(chat);
    expect(out[1].text).toBe('200円のスーパーチャット');
    expect(paid.text).toBe('￥200のスーパーチャット');
  });
});

describe('YouTube のマーケ分析レポート全体', () => {
  it('どの章にも「￥」「¥」が残らない(視聴者が書いた文の中だけは残る)', () => {
    const T = Date.parse('2026-12-16T11:00:00Z');
    const LV = 'yt.abcdefghijk';
    /** @type {any[]} */
    const recs = Array.from({ length: 30 }, (_, i) => ({ id: `c${i}`, channelId: `UC${String(i % 3).padStart(22, 'a')}`, name: `v${i % 3}`, text: 'こんばんは', kind: 'text', recordedAt: T + i * 20_000 }));
    recs.push(
      { id: 's1', channelId: `UC${'x'.repeat(22)}`, name: 'g1', text: '￥5,000のスーパーチャット', kind: 'superchat', amount: 5000, currency: 'JPY', recordedAt: T + 180_000 },
      { id: 's2', channelId: `UC${'x'.repeat(22)}`, name: 'g1', text: 'nice', kind: 'superchat', amount: 5, currency: 'USD', recordedAt: T + 200_000 },
      { id: 's3', channelId: `UC${'y'.repeat(22)}`, name: 'g2', text: '', kind: 'sticker', amount: 320, currency: 'JPY', recordedAt: T + 220_000 },
    );
    const comments = recs.map((r, i) => ytRecordToNicoEntry(r, i, LV, r.channelId, i));
    const bags = buildYtGiftBags(comments, LV, { startedAt: T, now: T + 3_600_000 });
    for (const maskShareLabels of [false, true]) {
      const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, LV), {
        platform: 'youtube', commentsForAnalytics: comments, giftSubAppHistory: bags.subApp, giftEvents: bags.giftEvents, programStartAtMs: T, maskShareLabels,
      });
      const shown = html.replace(/<(style|script)[\s\S]*?<\/\1>/g, '').replace(/<[^>]*>/g, '\n');
      expect(shown.split('\n').filter((l) => /[¥￥]|\$\d|USD \d/.test(l))).toEqual([]);
      expect(shown).toContain('スーパーチャット 5,000円');
      expect(shown).toContain('スーパーチャット 5 USD');
      expect(shown).toMatch(/約[\d,]+円/);
    }
  });
});
