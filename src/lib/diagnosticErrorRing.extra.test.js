import { describe, it, expect } from 'vitest';
import {
  DIAGNOSTIC_RING_MAX,
  DIAGNOSTIC_RING_ENTRY_MAX_CHARS,
  trimRingEntryFields,
  mergeDiagnosticRingAppend,
} from './diagnosticErrorRing.js';

const makeEntry = (i, overrides = {}) => ({
  at: i,
  context: `ctx-${i}`,
  ...overrides,
});

describe('constants', () => {
  it('exports the documented limits', () => {
    expect(DIAGNOSTIC_RING_MAX).toBe(80);
    expect(DIAGNOSTIC_RING_ENTRY_MAX_CHARS).toBe(1000);
  });
});

describe('trimRingEntryFields', () => {
  it('keeps a minimal valid entry unchanged in shape', () => {
    const out = trimRingEntryFields({ at: 1700000000000, context: 'ctx-a' });
    expect(out).toEqual({ at: 1700000000000, context: 'ctx-a' });
    expect(Object.keys(out)).toEqual(['at', 'context']);
  });

  it('keeps all present optional fields', () => {
    const out = trimRingEntryFields({
      at: 42,
      context: 'ctx-b',
      phase: 'phase-1',
      message: 'synthetic failure',
      stackHead: 'Error: synthetic',
      liveId: 'live-001',
      sanitizedUrl: 'https://example.invalid/watch?v=synthetic',
      generation: 7,
      storageKey: 'diag:key:1',
    });
    expect(out).toEqual({
      at: 42,
      context: 'ctx-b',
      phase: 'phase-1',
      message: 'synthetic failure',
      stackHead: 'Error: synthetic',
      liveId: 'live-001',
      sanitizedUrl: 'https://example.invalid/watch?v=synthetic',
      generation: 7,
      storageKey: 'diag:key:1',
    });
  });

  it('drops unknown fields', () => {
    const out = trimRingEntryFields({
      at: 1,
      context: 'ctx-c',
      extra: 'should-not-survive',
      another: 123,
      nested: { x: 1 },
    });
    expect(out).toEqual({ at: 1, context: 'ctx-c' });
    expect(out).not.toHaveProperty('extra');
    expect(out).not.toHaveProperty('another');
    expect(out).not.toHaveProperty('nested');
  });

  it('does not mutate the input and returns a new object', () => {
    const entry = { at: 5, context: 'ctx-d', message: 'm'.repeat(2000) };
    const out = trimRingEntryFields(entry);
    expect(out).not.toBe(entry);
    expect(entry.message).toHaveLength(2000);
    expect(entry).toEqual({ at: 5, context: 'ctx-d', message: 'm'.repeat(2000) });
  });

  describe('at coercion', () => {
    it.each([
      [0, 0],
      [1, 1],
      [-42, -42],
      [12.9, 12.9],
      ['123', 123],
      ['0', 0],
      ['', 0],
      ['   ', 0],
      ['12a', 0],
      [null, 0],
      [undefined, 0],
      [NaN, 0],
      [false, 0],
      [true, 1],
      [[], 0],
      [[5], 5],
    ])('at=%o becomes %o', (at, expected) => {
      expect(trimRingEntryFields({ at, context: 'ctx' }).at).toBe(expected);
    });

    it('keeps Infinity for at because Number(Infinity) is truthy', () => {
      expect(trimRingEntryFields({ at: Infinity, context: 'ctx' }).at).toBe(Infinity);
      expect(trimRingEntryFields({ at: -Infinity, context: 'ctx' }).at).toBe(-Infinity);
    });

    it('treats a missing at as 0', () => {
      expect(trimRingEntryFields({ context: 'ctx' })).toEqual({ at: 0, context: 'ctx' });
    });
  });

  describe('context coercion and truncation (limit 32)', () => {
    it.each([
      ['', ''],
      [null, ''],
      [undefined, ''],
      [12345, '12345'],
      [0, '0'],
      [true, 'true'],
      [['a', 'b'], 'a,b'],
      [{}, '[object Object]'],
      [10n, '10'],
    ])('context=%o becomes %o', (context, expected) => {
      expect(trimRingEntryFields({ at: 1, context }).context).toBe(expected);
    });

    it('preserves interior and surrounding whitespace', () => {
      expect(trimRingEntryFields({ at: 1, context: '  a  b  ' }).context).toBe('  a  b  ');
      expect(trimRingEntryFields({ at: 1, context: '\n\tctx\n' }).context).toBe('\n\tctx\n');
    });

    it('keeps exactly 32 chars without an ellipsis', () => {
      const s = 'a'.repeat(32);
      const out = trimRingEntryFields({ at: 1, context: s }).context;
      expect(out).toBe(s);
      expect(out).toHaveLength(32);
    });

    it('truncates 33 chars to 32 chars plus an ellipsis', () => {
      const out = trimRingEntryFields({ at: 1, context: 'a'.repeat(33) }).context;
      expect(out).toBe(`${'a'.repeat(32)}…`);
      expect(out).toHaveLength(33);
    });

    it('truncates a huge context the same way', () => {
      const out = trimRingEntryFields({ at: 1, context: 'z'.repeat(10000) }).context;
      expect(out).toBe(`${'z'.repeat(32)}…`);
      expect(out).toHaveLength(33);
    });

    it('counts full-width characters as one code unit each', () => {
      expect(trimRingEntryFields({ at: 1, context: 'あ'.repeat(32) }).context).toBe('あ'.repeat(32));
      expect(trimRingEntryFields({ at: 1, context: 'あ'.repeat(33) }).context).toBe(
        `${'あ'.repeat(32)}…`,
      );
      expect(
        trimRingEntryFields({ at: 1, context: '全角テスト文字列です' }).context,
      ).toBe('全角テスト文字列です');
    });

    it('counts an emoji as two code units when truncating', () => {
      // '😀' is a surrogate pair: length 2 per emoji.
      expect('😀'.repeat(16)).toHaveLength(32);
      expect(trimRingEntryFields({ at: 1, context: '😀'.repeat(16) }).context).toBe(
        '😀'.repeat(16),
      );
      const out = trimRingEntryFields({ at: 1, context: '😀'.repeat(20) }).context;
      expect(out).toBe(`${'😀'.repeat(16)}…`);
      expect(out).toHaveLength(33);
    });

    it('slices by code units even when that splits a surrogate pair', () => {
      const input = `${'a'.repeat(31)}😀`;
      expect(input).toHaveLength(33);
      const out = trimRingEntryFields({ at: 1, context: input }).context;
      expect(out).toBe(`${'a'.repeat(31)}\uD83D…`);
      expect(out).toHaveLength(33);
    });

    it('does not add an ellipsis to a string already ending with one at the limit', () => {
      const s = `${'a'.repeat(31)}…`;
      expect(s).toHaveLength(32);
      expect(trimRingEntryFields({ at: 1, context: s }).context).toBe(s);
    });
  });

  describe('optional string fields: omission when falsy', () => {
    it.each(['phase', 'message', 'stackHead', 'liveId', 'sanitizedUrl', 'storageKey'])(
      'omits %s when it is an empty string',
      (key) => {
        const out = trimRingEntryFields({ at: 1, context: 'ctx', [key]: '' });
        expect(out).not.toHaveProperty(key);
      },
    );

    it.each(['phase', 'message', 'stackHead', 'liveId', 'sanitizedUrl', 'storageKey'])(
      'omits %s when it is null, undefined, 0 or false',
      (key) => {
        for (const v of [null, undefined, 0, false]) {
          const out = trimRingEntryFields({ at: 1, context: 'ctx', [key]: v });
          expect(out).not.toHaveProperty(key);
        }
      },
    );

    it('stringifies truthy non-string optional values', () => {
      const out = trimRingEntryFields({
        at: 1,
        context: 'ctx',
        phase: 123,
        message: 456,
        liveId: 789,
      });
      expect(out.phase).toBe('123');
      expect(out.message).toBe('456');
      expect(out.liveId).toBe('789');
    });

    it('keeps the string "0" because it is truthy', () => {
      const out = trimRingEntryFields({ at: 1, context: 'ctx', message: '0', phase: '0' });
      expect(out.message).toBe('0');
      expect(out.phase).toBe('0');
    });

    it('keeps a whitespace-only optional string', () => {
      const out = trimRingEntryFields({ at: 1, context: 'ctx', phase: '   ' });
      expect(out.phase).toBe('   ');
    });
  });

  describe('optional string fields: per-field limits', () => {
    it.each([
      ['phase', 64],
      ['stackHead', 400],
      ['liveId', 32],
      ['sanitizedUrl', 500],
      ['storageKey', 120],
    ])('%s keeps exactly %i chars and truncates %i+1', (key, limit) => {
      const exact = 'b'.repeat(limit);
      expect(trimRingEntryFields({ at: 1, context: 'ctx', [key]: exact })[key]).toBe(exact);

      const over = trimRingEntryFields({ at: 1, context: 'ctx', [key]: 'b'.repeat(limit + 1) })[
        key
      ];
      expect(over).toBe(`${'b'.repeat(limit)}…`);
      expect(over).toHaveLength(limit + 1);
    });

    it('message keeps exactly DIAGNOSTIC_RING_ENTRY_MAX_CHARS chars', () => {
      const exact = 'm'.repeat(DIAGNOSTIC_RING_ENTRY_MAX_CHARS);
      const out = trimRingEntryFields({ at: 1, context: 'ctx', message: exact }).message;
      expect(out).toBe(exact);
      expect(out).toHaveLength(1000);
    });

    it('message truncates 1001 chars to 1000 chars plus an ellipsis', () => {
      const out = trimRingEntryFields({
        at: 1,
        context: 'ctx',
        message: 'm'.repeat(1001),
      }).message;
      expect(out).toBe(`${'m'.repeat(1000)}…`);
      expect(out).toHaveLength(1001);
    });

    it('message truncates a huge value to the same limit', () => {
      const out = trimRingEntryFields({
        at: 1,
        context: 'ctx',
        message: 'm'.repeat(100000),
      }).message;
      expect(out).toBe(`${'m'.repeat(1000)}…`);
    });

    it('truncates full-width and emoji messages by code units', () => {
      expect(
        trimRingEntryFields({ at: 1, context: 'ctx', message: 'あ'.repeat(1000) }).message,
      ).toBe('あ'.repeat(1000));
      expect(
        trimRingEntryFields({ at: 1, context: 'ctx', message: 'あ'.repeat(1001) }).message,
      ).toBe(`${'あ'.repeat(1000)}…`);
      // 500 emoji = 1000 code units, exactly at the limit.
      expect(
        trimRingEntryFields({ at: 1, context: 'ctx', message: '😀'.repeat(500) }).message,
      ).toBe('😀'.repeat(500));
      expect(
        trimRingEntryFields({ at: 1, context: 'ctx', message: '😀'.repeat(501) }).message,
      ).toBe(`${'😀'.repeat(500)}…`);
    });

    it('truncates sanitizedUrl and storageKey with full-width input', () => {
      expect(
        trimRingEntryFields({ at: 1, context: 'ctx', sanitizedUrl: 'う'.repeat(501) })
          .sanitizedUrl,
      ).toBe(`${'う'.repeat(500)}…`);
      expect(
        trimRingEntryFields({ at: 1, context: 'ctx', storageKey: '鍵'.repeat(121) }).storageKey,
      ).toBe(`${'鍵'.repeat(120)}…`);
    });
  });

  describe('generation handling', () => {
    it.each([
      [0, 0],
      [7, 7],
      [3.9, 3],
      [3.1, 3],
      [-1.2, -2],
      [-3, -3],
      [1e6, 1000000],
    ])('generation=%o becomes %o', (generation, expected) => {
      expect(trimRingEntryFields({ at: 1, context: 'ctx', generation }).generation).toBe(
        expected,
      );
    });

    it.each([null, undefined, NaN, Infinity, -Infinity, '5', '0', true, false, {}, []])(
      'omits generation when it is %o (not a finite number)',
      (generation) => {
        const out = trimRingEntryFields({ at: 1, context: 'ctx', generation });
        expect(out).not.toHaveProperty('generation');
      },
    );

    it('omits generation when the key is absent', () => {
      expect(trimRingEntryFields({ at: 1, context: 'ctx' })).not.toHaveProperty('generation');
    });
  });

  describe('abnormal entry inputs', () => {
    it('throws for null and undefined entries', () => {
      expect(() => trimRingEntryFields(null)).toThrow();
      expect(() => trimRingEntryFields(undefined)).toThrow();
    });

    it('returns { at: 0, context: "" } for primitive non-null entries', () => {
      expect(trimRingEntryFields('abc')).toEqual({ at: 0, context: '' });
      expect(trimRingEntryFields(42)).toEqual({ at: 0, context: '' });
      expect(trimRingEntryFields(true)).toEqual({ at: 0, context: '' });
    });

    it('returns { at: 0, context: "" } for an empty object', () => {
      expect(trimRingEntryFields({})).toEqual({ at: 0, context: '' });
    });
  });
});

describe('mergeDiagnosticRingAppend', () => {
  it('appends to an empty array', () => {
    const out = mergeDiagnosticRingAppend([], makeEntry(1));
    expect(out).toEqual([{ at: 1, context: 'ctx-1' }]);
  });

  it.each([null, undefined, 'not-an-array', 42, true, {}, { length: 1 }])(
    'treats a non-array current (%o) as empty',
    (current) => {
      const out = mergeDiagnosticRingAppend(current, makeEntry(9));
      expect(out).toEqual([{ at: 9, context: 'ctx-9' }]);
    },
  );

  it('preserves order and appends at the end', () => {
    const out = mergeDiagnosticRingAppend([makeEntry(1), makeEntry(2)], makeEntry(3));
    expect(out.map((e) => e.at)).toEqual([1, 2, 3]);
  });

  it('trims only the appended entry, not existing entries', () => {
    const existing = { at: 1, context: 'a'.repeat(100), message: 'x'.repeat(5000) };
    const out = mergeDiagnosticRingAppend([existing], {
      at: 2,
      context: 'b'.repeat(100),
      message: 'y'.repeat(5000),
    });
    expect(out[0]).toBe(existing);
    expect(out[0].context).toHaveLength(100);
    expect(out[0].message).toHaveLength(5000);
    expect(out[1].context).toBe(`${'b'.repeat(32)}…`);
    expect(out[1].message).toBe(`${'y'.repeat(1000)}…`);
  });

  it('does not mutate the current array and returns a new array', () => {
    const current = [makeEntry(1), makeEntry(2)];
    const out = mergeDiagnosticRingAppend(current, makeEntry(3));
    expect(out).not.toBe(current);
    expect(current).toHaveLength(2);
    expect(current.map((e) => e.at)).toEqual([1, 2]);
  });

  it('allows duplicate entries without deduplication', () => {
    const e = makeEntry(1);
    const out = mergeDiagnosticRingAppend([e, e], e);
    expect(out).toHaveLength(3);
    expect(out.map((x) => x.at)).toEqual([1, 1, 1]);
  });

  it('appends a coerced entry when nextEntry fields are abnormal', () => {
    expect(mergeDiagnosticRingAppend([], {})).toEqual([{ at: 0, context: '' }]);
    expect(mergeDiagnosticRingAppend([], { at: '77', context: null })).toEqual([
      { at: 77, context: '' },
    ]);
    expect(mergeDiagnosticRingAppend([], { at: NaN, context: undefined })).toEqual([
      { at: 0, context: '' },
    ]);
  });

  it('throws when nextEntry is null or undefined', () => {
    expect(() => mergeDiagnosticRingAppend([], null)).toThrow();
    expect(() => mergeDiagnosticRingAppend([], undefined)).toThrow();
  });

  describe('filtering a broken current', () => {
    it('drops elements that are not ring entries', () => {
      const validA = makeEntry(1);
      const validB = makeEntry(2);
      const current = [
        validA,
        null,
        undefined,
        0,
        'ctx-9',
        true,
        {},
        [],
        () => {},
        { at: '1', context: 'ctx-x' },
        { at: 1 },
        { context: 'ctx-y' },
        { at: 1, context: 123 },
        { at: 1, context: null },
        { at: null, context: 'ctx-z' },
        validB,
      ];
      const out = mergeDiagnosticRingAppend(current, makeEntry(3));
      expect(out).toEqual([validA, validB, { at: 3, context: 'ctx-3' }]);
      expect(out[0]).toBe(validA);
      expect(out[1]).toBe(validB);
    });

    it('keeps entries whose at is NaN or Infinity and whose context is empty', () => {
      const nanEntry = { at: NaN, context: 'ctx-nan' };
      const infEntry = { at: Infinity, context: '' };
      const zeroEntry = { at: 0, context: '' };
      const out = mergeDiagnosticRingAppend([nanEntry, infEntry, zeroEntry], makeEntry(4));
      expect(out).toHaveLength(4);
      expect(out[0]).toBe(nanEntry);
      expect(Number.isNaN(out[0].at)).toBe(true);
      expect(out[1]).toBe(infEntry);
      expect(out[2]).toBe(zeroEntry);
      expect(out[3]).toEqual({ at: 4, context: 'ctx-4' });
    });

    it('keeps extra fields on surviving current entries as-is', () => {
      const rich = { at: 1, context: 'ctx-1', phase: 'p'.repeat(500), custom: 'kept' };
      const out = mergeDiagnosticRingAppend([rich], makeEntry(2));
      expect(out[0]).toBe(rich);
      expect(out[0].phase).toHaveLength(500);
      expect(out[0].custom).toBe('kept');
    });

    it('handles a sparse current array', () => {
      const sparse = [];
      sparse[2] = makeEntry(3);
      const out = mergeDiagnosticRingAppend(sparse, makeEntry(4));
      expect(out).toEqual([
        { at: 3, context: 'ctx-3' },
        { at: 4, context: 'ctx-4' },
      ]);
    });
  });

  describe('ring capacity (DIAGNOSTIC_RING_MAX = 80)', () => {
    it('keeps everything when the result is exactly 80', () => {
      const current = Array.from({ length: 79 }, (_, i) => makeEntry(i));
      const out = mergeDiagnosticRingAppend(current, makeEntry(999));
      expect(out).toHaveLength(DIAGNOSTIC_RING_MAX);
      expect(out[0].at).toBe(0);
      expect(out[78].at).toBe(78);
      expect(out[79].at).toBe(999);
    });

    it('drops exactly the oldest entry when the result would be 81', () => {
      const current = Array.from({ length: 80 }, (_, i) => makeEntry(i));
      const out = mergeDiagnosticRingAppend(current, makeEntry(999));
      expect(out).toHaveLength(80);
      expect(out[0].at).toBe(1);
      expect(out[78].at).toBe(79);
      expect(out[79].at).toBe(999);
    });

    it('drops multiple oldest entries from an oversized current', () => {
      const current = Array.from({ length: 100 }, (_, i) => makeEntry(i));
      const out = mergeDiagnosticRingAppend(current, makeEntry(999));
      expect(out).toHaveLength(80);
      // 100 + 1 - 80 = 21 oldest entries are dropped.
      expect(out[0].at).toBe(21);
      expect(out[78].at).toBe(99);
      expect(out[79].at).toBe(999);
    });

    it('drops to 80 even for a huge current', () => {
      const current = Array.from({ length: 5000 }, (_, i) => makeEntry(i));
      const out = mergeDiagnosticRingAppend(current, makeEntry(999999));
      expect(out).toHaveLength(80);
      expect(out[0].at).toBe(5000 - 79);
      expect(out[79].at).toBe(999999);
    });

    it('counts capacity after filtering invalid entries, not before', () => {
      const valid = Array.from({ length: 75 }, (_, i) => makeEntry(i));
      const invalid = Array.from({ length: 25 }, () => ({ nope: true }));
      const current = [...invalid, ...valid];
      const out = mergeDiagnosticRingAppend(current, makeEntry(999));
      expect(out).toHaveLength(76);
      expect(out[0].at).toBe(0);
      expect(out[75].at).toBe(999);
    });

    it('still caps at 80 when an oversized current is mixed with invalid entries', () => {
      const valid = Array.from({ length: 90 }, (_, i) => makeEntry(i));
      const current = [null, 'junk', ...valid, undefined, {}];
      const out = mergeDiagnosticRingAppend(current, makeEntry(999));
      expect(out).toHaveLength(80);
      // 90 valid + 1 appended - 80 = 11 oldest valid entries dropped.
      expect(out[0].at).toBe(11);
      expect(out[79].at).toBe(999);
    });
  });

  describe('appended entry trimming through merge', () => {
    it('truncates full-width and emoji contexts of the appended entry', () => {
      const out = mergeDiagnosticRingAppend([], { at: 1, context: 'あ'.repeat(40) });
      expect(out[0].context).toBe(`${'あ'.repeat(32)}…`);

      const out2 = mergeDiagnosticRingAppend([], { at: 1, context: '😀'.repeat(20) });
      expect(out2[0].context).toBe(`${'😀'.repeat(16)}…`);
    });

    it('floors a fractional generation and omits a non-finite one in the appended entry', () => {
      expect(
        mergeDiagnosticRingAppend([], { at: 1, context: 'ctx', generation: 2.9 })[0],
      ).toEqual({ at: 1, context: 'ctx', generation: 2 });
      expect(
        mergeDiagnosticRingAppend([], { at: 1, context: 'ctx', generation: Infinity })[0],
      ).toEqual({ at: 1, context: 'ctx' });
    });
  });
});