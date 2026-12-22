import { describe, expect, it } from 'vitest';
import { normalizedUserIdFromRow } from './liveCommenterStats.js';

describe('normalizedUserIdFromRow', () => {
  it('行の userId を文字列にして前後の空白だけ落とす', () => {
    expect(normalizedUserIdFromRow(null)).toBe('');
    expect(normalizedUserIdFromRow(undefined)).toBe('');
    expect(normalizedUserIdFromRow('u-syn')).toBe('');
    expect(normalizedUserIdFromRow({})).toBe('');
    expect(normalizedUserIdFromRow({ userId: null })).toBe('');
    expect(normalizedUserIdFromRow({ userId: '   ' })).toBe('');
    expect(normalizedUserIdFromRow({ userId: '  u-syn-1  ' })).toBe('u-syn-1');
    expect(normalizedUserIdFromRow({ userId: 42 })).toBe('42');
    expect(normalizedUserIdFromRow({ userId: 0 })).toBe('0');
  });
});
