import { describe, it, expect } from 'vitest';
import { parseAbCommentBatch, abCommentRow } from './abParse.js';

// ABEMA のコメントに id も arin も経過時間も無いとき、本文から作る予備の id は
// 日本語が全部「_」になっていた。同じ人の「草」と「笑」が同じ id になり、後の方が消えていた。
describe('ABEMA: 予備の id で別のコメントを重ねない', () => {
  const ctx = { pageLogin: 'n-abema-news', nowMs: 1_700_000_000_000 };
  const rowsOf = (/** @type {any[]} */ messages) =>
    parseAbCommentBatch({ messages }).messages.map((m) => abCommentRow(m, ctx)).filter(Boolean);

  it('同じ人の、長さが同じ別の日本語コメントは別の id になる', () => {
    const rows = rowsOf([
      { userId: 'user1234', message: '草' },
      { userId: 'user1234', message: '笑' },
    ]);
    expect(rows).toHaveLength(2);
    expect(rows[0].id).not.toBe(rows[1].id);
  });

  it('同じコメントは同じ id のまま（二重に記録しない）', () => {
    const a = rowsOf([{ userId: 'user1234', message: 'こんにちは' }]);
    const b = rowsOf([{ userId: 'user1234', message: 'こんにちは' }]);
    expect(a[0].id).toBe(b[0].id);
  });

  it('arin や id があるコメントの id は前と同じ', () => {
    const rows = rowsOf([{ userId: 'user1234', message: '草', arin: 'abc.def:123-xyz' }]);
    expect(rows[0].id).toBe('ab-abc_def_123-xyz');
  });
});
