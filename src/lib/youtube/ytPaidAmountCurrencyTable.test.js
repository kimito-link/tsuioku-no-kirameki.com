import { describe, it, expect } from 'vitest';
import { parsePurchaseAmount } from './ytChatParse.js';
import { parseYtPaidCommentAmount } from './ytVideoWatchMeta.js';
import { ytPaidAmountJpyForSort } from './ytSupportRanking.js';
import { buildYtUserLaneTiers } from './ytUserLaneTiers.js';
import { jpyPerCurrencyUnit } from '../estimatedViewerSpend.js';

// ライブチャット(スパチャ・ステッカー)と動画のスーパーサンクスは、同じ1つの表で金額を読む
const TABLE = /** @type {const} */ ([
  ['NT$150.00', 150, 'TWD'],
  ['HK$20.00', 20, 'HKD'],
  ['CA$5.00', 5, 'CAD'],
  ['A$2.00', 2, 'AUD'],
  ['MX$50.00', 50, 'MXN'],
  ['R$10,00', 10, 'BRL'],
  ['₩1,000', 1000, 'KRW'],
  ['₹100.00', 100, 'INR'],
  ['SGD 20.00', 20, 'SGD'],
  ['500 JPY', 500, 'JPY'],
  ['20.00 SGD', 20, 'SGD'],
  ['￥1,000', 1000, 'JPY'],
  ['¥1,000', 1000, 'JPY'],
  ['¥500.00', 500, 'JPY'],
  ['€1,234.56', 1234.56, 'EUR'],
  ['1.234,56 €', 1234.56, 'EUR'],
  ['1 234,56 €', 1234.56, 'EUR'],
  ['$2.00', 2, 'USD'],
  ['£3.50', 3.5, 'GBP'],
]);

describe('金額の表: スパチャとスーパーサンクスで同じ読み方', () => {
  it.each(TABLE)('%s → %d %s', (text, amount, currency) => {
    expect(parsePurchaseAmount(text)).toEqual({ amount, currency });
    expect(parseYtPaidCommentAmount({ amount: text })).toEqual({ amount, currency });
  });

  it.each([['ありがとう'], ['€5,00 €'], ['NT$'], ['']])('%j は金額にしない', (text) => {
    expect(parsePurchaseAmount(text)).toEqual({ amount: 0, currency: '' });
    expect(parseYtPaidCommentAmount({ amount: text })).toBeNull();
  });

  it('数字だけで通貨が別の欄にあるスーパーサンクスも読む', () => {
    expect(parseYtPaidCommentAmount({ amount: '500', currency: 'jpy' })).toEqual({ amount: 500, currency: 'JPY' });
  });
});

describe('違う通貨の金額をそのまま足して並べない', () => {
  it('₩10,000 は ¥5,000 より下(円のめやすで比べる)', () => {
    const krw = { amountsByCurrency: { KRW: 10000 }, superchatTotalAmount: 10000 };
    const jpy = { amountsByCurrency: { JPY: 5000 }, superchatTotalAmount: 5000 };
    expect(ytPaidAmountJpyForSort(jpy)).toBe(5000);
    expect(ytPaidAmountJpyForSort(krw)).toBeCloseTo(10000 * Number(jpyPerCurrencyUnit('KRW')), 5);
    expect(ytPaidAmountJpyForSort(krw)).toBeLessThan(ytPaidAmountJpyForSort(jpy));
  });

  it('円レートの無い通貨や通貨別の内訳が無いときは、以前どおり数字のまま', () => {
    expect(ytPaidAmountJpyForSort({ amountsByCurrency: { XYZ: 7 } })).toBe(7);
    expect(ytPaidAmountJpyForSort({ superchatTotalAmount: 300 })).toBe(300);
    expect(ytPaidAmountJpyForSort(null)).toBe(0);
  });

  it('アイコン列のギフト段は円のめやすの大きい順', () => {
    const base = { iconUrl: '', name: '', superchatCount: 1, lastTs: 1 };
    const lanes = buildYtUserLaneTiers([
      { ...base, channelId: 'krw', amountsByCurrency: { KRW: 10000 }, superchatTotalAmount: 10000, lastTs: 2 },
      { ...base, channelId: 'jpy', amountsByCurrency: { JPY: 5000 }, superchatTotalAmount: 5000 },
    ]);
    const gift = lanes.tiers.gift;
    expect(gift.map((/** @type {any} */ u) => u.channelId)).toEqual(['jpy', 'krw']);
  });
});
