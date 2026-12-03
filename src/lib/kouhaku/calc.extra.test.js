import { describe, it, expect } from 'vitest';
import { rankEntries } from './calc.js';

describe('rankEntries (extra)', () => {
  it('returns an empty array for empty current, regardless of previous', () => {
    expect(rankEntries([], null)).toEqual([]);
    expect(rankEntries([], undefined)).toEqual([]);
    expect(rankEntries([], [])).toEqual([]);
    expect(
      rankEntries([], [
        { userId: 'u001', displayName: 'テスト太郎', team: 'red', rank: 1, score: 100, iconUrl: 'https://example.com/a.png' },
      ]),
    ).toEqual([]);
  });

  it('throws for null / undefined current', () => {
    expect(() => rankEntries(null, null)).toThrow(TypeError);
    expect(() => rankEntries(undefined, null)).toThrow(TypeError);
    expect(() => rankEntries(null, [])).toThrow(TypeError);
  });

  it('gives null gapToNext / nextRank to rank 1 only', () => {
    const result = rankEntries(
      [
        { userId: 'u001', displayName: 'テスト太郎', team: 'red', rank: 1, score: 100 },
        { userId: 'u002', displayName: 'テスト花子', team: 'white', rank: 2, score: 80 },
      ],
      null,
    );
    expect(result[0]).toEqual({
      team: 'red',
      rank: 1,
      userId: 'u001',
      displayName: 'テスト太郎',
      score: 100,
      iconUrl: null,
      gapToNext: null,
      nextRank: null,
      scoreDelta: null,
      previousRank: null,
      previousScore: null,
    });
    expect(result[1].gapToNext).toBe(20);
    expect(result[1].nextRank).toBe(1);
  });

  it('returns entries sorted by rank even when current is unordered, and does not mutate current', () => {
    const current = [
      { userId: 'u003', displayName: 'テスト三郎', team: 'red', rank: 3, score: 50, iconUrl: 'https://example.com/c.png' },
      { userId: 'u001', displayName: 'テスト太郎', team: 'red', rank: 1, score: 100, iconUrl: 'https://example.com/a.png' },
      { userId: 'u002', displayName: 'テスト花子', team: 'white', rank: 2, score: 80, iconUrl: 'https://example.com/b.png' },
    ];
    const snapshot = current.map((e) => ({ ...e }));
    const result = rankEntries(current, null);

    expect(result.map((e) => e.rank)).toEqual([1, 2, 3]);
    expect(result.map((e) => e.userId)).toEqual(['u001', 'u002', 'u003']);
    expect(result).not.toBe(current);
    // Original array order and objects are unchanged
    expect(current.map((e) => e.rank)).toEqual([3, 1, 2]);
    expect(current).toEqual(snapshot);
    expect(result[0]).not.toBe(current[1]);
  });

  it('gives gap 0 for a tie with the entry directly above', () => {
    const result = rankEntries(
      [
        { userId: 'u001', displayName: 'テスト太郎', team: 'red', rank: 1, score: 100 },
        { userId: 'u002', displayName: 'テスト花子', team: 'white', rank: 2, score: 100 },
        { userId: 'u003', displayName: 'テスト三郎', team: 'red', rank: 3, score: 100 },
      ],
      null,
    );
    expect(result[1].gapToNext).toBe(0);
    expect(result[1].nextRank).toBe(1);
    expect(result[2].gapToNext).toBe(0);
    expect(result[2].nextRank).toBe(2);
  });

  it('clamps gap to 0 when the lower-ranked entry has a higher score', () => {
    const result = rankEntries(
      [
        { userId: 'u001', displayName: 'テスト太郎', team: 'red', rank: 1, score: 50 },
        { userId: 'u002', displayName: 'テスト花子', team: 'white', rank: 2, score: 80 },
        { userId: 'u003', displayName: 'テスト三郎', team: 'red', rank: 3, score: 999 },
      ],
      null,
    );
    expect(result[1].gapToNext).toBe(0);
    expect(result[1].nextRank).toBe(1);
    expect(result[2].gapToNext).toBe(0);
    expect(result[2].nextRank).toBe(2);
  });

  it('uses the highest rank below when ranks are skipped (only 1st and 3rd)', () => {
    const result = rankEntries(
      [
        { userId: 'u001', displayName: 'テスト太郎', team: 'red', rank: 1, score: 100 },
        { userId: 'u003', displayName: 'テスト三郎', team: 'white', rank: 3, score: 70 },
      ],
      null,
    );
    expect(result[1].nextRank).toBe(1);
    expect(result[1].gapToNext).toBe(30);
  });

  it('resolves skipped ranks across a longer chain', () => {
    const result = rankEntries(
      [
        { userId: 'u001', displayName: 'テスト太郎', team: 'red', rank: 1, score: 100 },
        { userId: 'u004', displayName: 'テスト四郎', team: 'white', rank: 4, score: 40 },
        { userId: 'u005', displayName: 'テスト五郎', team: 'red', rank: 5, score: 30 },
      ],
      null,
    );
    expect(result[1].nextRank).toBe(1);
    expect(result[1].gapToNext).toBe(60);
    expect(result[2].nextRank).toBe(4);
    expect(result[2].gapToNext).toBe(10);
  });

  it('gives null gap / nextRank when there is no entry above at all', () => {
    const result = rankEntries(
      [{ userId: 'u002', displayName: 'テスト花子', team: 'white', rank: 2, score: 50 }],
      null,
    );
    expect(result).toHaveLength(1);
    expect(result[0].gapToNext).toBeNull();
    expect(result[0].nextRank).toBeNull();
  });

  it('gives null gap / nextRank for rank 0 and negative ranks', () => {
    const result = rankEntries(
      [
        { userId: 'u001', displayName: 'テスト太郎', team: 'red', rank: 0, score: 10 },
        { userId: 'u002', displayName: 'テスト花子', team: 'white', rank: -1, score: 20 },
      ],
      null,
    );
    // Sorted ascending: -1 comes before 0, neither is > 1
    expect(result.map((e) => e.rank)).toEqual([-1, 0]);
    expect(result[0].gapToNext).toBeNull();
    expect(result[0].nextRank).toBeNull();
    expect(result[1].gapToNext).toBeNull();
    expect(result[1].nextRank).toBeNull();
  });

  it('uses the last entry for a duplicated rank when looking up the entry above', () => {
    const result = rankEntries(
      [
        { userId: 'u001', displayName: 'テスト太郎', team: 'red', rank: 1, score: 100 },
        { userId: 'u002', displayName: 'テスト花子', team: 'white', rank: 2, score: 80 },
        { userId: 'u009', displayName: 'テスト九郎', team: 'red', rank: 2, score: 90 },
        { userId: 'u003', displayName: 'テスト三郎', team: 'white', rank: 3, score: 70 },
      ],
      null,
    );
    const rank3 = result.find((e) => e.rank === 3);
    expect(rank3.nextRank).toBe(2);
    expect(rank3.gapToNext).toBe(20);
  });

  it('returns null deltas for previous null / undefined / empty array', () => {
    const current = [
      { userId: 'u001', displayName: 'テスト太郎', team: 'red', rank: 1, score: 100 },
    ];
    for (const previous of [null, undefined, []]) {
      const [entry] = rankEntries(current, previous);
      expect(entry.scoreDelta).toBeNull();
      expect(entry.previousRank).toBeNull();
      expect(entry.previousScore).toBeNull();
    }
  });

  it('returns null deltas for a user absent from previous, and ignores previous-only users', () => {
    const result = rankEntries(
      [
        { userId: 'u001', displayName: 'テスト太郎', team: 'red', rank: 1, score: 100 },
        { userId: 'u002', displayName: 'テスト花子', team: 'white', rank: 2, score: 80 },
      ],
      [
        { userId: 'u001', displayName: 'テスト太郎', team: 'red', rank: 2, score: 60 },
        { userId: 'u999', displayName: 'テスト不在', team: 'red', rank: 1, score: 200 },
      ],
    );
    expect(result).toHaveLength(2);
    expect(result[0].scoreDelta).toBe(40);
    expect(result[0].previousRank).toBe(2);
    expect(result[0].previousScore).toBe(60);
    expect(result[1].scoreDelta).toBeNull();
    expect(result[1].previousRank).toBeNull();
    expect(result[1].previousScore).toBeNull();
  });

  it('computes scoreDelta including negative deltas and a previous score of 0', () => {
    const result = rankEntries(
      [
        { userId: 'u001', displayName: 'テスト太郎', team: 'red', rank: 1, score: 30 },
        { userId: 'u002', displayName: 'テスト花子', team: 'white', rank: 2, score: 25 },
      ],
      [
        { userId: 'u001', displayName: 'テスト太郎', team: 'red', rank: 1, score: 100 },
        { userId: 'u002', displayName: 'テスト花子', team: 'white', rank: 2, score: 0 },
      ],
    );
    expect(result[0].scoreDelta).toBe(-70);
    expect(result[0].previousScore).toBe(100);
    expect(result[1].scoreDelta).toBe(25);
    expect(result[1].previousScore).toBe(0);
    expect(result[1].previousRank).toBe(2);
  });

  it('uses the last previous entry when a userId is duplicated in previous', () => {
    const [entry] = rankEntries(
      [{ userId: 'u001', displayName: 'テスト太郎', team: 'red', rank: 1, score: 100 }],
      [
        { userId: 'u001', displayName: 'テスト太郎', team: 'red', rank: 5, score: 10 },
        { userId: 'u001', displayName: 'テスト太郎', team: 'red', rank: 3, score: 40 },
      ],
    );
    expect(entry.scoreDelta).toBe(60);
    expect(entry.previousRank).toBe(3);
    expect(entry.previousScore).toBe(40);
  });

  it('normalizes missing / empty / null iconUrl to null and keeps a present one', () => {
    const result = rankEntries(
      [
        { userId: 'u001', displayName: 'テスト太郎', team: 'red', rank: 1, score: 40 },
        { userId: 'u002', displayName: 'テスト花子', team: 'white', rank: 2, score: 30, iconUrl: '' },
        { userId: 'u003', displayName: 'テスト三郎', team: 'red', rank: 3, score: 20, iconUrl: null },
        { userId: 'u004', displayName: 'テスト四郎', team: 'white', rank: 4, score: 10, iconUrl: undefined },
        { userId: 'u005', displayName: 'テスト五郎', team: 'red', rank: 5, score: 5, iconUrl: 'https://example.com/e.png' },
      ],
      null,
    );
    expect(result.map((e) => e.iconUrl)).toEqual([
      null,
      null,
      null,
      null,
      'https://example.com/e.png',
    ]);
  });

  it('handles zero and negative scores', () => {
    const result = rankEntries(
      [
        { userId: 'u001', displayName: 'テスト太郎', team: 'red', rank: 1, score: 0 },
        { userId: 'u002', displayName: 'テスト花子', team: 'white', rank: 2, score: 0 },
        { userId: 'u003', displayName: 'テスト三郎', team: 'red', rank: 3, score: -20 },
      ],
      [
        { userId: 'u003', displayName: 'テスト三郎', team: 'red', rank: 3, score: -10 },
      ],
    );
    expect(result[1].gapToNext).toBe(0);
    expect(result[2].gapToNext).toBe(20);
    expect(result[2].scoreDelta).toBe(-10);
    expect(result[2].previousScore).toBe(-10);
  });

  it('handles decimal scores and decimal deltas exactly', () => {
    const result = rankEntries(
      [
        { userId: 'u001', displayName: 'テスト太郎', team: 'red', rank: 1, score: 100.5 },
        { userId: 'u002', displayName: 'テスト花子', team: 'white', rank: 2, score: 99.25 },
      ],
      [{ userId: 'u002', displayName: 'テスト花子', team: 'white', rank: 2, score: 90 }],
    );
    expect(result[1].gapToNext).toBe(1.25);
    expect(result[1].scoreDelta).toBe(9.25);
  });

  it('handles huge scores', () => {
    const result = rankEntries(
      [
        { userId: 'u001', displayName: 'テスト太郎', team: 'red', rank: 1, score: Number.MAX_SAFE_INTEGER },
        { userId: 'u002', displayName: 'テスト花子', team: 'white', rank: 2, score: Number.MAX_SAFE_INTEGER - 1 },
        { userId: 'u003', displayName: 'テスト三郎', team: 'red', rank: 3, score: 1e12 },
      ],
      [
        { userId: 'u003', displayName: 'テスト三郎', team: 'red', rank: 3, score: 0 },
      ],
    );
    expect(result[1].gapToNext).toBe(1);
    expect(result[1].nextRank).toBe(1);
    expect(result[2].gapToNext).toBe(Number.MAX_SAFE_INTEGER - 1 - 1e12);
    expect(result[2].scoreDelta).toBe(1e12);
  });

  it('passes through full-width, emoji and empty-string fields unchanged except iconUrl', () => {
    const result = rankEntries(
      [
        { userId: 'ｕ００１', displayName: 'テスト太郎😀🎤', team: 'ｒｅｄ', rank: 1, score: 10, iconUrl: 'https://example.com/😀.png' },
        { userId: 'u002', displayName: 'Ｔｅｓｔ花子', team: '', rank: 2, score: 5, iconUrl: '' },
        { userId: '', displayName: '', team: 'white', rank: 3, score: 1 },
      ],
      [
        { userId: 'ｕ００１', displayName: 'テスト太郎😀🎤', team: 'ｒｅｄ', rank: 1, score: 4 },
      ],
    );
    expect(result[0].userId).toBe('ｕ００１');
    expect(result[0].displayName).toBe('テスト太郎😀🎤');
    expect(result[0].team).toBe('ｒｅｄ');
    expect(result[0].iconUrl).toBe('https://example.com/😀.png');
    expect(result[0].scoreDelta).toBe(6);
    expect(result[1].displayName).toBe('Ｔｅｓｔ花子');
    expect(result[1].team).toBe('');
    expect(result[2].userId).toBe('');
    expect(result[2].displayName).toBe('');
    expect(result[2].scoreDelta).toBeNull();
    expect(result[2].gapToNext).toBe(4);
    expect(result[2].nextRank).toBe(2);
  });

  it('matches previous strictly by userId, not by displayName', () => {
    const [entry] = rankEntries(
      [{ userId: 'u001', displayName: 'テスト太郎', team: 'red', rank: 1, score: 100 }],
      [{ userId: 'u002', displayName: 'テスト太郎', team: 'red', rank: 1, score: 10 }],
    );
    expect(entry.scoreDelta).toBeNull();
    expect(entry.previousRank).toBeNull();
    expect(entry.previousScore).toBeNull();
  });
});
