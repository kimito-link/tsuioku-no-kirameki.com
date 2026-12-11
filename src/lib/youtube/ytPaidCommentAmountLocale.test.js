import { describe, it, expect } from 'vitest';
import { parseYtPaidCommentAmount } from './ytVideoWatchMeta.js';

// 動画のスーパーサンクスの金額も、表示の言語で小数点がカンマになる（「€5,00」）。
// 以前はカンマを全部消して 500 ユーロと読んでいた。
describe('parseYtPaidCommentAmount: 言語ごとの金額の書き方', () => {
  it('小数点がカンマの金額を 100 倍にしない', () => {
    expect(parseYtPaidCommentAmount({ amount: '€5,00' })).toEqual({ amount: 5, currency: 'EUR' });
    expect(parseYtPaidCommentAmount({ amount: '€1.234,56' })).toEqual({ amount: 1234.56, currency: 'EUR' });
  });

  it('記号が後ろに付く金額も読む', () => {
    expect(parseYtPaidCommentAmount({ amount: '5,00 €' })).toEqual({ amount: 5, currency: 'EUR' });
    expect(parseYtPaidCommentAmount({ amount: '1.000,00 €' })).toEqual({ amount: 1000, currency: 'EUR' });
  });

  it('桁区切りがドットの円を 1 円にしない', () => {
    expect(parseYtPaidCommentAmount({ amount: '¥1.000' })).toEqual({ amount: 1000, currency: 'JPY' });
  });

  it('これまで読めていた書き方はそのまま', () => {
    expect(parseYtPaidCommentAmount({ amount: '¥10,000' })).toEqual({ amount: 10000, currency: 'JPY' });
    expect(parseYtPaidCommentAmount({ amount: '$1,000.00' })).toEqual({ amount: 1000, currency: 'USD' });
    expect(parseYtPaidCommentAmount({ amount: '$2.00' })).toEqual({ amount: 2, currency: 'USD' });
    expect(parseYtPaidCommentAmount({ amount: '500 JPY' })).toEqual({ amount: 500, currency: 'JPY' });
    expect(parseYtPaidCommentAmount({ amount: 'ありがとう' })).toBeNull();
  });

  it('記号が前にも後ろにもある変な文字は読まない', () => {
    expect(parseYtPaidCommentAmount({ amount: '€5,00 €' })).toBeNull();
  });
});
