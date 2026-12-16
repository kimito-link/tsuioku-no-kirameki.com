import { describe, expect, it } from 'vitest';
import { isStatValuePlaceholderText, statTextHasNoObtainableNumber } from './liveStatValuePlaceholder.js';

describe('isStatValuePlaceholderText', () => {
  it('空・ダッシュ系はプレースホルダー', () => {
    expect(isStatValuePlaceholderText('')).toBe(true);
    expect(isStatValuePlaceholderText('—')).toBe(true);
    expect(isStatValuePlaceholderText('-')).toBe(true);
    expect(isStatValuePlaceholderText('（取得不可）')).toBe(true);
  });

  it('数字が取れない欄だけ隠す。読み込み中と金額は残す', () => {
    expect(statTextHasNoObtainableNumber('')).toBe(true);
    expect(statTextHasNoObtainableNumber('—')).toBe(true);
    expect(statTextHasNoObtainableNumber('-')).toBe(true);
    expect(statTextHasNoObtainableNumber('—（公式の率が非公開）')).toBe(true);
    expect(statTextHasNoObtainableNumber('読み込み中')).toBe(false);
    expect(statTextHasNoObtainableNumber('2時間36分')).toBe(false);
    expect(statTextHasNoObtainableNumber('約¥1,200')).toBe(false);
    expect(statTextHasNoObtainableNumber('1,234')).toBe(false);
    expect(statTextHasNoObtainableNumber('0')).toBe(false);
  });

  it('整数・カンマ区切り・先頭~は数値扱い', () => {
    expect(isStatValuePlaceholderText('193')).toBe(false);
    expect(isStatValuePlaceholderText('1,234')).toBe(false);
    expect(isStatValuePlaceholderText('1，234')).toBe(false);
    expect(isStatValuePlaceholderText('~112')).toBe(false);
  });
});
