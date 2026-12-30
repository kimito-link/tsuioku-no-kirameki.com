/** @vitest-environment happy-dom */
// YouTube の「スーパーチャットとメンバーの時刻」で、金額が通貨コードのまま「20:12 に スーパーチャット JPY 500」と出ていた。
//   同じレポートの「この配信で届いた応援」(運営者向けの章)は同じスパチャを「500円」「5 USD」と書いている。
//   金額の書き方はその章の単位(marketingOperatorReport.js の currencyUnit)を使ってそろえる。
//   記録の通り道: 金額の文字(parsePurchaseAmount) → 記録の行(ytRecordToNicoEntry) → 集計 → マーケHTML。
import { describe, it, expect } from 'vitest';
import { parsePurchaseAmount } from '../purchaseAmount.js';
import { ytRecordToNicoEntry } from '../../../extension-youtube/src/ytNicoShim.js';
import { aggregateMarketingReport } from '../marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../marketingChartsHtml.js';

const T0 = Date.parse('2026-12-16T11:00:00Z'); // 20:00 JST

/**
 * @param {string} platform
 * @param {Array<{ amount: string | number, currency?: string, min: number }>} paid
 */
function marketingDom(platform, paid) {
  const yt = platform === 'youtube';
  const lv = yt ? 'yt.abcdefghijk' : 'tw.rinkch.981429131600';
  const pre = yt ? 'UC' : 'tw:';
  /** @type {any[]} */
  const recs = [];
  for (let i = 0; i < 30; i += 1) {
    recs.push({ id: `c${i}`, channelId: `${pre}${yt ? String(i % 3).padStart(22, 'a') : `v${i % 3}`}`, name: `v${i % 3}`, text: ['こんばんは', 'www', 'がんばれ'][i % 3], kind: 'text', recordedAt: T0 + i * 20_000 });
  }
  paid.forEach((p, j) => {
    const parsed = typeof p.amount === 'string' ? parsePurchaseAmount(p.amount) : { amount: p.amount, currency: p.currency || '' };
    recs.push({ id: `s${j}`, channelId: `${pre}${yt ? `s${j}`.padStart(22, 'b') : `g${j}`}`, name: `g${j}`, text: 'おめでとう', kind: 'superchat', amount: parsed.amount, currency: parsed.currency, recordedAt: T0 + p.min * 60_000 });
  });
  const comments = recs.map((r, i) => ytRecordToNicoEntry(r, i, lv, r.channelId, i));
  const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, lv), { platform, commentsForAnalytics: comments, programStartAtMs: T0 });
  document.body.innerHTML = html;
  return document;
}

/** @param {Document} doc @param {string} id */
function lines(doc, id) {
  return [...doc.querySelectorAll(`#${id} li`)].map((li) => String(li.textContent || '').trim());
}

describe('YouTube「スーパーチャットとメンバーの時刻」の金額', () => {
  it('￥500 は「500円」(同じレポートの応援の章と同じ書き方)', () => {
    const doc = marketingDom('youtube', [{ amount: '￥500', min: 12 }]);
    const moments = lines(doc, 'mkt-streamer-moments');
    expect(moments).toContain('20:12 に スーパーチャット 500円（この分の記録）');
    expect(moments.join('\n')).not.toContain('JPY');
    // 運営者向けの章は前から「500円」
    expect(doc.querySelector('#mkt-op-thanks')?.textContent).toContain('500円');
  });

  it('￥10,000 は桁区切り付きの「10,000円」', () => {
    const doc = marketingDom('youtube', [{ amount: '￥10,000', min: 12 }]);
    expect(lines(doc, 'mkt-streamer-moments')).toContain('20:12 に スーパーチャット 10,000円（この分の記録）');
  });

  it('同じ分の ￥500 と ￥1,000 は合計の「1,500円」', () => {
    const doc = marketingDom('youtube', [{ amount: '￥500', min: 12 }, { amount: '￥1,000', min: 12 }]);
    expect(lines(doc, 'mkt-streamer-moments')).toContain('20:12 に スーパーチャット 1,500円（この分の記録）');
  });

  it('円以外は運営者向けの章と同じ「5 USD」「1.23 EUR」「1,000 KRW」「150 TWD」', () => {
    const doc = marketingDom('youtube', [
      { amount: '$5.00', min: 12 },
      { amount: '€1,23', min: 15 },
      { amount: '₩1,000', min: 18 },
      { amount: 'NT$150.00', min: 21 },
    ]);
    const moments = lines(doc, 'mkt-streamer-moments');
    expect(moments).toEqual(expect.arrayContaining([
      '20:12 に スーパーチャット 5 USD（この分の記録）',
      '20:15 に スーパーチャット 1.23 EUR（この分の記録）',
      '20:18 に スーパーチャット 1,000 KRW（この分の記録）',
      '20:21 に スーパーチャット 150 TWD（この分の記録）',
    ]));
    const op = String(doc.querySelector('#mkt-op-thanks')?.textContent || '');
    for (const t of ['5 USD', '1.23 EUR', '1,000 KRW', '150 TWD']) expect(op).toContain(t);
  });

  it('Twitch の Bits の行も同じ「500 Bits」(fixedUnitMomentAmount.test.js)', () => {
    const doc = marketingDom('twitch', [{ amount: 500, currency: 'BITS', min: 12 }]);
    expect(lines(doc, 'mkt-streamer-moments')).toContain('20:12 に 500 Bits（この分の記録）');
  });
});
