import { describe, expect, it } from 'vitest';
import { parseLikeText } from './likeText.js';

// Expected values were observed by executing the current implementation with synthetic inputs.
describe('parseLikeText: 欠損・小数・大きな表示値', () => {
  it.each([undefined, {}, [], false, Infinity, ' ', '--', '1.2.3.4', 'x'.repeat(10_000)])('数字を取得できない入力を0件にしない (%#)', input => {
    expect(parseLikeText(input)).toEqual({ value: null, exact: false, state: 'unknown' });
  });
  it.each([
    ['０．０００１万', 1, 'ok'],
    ['.5K', 500, 'ok'],
    ['0.00001万', 0, 'zero'],
    ['1m', 1_000_000, 'ok'],
  ])('省略表記 %s の小数と切り捨てを確認する', (input, value, state) => {
    expect(parseLikeText(input)).toEqual({ value, exact: false, state });
  });
  it('安全な整数の最大値まで通常の数字として読む', () => {
    expect(parseLikeText('9007199254740991')).toEqual({ value: Number.MAX_SAFE_INTEGER, exact: true, state: 'ok' });
  });
});
