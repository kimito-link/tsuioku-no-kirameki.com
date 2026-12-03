import { describe, it, expect, vi } from 'vitest';
import { dropPseudoLvCommentWrites } from './ytShimCommentWrites.js';

describe('dropPseudoLvCommentWrites extra', () => {
  it('drops nls_comments_lv123 when isPseudoLv returns true', () => {
    const isPseudoLv = vi.fn((lv) => lv === 'lv123');
    const items = {
      nls_comments_lv123: ['a', 'b'],
      other_key: ['keep'],
    };
    const result = dropPseudoLvCommentWrites(items, isPseudoLv);
    expect(isPseudoLv).toHaveBeenCalledTimes(1);
    expect(isPseudoLv).toHaveBeenCalledWith('lv123');
    expect(result.dropped).toBe(1);
    expect(result.droppedBytesApprox).toBe(2);
    expect(result.items).toEqual({ other_key: ['keep'] });
    expect(result.items).not.toBe(items);
  });

  it('drops nls_ctail_lv123 when isPseudoLv returns true', () => {
    const isPseudoLv = vi.fn((lv) => lv === 'lv123');
    const items = {
      nls_ctail_lv123: [1, 2, 3],
      keep_me: 1,
    };
    const result = dropPseudoLvCommentWrites(items, isPseudoLv);
    expect(isPseudoLv).toHaveBeenCalledWith('lv123');
    expect(result.dropped).toBe(1);
    expect(result.droppedBytesApprox).toBe(3);
    expect(result.items).toEqual({ keep_me: 1 });
  });

  it('drops ytm: prefixed keys', () => {
    const isPseudoLv = vi.fn((lv) => lv === 'lv123');
    const items = {
      'ytm:nls_comments_lv123': ['x'],
      'ytm:nls_ctail_lv123': ['y', 'z'],
      'ytm:other_lv123': ['keep'],
    };
    const result = dropPseudoLvCommentWrites(items, isPseudoLv);
    expect(isPseudoLv).toHaveBeenCalledTimes(2);
    expect(isPseudoLv).toHaveBeenCalledWith('lv123');
    expect(result.dropped).toBe(2);
    expect(result.droppedBytesApprox).toBe(3);
    expect(result.items).toEqual({ 'ytm:other_lv123': ['keep'] });
  });

  it('keeps matching keys when isPseudoLv returns false', () => {
    const isPseudoLv = vi.fn(() => false);
    const items = {
      nls_comments_lv999: ['a'],
      nls_ctail_lv999: ['b', 'c'],
    };
    const result = dropPseudoLvCommentWrites(items, isPseudoLv);
    expect(isPseudoLv).toHaveBeenCalledTimes(2);
    expect(isPseudoLv).toHaveBeenCalledWith('lv999');
    expect(result.dropped).toBe(0);
    expect(result.droppedBytesApprox).toBe(0);
    expect(result.items).toBe(items);
    expect(result.items).toEqual({
      nls_comments_lv999: ['a'],
      nls_ctail_lv999: ['b', 'c'],
    });
  });

  it('matches uppercase keys and passes lowercase lv to isPseudoLv', () => {
    const isPseudoLv = vi.fn((lv) => lv === 'lv9');
    const items = {
      NLS_COMMENTS_LV9: ['a'],
      NLS_CTAIL_LV9: [],
    };
    const result = dropPseudoLvCommentWrites(items, isPseudoLv);
    expect(isPseudoLv).toHaveBeenCalledTimes(2);
    expect(isPseudoLv).toHaveBeenNthCalledWith(1, 'lv9');
    expect(isPseudoLv).toHaveBeenNthCalledWith(2, 'lv9');
    expect(result.dropped).toBe(2);
    expect(result.droppedBytesApprox).toBe(1);
    expect(result.items).toEqual({});
    expect(result.items).not.toBe(items);
  });

  it('matches mixed-case ytm prefix and LV', () => {
    const isPseudoLv = vi.fn((lv) => lv === 'lv42');
    const items = { 'YTM:NLS_COMMENTS_LV42': ['a', 'b'] };
    const result = dropPseudoLvCommentWrites(items, isPseudoLv);
    expect(isPseudoLv).toHaveBeenCalledWith('lv42');
    expect(result.dropped).toBe(1);
    expect(result.droppedBytesApprox).toBe(2);
    expect(result.items).toEqual({});
  });

  it('accepts lv with 1 digit as boundary', () => {
    const isPseudoLv = vi.fn(() => true);
    const items = { nls_comments_lv0: ['a'] };
    const result = dropPseudoLvCommentWrites(items, isPseudoLv);
    expect(isPseudoLv).toHaveBeenCalledWith('lv0');
    expect(result.dropped).toBe(1);
    expect(result.items).toEqual({});
  });

  it('accepts lv with 15 digits as boundary', () => {
    const isPseudoLv = vi.fn(() => true);
    const lv15 = 'lv' + '1'.repeat(15);
    const items = { [`nls_comments_${lv15}`]: ['a'] };
    const result = dropPseudoLvCommentWrites(items, isPseudoLv);
    expect(isPseudoLv).toHaveBeenCalledTimes(1);
    expect(isPseudoLv).toHaveBeenCalledWith(lv15);
    expect(result.dropped).toBe(1);
  });

  it('does not target lv with 16 digits and does not call isPseudoLv', () => {
    const isPseudoLv = vi.fn(() => true);
    const lv16 = 'lv' + '1'.repeat(16);
    const items = { [`nls_comments_${lv16}`]: ['a'] };
    const result = dropPseudoLvCommentWrites(items, isPseudoLv);
    expect(isPseudoLv).not.toHaveBeenCalled();
    expect(result.dropped).toBe(0);
    expect(result.droppedBytesApprox).toBe(0);
    expect(result.items).toBe(items);
  });

  it('does not target lv with a huge number of digits', () => {
    const isPseudoLv = vi.fn(() => true);
    const hugeLv = 'lv' + '9'.repeat(1000);
    const items = { [`nls_ctail_${hugeLv}`]: ['a'] };
    const result = dropPseudoLvCommentWrites(items, isPseudoLv);
    expect(isPseudoLv).not.toHaveBeenCalled();
    expect(result.dropped).toBe(0);
    expect(result.items).toBe(items);
  });

  it('does not target keys without lv digits and does not call isPseudoLv', () => {
    const isPseudoLv = vi.fn(() => true);
    const items = {
      nls_comments_: ['a'],
      nls_comments_lv: ['b'],
      nls_ctail_: ['c'],
      nls_ctail_lv: ['d'],
      nls_comments: ['e'],
    };
    const result = dropPseudoLvCommentWrites(items, isPseudoLv);
    expect(isPseudoLv).not.toHaveBeenCalled();
    expect(result.dropped).toBe(0);
    expect(result.items).toBe(items);
  });

  it('does not target keys with characters before or after the pattern', () => {
    const isPseudoLv = vi.fn(() => true);
    const items = {
      xnls_comments_lv123: ['a'],
      ' nls_comments_lv123': ['b'],
      nls_comments_lv123x: ['c'],
      nls_comments_lv123_extra: ['d'],
      nls_comments_lv123_: ['e'],
      anls_ctail_lv123: ['f'],
      nls_ctail_lv123_tail: ['g'],
    };
    const result = dropPseudoLvCommentWrites(items, isPseudoLv);
    expect(isPseudoLv).not.toHaveBeenCalled();
    expect(result.dropped).toBe(0);
    expect(result.droppedBytesApprox).toBe(0);
    expect(result.items).toBe(items);
  });

  it('does not target similar but different key shapes', () => {
    const isPseudoLv = vi.fn(() => true);
    const items = {
      nls_comment_lv123: ['a'],
      nls_comments__lv123: ['b'],
      nls_comments_lv_123: ['c'],
      nls_comments_lvabc: ['d'],
      nls_comments_lv12a: ['e'],
      nls_comments_lv12_3: ['f'],
      nls_other_lv123: ['g'],
      'ytm:ytm:nls_comments_lv123': ['h'],
      'ytm:nls_comments_lv123:extra': ['i'],
    };
    const result = dropPseudoLvCommentWrites(items, isPseudoLv);
    expect(isPseudoLv).not.toHaveBeenCalled();
    expect(result.dropped).toBe(0);
    expect(result.items).toBe(items);
  });

  it('sums droppedBytesApprox only from array values', () => {
    const isPseudoLv = vi.fn(() => true);
    const items = {
      nls_comments_lv1: ['a', 'b', 'c'],
      nls_ctail_lv2: 'not-an-array-string',
      nls_comments_lv3: 12345,
      nls_ctail_lv4: null,
      nls_comments_lv5: undefined,
      nls_ctail_lv6: { length: 999 },
      nls_comments_lv7: [],
      nls_ctail_lv8: ['x'],
      keep_key: ['should', 'not', 'count'],
    };
    const result = dropPseudoLvCommentWrites(items, isPseudoLv);
    expect(result.dropped).toBe(8);
    expect(result.droppedBytesApprox).toBe(4);
    expect(result.items).toEqual({ keep_key: ['should', 'not', 'count'] });
  });

  it('counts a huge array value by its length', () => {
    const isPseudoLv = vi.fn(() => true);
    const huge = new Array(10000).fill('x');
    const items = { nls_comments_lv123: huge };
    const result = dropPseudoLvCommentWrites(items, isPseudoLv);
    expect(result.dropped).toBe(1);
    expect(result.droppedBytesApprox).toBe(10000);
    expect(result.items).toEqual({});
  });

  it('does not mutate the original items when dropping', () => {
    const isPseudoLv = vi.fn(() => true);
    const arr = ['a', 'b'];
    const items = {
      nls_comments_lv123: arr,
      other_key: ['keep'],
    };
    const result = dropPseudoLvCommentWrites(items, isPseudoLv);
    expect(items).toEqual({
      nls_comments_lv123: ['a', 'b'],
      other_key: ['keep'],
    });
    expect(items.nls_comments_lv123).toBe(arr);
    expect(result.items).not.toBe(items);
    expect('nls_comments_lv123' in result.items).toBe(false);
    expect(result.items.other_key).toEqual(['keep']);
  });

  it('returns the same object reference when nothing is dropped', () => {
    const isPseudoLv = vi.fn(() => false);
    const items = { nls_comments_lv123: ['a'], plain: 1 };
    const result = dropPseudoLvCommentWrites(items, isPseudoLv);
    expect(result.items).toBe(items);
    expect(result.dropped).toBe(0);
    expect(result.droppedBytesApprox).toBe(0);
  });

  it('returns the same reference for an empty object', () => {
    const isPseudoLv = vi.fn(() => true);
    const items = {};
    const result = dropPseudoLvCommentWrites(items, isPseudoLv);
    expect(isPseudoLv).not.toHaveBeenCalled();
    expect(result.items).toBe(items);
    expect(result.dropped).toBe(0);
    expect(result.droppedBytesApprox).toBe(0);
  });

  it('returns a new object only when at least one key is dropped among many', () => {
    const isPseudoLv = vi.fn((lv) => lv === 'lv2');
    const items = {
      nls_comments_lv1: ['keep1'],
      nls_comments_lv2: ['drop'],
      nls_ctail_lv3: ['keep2'],
    };
    const result = dropPseudoLvCommentWrites(items, isPseudoLv);
    expect(isPseudoLv).toHaveBeenCalledTimes(3);
    expect(result.dropped).toBe(1);
    expect(result.droppedBytesApprox).toBe(1);
    expect(result.items).not.toBe(items);
    expect(result.items).toEqual({
      nls_comments_lv1: ['keep1'],
      nls_ctail_lv3: ['keep2'],
    });
    expect(items).toEqual({
      nls_comments_lv1: ['keep1'],
      nls_comments_lv2: ['drop'],
      nls_ctail_lv3: ['keep2'],
    });
  });

  it('returns null as-is with dropped 0', () => {
    const isPseudoLv = vi.fn(() => true);
    const result = dropPseudoLvCommentWrites(null, isPseudoLv);
    expect(result.items).toBe(null);
    expect(result.dropped).toBe(0);
    expect(result.droppedBytesApprox).toBe(0);
    expect(isPseudoLv).not.toHaveBeenCalled();
  });

  it('returns undefined as-is with dropped 0', () => {
    const isPseudoLv = vi.fn(() => true);
    const result = dropPseudoLvCommentWrites(undefined, isPseudoLv);
    expect(result.items).toBe(undefined);
    expect(result.dropped).toBe(0);
    expect(result.droppedBytesApprox).toBe(0);
    expect(isPseudoLv).not.toHaveBeenCalled();
  });

  it('returns a string as-is with dropped 0', () => {
    const isPseudoLv = vi.fn(() => true);
    const result = dropPseudoLvCommentWrites('nls_comments_lv123', isPseudoLv);
    expect(result.items).toBe('nls_comments_lv123');
    expect(result.dropped).toBe(0);
    expect(result.droppedBytesApprox).toBe(0);
    expect(isPseudoLv).not.toHaveBeenCalled();
  });

  it('returns other non-object inputs as-is with dropped 0', () => {
    const isPseudoLv = vi.fn(() => true);
    for (const input of ['', 0, 123, false, true]) {
      const result = dropPseudoLvCommentWrites(input, isPseudoLv);
      expect(result.items).toBe(input);
      expect(result.dropped).toBe(0);
      expect(result.droppedBytesApprox).toBe(0);
    }
    expect(isPseudoLv).not.toHaveBeenCalled();
  });

  it('treats an array items value as an object with no matching keys', () => {
    const isPseudoLv = vi.fn(() => true);
    const items = ['nls_comments_lv123', 'nls_ctail_lv123'];
    const result = dropPseudoLvCommentWrites(items, isPseudoLv);
    expect(isPseudoLv).not.toHaveBeenCalled();
    expect(result.items).toBe(items);
    expect(result.dropped).toBe(0);
    expect(result.droppedBytesApprox).toBe(0);
  });

  it('does not target empty-string, full-width, or emoji keys', () => {
    const isPseudoLv = vi.fn(() => true);
    const items = {
      '': ['a'],
      'ｎｌｓ＿ｃｏｍｍｅｎｔｓ＿ｌｖ１２３': ['b'],
      'nls_comments_lv１２３': ['c'],
      'nls_comments_ｌｖ123': ['d'],
      '😀nls_comments_lv123': ['e'],
      'nls_comments_lv123😀': ['f'],
      'nls_comments_lv123🎉': ['g'],
      '全角キー': ['h'],
      '絵文字😀キー': ['i'],
    };
    const result = dropPseudoLvCommentWrites(items, isPseudoLv);
    expect(isPseudoLv).not.toHaveBeenCalled();
    expect(result.dropped).toBe(0);
    expect(result.droppedBytesApprox).toBe(0);
    expect(result.items).toBe(items);
  });

  it('keeps full-width and emoji values untouched on kept keys', () => {
    const isPseudoLv = vi.fn((lv) => lv === 'lv123');
    const items = {
      nls_comments_lv123: ['捨てる'],
      keep_fullwidth: ['全角文字の値です'],
      keep_emoji: ['絵文字😀🎉の値です'],
      keep_empty: [''],
    };
    const result = dropPseudoLvCommentWrites(items, isPseudoLv);
    expect(result.dropped).toBe(1);
    expect(result.droppedBytesApprox).toBe(1);
    expect(result.items).toEqual({
      keep_fullwidth: ['全角文字の値です'],
      keep_emoji: ['絵文字😀🎉の値です'],
      keep_empty: [''],
    });
  });

  it('handles empty-string array elements in dropped values by length only', () => {
    const isPseudoLv = vi.fn(() => true);
    const items = { nls_comments_lv7: ['', '', ''] };
    const result = dropPseudoLvCommentWrites(items, isPseudoLv);
    expect(result.dropped).toBe(1);
    expect(result.droppedBytesApprox).toBe(3);
  });
});