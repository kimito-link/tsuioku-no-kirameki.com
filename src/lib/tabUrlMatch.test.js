import { describe, expect, it } from 'vitest';
import { matchedTabUrl } from './tabUrlMatch.js';

const T = 'https://live.nicovideo.jp/watch/lv1';
const is = (/** @type {string} */ u) => u === T;

describe('matchedTabUrl(タブの行き先の見分け)', () => {
  it('url が合えば url を返す', () => {
    expect(matchedTabUrl({ url: T }, is)).toBe(T);
  });

  it('読み込み中(url が空)なら pendingUrl で見分ける', () => {
    expect(matchedTabUrl({ url: '', pendingUrl: T }, is)).toBe(T);
  });

  it('読み込み中(url が about:blank)なら pendingUrl で見分ける', () => {
    expect(matchedTabUrl({ url: 'about:blank', pendingUrl: T }, is)).toBe(T);
  });

  it('どちらも合わなければ空', () => {
    expect(matchedTabUrl({ url: 'about:blank', pendingUrl: 'https://example.com/' }, is)).toBe('');
    expect(matchedTabUrl({}, is)).toBe('');
    expect(matchedTabUrl(null, is)).toBe('');
  });

  it('空の URL では matches を呼ばない', () => {
    let calls = 0;
    matchedTabUrl({ url: '', pendingUrl: undefined }, () => (calls++, true));
    expect(calls).toBe(0);
  });
});
