import { describe, it, expect } from 'vitest';
import { parsePurchaseAmount } from './ytChatParse.js';

describe('parsePurchaseAmount: 言語で書き方が違う金額', () => {
  it('小数点がカンマの金額を100倍に読まない', () => {
    expect(parsePurchaseAmount('€5,00')).toEqual({ amount: 5, currency: 'EUR' });
    expect(parsePurchaseAmount('R$ 10,00')).toEqual({ amount: 10, currency: 'BRL' });
    expect(parsePurchaseAmount('€0,50')).toEqual({ amount: 0.5, currency: 'EUR' });
    expect(parsePurchaseAmount('€1.234,56')).toEqual({ amount: 1234.56, currency: 'EUR' });
  });

  it('記号が後ろに付く金額も読む', () => {
    expect(parsePurchaseAmount('1.000,00 €')).toEqual({ amount: 1000, currency: 'EUR' });
    expect(parsePurchaseAmount('5,00 €')).toEqual({ amount: 5, currency: 'EUR' });
  });

  it('これまでの書き方はそのまま', () => {
    expect(parsePurchaseAmount('¥10,000')).toEqual({ amount: 10000, currency: 'JPY' });
    expect(parsePurchaseAmount('$1,000.00')).toEqual({ amount: 1000, currency: 'USD' });
    expect(parsePurchaseAmount('MX$1,234.56')).toEqual({ amount: 1234.56, currency: 'MXN' });
    expect(parsePurchaseAmount('NT$150.00')).toEqual({ amount: 150, currency: 'TWD' });
    expect(parsePurchaseAmount('¥1.000')).toEqual({ amount: 1000, currency: 'JPY' });
    expect(parsePurchaseAmount('abc')).toEqual({ amount: 0, currency: '' });
  });
});
