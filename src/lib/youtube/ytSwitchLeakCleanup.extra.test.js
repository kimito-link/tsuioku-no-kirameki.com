import { describe, it, expect } from 'vitest';
import { pickSwitchLeakPks } from './ytSwitchLeakCleanup.js';

describe('pickSwitchLeakPks', () => {
  describe('basic leak detection', () => {
    it('returns pk of an early author who was in prev and never appears later', () => {
      const target = [
        { pk: 'syn-pk-1', channelId: 'syn-ch-1', recordedAt: 1000 },
        { pk: 'syn-pk-2', channelId: 'syn-ch-2', recordedAt: 1500 },
      ];
      const prev = [{ channelId: 'syn-ch-1', recordedAt: 10 }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual(['syn-pk-1']);
    });

    it('returns multiple pks in target order', () => {
      const target = [
        { pk: 'syn-pk-b', name: 'syn-user-b', recordedAt: 1200 },
        { pk: 'syn-pk-a', name: 'syn-user-a', recordedAt: 1000 },
        { pk: 'syn-pk-c', name: 'syn-user-c', recordedAt: 1100 },
      ];
      const prev = [
        { name: 'syn-user-a' },
        { name: 'syn-user-b' },
        { name: 'syn-user-c' },
      ];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual([
        'syn-pk-b',
        'syn-pk-a',
        'syn-pk-c',
      ]);
    });

    it('keeps duplicate early rows as separate pks', () => {
      const target = [
        { pk: 'syn-pk-1', name: 'syn-user', recordedAt: 1000 },
        { pk: 'syn-pk-2', name: 'syn-user', recordedAt: 1000 },
      ];
      const prev = [{ name: 'syn-user' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual([
        'syn-pk-1',
        'syn-pk-2',
      ]);
    });

    it('does not return an author who was not in prev', () => {
      const target = [{ pk: 'syn-pk-1', name: 'syn-new', recordedAt: 1000 }];
      const prev = [{ name: 'syn-other' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual([]);
    });

    it('ignores recordedAt of prev items entirely', () => {
      const target = [{ pk: 'syn-pk-1', name: 'syn-user', recordedAt: 5000 }];
      const prev = [{ name: 'syn-user', recordedAt: 'not-a-number' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual(['syn-pk-1']);
    });
  });

  describe('empty / non-array inputs', () => {
    it('returns [] when either side is an empty array', () => {
      const item = { pk: 'syn-pk-1', name: 'syn-user', recordedAt: 1000 };
      expect(pickSwitchLeakPks([], [item])).toEqual([]);
      expect(pickSwitchLeakPks([item], [])).toEqual([]);
      expect(pickSwitchLeakPks([], [])).toEqual([]);
    });

    it('returns [] when either side is null or undefined', () => {
      const item = { pk: 'syn-pk-1', name: 'syn-user', recordedAt: 1000 };
      expect(pickSwitchLeakPks(null, [item])).toEqual([]);
      expect(pickSwitchLeakPks(undefined, [item])).toEqual([]);
      expect(pickSwitchLeakPks([item], null)).toEqual([]);
      expect(pickSwitchLeakPks([item], undefined)).toEqual([]);
      expect(pickSwitchLeakPks(null, null)).toEqual([]);
      expect(pickSwitchLeakPks(undefined, undefined)).toEqual([]);
      expect(pickSwitchLeakPks()).toEqual([]);
    });

    it('returns [] when either side is not an array', () => {
      const item = { pk: 'syn-pk-1', name: 'syn-user', recordedAt: 1000 };
      expect(pickSwitchLeakPks('syn-user', [item])).toEqual([]);
      expect(pickSwitchLeakPks(123, [item])).toEqual([]);
      expect(pickSwitchLeakPks(true, [item])).toEqual([]);
      expect(pickSwitchLeakPks({ 0: item, length: 1 }, [item])).toEqual([]);
      expect(pickSwitchLeakPks([item], 'syn-user')).toEqual([]);
      expect(pickSwitchLeakPks([item], 0)).toEqual([]);
      expect(pickSwitchLeakPks([item], { name: 'syn-user' })).toEqual([]);
    });

    it('does not throw on null / undefined / primitive entries inside arrays', () => {
      const target = [
        null,
        undefined,
        42,
        'syn-text',
        { pk: 'syn-pk-1', name: 'syn-user', recordedAt: 1000 },
      ];
      const prev = [null, undefined, false, { name: 'syn-user' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual(['syn-pk-1']);
    });
  });

  describe('recordedAt validity and first timestamp', () => {
    it('returns [] when every target recordedAt is invalid', () => {
      const target = [
        { pk: 'syn-pk-1', name: 'syn-user', recordedAt: undefined },
        { pk: 'syn-pk-2', name: 'syn-user', recordedAt: NaN },
        { pk: 'syn-pk-3', name: 'syn-user', recordedAt: 'syn-time' },
        { pk: 'syn-pk-4', name: 'syn-user', recordedAt: {} },
        { pk: 'syn-pk-5', name: 'syn-user' },
      ];
      const prev = [{ name: 'syn-user' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual([]);
    });

    it('uses the minimum finite recordedAt regardless of row order', () => {
      const target = [
        { pk: 'syn-pk-late', name: 'syn-user', recordedAt: 9000 },
        { pk: 'syn-pk-first', name: 'syn-user', recordedAt: 2000 },
        { pk: 'syn-pk-mid', name: 'syn-other', recordedAt: 4000 },
      ];
      const prev = [{ name: 'syn-user' }, { name: 'syn-other' }];
      // first = 2000, edge = 5000; syn-user also appears at 9000 (> edge)
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual(['syn-pk-mid']);
    });

    it('ignores invalid recordedAt rows when computing first and when collecting', () => {
      const target = [
        { pk: 'syn-pk-bad', name: 'syn-user', recordedAt: 'oops' },
        { pk: 'syn-pk-good', name: 'syn-user', recordedAt: 1000 },
      ];
      const prev = [{ name: 'syn-user' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual(['syn-pk-good']);
    });

    it('accepts numeric-string recordedAt via Number conversion', () => {
      const target = [
        { pk: 'syn-pk-1', name: 'syn-user', recordedAt: '1000' },
        { pk: 'syn-pk-2', name: 'syn-other', recordedAt: '2500' },
      ];
      const prev = [{ name: 'syn-user' }, { name: 'syn-other' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual([
        'syn-pk-1',
        'syn-pk-2',
      ]);
    });

    it('treats recordedAt null and empty string as 0 via Number conversion', () => {
      const targetNull = [
        { pk: 'syn-pk-null', name: 'syn-user', recordedAt: null },
      ];
      const targetEmpty = [
        { pk: 'syn-pk-empty', name: 'syn-user', recordedAt: '' },
      ];
      const prev = [{ name: 'syn-user' }];
      expect(pickSwitchLeakPks(targetNull, prev, 3000)).toEqual([
        'syn-pk-null',
      ]);
      expect(pickSwitchLeakPks(targetEmpty, prev, 3000)).toEqual([
        'syn-pk-empty',
      ]);
    });

    it('treats Infinity recordedAt as a later appearance, not as first', () => {
      const target = [
        { pk: 'syn-pk-inf', name: 'syn-user', recordedAt: Infinity },
        { pk: 'syn-pk-early', name: 'syn-user', recordedAt: 1000 },
      ];
      const prev = [{ name: 'syn-user' }];
      // first = 1000; Infinity > edge, so syn-user is a later author
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual([]);
    });

    it('handles -Infinity and negative recordedAt as ordinary non-finite / finite values', () => {
      const target = [
        { pk: 'syn-pk-neg', name: 'syn-user', recordedAt: -5000 },
        { pk: 'syn-pk-zero', name: 'syn-other', recordedAt: 0 },
      ];
      const prev = [{ name: 'syn-user' }, { name: 'syn-other' }];
      // first = -5000, edge = -2000; only the -5000 row is <= edge
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual(['syn-pk-neg']);
    });
  });

  describe('windowMs boundary', () => {
    it('uses 3000 as the default windowMs when omitted', () => {
      const target = [
        { pk: 'syn-pk-first', name: 'syn-user', recordedAt: 10000 },
        { pk: 'syn-pk-edge', name: 'syn-other', recordedAt: 13000 },
        { pk: 'syn-pk-out', name: 'syn-third', recordedAt: 13001 },
      ];
      const prev = [
        { name: 'syn-user' },
        { name: 'syn-other' },
        { name: 'syn-third' },
      ];
      expect(pickSwitchLeakPks(target, prev)).toEqual([
        'syn-pk-first',
        'syn-pk-edge',
      ]);
    });

    it('uses 3000 as the default windowMs when windowMs is undefined', () => {
      const target = [
        { pk: 'syn-pk-1', name: 'syn-user', recordedAt: 0 },
        { pk: 'syn-pk-2', name: 'syn-other', recordedAt: 3000 },
        { pk: 'syn-pk-3', name: 'syn-third', recordedAt: 3001 },
      ];
      const prev = [
        { name: 'syn-user' },
        { name: 'syn-other' },
        { name: 'syn-third' },
      ];
      expect(pickSwitchLeakPks(target, prev, undefined)).toEqual([
        'syn-pk-1',
        'syn-pk-2',
      ]);
    });

    it('includes a row exactly at first + windowMs (<= edge)', () => {
      const target = [
        { pk: 'syn-pk-1', name: 'syn-user', recordedAt: 2000 },
        { pk: 'syn-pk-2', name: 'syn-other', recordedAt: 2500 },
      ];
      const prev = [{ name: 'syn-user' }, { name: 'syn-other' }];
      expect(pickSwitchLeakPks(target, prev, 500)).toEqual([
        'syn-pk-1',
        'syn-pk-2',
      ]);
    });

    it('excludes a row 1ms past the edge', () => {
      const target = [
        { pk: 'syn-pk-1', name: 'syn-user', recordedAt: 2000 },
        { pk: 'syn-pk-2', name: 'syn-other', recordedAt: 2501 },
      ];
      const prev = [{ name: 'syn-user' }, { name: 'syn-other' }];
      expect(pickSwitchLeakPks(target, prev, 500)).toEqual(['syn-pk-1']);
    });

    it('with windowMs 0 only rows at the first timestamp are included', () => {
      const target = [
        { pk: 'syn-pk-1', name: 'syn-user', recordedAt: 7000 },
        { pk: 'syn-pk-2', name: 'syn-other', recordedAt: 7000 },
        { pk: 'syn-pk-3', name: 'syn-third', recordedAt: 7001 },
      ];
      const prev = [
        { name: 'syn-user' },
        { name: 'syn-other' },
        { name: 'syn-third' },
      ];
      expect(pickSwitchLeakPks(target, prev, 0)).toEqual([
        'syn-pk-1',
        'syn-pk-2',
      ]);
    });

    it('with a negative windowMs nothing is included', () => {
      const target = [{ pk: 'syn-pk-1', name: 'syn-user', recordedAt: 1000 }];
      const prev = [{ name: 'syn-user' }];
      expect(pickSwitchLeakPks(target, prev, -1)).toEqual([]);
    });

    it('with windowMs NaN nothing is included', () => {
      const target = [{ pk: 'syn-pk-1', name: 'syn-user', recordedAt: 1000 }];
      const prev = [{ name: 'syn-user' }];
      expect(pickSwitchLeakPks(target, prev, NaN)).toEqual([]);
    });

    it('with windowMs null the edge is the first timestamp itself', () => {
      const target = [
        { pk: 'syn-pk-1', name: 'syn-user', recordedAt: 1000 },
        { pk: 'syn-pk-2', name: 'syn-other', recordedAt: 1001 },
      ];
      const prev = [{ name: 'syn-user' }, { name: 'syn-other' }];
      expect(pickSwitchLeakPks(target, prev, null)).toEqual(['syn-pk-1']);
    });

    it('with a huge windowMs every prev author without exception is included', () => {
      const target = [
        { pk: 'syn-pk-1', name: 'syn-user', recordedAt: 1000 },
        { pk: 'syn-pk-2', name: 'syn-user', recordedAt: 999999 },
      ];
      const prev = [{ name: 'syn-user' }];
      expect(pickSwitchLeakPks(target, prev, Number.MAX_SAFE_INTEGER)).toEqual(
        ['syn-pk-1', 'syn-pk-2'],
      );
    });
  });

  describe('later author exclusion', () => {
    it('excludes an author who also comments after the window', () => {
      const target = [
        { pk: 'syn-pk-early', name: 'syn-user', recordedAt: 1000 },
        { pk: 'syn-pk-later', name: 'syn-user', recordedAt: 10000 },
      ];
      const prev = [{ name: 'syn-user' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual([]);
    });

    it('does not exclude an author whose later row is exactly at the edge', () => {
      const target = [
        { pk: 'syn-pk-1', channelId: 'syn-ch-1', recordedAt: 1000 },
        { pk: 'syn-pk-2', channelId: 'syn-ch-1', recordedAt: 4000 },
      ];
      const prev = [{ channelId: 'syn-ch-1' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual([
        'syn-pk-1',
        'syn-pk-2',
      ]);
    });

    it('excludes when the later row is 1ms past the edge', () => {
      const target = [
        { pk: 'syn-pk-1', channelId: 'syn-ch-1', recordedAt: 1000 },
        { pk: 'syn-pk-2', channelId: 'syn-ch-1', recordedAt: 4001 },
      ];
      const prev = [{ channelId: 'syn-ch-1' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual([]);
    });

    it('a later appearance by a different author does not exclude the early author', () => {
      const target = [
        { pk: 'syn-pk-1', name: 'syn-user', recordedAt: 1000 },
        { pk: 'syn-pk-2', name: 'syn-other', recordedAt: 99999 },
      ];
      const prev = [{ name: 'syn-user' }, { name: 'syn-other' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual(['syn-pk-1']);
    });

    it('later exclusion works through channelId even if the display name changed', () => {
      const target = [
        { pk: 'syn-pk-1', channelId: 'syn-ch-1', name: 'syn-old', recordedAt: 1000 },
        { pk: 'syn-pk-2', channelId: 'syn-ch-1', name: 'syn-new', recordedAt: 9000 },
      ];
      const prev = [{ channelId: 'syn-ch-1', name: 'syn-old' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual([]);
    });
  });

  describe('authorKey: channelId priority and name fallback', () => {
    it('matches by channelId even when names differ', () => {
      const target = [
        { pk: 'syn-pk-1', channelId: 'syn-ch-1', name: 'syn-name-a', recordedAt: 1000 },
      ];
      const prev = [{ channelId: 'syn-ch-1', name: 'syn-name-b' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual(['syn-pk-1']);
    });

    it('does not match by name when both sides have different channelIds', () => {
      const target = [
        { pk: 'syn-pk-1', channelId: 'syn-ch-1', name: 'syn-same', recordedAt: 1000 },
      ];
      const prev = [{ channelId: 'syn-ch-2', name: 'syn-same' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual([]);
    });

    it('trims channelId before matching', () => {
      const target = [
        { pk: 'syn-pk-1', channelId: '  syn-ch-1  ', recordedAt: 1000 },
      ];
      const prev = [{ channelId: 'syn-ch-1' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual(['syn-pk-1']);
    });

    it('falls back to name when channelId is empty, whitespace, or missing', () => {
      const prev = [{ name: 'syn-user' }];
      expect(
        pickSwitchLeakPks(
          [{ pk: 'syn-pk-1', channelId: '', name: 'syn-user', recordedAt: 1000 }],
          prev,
          3000,
        ),
      ).toEqual(['syn-pk-1']);
      expect(
        pickSwitchLeakPks(
          [{ pk: 'syn-pk-2', channelId: '   ', name: 'syn-user', recordedAt: 1000 }],
          prev,
          3000,
        ),
      ).toEqual(['syn-pk-2']);
      expect(
        pickSwitchLeakPks(
          [{ pk: 'syn-pk-3', name: 'syn-user', recordedAt: 1000 }],
          prev,
          3000,
        ),
      ).toEqual(['syn-pk-3']);
    });

    it('falls back to authorName when name is missing or empty', () => {
      const prev = [{ authorName: 'syn-author' }];
      expect(
        pickSwitchLeakPks(
          [{ pk: 'syn-pk-1', authorName: 'syn-author', recordedAt: 1000 }],
          prev,
          3000,
        ),
      ).toEqual(['syn-pk-1']);
      expect(
        pickSwitchLeakPks(
          [{ pk: 'syn-pk-2', name: '', authorName: 'syn-author', recordedAt: 1000 }],
          prev,
          3000,
        ),
      ).toEqual(['syn-pk-2']);
    });

    it('name wins over authorName when both are present', () => {
      const target = [
        {
          pk: 'syn-pk-1',
          name: 'syn-name',
          authorName: 'syn-author',
          recordedAt: 1000,
        },
      ];
      expect(
        pickSwitchLeakPks(target, [{ authorName: 'syn-author' }], 3000),
      ).toEqual([]);
      expect(
        pickSwitchLeakPks(target, [{ name: 'syn-name' }], 3000),
      ).toEqual(['syn-pk-1']);
    });

    it('authorName on the target can match name on the prev side', () => {
      const target = [{ pk: 'syn-pk-1', authorName: 'syn-user', recordedAt: 1000 }];
      const prev = [{ name: 'syn-user' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual(['syn-pk-1']);
    });

    it('trims name / authorName before matching', () => {
      const target = [
        { pk: 'syn-pk-1', name: '  syn-user  ', recordedAt: 1000 },
        { pk: 'syn-pk-2', authorName: '\tsyn-other\n', recordedAt: 1000 },
      ];
      const prev = [{ name: 'syn-user' }, { name: 'syn-other' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual([
        'syn-pk-1',
        'syn-pk-2',
      ]);
    });

    it('rows with no channelId and no name produce no key and are never returned', () => {
      const target = [
        { pk: 'syn-pk-1', recordedAt: 1000 },
        { pk: 'syn-pk-2', channelId: '', name: '', authorName: '', recordedAt: 1000 },
        { pk: 'syn-pk-3', name: '   ', recordedAt: 1000 },
      ];
      const prev = [{ recordedAt: 500 }, { name: '' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual([]);
    });

    it('stringifies non-string channelId / name values', () => {
      const target = [{ pk: 'syn-pk-1', channelId: 12345, recordedAt: 1000 }];
      const prev = [{ channelId: '12345' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual(['syn-pk-1']);
    });
  });

  describe('pk handling', () => {
    it('does not output rows whose pk is missing or falsy', () => {
      const target = [
        { name: 'syn-user', recordedAt: 1000 },
        { pk: '', name: 'syn-user', recordedAt: 1000 },
        { pk: 0, name: 'syn-user', recordedAt: 1000 },
        { pk: null, name: 'syn-user', recordedAt: 1000 },
        { pk: undefined, name: 'syn-user', recordedAt: 1000 },
        { pk: false, name: 'syn-user', recordedAt: 1000 },
        { pk: 'syn-pk-ok', name: 'syn-user', recordedAt: 1000 },
      ];
      const prev = [{ name: 'syn-user' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual(['syn-pk-ok']);
    });

    it('converts a truthy non-string pk to a string', () => {
      const target = [
        { pk: 123, name: 'syn-user', recordedAt: 1000 },
        { pk: true, name: 'syn-other', recordedAt: 1000 },
      ];
      const prev = [{ name: 'syn-user' }, { name: 'syn-other' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual(['123', 'true']);
    });
  });

  describe('huge values, full-width characters and emoji', () => {
    it('handles very large recordedAt values', () => {
      const base = 1_000_000_000_000_000;
      const target = [
        { pk: 'syn-pk-1', name: 'syn-user', recordedAt: base },
        { pk: 'syn-pk-2', name: 'syn-other', recordedAt: base + 3000 },
        { pk: 'syn-pk-3', name: 'syn-third', recordedAt: base + 3001 },
      ];
      const prev = [
        { name: 'syn-user' },
        { name: 'syn-other' },
        { name: 'syn-third' },
      ];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual([
        'syn-pk-1',
        'syn-pk-2',
      ]);
    });

    it('handles recordedAt at Number.MAX_SAFE_INTEGER', () => {
      const target = [
        {
          pk: 'syn-pk-1',
          name: 'syn-user',
          recordedAt: Number.MAX_SAFE_INTEGER,
        },
      ];
      const prev = [{ name: 'syn-user' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual(['syn-pk-1']);
    });

    it('matches full-width names exactly and does not equate them with half-width', () => {
      const prev = [{ name: 'ｓｙｎ－ｕｓｅｒ' }];
      expect(
        pickSwitchLeakPks(
          [{ pk: 'syn-pk-1', name: 'ｓｙｎ－ｕｓｅｒ', recordedAt: 1000 }],
          prev,
          3000,
        ),
      ).toEqual(['syn-pk-1']);
      expect(
        pickSwitchLeakPks(
          [{ pk: 'syn-pk-2', name: 'syn-user', recordedAt: 1000 }],
          prev,
          3000,
        ),
      ).toEqual([]);
    });

    it('matches full-width channelIds exactly', () => {
      const target = [{ pk: 'syn-pk-1', channelId: 'ｃｈ－１２３', recordedAt: 1000 }];
      expect(
        pickSwitchLeakPks(target, [{ channelId: 'ｃｈ－１２３' }], 3000),
      ).toEqual(['syn-pk-1']);
      expect(
        pickSwitchLeakPks(target, [{ channelId: 'ch-123' }], 3000),
      ).toEqual([]);
    });

    it('trims ideographic space (U+3000) around a name', () => {
      const target = [{ pk: 'syn-pk-1', name: '　syn-user　', recordedAt: 1000 }];
      const prev = [{ name: 'syn-user' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual(['syn-pk-1']);
    });

    it('matches names containing emoji exactly', () => {
      const target = [
        { pk: 'syn-pk-1', name: '😀 syn-smile', recordedAt: 1000 },
        { pk: 'syn-pk-2', name: '🎉 syn-party', recordedAt: 1000 },
      ];
      const prev = [{ name: '😀 syn-smile' }, { name: '🎉 syn-party' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual([
        'syn-pk-1',
        'syn-pk-2',
      ]);
    });

    it('does not match a different emoji name', () => {
      const target = [{ pk: 'syn-pk-1', name: '😀 syn-smile', recordedAt: 1000 }];
      const prev = [{ name: '😭 syn-smile' }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual([]);
    });

    it('handles a very long name without special-casing', () => {
      const longName = `syn-${'x'.repeat(10000)}`;
      const target = [{ pk: 'syn-pk-1', name: longName, recordedAt: 1000 }];
      const prev = [{ name: longName }];
      expect(pickSwitchLeakPks(target, prev, 3000)).toEqual(['syn-pk-1']);
    });
  });
});