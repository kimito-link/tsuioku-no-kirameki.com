import { describe, it, expect } from 'vitest';
import {
  SPARSE_CONCURRENT_ESTIMATE_NOTE,
  concurrentResolutionMethodTitlePart,
} from './watchConcurrentEstimateUiCopy.js';

const DIRECT = 'watch WebSocket 由来の直接値';
const NOWCAST = 'watch WebSocket の最終値から短期補間';
const FALLBACK = 'コメント/来場者ベースの推定';

describe('SPARSE_CONCURRENT_ESTIMATE_NOTE', () => {
  it('is the exact sparse note string', () => {
    expect(SPARSE_CONCURRENT_ESTIMATE_NOTE).toBe(
      '来場者・統計が未取得のため推定は参考値',
    );
  });

  it('is a non-empty string', () => {
    expect(typeof SPARSE_CONCURRENT_ESTIMATE_NOTE).toBe('string');
    expect(SPARSE_CONCURRENT_ESTIMATE_NOTE.length).toBeGreaterThan(0);
  });
});

describe('concurrentResolutionMethodTitlePart - known methods', () => {
  it.each([
    ['official', DIRECT],
    ['nowcast', NOWCAST],
  ])('returns the specific title for method %j', (method, expected) => {
    expect(concurrentResolutionMethodTitlePart(method)).toBe(expected);
  });

  it('distinguishes official from nowcast', () => {
    expect(concurrentResolutionMethodTitlePart('official')).not.toBe(
      concurrentResolutionMethodTitlePart('nowcast'),
    );
  });

  it('is deterministic for official', () => {
    expect(concurrentResolutionMethodTitlePart('official')).toBe(
      concurrentResolutionMethodTitlePart('official'),
    );
  });

  it('is deterministic for nowcast', () => {
    expect(concurrentResolutionMethodTitlePart('nowcast')).toBe(
      concurrentResolutionMethodTitlePart('nowcast'),
    );
  });
});

describe('concurrentResolutionMethodTitlePart - fallback for any other string', () => {
  it.each([
    ['fallback'],
    ['FALLBACK'],
    ['Fallback'],
    ['OFFICIAL'],
    ['Official'],
    ['oFFICIAL'],
    ['NOWCAST'],
    ['Nowcast'],
    ['nOWCAST'],
    [' official'],
    ['official '],
    [' official '],
    ['\tofficial'],
    ['official\n'],
    [' nowcast'],
    ['nowcast '],
    [' nowcast '],
    [' fallback'],
    ['fallback '],
    [''],
    [' '],
    ['  '],
    ['\t'],
    ['\n'],
    ['\r\n'],
    ['officia'],
    ['officiall'],
    ['nowcas'],
    ['nowcastt'],
    ['off'],
    ['now'],
    ['officialnowcast'],
    ['nowcastofficial'],
    ['official-nowcast'],
    ['official_nowcast'],
    ['official/nowcast'],
    ['0'],
    ['1'],
    ['-1'],
    ['null'],
    ['undefined'],
    ['NaN'],
    ['true'],
    ['false'],
    ['ｏｆｆｉｃｉａｌ'],
    ['ｎｏｗｃａｓｔ'],
    ['ｆａｌｌｂａｃｋ'],
    ['ＯＦＦＩＣＩＡＬ'],
    ['公式'],
    ['推定'],
    ['直接値'],
    ['📺'],
    ['📊'],
    ['✨'],
    ['📺official'],
    ['official📺'],
    ['📊nowcast'],
    ['nowcast📊'],
    ['official✨nowcast'],
    ['👀👀👀'],
    ['a'.repeat(10000)],
    ['official'.repeat(1000)],
    ['nowcast'.repeat(1000)],
    ['fallback'.repeat(1000)],
    ['あ'.repeat(5000)],
    ['📺'.repeat(1000)],
    [' '.repeat(1000)],
  ])('returns fallback for string %j', (method) => {
    expect(concurrentResolutionMethodTitlePart(method)).toBe(FALLBACK);
  });
});

describe('concurrentResolutionMethodTitlePart - fallback for non-string inputs', () => {
  it.each([
    [null],
    [undefined],
    [0],
    [1],
    [-1],
    [42],
    [Number.MAX_SAFE_INTEGER],
    [Number.MIN_SAFE_INTEGER],
    [Number.MAX_VALUE],
    [Number.MIN_VALUE],
    [Infinity],
    [-Infinity],
    [NaN],
    [true],
    [false],
    [{}],
    [{ method: 'official' }],
    [{ method: 'nowcast' }],
    [[]],
    [['official']],
    [['nowcast']],
    [['fallback']],
    [() => 'official'],
  ])('returns fallback for non-string input %j', (method) => {
    expect(concurrentResolutionMethodTitlePart(method)).toBe(FALLBACK);
  });

  it('returns fallback for no argument', () => {
    expect(concurrentResolutionMethodTitlePart()).toBe(FALLBACK);
  });

  it('returns fallback for Symbol input', () => {
    expect(concurrentResolutionMethodTitlePart(Symbol('official'))).toBe(FALLBACK);
  });

  it('returns fallback for BigInt input', () => {
    expect(concurrentResolutionMethodTitlePart(1n)).toBe(FALLBACK);
    expect(concurrentResolutionMethodTitlePart(0n)).toBe(FALLBACK);
  });

  it('returns fallback for object with toString returning official', () => {
    const fake = { toString: () => 'official' };
    expect(concurrentResolutionMethodTitlePart(fake)).toBe(FALLBACK);
  });

  it('returns fallback for String object wrapping official', () => {
    expect(concurrentResolutionMethodTitlePart(new String('official'))).toBe(FALLBACK);
  });

  it('ignores extra arguments', () => {
    expect(concurrentResolutionMethodTitlePart('official', 'nowcast')).toBe(DIRECT);
    expect(concurrentResolutionMethodTitlePart('nowcast', 'official')).toBe(NOWCAST);
    expect(concurrentResolutionMethodTitlePart('fallback', 'official')).toBe(FALLBACK);
    expect(concurrentResolutionMethodTitlePart(null, 'official')).toBe(FALLBACK);
  });

  it('always returns a string for synthetic inputs', () => {
    const inputs = ['official', 'nowcast', 'fallback', '', null, undefined, 0, {}, [], '📺', 'あ'.repeat(100)];
    for (const input of inputs) {
      expect(typeof concurrentResolutionMethodTitlePart(input)).toBe('string');
      expect(concurrentResolutionMethodTitlePart(input).length).toBeGreaterThan(0);
    }
  });
});