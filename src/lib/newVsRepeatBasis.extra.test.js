import { describe, expect, it } from 'vitest';
import { judgeNewVsRepeatBasis } from './newVsRepeatBasis.js';

describe('judgeNewVsRepeatBasis: 未集計と大きな履歴件数', () => {
  it.each(['', ' ', Infinity, -Infinity, 'invalid'])('空・不正・非有限の履歴数では分類を出さず理由を残す (%#)', input => {
    const result = judgeNewVsRepeatBasis(input);
    expect(result.ok).toBe(false);
    expect(result.note).toContain('未集計');
    expect(result.note).toContain('数字は出していません');
  });
  it.each([Number.MAX_SAFE_INTEGER, '1e3'])('有限な正の履歴数 %s は集計の根拠がある', input => {
    expect(judgeNewVsRepeatBasis(input)).toEqual({ ok: true, note: '' });
  });
});
