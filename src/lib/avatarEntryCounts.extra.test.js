import { describe, expect, it } from 'vitest';
import { countUniqueAvatarEntries } from './avatarEntryCounts.js';

describe('countUniqueAvatarEntries: 欠損行・表記ゆれ・大量入力', () => {
  it.each([null, undefined, []].map(value => [value]))('未取得と空配列は0件 (%#)', entries => {
    expect(countUniqueAvatarEntries(entries)).toBe(0);
  });
  it.each([{}, 123, true, 'https://example.invalid/a.png'])('配列以外(%j)を渡してもTypeErrorにならず0件を返す', entries => {
    expect(() => countUniqueAvatarEntries(/** @type {any} */ (entries))).not.toThrow();
    expect(countUniqueAvatarEntries(/** @type {any} */ (entries))).toBe(0);
  });
  it('配列内の壊れた行や空白だけのURLを数えない', () => {
    expect(countUniqueAvatarEntries(/** @type {any} */ ([null, undefined, {}, false, { avatarUrl: '' }, { avatarUrl: '　' }]))).toBe(0);
  });
  it('全角・絵文字を含む同じパスはqueryやhashの違いで増えない', () => {
    const entries = Object.freeze([
      Object.freeze({ avatarUrl: 'https://example.invalid/画像/😀.png?q=１' }),
      Object.freeze({ avatarUrl: 'https://example.invalid/画像/😀.png#仮' }),
      Object.freeze({ avatarUrl: 'https://example.invalid/画像/別.png' }),
    ]);
    expect(countUniqueAvatarEntries(/** @type {any} */ (entries))).toBe(2);
  });
  it('壊れたURLは原文比較になり、異なる文字列を同じ実体と決めつけない', () => {
    expect(countUniqueAvatarEntries([{ avatarUrl: 'https://[broken/?q=1' }, { avatarUrl: 'https://[broken/?q=2' }])).toBe(2);
  });
  it('3万行の同一画像を1件として数える', () => {
    const entries = Array.from({ length: 30_000 }, (_, i) => ({ avatarUrl: 'https://example.invalid/a.png?q=' + i }));
    expect(countUniqueAvatarEntries(entries)).toBe(1);
    expect(entries).toHaveLength(30_000);
  });
});
