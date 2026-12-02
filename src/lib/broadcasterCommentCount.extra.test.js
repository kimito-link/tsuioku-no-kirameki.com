import { describe, expect, it } from 'vitest';
import { resolveBroadcasterCommentCount } from './broadcasterCommentCount.js';

describe('resolveBroadcasterCommentCount: 欠損・全角・巨大値・切り下げ', () => {
  it.each([[null, undefined], [undefined, null], ['１２', '１'], ['😀', ''], [NaN, Infinity], [Infinity, 0]])('非数値・非有限値を実数の件数にしない (%#)', (pre, post) => {
    expect(resolveBroadcasterCommentCount(/** @type {any} */ (pre), /** @type {any} */ (post))).toBe(0);
  });
  it.each([[0.999999999, 0, 0], [1.0000000000001, 0.9999999999, 1], [3.9, 1.9, 2], [-1, 1, 0], [2, 3, 0]])('整数境界と逆転を確認する (%#)', (pre, post, expected) => {
    expect(resolveBroadcasterCommentCount(pre, post)).toBe(expected);
  });
  it('巨大な有限件数でも差分を保持する', () => {
    expect(resolveBroadcasterCommentCount(Number.MAX_SAFE_INTEGER, 1)).toBe(9007199254740990);
    expect(resolveBroadcasterCommentCount(Number.MAX_VALUE, 0)).toBe(Number.MAX_VALUE);
  });
});
