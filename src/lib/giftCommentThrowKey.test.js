import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { claimGiftCommentThrowKey } from './giftCommentThrowKey.js';

const T = 'シンラツさんがギフト「応援メガホン 黄（10pt）」を贈りました';

describe('claimGiftCommentThrowKey', () => {
  it('同じ本文でもコメント番号が違えば別の投げとして数える', () => {
    const seen = new Map();
    expect(claimGiftCommentThrowKey(seen, T, '100')).toBe(T);
    expect(claimGiftCommentThrowKey(seen, T, '105')).toBe(`${T}#2`);
  });

  it('同じ番号のコメントをもう一度見ても数えない(再接続・再描画)', () => {
    const seen = new Map();
    expect(claimGiftCommentThrowKey(seen, T, '100')).toBe(T);
    expect(claimGiftCommentThrowKey(seen, T, '100')).toBe('');
  });

  it('番号の無い見え方は、同じコメントの番号付きの見え方と合わせて1回', () => {
    const seen = new Map();
    expect(claimGiftCommentThrowKey(seen, T, '')).toBe(T);
    expect(claimGiftCommentThrowKey(seen, T, '100')).toBe('');
    expect(claimGiftCommentThrowKey(seen, T)).toBe('');
    expect(claimGiftCommentThrowKey(seen, T, '105')).toBe(`${T}#2`);
  });

  it('番号付きで2回数えた後に番号無しで見ても増えない', () => {
    const seen = new Map();
    claimGiftCommentThrowKey(seen, T, '100');
    claimGiftCommentThrowKey(seen, T, '105');
    expect(claimGiftCommentThrowKey(seen, T, null)).toBe('');
    expect(claimGiftCommentThrowKey(seen, `  ${T} `, 'abc')).toBe('');
  });

  it('空の本文は数えない', () => {
    expect(claimGiftCommentThrowKey(new Map(), '  ', '1')).toBe('');
  });

  it('覚える本文は 500 件まで', () => {
    const seen = new Map();
    for (let i = 0; i < 501; i++) claimGiftCommentThrowKey(seen, `${i}さんがギフト「a（1pt）」を贈りました`, String(i));
    expect(seen.size).toBe(500);
  });
});

describe('claimGiftCommentThrowKey(覚え場所が無いとき)', () => {
  it('本文をそのまま返す(以前と同じ動き)', () => {
    expect(claimGiftCommentThrowKey(undefined, ` ${T} `, '100')).toBe(T);
  });
});

describe('content-entry のギフトコメント記録がコメント番号を使う', () => {
  const src = readFileSync(new URL('../extension/content-entry.js', import.meta.url), 'utf8');
  it('本文だけを鍵にしない(2回投げの2回目を捨てない)', () => {
    expect(src).toContain('claimGiftCommentThrowKey(_d.giftCommentThrowSeen, rawText, commentNo)');
    expect(src).not.toMatch(/const key = String\(rawText \|\| ''\)\.trim\(\);/);
  });
  it('NDGR のコメントとコメント欄の行から番号を渡す', () => {
    expect(src).toContain('recordGiftCommentObservation(p, text, /** @type {any} */ (x).commentNo');
    expect(src).toContain("recordGiftCommentObservation(p, trimmed, row.querySelector('.comment-number')?.textContent)");
  });
});
