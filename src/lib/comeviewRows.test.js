import { describe, it, expect } from 'vitest';
import { normalizeComeviewRow, isGenericComeviewName } from './comeviewRows.js';

describe('normalizeComeviewRow', () => {
  it('生行を表示用フィールドへ正規化', () => {
    const r = normalizeComeviewRow({
      commentNo: 42,
      text: ' こんばんは ',
      userId: 'u1',
      name: 'りんく',
      avatar: 'http://x/a.png',
      selfPosted: true,
      capturedAt: 1000,
    });
    expect(r).toEqual({
      id: 'no:42',
      no: 42,
      name: 'りんく',
      text: 'こんばんは',
      userId: 'u1',
      avatar: 'http://x/a.png',
      selfPosted: true,
      capturedAt: 1000,
    });
  });
  it('nickname/avatarUrl も拾う', () => {
    const r = normalizeComeviewRow({ no: 1, text: 'a', nickname: 'こん太', avatarUrl: 'u' });
    expect(r.name).toBe('こん太');
    expect(r.avatar).toBe('u');
  });
  it('空テキストは null(表示しない)', () => {
    expect(normalizeComeviewRow({ no: 1, text: '   ' })).toBeNull();
    expect(normalizeComeviewRow({ no: 1 })).toBeNull();
    expect(normalizeComeviewRow(null)).toBeNull();
  });
  it('commentNo無しは id→合成キーの順でユニークキー', () => {
    expect(normalizeComeviewRow({ text: 'a', id: 'X' }).id).toBe('id:X');
    expect(normalizeComeviewRow({ text: 'a', userId: 'u', capturedAt: 5 }).id).toBe('c:u:a:5');
  });
});

describe('isGenericComeviewName', () => {
  it('匿名/名無しは汎用名', () => {
    expect(isGenericComeviewName('匿名')).toBe(true);
    expect(isGenericComeviewName(' 名無し ')).toBe(true);
  });
  it('個人名は汎用名でない', () => {
    expect(isGenericComeviewName('たろう')).toBe(false);
    expect(isGenericComeviewName('')).toBe(false);
  });
});
