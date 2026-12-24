import { describe, expect, it } from 'vitest';
import { LETTER_FACE_COLORS, letterFaceDataUrl, letterOfName } from './letterFace.js';
import { panelNumberForPerson } from './personFaceKey.js';

const id = panelNumberForPerson('login:mochi_neko');

describe('letterFace', () => {
  it('名前の頭の1文字を大文字で返す', () => {
    expect(letterOfName('mochi_neko', id)).toBe('M');
    expect(letterOfName('さくらもち', id)).toBe('さ');
    expect(letterOfName('@kaito', id)).toBe('K');
  });

  it('記号で始まる名前は最初の文字、記号や絵文字だけの名前は壊れない1文字', () => {
    expect(letterOfName('★ゆき', id)).toBe('ゆ');
    expect(letterOfName('👨‍👩‍👧👨‍👩‍👧', id)).toBe('👨‍👩‍👧');
  });

  it('本人が付けた名前が無い人は空', () => {
    for (const name of ['', '匿名', '匿名12', 'ゲスト']) expect(letterFaceDataUrl('a:abc', name)).toBe('');
  });

  it('横の欄の番号とレポートのサービスの ID で、同じ人は同じ絵', () => {
    expect(letterFaceDataUrl('login:mochi_neko', 'mochi_neko')).toBe(letterFaceDataUrl(id, 'mochi_neko'));
  });

  it('文字は絵の中で命令にならない', () => {
    expect(decodeURIComponent(letterFaceDataUrl(id, '<<<'))).toContain('>&lt;</text>');
  });

  it('どの色でも白い文字が読める', () => {
    for (const c of LETTER_FACE_COLORS) {
      const [r, g, b] = [1, 3, 5].map((i) => {
        const v = parseInt(c.slice(i, i + 2), 16) / 255;
        return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      });
      expect(1.05 / (0.2126 * r + 0.7152 * g + 0.0722 * b + 0.05), c).toBeGreaterThanOrEqual(4.5);
    }
  });
});
