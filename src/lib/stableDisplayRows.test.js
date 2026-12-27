import { describe, it, expect } from 'vitest';
import { createStableDisplayRows } from './stableDisplayRows.js';

const row = (/** @type {number} */ n, extra = {}) => ({ commentNo: String(n), text: `c${n}`, userId: `u${n}`, ...extra });

describe('stableDisplayRows(中身が同じ行は前と同じ物で返す)', () => {
  it('作り直された行も中身が同じなら、前の配列そのものを返す', () => {
    const stable = createStableDisplayRows();
    const first = stable('lv1', [row(1), row(2)]);
    expect(stable('lv1', [row(1), row(2)])).toBe(first);
  });

  it('増えた分だけ新しい行になり、前の行は同じ物のまま。渡した配列は書き換えない', () => {
    const stable = createStableDisplayRows();
    const first = stable('lv1', [row(1), row(2)]);
    const given = [row(1), row(2), row(3)];
    const givenFirst = given[0];
    const next = stable('lv1', given);
    expect(next.map((r) => r.commentNo)).toEqual(['1', '2', '3']);
    expect(next[0]).toBe(first[0]);
    expect(next[1]).toBe(first[1]);
    expect(given[0]).toBe(givenFirst);
  });

  it('名前や顔があとから付いた行・項目が増減した行は、新しい方を返す', () => {
    const stable = createStableDisplayRows();
    stable('lv1', [row(1, { nickname: '' }), row(2, { avatarUrl: 'x' })]);
    const next = /** @type {any[]} */ (stable('lv1', [row(1, { nickname: '名前' }), row(2)]));
    expect(next[0].nickname).toBe('名前');
    expect('avatarUrl' in next[1]).toBe(false);
  });

  it('行が減ったら減った配列を返す', () => {
    const stable = createStableDisplayRows();
    stable('lv1', [row(1), row(2)]);
    expect(stable('lv1', [row(1)])).toHaveLength(1);
  });

  it('別の配信へ移ったら、前の配信の行を混ぜない', () => {
    const stable = createStableDisplayRows();
    const first = stable('lv1', [row(1)]);
    const other = stable('lv2', [row(1)]);
    expect(other[0]).not.toBe(first[0]);
  });

  it('読み終える前に頭の部分だけが来たら前の行を保ち、読み終えたら減った行を返す', () => {
    const stable = createStableDisplayRows();
    const first = stable('lv1', [row(1), row(2), row(3)]);
    expect(stable('lv1', [row(1), row(2)], false)).toBe(first);
    expect(stable('lv1', [row(1), row(9)], false).map((r) => r.commentNo)).toEqual(['1', '9']);
    stable('lv1', first);
    expect(stable('lv1', [row(1), row(2)])).toHaveLength(2);
  });
});
