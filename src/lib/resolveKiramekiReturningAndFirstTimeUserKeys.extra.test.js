import { describe, it, expect } from 'vitest';
import { resolveKiramekiReturningAndFirstTimeUserKeys } from './resolveKiramekiReturningAndFirstTimeUserKeys.js';

describe('resolveKiramekiReturningAndFirstTimeUserKeys', () => {
  describe('basic classification', () => {
    it('classifies keys present in pastUserIds as returning and others as first-time, preserving order', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: ['syn-user-001', 'syn-user-002', 'syn-user-003'],
          pastUserIds: ['syn-user-002'],
        }),
      ).toEqual({
        returningUserKeys: ['syn-user-002'],
        firstTimeUserKeys: ['syn-user-001', 'syn-user-003'],
      });
    });

    it('returns two empty arrays for empty currentUserKeys', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: [],
          pastUserIds: ['syn-user-001'],
        }),
      ).toEqual({ returningUserKeys: [], firstTimeUserKeys: [] });
    });

    it('returns two empty arrays when both lists are empty', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: [],
          pastUserIds: [],
        }),
      ).toEqual({ returningUserKeys: [], firstTimeUserKeys: [] });
    });

    it('treats every key as first-time when pastUserIds is empty', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: ['syn-user-001', 'syn-user-002'],
          pastUserIds: [],
        }),
      ).toEqual({
        returningUserKeys: [],
        firstTimeUserKeys: ['syn-user-001', 'syn-user-002'],
      });
    });

    it('is case-sensitive and does not normalise keys', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: ['Syn-User-001', 'SYN-USER-001', 'syn-user-001'],
          pastUserIds: ['syn-user-001'],
        }),
      ).toEqual({
        returningUserKeys: ['syn-user-001'],
        firstTimeUserKeys: ['Syn-User-001', 'SYN-USER-001'],
      });
    });

    it('keeps interior whitespace as part of the key', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: ['syn user 001', 'syn  user  002'],
          pastUserIds: ['syn user 001'],
        }),
      ).toEqual({
        returningUserKeys: ['syn user 001'],
        firstTimeUserKeys: ['syn  user  002'],
      });
    });

    it('returns fresh arrays on each call', () => {
      const input = {
        currentUserKeys: ['syn-user-001'],
        pastUserIds: ['syn-user-001'],
      };
      const first = resolveKiramekiReturningAndFirstTimeUserKeys(input);
      const second = resolveKiramekiReturningAndFirstTimeUserKeys(input);
      expect(first).toEqual(second);
      expect(first).not.toBe(second);
      expect(first.returningUserKeys).not.toBe(second.returningUserKeys);
      expect(first.firstTimeUserKeys).not.toBe(second.firstTimeUserKeys);
    });
  });

  describe('input itself is abnormal', () => {
    it('returns two empty arrays when input is null', () => {
      expect(resolveKiramekiReturningAndFirstTimeUserKeys(null)).toEqual({
        returningUserKeys: [],
        firstTimeUserKeys: [],
      });
    });

    it('returns two empty arrays when input is undefined', () => {
      expect(resolveKiramekiReturningAndFirstTimeUserKeys(undefined)).toEqual({
        returningUserKeys: [],
        firstTimeUserKeys: [],
      });
    });

    it('returns two empty arrays when called with no argument', () => {
      expect(resolveKiramekiReturningAndFirstTimeUserKeys()).toEqual({
        returningUserKeys: [],
        firstTimeUserKeys: [],
      });
    });

    it('returns two empty arrays for an empty object', () => {
      expect(resolveKiramekiReturningAndFirstTimeUserKeys({})).toEqual({
        returningUserKeys: [],
        firstTimeUserKeys: [],
      });
    });

    it('returns two empty arrays for non-object inputs', () => {
      for (const input of [0, 1, '', 'syn-user-001', true, false, []]) {
        expect(resolveKiramekiReturningAndFirstTimeUserKeys(input)).toEqual({
          returningUserKeys: [],
          firstTimeUserKeys: [],
        });
      }
    });
  });

  describe('currentUserKeys is not an array', () => {
    it('treats a missing, null or undefined currentUserKeys as empty', () => {
      for (const currentUserKeys of [undefined, null]) {
        expect(
          resolveKiramekiReturningAndFirstTimeUserKeys({
            currentUserKeys,
            pastUserIds: ['syn-user-001'],
          }),
        ).toEqual({ returningUserKeys: [], firstTimeUserKeys: [] });
      }
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          pastUserIds: ['syn-user-001'],
        }),
      ).toEqual({ returningUserKeys: [], firstTimeUserKeys: [] });
    });

    it('treats string, Set, Map, number and object currentUserKeys as empty', () => {
      for (const currentUserKeys of [
        'syn-user-001',
        new Set(['syn-user-001']),
        new Map([['syn-user-001', 1]]),
        123,
        { 0: 'syn-user-001', length: 1 },
      ]) {
        expect(
          resolveKiramekiReturningAndFirstTimeUserKeys({
            currentUserKeys,
            pastUserIds: ['syn-user-001'],
          }),
        ).toEqual({ returningUserKeys: [], firstTimeUserKeys: [] });
      }
    });
  });

  describe('filtering and string conversion of currentUserKeys entries', () => {
    it('skips empty string, whitespace-only, null and undefined entries', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: ['', ' ', '   ', '\t', '\n', '\r\n', null, undefined, 'syn-user-001'],
          pastUserIds: [],
        }),
      ).toEqual({
        returningUserKeys: [],
        firstTimeUserKeys: ['syn-user-001'],
      });
    });

    it('skips falsy entries 0, false and NaN because they become empty strings', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: [0, false, NaN, 'syn-user-001'],
          pastUserIds: ['0', 'false', 'NaN'],
        }),
      ).toEqual({
        returningUserKeys: [],
        firstTimeUserKeys: ['syn-user-001'],
      });
    });

    it('stringifies truthy numbers and booleans before matching', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: [123, -1, 1.5, true],
          pastUserIds: ['123'],
        }),
      ).toEqual({
        returningUserKeys: ['123'],
        firstTimeUserKeys: ['-1', '1.5', 'true'],
      });
    });

    it('stringifies a plain object entry to "[object Object]"', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: [{}],
          pastUserIds: [],
        }),
      ).toEqual({
        returningUserKeys: [],
        firstTimeUserKeys: ['[object Object]'],
      });
    });

    it('keeps duplicate keys as-is, in order, in each bucket', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: [
            'syn-user-001',
            'syn-user-002',
            'syn-user-001',
            'syn-user-002',
            'syn-user-001',
          ],
          pastUserIds: ['syn-user-001'],
        }),
      ).toEqual({
        returningUserKeys: ['syn-user-001', 'syn-user-001', 'syn-user-001'],
        firstTimeUserKeys: ['syn-user-002', 'syn-user-002'],
      });
    });
  });

  describe('trimming of currentUserKeys entries', () => {
    it('trims surrounding spaces before matching and returns the trimmed key', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: ['  syn-user-001  ', ' syn-user-002'],
          pastUserIds: ['syn-user-001'],
        }),
      ).toEqual({
        returningUserKeys: ['syn-user-001'],
        firstTimeUserKeys: ['syn-user-002'],
      });
    });

    it('trims tabs, newlines, NBSP and full-width spaces before matching', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: [
            '\t\nsyn-user-001\r\n',
            ' syn-user-002 ',
            '　syn-user-003　',
          ],
          pastUserIds: ['syn-user-001', 'syn-user-002', 'syn-user-003'],
        }),
      ).toEqual({
        returningUserKeys: ['syn-user-001', 'syn-user-002', 'syn-user-003'],
        firstTimeUserKeys: [],
      });
    });

    it('treats entries that are only full-width spaces as empty and skips them', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: ['　', '　　　', 'syn-user-001'],
          pastUserIds: [],
        }),
      ).toEqual({
        returningUserKeys: [],
        firstTimeUserKeys: ['syn-user-001'],
      });
    });

    it('does not trim pastUserIds entries, so a padded past id does not match', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: ['syn-user-001', '  syn-user-002  '],
          pastUserIds: [' syn-user-001 ', '\tsyn-user-002'],
        }),
      ).toEqual({
        returningUserKeys: [],
        firstTimeUserKeys: ['syn-user-001', 'syn-user-002'],
      });
    });
  });

  describe('pastUserIds forms', () => {
    it('accepts a Set', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: ['syn-user-001', 'syn-user-002'],
          pastUserIds: new Set(['syn-user-001', 'syn-user-999']),
        }),
      ).toEqual({
        returningUserKeys: ['syn-user-001'],
        firstTimeUserKeys: ['syn-user-002'],
      });
    });

    it('accepts an array, including one with duplicates', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: ['syn-user-001', 'syn-user-002'],
          pastUserIds: ['syn-user-001', 'syn-user-001'],
        }),
      ).toEqual({
        returningUserKeys: ['syn-user-001'],
        firstTimeUserKeys: ['syn-user-002'],
      });
    });

    it('treats undefined and null pastUserIds as an empty past set', () => {
      for (const pastUserIds of [undefined, null]) {
        expect(
          resolveKiramekiReturningAndFirstTimeUserKeys({
            currentUserKeys: ['syn-user-001'],
            pastUserIds,
          }),
        ).toEqual({
          returningUserKeys: [],
          firstTimeUserKeys: ['syn-user-001'],
        });
      }
    });

    it('ignores a Map even though it is iterable and contains the key', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: ['syn-user-001'],
          pastUserIds: new Map([['syn-user-001', 'syn-value']]),
        }),
      ).toEqual({
        returningUserKeys: [],
        firstTimeUserKeys: ['syn-user-001'],
      });
    });

    it('ignores a string even though it is iterable', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: ['s', 'y', 'n', 'syn-user-001'],
          pastUserIds: 'syn-user-001',
        }),
      ).toEqual({
        returningUserKeys: [],
        firstTimeUserKeys: ['s', 'y', 'n', 'syn-user-001'],
      });
    });

    it('ignores a generator and other non-Set, non-array iterables', () => {
      function* gen() {
        yield 'syn-user-001';
      }
      for (const pastUserIds of [gen(), new Set(['syn-user-001']).keys()]) {
        // keys() is an iterator, not a Set instance, so it is ignored.
        // The Set case itself is covered above; here only the iterator is used.
        if (pastUserIds instanceof Set) continue;
        expect(
          resolveKiramekiReturningAndFirstTimeUserKeys({
            currentUserKeys: ['syn-user-001'],
            pastUserIds,
          }),
        ).toEqual({
          returningUserKeys: [],
          firstTimeUserKeys: ['syn-user-001'],
        });
      }
    });

    it('ignores numbers, booleans and plain objects as pastUserIds', () => {
      for (const pastUserIds of [123, true, { has: () => true }, { 0: 'syn-user-001', length: 1 }]) {
        expect(
          resolveKiramekiReturningAndFirstTimeUserKeys({
            currentUserKeys: ['syn-user-001'],
            pastUserIds,
          }),
        ).toEqual({
          returningUserKeys: [],
          firstTimeUserKeys: ['syn-user-001'],
        });
      }
    });

    it('does not match a numeric past id against a stringified current key', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: ['123', 123],
          pastUserIds: [123],
        }),
      ).toEqual({
        returningUserKeys: [],
        firstTimeUserKeys: ['123', '123'],
      });
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: ['123'],
          pastUserIds: new Set([123]),
        }),
      ).toEqual({
        returningUserKeys: [],
        firstTimeUserKeys: ['123'],
      });
    });

    it('ignores empty-string and whitespace entries stored in pastUserIds', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: ['syn-user-001'],
          pastUserIds: ['', ' ', 'syn-user-002'],
        }),
      ).toEqual({
        returningUserKeys: [],
        firstTimeUserKeys: ['syn-user-001'],
      });
    });
  });

  describe('full-width characters and emoji', () => {
    it('does not fold full-width characters to half-width', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: ['ｓｙｎ－ｕｓｅｒ－００１', 'syn-user-001'],
          pastUserIds: ['syn-user-001'],
        }),
      ).toEqual({
        returningUserKeys: ['syn-user-001'],
        firstTimeUserKeys: ['ｓｙｎ－ｕｓｅｒ－００１'],
      });
    });

    it('matches full-width keys exactly when the past id is identical', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: ['ｓｙｎ－００１', 'あいうえお'],
          pastUserIds: ['ｓｙｎ－００１'],
        }),
      ).toEqual({
        returningUserKeys: ['ｓｙｎ－００１'],
        firstTimeUserKeys: ['あいうえお'],
      });
    });

    it('preserves emoji keys and matches them exactly', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: ['✨syn-user-001✨', '😀', '👨‍👩‍👧‍👦'],
          pastUserIds: new Set(['😀', '👨‍👩‍👧‍👦']),
        }),
      ).toEqual({
        returningUserKeys: ['😀', '👨‍👩‍👧‍👦'],
        firstTimeUserKeys: ['✨syn-user-001✨'],
      });
    });

    it('treats visually similar but different emoji sequences as different keys', () => {
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: ['✨', '⭐'],
          pastUserIds: ['⭐'],
        }),
      ).toEqual({
        returningUserKeys: ['⭐'],
        firstTimeUserKeys: ['✨'],
      });
    });
  });

  describe('large values', () => {
    it('handles a very long key and matches its trimmed form', () => {
      const longKey = `syn-${'a'.repeat(10000)}`;
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys: [`  ${longKey}  `, `syn-${'b'.repeat(10000)}`],
          pastUserIds: [longKey],
        }),
      ).toEqual({
        returningUserKeys: [longKey],
        firstTimeUserKeys: [`syn-${'b'.repeat(10000)}`],
      });
    });

    it('handles many current keys and many past ids', () => {
      const currentUserKeys = Array.from({ length: 1000 }, (_, i) => `syn-user-${i}`);
      const pastUserIds = Array.from({ length: 1000 }, (_, i) => `syn-user-${i * 2}`);
      const result = resolveKiramekiReturningAndFirstTimeUserKeys({
        currentUserKeys,
        pastUserIds,
      });
      expect(result.returningUserKeys).toEqual(
        Array.from({ length: 500 }, (_, i) => `syn-user-${i * 2}`),
      );
      expect(result.firstTimeUserKeys).toEqual(
        Array.from({ length: 500 }, (_, i) => `syn-user-${i * 2 + 1}`),
      );
    });

    it('handles many duplicate keys without deduplicating them', () => {
      const currentUserKeys = Array.from({ length: 1000 }, () => 'syn-user-001');
      expect(
        resolveKiramekiReturningAndFirstTimeUserKeys({
          currentUserKeys,
          pastUserIds: new Set(['syn-user-001']),
        }),
      ).toEqual({
        returningUserKeys: currentUserKeys,
        firstTimeUserKeys: [],
      });
    });
  });
});