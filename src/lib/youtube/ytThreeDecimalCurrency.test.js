// 小数が3桁の通貨(KWD など)のスパチャ・スーパーサンクス。「KWD 1.500」を 1,500 と読まない。
import { describe, expect, it } from 'vitest';
import { parsePurchaseAmount } from '../purchaseAmount.js';
import { formatYtCurrencyAmount } from './ytSupportRanking.js';
import { parseYtPaidCommentAmount } from './ytVideoWatchMeta.js';

const THREE = ['BHD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND'];
const LOCALES = ['ja', 'en-US', 'de', 'fr'];

describe('小数が3桁の通貨', () => {
  it.each(THREE)('%s: ブラウザが書くどの言語の形でも同じ数になる', (code) => {
    for (const locale of LOCALES) {
      for (const value of [0.75, 1.5, 12, 1234.5]) {
        const text = new Intl.NumberFormat(locale, { style: 'currency', currency: code }).format(value);
        expect(parsePurchaseAmount(text), `${locale} ${text}`).toEqual({ amount: value, currency: code });
      }
    }
  });

  it('ほかの通貨の「1,000」「1.000」は今までどおり桁区切り', () => {
    expect(parsePurchaseAmount('SAR 1,000')).toEqual({ amount: 1000, currency: 'SAR' });
    expect(parsePurchaseAmount('1.000 €')).toEqual({ amount: 1000, currency: 'EUR' });
    expect(parsePurchaseAmount('￥1,000')).toEqual({ amount: 1000, currency: 'JPY' });
    expect(parsePurchaseAmount('IQD 1,000')).toEqual({ amount: 1000, currency: 'IQD' });
  });

  it('区切りが2つ以上なら桁区切りのまま', () => {
    expect(parsePurchaseAmount('KWD 1,234,567')).toEqual({ amount: 1234567, currency: 'KWD' });
  });

  it('スーパーサンクスで通貨が別の欄にあるときも同じ', () => {
    expect(parseYtPaidCommentAmount({ amount: '1.500', currency: 'KWD' })).toEqual({ amount: 1.5, currency: 'KWD' });
    expect(parseYtPaidCommentAmount({ amount: '1,500', currency: 'JPY' })).toEqual({ amount: 1500, currency: 'JPY' });
  });

  it('画面には小数3桁で出す(2桁に丸めない)', () => {
    expect(formatYtCurrencyAmount(1.255, 'KWD')).toBe('KWD 1.255');
    expect(formatYtCurrencyAmount(1.5, 'USD')).toBe('USD 1.50');
  });
});
