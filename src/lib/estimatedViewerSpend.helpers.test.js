import { describe, it, expect } from 'vitest';
import {
  parsePositiveGiftPoints,
  normalizeTwitchSubTier,
  parseTwitcastingGiftNameAndCount,
} from './estimatedViewerSpend.js';

// Synthetic fixtures only. Covers the three pure helpers that had no
// direct tests in estimatedViewerSpend.test.js.

describe('parsePositiveGiftPoints', () => {
  it('returns positive integers as-is and floors positive numbers', () => {
    expect(parsePositiveGiftPoints(6650)).toBe(6650);
    expect(parsePositiveGiftPoints(6650.9)).toBe(6650);
    expect(parsePositiveGiftPoints(1)).toBe(1);
  });

  it('returns 0 for zero, negative and non-finite numbers', () => {
    expect(parsePositiveGiftPoints(0)).toBe(0);
    expect(parsePositiveGiftPoints(-1)).toBe(0);
    expect(parsePositiveGiftPoints(NaN)).toBe(0);
    expect(parsePositiveGiftPoints(Infinity)).toBe(0);
    expect(parsePositiveGiftPoints(-Infinity)).toBe(0);
  });

  it('parses numeric strings with commas and a trailing pt/PT', () => {
    expect(parsePositiveGiftPoints('6650')).toBe(6650);
    expect(parsePositiveGiftPoints('6,650')).toBe(6650);
    expect(parsePositiveGiftPoints('6,650pt')).toBe(6650);
    expect(parsePositiveGiftPoints('6,650PT')).toBe(6650);
    expect(parsePositiveGiftPoints('6650pt')).toBe(6650);
  });

  it('parses strings with a fullwidth comma and with spaces', () => {
    expect(parsePositiveGiftPoints('6，650')).toBe(6650);
    expect(parsePositiveGiftPoints(' 6,650 ')).toBe(6650);
    expect(parsePositiveGiftPoints('6 650')).toBe(6650);
    expect(parsePositiveGiftPoints(' 100 ')).toBe(100);
    expect(parsePositiveGiftPoints('1 00')).toBe(100);
  });

  it('floors a positive fraction less than 1 to 0', () => {
    expect(parsePositiveGiftPoints('0.9')).toBe(0);
    expect(parsePositiveGiftPoints(0.9)).toBe(0);
    expect(parsePositiveGiftPoints('1.9')).toBe(1);
  });

  it('returns 0 for null, undefined, empty and non-numeric strings', () => {
    expect(parsePositiveGiftPoints(null)).toBe(0);
    expect(parsePositiveGiftPoints(undefined)).toBe(0);
    expect(parsePositiveGiftPoints('')).toBe(0);
    expect(parsePositiveGiftPoints('abc')).toBe(0);
    // 'pt' is only stripped at the end, so this does not become numeric.
    expect(parsePositiveGiftPoints('12pt3')).toBe(0);
    // Scientific notation must not match the strict decimal regex.
    expect(parsePositiveGiftPoints('1e2')).toBe(0);
    expect(parsePositiveGiftPoints('0')).toBe(0);
    expect(parsePositiveGiftPoints('-100')).toBe(0);
  });
});

describe('normalizeTwitchSubTier', () => {
  it('normalizes Prime in any case', () => {
    expect(normalizeTwitchSubTier('prime')).toBe('Prime');
    expect(normalizeTwitchSubTier('Prime')).toBe('Prime');
    expect(normalizeTwitchSubTier('PRIME')).toBe('Prime');
    expect(normalizeTwitchSubTier(' Prime ')).toBe('Prime');
  });

  it('normalizes Tier 2 from the numeric code and tier spellings', () => {
    expect(normalizeTwitchSubTier('2000')).toBe('Tier 2');
    expect(normalizeTwitchSubTier('Tier 2')).toBe('Tier 2');
    expect(normalizeTwitchSubTier('tier 2')).toBe('Tier 2');
    expect(normalizeTwitchSubTier('tier2')).toBe('Tier 2');
  });

  it('normalizes Tier 3 from the numeric code and tier spellings', () => {
    expect(normalizeTwitchSubTier('3000')).toBe('Tier 3');
    expect(normalizeTwitchSubTier('Tier 3')).toBe('Tier 3');
    expect(normalizeTwitchSubTier('tier 3')).toBe('Tier 3');
    expect(normalizeTwitchSubTier('tier3')).toBe('Tier 3');
  });

  it('defaults everything else to Tier 1', () => {
    expect(normalizeTwitchSubTier('1000')).toBe('Tier 1');
    expect(normalizeTwitchSubTier('Tier 1')).toBe('Tier 1');
    expect(normalizeTwitchSubTier('tier 1')).toBe('Tier 1');
    expect(normalizeTwitchSubTier('')).toBe('Tier 1');
    expect(normalizeTwitchSubTier(null)).toBe('Tier 1');
    expect(normalizeTwitchSubTier(undefined)).toBe('Tier 1');
    expect(normalizeTwitchSubTier('unknown')).toBe('Tier 1');
    expect(normalizeTwitchSubTier('tier 4')).toBe('Tier 1');
  });
});

describe('parseTwitcastingGiftNameAndCount', () => {
  it('parses a count suffix with each supported separator', () => {
    expect(parseTwitcastingGiftNameAndCount('お茶爆100ｘ2')).toEqual({
      baseName: 'お茶爆100',
      count: 2,
    });
    expect(parseTwitcastingGiftNameAndCount('お茶爆100x2')).toEqual({
      baseName: 'お茶爆100',
      count: 2,
    });
    expect(parseTwitcastingGiftNameAndCount('お茶爆100×2')).toEqual({
      baseName: 'お茶爆100',
      count: 2,
    });
    expect(parseTwitcastingGiftNameAndCount('お茶爆100✕2')).toEqual({
      baseName: 'お茶爆100',
      count: 2,
    });
    expect(parseTwitcastingGiftNameAndCount('お茶爆100 x 2')).toEqual({
      baseName: 'お茶爆100',
      count: 2,
    });
  });

  it('normalizes fullwidth digits in the name and in the suffix', () => {
    expect(parseTwitcastingGiftNameAndCount('お茶爆１００ｘ２')).toEqual({
      baseName: 'お茶爆100',
      count: 2,
    });
    expect(parseTwitcastingGiftNameAndCount('お茶爆１００')).toEqual({
      baseName: 'お茶爆100',
      count: 1,
    });
  });

  it('defaults the count to 1 when there is no suffix', () => {
    expect(parseTwitcastingGiftNameAndCount('お茶爆100')).toEqual({
      baseName: 'お茶爆100',
      count: 1,
    });
  });

  it('lets a positive explicitCount override the suffix', () => {
    expect(parseTwitcastingGiftNameAndCount('お茶爆100x2', 3)).toEqual({
      baseName: 'お茶爆100',
      count: 3,
    });
    expect(parseTwitcastingGiftNameAndCount('お茶爆100', 3)).toEqual({
      baseName: 'お茶爆100',
      count: 3,
    });
    expect(parseTwitcastingGiftNameAndCount('お茶爆100x2', 3.9)).toEqual({
      baseName: 'お茶爆100',
      count: 3,
    });
  });

  it('falls back to the suffix (or 1) for a non-positive explicitCount', () => {
    expect(parseTwitcastingGiftNameAndCount('お茶爆100x2', 0)).toEqual({
      baseName: 'お茶爆100',
      count: 2,
    });
    expect(parseTwitcastingGiftNameAndCount('お茶爆100x2', NaN)).toEqual({
      baseName: 'お茶爆100',
      count: 2,
    });
    expect(parseTwitcastingGiftNameAndCount('お茶爆100x2', undefined)).toEqual({
      baseName: 'お茶爆100',
      count: 2,
    });
    expect(parseTwitcastingGiftNameAndCount('お茶爆100', 0)).toEqual({
      baseName: 'お茶爆100',
      count: 1,
    });
    expect(parseTwitcastingGiftNameAndCount('お茶爆100', -1)).toEqual({
      baseName: 'お茶爆100',
      count: 1,
    });
  });

  it('returns an empty baseName and count 0 for empty input', () => {
    expect(parseTwitcastingGiftNameAndCount('')).toEqual({ baseName: '', count: 0 });
    expect(parseTwitcastingGiftNameAndCount(null)).toEqual({ baseName: '', count: 0 });
    expect(parseTwitcastingGiftNameAndCount(undefined)).toEqual({
      baseName: '',
      count: 0,
    });
    expect(parseTwitcastingGiftNameAndCount('   ')).toEqual({ baseName: '', count: 0 });
    // An explicit count does not resurrect an empty name.
    expect(parseTwitcastingGiftNameAndCount('', 3)).toEqual({ baseName: '', count: 0 });
  });
});
