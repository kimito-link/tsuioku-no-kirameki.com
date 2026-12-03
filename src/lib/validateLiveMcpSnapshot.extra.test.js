import { describe, it, expect } from 'vitest';
import { validateLiveMcpSnapshot } from './mcpBridge/validateLiveMcpSnapshot.js';
import { CANONICAL_SNAPSHOT_VERSION } from './mcpBridge/schema.js';

function makeValidSnapshot() {
  return {
    nlsMcpSnapshotVersion: CANONICAL_SNAPSHOT_VERSION,
    meta: {
      extensionVersion: '0.0.0-test',
      buildId: 'build-test-001',
      exportedAt: 1700000000000,
      seq: 0
    },
    watch: {
      liveId: 'lv-test-0001',
      watchUrl: 'https://example.invalid/watch/lv-test-0001',
      aligned: true
    },
    gift: {},
    diag: {
      mismatchReasons: []
    }
  };
}

function makeValue(overrides = {}) {
  return {
    value: 123,
    source: 'ndgr_stats',
    ageMs: 0,
    reason: null,
    confidence: 0.9,
    ...overrides
  };
}

describe('validateLiveMcpSnapshot: valid cases', () => {
  it('accepts a minimal valid snapshot with empty gift and empty mismatchReasons', () => {
    const result = validateLiveMcpSnapshot(makeValidSnapshot());
    expect(result).toEqual({ valid: true, errors: [] });
  });

  it('accepts a fully populated valid snapshot', () => {
    const s = makeValidSnapshot();
    s.gift = {
      programGiftPoints: makeValue({ value: 100 }),
      adPoints: makeValue({ value: 200, ageMs: null, reason: 'no_field', confidence: 1 }),
      eventGiftScore: makeValue({ value: null, reason: 'not_participating' }),
      nicoEventTitle: makeValue({ value: 'テストタイトル', confidence: undefined })
    };
    delete s.gift.nicoEventTitle.confidence;
    s.diag.mismatchReasons = ['reason-a', 'reason-b'];
    s.diag.rankingSnippet = { rank: 1, label: 'dummy' };
    const result = validateLiveMcpSnapshot(s);
    expect(result).toEqual({ valid: true, errors: [] });
  });

  it('ignores extra keys at top level, in meta, in watch, and in diag', () => {
    const s = makeValidSnapshot();
    s.extraTop = 'extra';
    s.anotherExtra = { nested: [1, 2, 3] };
    s.meta.extraMeta = 123;
    s.watch.extraWatch = true;
    s.diag.extraDiag = 'extra';
    const result = validateLiveMcpSnapshot(s);
    expect(result).toEqual({ valid: true, errors: [] });
  });

  it('accepts empty strings for string fields', () => {
    const s = makeValidSnapshot();
    s.meta.extensionVersion = '';
    s.meta.buildId = '';
    s.watch.liveId = '';
    s.watch.watchUrl = '';
    const result = validateLiveMcpSnapshot(s);
    expect(result).toEqual({ valid: true, errors: [] });
  });

  it('accepts full-width characters and emoji in string fields', () => {
    const s = makeValidSnapshot();
    s.meta.extensionVersion = '１２３テスト';
    s.meta.buildId = 'ビルド🎉✨';
    s.watch.liveId = 'ｌｖ－テスト－０００１';
    s.watch.watchUrl = 'https://example.invalid/watch/テスト🎉';
    s.diag.mismatchReasons = ['全角理由', '絵文字🎉理由', ''];
    const result = validateLiveMcpSnapshot(s);
    expect(result).toEqual({ valid: true, errors: [] });
  });

  it('accepts very long strings in string fields and mismatchReasons', () => {
    const s = makeValidSnapshot();
    const huge = 'あ🎉a'.repeat(10000);
    s.meta.extensionVersion = huge;
    s.meta.buildId = huge;
    s.watch.liveId = huge;
    s.watch.watchUrl = huge;
    s.diag.mismatchReasons = [huge];
    const result = validateLiveMcpSnapshot(s);
    expect(result).toEqual({ valid: true, errors: [] });
  });

  it('accepts aligned false as well as true', () => {
    const s = makeValidSnapshot();
    s.watch.aligned = false;
    expect(validateLiveMcpSnapshot(s)).toEqual({ valid: true, errors: [] });
  });

  it('accepts seq boundary values 0 and -0', () => {
    const a = makeValidSnapshot();
    a.meta.seq = 0;
    expect(validateLiveMcpSnapshot(a).valid).toBe(true);
    const b = makeValidSnapshot();
    b.meta.seq = -0;
    expect(validateLiveMcpSnapshot(b).valid).toBe(true);
  });

  it('accepts NaN and Infinity for numeric fields that only check typeof number', () => {
    const s = makeValidSnapshot();
    s.meta.exportedAt = Number.NaN;
    s.meta.seq = Number.NaN;
    expect(validateLiveMcpSnapshot(s)).toEqual({ valid: true, errors: [] });
    const t = makeValidSnapshot();
    t.meta.exportedAt = Number.POSITIVE_INFINITY;
    t.meta.seq = Number.POSITIVE_INFINITY;
    expect(validateLiveMcpSnapshot(t)).toEqual({ valid: true, errors: [] });
  });

  it('accepts negative exportedAt because only seq has a >= 0 check', () => {
    const s = makeValidSnapshot();
    s.meta.exportedAt = -1;
    expect(validateLiveMcpSnapshot(s)).toEqual({ valid: true, errors: [] });
  });

  it('accepts version 1.0 because it strictly equals 1', () => {
    const s = makeValidSnapshot();
    s.nlsMcpSnapshotVersion = 1.0;
    expect(validateLiveMcpSnapshot(s)).toEqual({ valid: true, errors: [] });
  });
});

describe('validateLiveMcpSnapshot: snapshot itself is not an object', () => {
  it.each([
    ['null', null],
    ['undefined', undefined],
    ['empty string', ''],
    ['non-empty string', 'snapshot'],
    ['zero', 0],
    ['number', 42],
    ['NaN', Number.NaN],
    ['true', true],
    ['false', false]
  ])('rejects %s', (_label, input) => {
    expect(validateLiveMcpSnapshot(input)).toEqual({
      valid: false,
      errors: ['snapshot is not an object']
    });
  });

  it('rejects a function', () => {
    expect(validateLiveMcpSnapshot(() => {})).toEqual({
      valid: false,
      errors: ['snapshot is not an object']
    });
  });

  it('treats an array as an object and reports each missing section', () => {
    expect(validateLiveMcpSnapshot([])).toEqual({
      valid: false,
      errors: [
        'version mismatch: expected 1, got undefined',
        'meta is missing or not object',
        'watch is missing or not object',
        'gift is missing or not object',
        'diag is missing or not object'
      ]
    });
  });

  it('treats an empty object as missing every section', () => {
    expect(validateLiveMcpSnapshot({})).toEqual({
      valid: false,
      errors: [
        'version mismatch: expected 1, got undefined',
        'meta is missing or not object',
        'watch is missing or not object',
        'gift is missing or not object',
        'diag is missing or not object'
      ]
    });
  });
});

describe('validateLiveMcpSnapshot: version', () => {
  it.each([
    [0, 'version mismatch: expected 1, got 0'],
    [2, 'version mismatch: expected 1, got 2'],
    [-1, 'version mismatch: expected 1, got -1'],
    ['1', 'version mismatch: expected 1, got 1'],
    [null, 'version mismatch: expected 1, got null'],
    [undefined, 'version mismatch: expected 1, got undefined'],
    [Number.NaN, 'version mismatch: expected 1, got NaN'],
    [true, 'version mismatch: expected 1, got true'],
    ['', 'version mismatch: expected 1, got ']
  ])('rejects version %s', (version, message) => {
    const s = makeValidSnapshot();
    s.nlsMcpSnapshotVersion = version;
    const result = validateLiveMcpSnapshot(s);
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([message]);
  });

  it('rejects a missing version key', () => {
    const s = makeValidSnapshot();
    delete s.nlsMcpSnapshotVersion;
    expect(validateLiveMcpSnapshot(s).errors).toEqual([
      'version mismatch: expected 1, got undefined'
    ]);
  });
});

describe('validateLiveMcpSnapshot: meta', () => {
  it.each([
    ['missing', undefined],
    ['null', null],
    ['string', 'meta'],
    ['number', 1],
    ['boolean', true]
  ])('rejects meta that is %s', (_label, meta) => {
    const s = makeValidSnapshot();
    if (meta === undefined) delete s.meta;
    else s.meta = meta;
    const result = validateLiveMcpSnapshot(s);
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual(['meta is missing or not object']);
  });

  it('reports all four field errors for an empty meta object', () => {
    const s = makeValidSnapshot();
    s.meta = {};
    expect(validateLiveMcpSnapshot(s).errors).toEqual([
      'meta.extensionVersion not string',
      'meta.buildId not string',
      'meta.exportedAt not number',
      'meta.seq not number'
    ]);
  });

  it('reports all four field errors for meta as an empty array', () => {
    const s = makeValidSnapshot();
    s.meta = [];
    expect(validateLiveMcpSnapshot(s).errors).toEqual([
      'meta.extensionVersion not string',
      'meta.buildId not string',
      'meta.exportedAt not number',
      'meta.seq not number'
    ]);
  });

  it.each([
    ['extensionVersion', 123, 'meta.extensionVersion not string'],
    ['extensionVersion', null, 'meta.extensionVersion not string'],
    ['extensionVersion', undefined, 'meta.extensionVersion not string'],
    ['buildId', 456, 'meta.buildId not string'],
    ['buildId', null, 'meta.buildId not string'],
    ['buildId', false, 'meta.buildId not string'],
    ['exportedAt', '1700000000000', 'meta.exportedAt not number'],
    ['exportedAt', null, 'meta.exportedAt not number'],
    ['exportedAt', undefined, 'meta.exportedAt not number'],
    ['seq', '0', 'meta.seq not number'],
    ['seq', null, 'meta.seq not number'],
    ['seq', undefined, 'meta.seq not number']
  ])('rejects meta.%s with a wrong type', (field, value, message) => {
    const s = makeValidSnapshot();
    s.meta[field] = value;
    const result = validateLiveMcpSnapshot(s);
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([message]);
  });

  it.each([[-1], [-0.5], [-1000000], [Number.NEGATIVE_INFINITY]])(
    'rejects negative seq %s',
    (seq) => {
      const s = makeValidSnapshot();
      s.meta.seq = seq;
      expect(validateLiveMcpSnapshot(s).errors).toEqual(['meta.seq must be >= 0']);
    }
  );

  it('does not add the >= 0 error when seq is not a number', () => {
    const s = makeValidSnapshot();
    s.meta.seq = '-1';
    expect(validateLiveMcpSnapshot(s).errors).toEqual(['meta.seq not number']);
  });
});

describe('validateLiveMcpSnapshot: watch', () => {
  it.each([
    ['missing', undefined],
    ['null', null],
    ['string', 'watch'],
    ['number', 7],
    ['boolean', false]
  ])('rejects watch that is %s', (_label, watch) => {
    const s = makeValidSnapshot();
    if (watch === undefined) delete s.watch;
    else s.watch = watch;
    expect(validateLiveMcpSnapshot(s).errors).toEqual(['watch is missing or not object']);
  });

  it('reports all three field errors for an empty watch object', () => {
    const s = makeValidSnapshot();
    s.watch = {};
    expect(validateLiveMcpSnapshot(s).errors).toEqual([
      'watch.liveId not string',
      'watch.watchUrl not string',
      'watch.aligned not boolean'
    ]);
  });

  it.each([
    ['liveId', 123, 'watch.liveId not string'],
    ['liveId', null, 'watch.liveId not string'],
    ['liveId', undefined, 'watch.liveId not string'],
    ['watchUrl', 123, 'watch.watchUrl not string'],
    ['watchUrl', null, 'watch.watchUrl not string'],
    ['watchUrl', undefined, 'watch.watchUrl not string'],
    ['aligned', 'true', 'watch.aligned not boolean'],
    ['aligned', 1, 'watch.aligned not boolean'],
    ['aligned', 0, 'watch.aligned not boolean'],
    ['aligned', null, 'watch.aligned not boolean'],
    ['aligned', undefined, 'watch.aligned not boolean']
  ])('rejects watch.%s with a wrong type', (field, value, message) => {
    const s = makeValidSnapshot();
    s.watch[field] = value;
    const result = validateLiveMcpSnapshot(s);
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([message]);
  });
});

describe('validateLiveMcpSnapshot: gift', () => {
  it.each([
    ['missing', undefined],
    ['null', null],
    ['string', 'gift'],
    ['number', 3],
    ['boolean', true]
  ])('rejects gift that is %s', (_label, gift) => {
    const s = makeValidSnapshot();
    if (gift === undefined) delete s.gift;
    else s.gift = gift;
    expect(validateLiveMcpSnapshot(s).errors).toEqual(['gift is missing or not object']);
  });

  it('accepts gift as an empty array because it has no entries to validate', () => {
    const s = makeValidSnapshot();
    s.gift = [];
    expect(validateLiveMcpSnapshot(s)).toEqual({ valid: true, errors: [] });
  });

  it('accepts a CanonicalValueWithMeta with any value, including null, undefined, empty string, object, and array', () => {
    const s = makeValidSnapshot();
    s.gift = {
      a: makeValue({ value: null }),
      b: makeValue({ value: undefined }),
      c: makeValue({ value: '' }),
      d: makeValue({ value: 0 }),
      e: makeValue({ value: false }),
      f: makeValue({ value: { nested: true } }),
      g: makeValue({ value: [1, 2] }),
      h: makeValue({ value: '全角🎉' })
    };
    expect(validateLiveMcpSnapshot(s)).toEqual({ valid: true, errors: [] });
  });

  it('accepts ageMs null, reason null, empty source, and omitted confidence', () => {
    const s = makeValidSnapshot();
    s.gift = {
      only: { value: 1, source: '', ageMs: null, reason: null }
    };
    expect(validateLiveMcpSnapshot(s)).toEqual({ valid: true, errors: [] });
  });

  it('accepts NaN for ageMs and confidence because they only check typeof number', () => {
    const s = makeValidSnapshot();
    s.gift = { only: makeValue({ ageMs: Number.NaN, confidence: Number.NaN }) };
    expect(validateLiveMcpSnapshot(s)).toEqual({ valid: true, errors: [] });
  });

  it.each([
    ['null entry', null],
    ['undefined entry', undefined],
    ['string entry', 'x'],
    ['number entry', 42],
    ['array entry', [1, 2]],
    ['empty object', {}],
    ['missing value property', { source: 'ndgr_stats', ageMs: null, reason: null }],
    ['missing source', { value: 1, ageMs: null, reason: null }],
    ['source not string', makeValue({ source: 1 })],
    ['source null', makeValue({ source: null })],
    ['ageMs string', makeValue({ ageMs: '0' })],
    ['ageMs undefined', makeValue({ ageMs: undefined })],
    ['ageMs boolean', makeValue({ ageMs: true })],
    ['reason number', makeValue({ reason: 1 })],
    ['reason undefined', makeValue({ reason: undefined })],
    ['reason boolean', makeValue({ reason: false })],
    ['confidence string', makeValue({ confidence: '0.9' })],
    ['confidence null', makeValue({ confidence: null })],
    ['confidence boolean', makeValue({ confidence: true })]
  ])('rejects a gift entry that is %s', (_label, entry) => {
    const s = makeValidSnapshot();
    s.gift = { programGiftPoints: entry };
    const result = validateLiveMcpSnapshot(s);
    expect(result.valid).toBe(false);
    expect(result.errors).toEqual([
      'gift.programGiftPoints is not a CanonicalValueWithMeta'
    ]);
  });

  it('rejects a gift entry whose value is only on the prototype', () => {
    const s = makeValidSnapshot();
    const entry = Object.create({ value: 1 });
    entry.source = 'ndgr_stats';
    entry.ageMs = null;
    entry.reason = null;
    s.gift = { programGiftPoints: entry };
    expect(validateLiveMcpSnapshot(s).errors).toEqual([
      'gift.programGiftPoints is not a CanonicalValueWithMeta'
    ]);
  });

  it('validates unknown gift keys the same way as known keys', () => {
    const s = makeValidSnapshot();
    s.gift = {
      unknownKey: makeValue({ value: 1 }),
      '🎉キー': makeValue({ value: 2 })
    };
    expect(validateLiveMcpSnapshot(s)).toEqual({ valid: true, errors: [] });
    const t = makeValidSnapshot();
    t.gift = { '🎉キー': null };
    expect(validateLiveMcpSnapshot(t).errors).toEqual([
      'gift.🎉キー is not a CanonicalValueWithMeta'
    ]);
  });

  it('reports one error per invalid gift entry, in entry order', () => {
    const s = makeValidSnapshot();
    s.gift = {
      first: null,
      second: makeValue(),
      third: 'bad'
    };
    expect(validateLiveMcpSnapshot(s).errors).toEqual([
      'gift.first is not a CanonicalValueWithMeta',
      'gift.third is not a CanonicalValueWithMeta'
    ]);
  });

  it('accepts a huge gift object with many valid entries', () => {
    const s = makeValidSnapshot();
    s.gift = {};
    for (let i = 0; i < 1000; i++) {
      s.gift[`key${i}`] = makeValue({ value: i });
    }
    expect(validateLiveMcpSnapshot(s)).toEqual({ valid: true, errors: [] });
  });

  it('reports an error for every entry in a huge gift object of invalid entries', () => {
    const s = makeValidSnapshot();
    s.gift = {};
    for (let i = 0; i < 1000; i++) {
      s.gift[`key${i}`] = null;
    }
    const result = validateLiveMcpSnapshot(s);
    expect(result.valid).toBe(false);
    expect(result.errors).toHaveLength(1000);
    expect(result.errors[0]).toBe('gift.key0 is not a CanonicalValueWithMeta');
    expect(result.errors[999]).toBe('gift.key999 is not a CanonicalValueWithMeta');
  });
});

describe('validateLiveMcpSnapshot: diag', () => {
  it.each([
    ['missing', undefined],
    ['null', null],
    ['string', 'diag'],
    ['number', 9],
    ['boolean', true]
  ])('rejects diag that is %s', (_label, diag) => {
    const s = makeValidSnapshot();
    if (diag === undefined) delete s.diag;
    else s.diag = diag;
    expect(validateLiveMcpSnapshot(s).errors).toEqual(['diag is missing or not object']);
  });

  it('reports mismatchReasons not array for diag as an empty array', () => {
    const s = makeValidSnapshot();
    s.diag = [];
    expect(validateLiveMcpSnapshot(s).errors).toEqual(['diag.mismatchReasons not array']);
  });

  it.each([
    ['missing', undefined],
    ['null', null],
    ['string', 'reason'],
    ['number', 1],
    ['object', {}],
    ['boolean', true]
  ])('rejects mismatchReasons that is %s', (_label, value) => {
    const s = makeValidSnapshot();
    if (value === undefined) delete s.diag.mismatchReasons;
    else s.diag.mismatchReasons = value;
    expect(validateLiveMcpSnapshot(s).errors).toEqual(['diag.mismatchReasons not array']);
  });

  it('reports the index of each non-string mismatchReason', () => {
    const s = makeValidSnapshot();
    s.diag.mismatchReasons = ['ok', 123, null, 'ok2', undefined, {}, []];
    expect(validateLiveMcpSnapshot(s).errors).toEqual([
      'diag.mismatchReasons[1] not string',
      'diag.mismatchReasons[2] not string',
      'diag.mismatchReasons[4] not string',
      'diag.mismatchReasons[5] not string',
      'diag.mismatchReasons[6] not string'
    ]);
  });

  it('accepts a huge mismatchReasons array of strings', () => {
    const s = makeValidSnapshot();
    s.diag.mismatchReasons = Array.from({ length: 5000 }, (_, i) => `reason-${i}`);
    expect(validateLiveMcpSnapshot(s)).toEqual({ valid: true, errors: [] });
  });

  it('accepts rankingSnippet absent, null, or undefined', () => {
    const a = makeValidSnapshot();
    expect(validateLiveMcpSnapshot(a).valid).toBe(true);
    const b = makeValidSnapshot();
    b.diag.rankingSnippet = null;
    expect(validateLiveMcpSnapshot(b)).toEqual({ valid: true, errors: [] });
    const c = makeValidSnapshot();
    c.diag.rankingSnippet = undefined;
    expect(validateLiveMcpSnapshot(c)).toEqual({ valid: true, errors: [] });
  });

  it('accepts rankingSnippet as a plain object', () => {
    const s = makeValidSnapshot();
    s.diag.rankingSnippet = {};
    expect(validateLiveMcpSnapshot(s).valid).toBe(true);
    const t = makeValidSnapshot();
    t.diag.rankingSnippet = { items: ['🎉', '全角'], rank: 1 };
    expect(validateLiveMcpSnapshot(t)).toEqual({ valid: true, errors: [] });
  });

  it.each([
    ['array', []],
    ['non-empty array', [{ rank: 1 }]],
    ['string', 'snippet'],
    ['empty string', ''],
    ['number', 0],
    ['boolean', false]
  ])('rejects rankingSnippet that is a %s', (_label, value) => {
    const s = makeValidSnapshot();
    s.diag.rankingSnippet = value;
    expect(validateLiveMcpSnapshot(s).errors).toEqual([
      'diag.rankingSnippet must be a non-array object when present'
    ]);
  });
});

describe('validateLiveMcpSnapshot: error accumulation and order', () => {
  it('collects errors from every section in version, meta, watch, gift, diag order', () => {
    const s = {
      nlsMcpSnapshotVersion: 99,
      meta: {},
      watch: {},
      gift: { bad: null },
      diag: { mismatchReasons: 'nope', rankingSnippet: [] }
    };
    expect(validateLiveMcpSnapshot(s)).toEqual({
      valid: false,
      errors: [
        'version mismatch: expected 1, got 99',
        'meta.extensionVersion not string',
        'meta.buildId not string',
        'meta.exportedAt not number',
        'meta.seq not number',
        'watch.liveId not string',
        'watch.watchUrl not string',
        'watch.aligned not boolean',
        'gift.bad is not a CanonicalValueWithMeta',
        'diag.mismatchReasons not array',
        'diag.rankingSnippet must be a non-array object when present'
      ]
    });
  });

  it('returns valid false whenever errors is non-empty and valid true only when it is empty', () => {
    const bad = makeValidSnapshot();
    bad.meta.seq = -1;
    const badResult = validateLiveMcpSnapshot(bad);
    expect(badResult.valid).toBe(false);
    expect(badResult.errors.length).toBeGreaterThan(0);
    const goodResult = validateLiveMcpSnapshot(makeValidSnapshot());
    expect(goodResult.valid).toBe(true);
    expect(goodResult.errors).toEqual([]);
  });
});