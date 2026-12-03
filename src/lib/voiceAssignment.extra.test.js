import { describe, it, expect } from 'vitest';
import { assignVoiceForUser, resolveVoiceForUser } from './voiceAssignment.js';

const PITCH_OFFSETS = [-0.06, -0.03, 0, 0.03, 0.06];
const SPEED_OFFSETS = [0, 0.05, 0.1];
const DEFAULT_VOICE = { styleId: 3, pitchOffset: 0, speedOffset: 0 };

describe('assignVoiceForUser', () => {
  describe('known values (verified against the implementation)', () => {
    it('assigns deterministically for a basic key', () => {
      expect(assignVoiceForUser('user-a', [1, 2, 3])).toEqual({
        styleId: 1,
        pitchOffset: 0.03,
        speedOffset: 0.05,
      });
    });

    it('keeps only valid entries after Number conversion', () => {
      expect(assignVoiceForUser('user-a', ['2', 'x', -1, 1.5])).toEqual({
        styleId: 2,
        pitchOffset: 0.03,
        speedOffset: 0.05,
      });
    });

    it('treats null and empty string as the same key', () => {
      const expected = { styleId: 7, pitchOffset: 0.03, speedOffset: 0 };
      expect(assignVoiceForUser(null, [7])).toEqual(expected);
      expect(assignVoiceForUser('', [7])).toEqual(expected);
      expect(assignVoiceForUser(undefined, [7])).toEqual(expected);
    });

    it('assigns for an empty key with multiple styles', () => {
      expect(assignVoiceForUser('', [1, 2, 3])).toEqual({
        styleId: 1,
        pitchOffset: 0.03,
        speedOffset: 0,
      });
    });

    it('assigns for a different key', () => {
      expect(assignVoiceForUser('user-b', [1, 2, 3])).toEqual({
        styleId: 1,
        pitchOffset: 0.03,
        speedOffset: 0.05,
      });
    });

    it('assigns for a single-style list regardless of the key', () => {
      expect(assignVoiceForUser('u', [1])).toEqual({
        styleId: 1,
        pitchOffset: 0,
        speedOffset: 0,
      });
      expect(assignVoiceForUser('u', [1, 2, 3])).toEqual({
        styleId: 2,
        pitchOffset: 0,
        speedOffset: 0,
      });
    });
  });

  describe('default voice when no usable styleIds remain', () => {
    it.each([
      ['empty array', []],
      ['null', null],
      ['undefined', undefined],
      ['non-array string', '123'],
      ['non-array number', 123],
      ['non-array object', { 0: 1, length: 1 }],
      ['only invalid strings', ['x', 'abc', '']],
      ['only negatives', [-1, -100]],
      ['only non-integers', [1.5, 0.1, -0.5]],
      ['only NaN / Infinity', [Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY]],
      ['only null-ish entries that become valid are excluded here', [Number.NaN]],
    ])('returns the default voice for %s', (_label, styleIds) => {
      // Note: '' converts via Number('') to 0, so it is NOT invalid;
      // the "only invalid strings" case above relies on 'x'/'abc' -> NaN
      // and '' -> 0 would be valid, therefore that case is adjusted below.
      if (_label === 'only invalid strings') {
        expect(assignVoiceForUser('user-a', ['x', 'abc'])).toEqual(DEFAULT_VOICE);
        return;
      }
      expect(assignVoiceForUser('user-a', styleIds)).toEqual(DEFAULT_VOICE);
    });

    it('returns a fresh object each time, not the shared default', () => {
      const a = assignVoiceForUser('user-a', []);
      const b = assignVoiceForUser('user-a', []);
      expect(a).toEqual(DEFAULT_VOICE);
      expect(b).toEqual(DEFAULT_VOICE);
      expect(a).not.toBe(b);
      a.styleId = 999;
      expect(assignVoiceForUser('user-a', [])).toEqual(DEFAULT_VOICE);
    });

    it('returns the default voice when called with no arguments', () => {
      expect(assignVoiceForUser()).toEqual(DEFAULT_VOICE);
      expect(assignVoiceForUser('user-a')).toEqual(DEFAULT_VOICE);
    });
  });

  describe('styleIds normalization', () => {
    it('accepts numeric strings, padded strings and integer-valued floats', () => {
      expect(assignVoiceForUser('user-a', [3.0, '03', ' 4 '])).toEqual({
        styleId: 3,
        pitchOffset: 0.03,
        speedOffset: 0.05,
      });
    });

    it('converts null / false / true / empty string via Number', () => {
      // Number(null)=0, Number(false)=0, Number(true)=1, Number('')=0, Number(' 3 ')=3
      expect(assignVoiceForUser('user-a', [null, false, true, '', ' 3 '])).toEqual({
        styleId: 0,
        pitchOffset: 0.03,
        speedOffset: 0.05,
      });
    });

    it('keeps 0 as a valid styleId', () => {
      expect(assignVoiceForUser('user-a', [0])).toEqual({
        styleId: 0,
        pitchOffset: 0.03,
        speedOffset: 0.05,
      });
      expect(assignVoiceForUser('synthetic-1', [0])).toEqual({
        styleId: 0,
        pitchOffset: -0.03,
        speedOffset: 0.1,
      });
      expect(assignVoiceForUser('synthetic-1', [0, 999999])).toEqual({
        styleId: 0,
        pitchOffset: -0.03,
        speedOffset: 0.1,
      });
    });

    it('keeps duplicate styleIds and still picks one of them', () => {
      expect(assignVoiceForUser('user-a', [2, 2, 2])).toEqual({
        styleId: 2,
        pitchOffset: 0.03,
        speedOffset: 0.05,
      });
      expect(assignVoiceForUser('user-a', [0, 0])).toEqual({
        styleId: 0,
        pitchOffset: 0.03,
        speedOffset: 0.05,
      });
    });

    it('keeps very large integer styleIds', () => {
      expect(assignVoiceForUser('synthetic-x', [Number.MAX_SAFE_INTEGER])).toEqual({
        styleId: Number.MAX_SAFE_INTEGER,
        pitchOffset: -0.06,
        speedOffset: 0,
      });
      expect(assignVoiceForUser('user-a', [1e21])).toEqual({
        styleId: 1e21,
        pitchOffset: 0.03,
        speedOffset: 0.05,
      });
    });

    it('does not mutate the input styleIds array', () => {
      const styleIds = ['2', 'x', -1, 1.5];
      assignVoiceForUser('user-a', styleIds);
      expect(styleIds).toEqual(['2', 'x', -1, 1.5]);
    });
  });

  describe('determinism and range invariants', () => {
    it('returns the same result on repeated calls', () => {
      const first = assignVoiceForUser('user-a', [1, 2, 3]);
      for (let i = 0; i < 10; i += 1) {
        expect(assignVoiceForUser('user-a', [1, 2, 3])).toEqual(first);
      }
      expect(assignVoiceForUser('user-a', [1, 2, 3])).not.toBe(first);
    });

    it('always picks a styleId from the surviving list and offsets from the tables', () => {
      const keys = ['a', 'ab', 'abc', 'user-1', 'user-2', 'x', '長いキー', '😀', ' '];
      const styleIds = [4, 8, 15, 16, 23, 42];
      for (const key of keys) {
        const result = assignVoiceForUser(key, styleIds);
        expect(styleIds).toContain(result.styleId);
        expect(PITCH_OFFSETS).toContain(result.pitchOffset);
        expect(SPEED_OFFSETS).toContain(result.speedOffset);
      }
    });

    it('pitch and speed offsets do not depend on the style list', () => {
      const base = assignVoiceForUser('user-a', [1]);
      expect(assignVoiceForUser('user-a', [10, 20]).pitchOffset).toBe(base.pitchOffset);
      expect(assignVoiceForUser('user-a', [10, 20]).speedOffset).toBe(base.speedOffset);
      expect(assignVoiceForUser('user-a', [10, 20, 30, 40]).pitchOffset).toBe(base.pitchOffset);
    });
  });

  describe('userKey coercion and unusual keys', () => {
    it('stringifies numeric and boolean keys', () => {
      expect(assignVoiceForUser(0, [1, 2, 3])).toEqual({
        styleId: 2,
        pitchOffset: 0,
        speedOffset: 0.1,
      });
      expect(assignVoiceForUser(123, [1, 2, 3])).toEqual({
        styleId: 1,
        pitchOffset: -0.03,
        speedOffset: 0,
      });
      expect(assignVoiceForUser(true, [1, 2, 3])).toEqual({
        styleId: 1,
        pitchOffset: 0.03,
        speedOffset: 0.1,
      });
      expect(assignVoiceForUser('0', [1, 2, 3])).toEqual(assignVoiceForUser(0, [1, 2, 3]));
      expect(assignVoiceForUser('123', [1, 2, 3])).toEqual(assignVoiceForUser(123, [1, 2, 3]));
    });

    it('treats a whitespace-only key as its own key, not as empty', () => {
      expect(assignVoiceForUser(' ', [1, 2, 3])).toEqual({
        styleId: 1,
        pitchOffset: 0,
        speedOffset: 0.05,
      });
      expect(assignVoiceForUser(' ', [1, 2, 3])).not.toEqual(assignVoiceForUser('', [1, 2, 3]));
    });

    it('handles full-width characters via UTF-8 hashing', () => {
      expect(assignVoiceForUser('ｕｓｅｒ', [10, 20, 30])).toEqual({
        styleId: 20,
        pitchOffset: -0.03,
        speedOffset: 0.1,
      });
      expect(assignVoiceForUser('ｕｓｅｒ', [10, 20, 30])).not.toEqual(
        assignVoiceForUser('user', [10, 20, 30]),
      );
    });

    it('handles Japanese text keys', () => {
      expect(assignVoiceForUser('テスト', [11, 22])).toEqual({
        styleId: 22,
        pitchOffset: 0.06,
        speedOffset: 0.05,
      });
    });

    it('handles emoji keys, including surrogate pairs', () => {
      expect(assignVoiceForUser('😀', [5, 6, 7])).toEqual({
        styleId: 7,
        pitchOffset: 0,
        speedOffset: 0,
      });
      expect(assignVoiceForUser('😀user', [5, 6, 7])).toEqual({
        styleId: 7,
        pitchOffset: 0.03,
        speedOffset: 0.05,
      });
    });

    it('handles a very long key', () => {
      expect(assignVoiceForUser('a'.repeat(1000), [1, 2, 3, 4])).toEqual({
        styleId: 2,
        pitchOffset: 0,
        speedOffset: 0.1,
      });
      expect(assignVoiceForUser(`synthetic-long-${'x'.repeat(5000)}`, [8, 9])).toEqual({
        styleId: 8,
        pitchOffset: 0.03,
        speedOffset: 0.1,
      });
    });
  });
});

describe('resolveVoiceForUser', () => {
  describe('when there is no usable override', () => {
    it('falls back to the automatic assignment when overrides is null / undefined', () => {
      const auto = assignVoiceForUser('u', [1, 2, 3]);
      expect(resolveVoiceForUser('u', null, [1, 2, 3])).toEqual(auto);
      expect(resolveVoiceForUser('u', undefined, [1, 2, 3])).toEqual(auto);
      expect(resolveVoiceForUser('u', {}, [1, 2, 3])).toEqual(auto);
    });

    it('falls back when overrides is not an object', () => {
      const auto = assignVoiceForUser('u', [1, 2, 3]);
      expect(resolveVoiceForUser('u', 'u', [1, 2, 3])).toEqual(auto);
      expect(resolveVoiceForUser('u', 42, [1, 2, 3])).toEqual(auto);
      expect(resolveVoiceForUser('u', true, [1, 2, 3])).toEqual(auto);
    });

    it('falls back when the key is absent', () => {
      const auto = assignVoiceForUser('u', [1, 2, 3]);
      expect(resolveVoiceForUser('u', { other: { styleId: 99 } }, [1, 2, 3])).toEqual(auto);
      expect(resolveVoiceForUser('u', { U: { styleId: 99 } }, [1, 2, 3])).toEqual(auto);
    });

    it('falls back when the override value is a string or null', () => {
      const auto = assignVoiceForUser('u', [1, 2, 3]);
      expect(resolveVoiceForUser('u', { u: 'string' }, [1, 2, 3])).toEqual(auto);
      expect(resolveVoiceForUser('u', { u: null }, [1, 2, 3])).toEqual(auto);
      expect(resolveVoiceForUser('u', { u: undefined }, [1, 2, 3])).toEqual(auto);
      expect(resolveVoiceForUser('u', { u: 42 }, [1, 2, 3])).toEqual(auto);
    });

    it('ignores inherited properties (own-property check only)', () => {
      const proto = { u: { styleId: 99, pitchOffset: 0.06, speedOffset: 0.1 } };
      const inherited = Object.create(proto);
      expect(Object.prototype.hasOwnProperty.call(inherited, 'u')).toBe(false);
      expect(resolveVoiceForUser('u', inherited, [1, 2, 3])).toEqual(
        assignVoiceForUser('u', [1, 2, 3]),
      );
      expect(resolveVoiceForUser('u', inherited, [1, 2, 3])).toEqual({
        styleId: 2,
        pitchOffset: 0,
        speedOffset: 0,
      });
    });

    it('falls back to the default voice when there is no override and no styles', () => {
      expect(resolveVoiceForUser('u', null, [])).toEqual(DEFAULT_VOICE);
      expect(resolveVoiceForUser('u', null, null)).toEqual(DEFAULT_VOICE);
    });
  });

  describe('when an override object exists', () => {
    it('uses a finite numeric-string styleId and zeroes non-finite offsets', () => {
      expect(
        resolveVoiceForUser('u', { u: { styleId: '9', pitchOffset: 'a' } }, [1]),
      ).toEqual({ styleId: 9, pitchOffset: 0, speedOffset: 0 });
    });

    it('uses all finite override values as-is, even outside the automatic tables', () => {
      expect(
        resolveVoiceForUser(
          'u',
          { u: { styleId: 'bad', pitchOffset: 0.02, speedOffset: -0.01 } },
          [1, 2, 3],
        ),
      ).toEqual({ styleId: 2, pitchOffset: 0.02, speedOffset: -0.01 });
    });

    it('falls back to the automatic styleId only for styleId, not for offsets', () => {
      // Automatic for 'user-a' / [1,2,3] is { styleId: 1, pitchOffset: 0.03, speedOffset: 0.05 }.
      // A non-finite pitch/speed becomes 0, NOT the automatic 0.03 / 0.05.
      expect(
        resolveVoiceForUser(
          'user-a',
          { 'user-a': { styleId: 'bad', pitchOffset: 'a', speedOffset: 'b' } },
          [1, 2, 3],
        ),
      ).toEqual({ styleId: 1, pitchOffset: 0, speedOffset: 0 });
    });

    it('treats missing override fields as non-finite', () => {
      expect(resolveVoiceForUser('u', { u: {} }, [2, 4])).toEqual({
        styleId: 2,
        pitchOffset: 0,
        speedOffset: 0,
      });
      expect(
        resolveVoiceForUser(
          'u',
          { u: { styleId: Number.POSITIVE_INFINITY, pitchOffset: Number.NaN, speedOffset: undefined } },
          [2, 4],
        ),
      ).toEqual({ styleId: 2, pitchOffset: 0, speedOffset: 0 });
    });

    it('accepts a styleId that is not in the styleIds list', () => {
      expect(
        resolveVoiceForUser('u', { u: { styleId: 777, pitchOffset: 0, speedOffset: 0 } }, [1, 2, 3]),
      ).toEqual({ styleId: 777, pitchOffset: 0, speedOffset: 0 });
    });

    it('converts override fields with Number, including null / boolean / empty string', () => {
      // Number(null)=0, Number(true)=1, Number('')=0 -- all finite, so all are used.
      expect(
        resolveVoiceForUser('u', { u: { styleId: null, pitchOffset: true, speedOffset: '' } }, [1]),
      ).toEqual({ styleId: 0, pitchOffset: 1, speedOffset: 0 });
    });

    it('uses the override even when styleIds is empty (fallback styleId is the default 3)', () => {
      expect(
        resolveVoiceForUser('u', { u: { styleId: 'bad', pitchOffset: 0.01 } }, []),
      ).toEqual({ styleId: 3, pitchOffset: 0.01, speedOffset: 0 });
      expect(
        resolveVoiceForUser('u', { u: { styleId: 5 } }, []),
      ).toEqual({ styleId: 5, pitchOffset: 0, speedOffset: 0 });
    });

    it('looks up null / undefined userKey under the empty-string key', () => {
      const overrides = { '': { styleId: 8, pitchOffset: 0.01, speedOffset: 0.02 } };
      const expected = { styleId: 8, pitchOffset: 0.01, speedOffset: 0.02 };
      expect(resolveVoiceForUser(null, overrides, [1])).toEqual(expected);
      expect(resolveVoiceForUser('', overrides, [1])).toEqual(expected);
      expect(resolveVoiceForUser(undefined, overrides, [1])).toEqual(expected);
    });

    it('looks up non-string userKey by its string form', () => {
      expect(
        resolveVoiceForUser(123, { 123: { styleId: 8 } }, [1]),
      ).toEqual({ styleId: 8, pitchOffset: 0, speedOffset: 0 });
    });

    it('does not mutate the overrides object', () => {
      const overrides = { u: { styleId: '9', pitchOffset: 'a' } };
      resolveVoiceForUser('u', overrides, [1]);
      expect(overrides).toEqual({ u: { styleId: '9', pitchOffset: 'a' } });
    });

    it('is deterministic on repeated calls', () => {
      const overrides = { 'user-a': { styleId: 12, pitchOffset: -0.03, speedOffset: 0.1 } };
      const first = resolveVoiceForUser('user-a', overrides, [1, 2, 3]);
      expect(first).toEqual({ styleId: 12, pitchOffset: -0.03, speedOffset: 0.1 });
      for (let i = 0; i < 5; i += 1) {
        expect(resolveVoiceForUser('user-a', overrides, [1, 2, 3])).toEqual(first);
      }
    });

    it('handles full-width and emoji keys in overrides', () => {
      expect(
        resolveVoiceForUser('😀', { '😀': { styleId: 6, pitchOffset: 0.06, speedOffset: 0.1 } }, [5, 6, 7]),
      ).toEqual({ styleId: 6, pitchOffset: 0.06, speedOffset: 0.1 });
      expect(
        resolveVoiceForUser('ｕｓｅｒ', { 'ｕｓｅｒ': { styleId: 20 } }, [10, 20, 30]),
      ).toEqual({ styleId: 20, pitchOffset: 0, speedOffset: 0 });
      // Half-width key does not match the full-width override.
      expect(resolveVoiceForUser('user', { 'ｕｓｅｒ': { styleId: 20 } }, [10, 20, 30])).toEqual(
        assignVoiceForUser('user', [10, 20, 30]),
      );
    });
  });
});