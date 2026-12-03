import { describe, it, expect } from 'vitest';
import { computeHeatLevel } from './heatLevel.js';

describe('computeHeatLevel - stage thresholds 8 / 30 / 100', () => {
  it('returns idle for 0', () => {
    expect(computeHeatLevel(0)).toEqual({
      stage: 'idle',
      score: 0,
      label: '🌙 おだやか',
      commentsPerMinute: 0,
    });
  });

  it('returns idle for 1, 7, and just below 8', () => {
    expect(computeHeatLevel(1).stage).toBe('idle');
    expect(computeHeatLevel(7).stage).toBe('idle');
    expect(computeHeatLevel(7.9).stage).toBe('idle');
    expect(computeHeatLevel(7.999).stage).toBe('idle');
  });

  it('returns warm at exactly 8', () => {
    expect(computeHeatLevel(8)).toEqual({
      stage: 'warm',
      score: 4,
      label: '🔆 あたたまってきた',
      commentsPerMinute: 8,
    });
  });

  it('returns warm for 9, 29, and just below 30', () => {
    expect(computeHeatLevel(9).stage).toBe('warm');
    expect(computeHeatLevel(29).stage).toBe('warm');
    expect(computeHeatLevel(29.9).stage).toBe('warm');
    expect(computeHeatLevel(29.999).stage).toBe('warm');
  });

  it('returns hot at exactly 30', () => {
    expect(computeHeatLevel(30)).toEqual({
      stage: 'hot',
      score: 15,
      label: '🔥 盛り上がってる',
      commentsPerMinute: 30,
    });
  });

  it('returns hot for 31, 99, and just below 100', () => {
    expect(computeHeatLevel(31).stage).toBe('hot');
    expect(computeHeatLevel(99).stage).toBe('hot');
    expect(computeHeatLevel(99.9).stage).toBe('hot');
    expect(computeHeatLevel(99.999).stage).toBe('hot');
  });

  it('returns blazing at exactly 100', () => {
    expect(computeHeatLevel(100)).toEqual({
      stage: 'blazing',
      score: 50,
      label: '🔥🔥 激盛り上がり',
      commentsPerMinute: 100,
    });
  });

  it('returns blazing above 100', () => {
    expect(computeHeatLevel(101).stage).toBe('blazing');
    expect(computeHeatLevel(200).stage).toBe('blazing');
    expect(computeHeatLevel(10000).stage).toBe('blazing');
  });
});

describe('computeHeatLevel - labels', () => {
  it('returns the exact emoji label for each stage', () => {
    expect(computeHeatLevel(0).label).toBe('🌙 おだやか');
    expect(computeHeatLevel(8).label).toBe('🔆 あたたまってきた');
    expect(computeHeatLevel(30).label).toBe('🔥 盛り上がってる');
    expect(computeHeatLevel(100).label).toBe('🔥🔥 激盛り上がり');
  });

  it('keeps labels stable just below each threshold', () => {
    expect(computeHeatLevel(7.999).label).toBe('🌙 おだやか');
    expect(computeHeatLevel(29.999).label).toBe('🔆 あたたまってきた');
    expect(computeHeatLevel(99.999).label).toBe('🔥 盛り上がってる');
  });
});

describe('computeHeatLevel - score rounding and 100 cap', () => {
  it('computes score as Math.round(cpm / 2)', () => {
    expect(computeHeatLevel(1).score).toBe(1);
    expect(computeHeatLevel(2).score).toBe(1);
    expect(computeHeatLevel(3).score).toBe(2);
    expect(computeHeatLevel(4).score).toBe(2);
    expect(computeHeatLevel(5).score).toBe(3);
    expect(computeHeatLevel(7).score).toBe(4);
    expect(computeHeatLevel(29).score).toBe(15);
    expect(computeHeatLevel(99).score).toBe(50);
  });

  it('rounds fractional cpm by the same rule', () => {
    expect(computeHeatLevel(0.4).score).toBe(0);
    expect(computeHeatLevel(0.9).score).toBe(0);
    expect(computeHeatLevel(1.1).score).toBe(1);
    expect(computeHeatLevel(7.9).score).toBe(4);
    expect(computeHeatLevel(29.9).score).toBe(15);
    expect(computeHeatLevel(99.9).score).toBe(50);
  });

  it('reaches 100 at 199 and stays capped at 200 and above', () => {
    expect(computeHeatLevel(198).score).toBe(99);
    expect(computeHeatLevel(199).score).toBe(100);
    expect(computeHeatLevel(200).score).toBe(100);
    expect(computeHeatLevel(201).score).toBe(100);
    expect(computeHeatLevel(202).score).toBe(100);
    expect(computeHeatLevel(1000).score).toBe(100);
  });

  it('caps score at 100 for huge values while keeping stage blazing', () => {
    expect(computeHeatLevel(1e6).score).toBe(100);
    expect(computeHeatLevel(1e6).stage).toBe('blazing');
    expect(computeHeatLevel(1e15).score).toBe(100);
    expect(computeHeatLevel(Number.MAX_SAFE_INTEGER).score).toBe(100);
    expect(computeHeatLevel(Number.MAX_VALUE).score).toBe(100);
  });

  it('never returns a negative score', () => {
    expect(computeHeatLevel(-1).score).toBe(0);
    expect(computeHeatLevel(-100).score).toBe(0);
  });
});

describe('computeHeatLevel - commentsPerMinute normalization', () => {
  it('returns the normalized numeric value, not the raw input', () => {
    expect(computeHeatLevel(42).commentsPerMinute).toBe(42);
    expect(computeHeatLevel(42.5).commentsPerMinute).toBe(42.5);
    expect(computeHeatLevel('30').commentsPerMinute).toBe(30);
    expect(computeHeatLevel(' 100 ').commentsPerMinute).toBe(100);
    expect(computeHeatLevel(-5).commentsPerMinute).toBe(0);
    expect(computeHeatLevel(null).commentsPerMinute).toBe(0);
  });

  it('preserves huge finite values in commentsPerMinute', () => {
    expect(computeHeatLevel(1e15).commentsPerMinute).toBe(1e15);
    expect(computeHeatLevel(Number.MAX_SAFE_INTEGER).commentsPerMinute).toBe(
      Number.MAX_SAFE_INTEGER,
    );
  });

  it('preserves small positive fractional values', () => {
    expect(computeHeatLevel(0.1).commentsPerMinute).toBe(0.1);
    expect(computeHeatLevel(0.0001).commentsPerMinute).toBe(0.0001);
    expect(computeHeatLevel(0.0001).stage).toBe('idle');
    expect(computeHeatLevel(0.0001).score).toBe(0);
  });
});

describe('computeHeatLevel - invalid, negative, and non-finite inputs normalize to 0', () => {
  it('treats negative numbers as 0 / idle', () => {
    for (const v of [-0.1, -1, -7.9, -100, -1e9]) {
      expect(computeHeatLevel(v)).toEqual({
        stage: 'idle',
        score: 0,
        label: '🌙 おだやか',
        commentsPerMinute: 0,
      });
    }
  });

  it('treats NaN and infinities as 0 / idle', () => {
    for (const v of [NaN, Infinity, -Infinity]) {
      expect(computeHeatLevel(v)).toEqual({
        stage: 'idle',
        score: 0,
        label: '🌙 おだやか',
        commentsPerMinute: 0,
      });
    }
  });

  it('treats null, undefined, and missing argument as 0 / idle', () => {
    expect(computeHeatLevel(null).commentsPerMinute).toBe(0);
    expect(computeHeatLevel(null).stage).toBe('idle');
    expect(computeHeatLevel(undefined).commentsPerMinute).toBe(0);
    expect(computeHeatLevel(undefined).stage).toBe('idle');
    expect(computeHeatLevel().commentsPerMinute).toBe(0);
    expect(computeHeatLevel().stage).toBe('idle');
  });

  it('treats empty and whitespace-only strings as 0 / idle', () => {
    expect(computeHeatLevel('').commentsPerMinute).toBe(0);
    expect(computeHeatLevel('').stage).toBe('idle');
    expect(computeHeatLevel('   ').commentsPerMinute).toBe(0);
    expect(computeHeatLevel('\n\t').commentsPerMinute).toBe(0);
  });

  it('treats false and empty array/object as 0 / idle', () => {
    expect(computeHeatLevel(false).commentsPerMinute).toBe(0);
    expect(computeHeatLevel([]).commentsPerMinute).toBe(0);
    expect(computeHeatLevel({}).commentsPerMinute).toBe(0);
    expect(computeHeatLevel({}).stage).toBe('idle');
  });
});

describe('computeHeatLevel - string and other coerced inputs', () => {
  it('parses numeric strings through Number()', () => {
    expect(computeHeatLevel('7').stage).toBe('idle');
    expect(computeHeatLevel('8').stage).toBe('warm');
    expect(computeHeatLevel('30').stage).toBe('hot');
    expect(computeHeatLevel('100').stage).toBe('blazing');
    expect(computeHeatLevel('1e2').commentsPerMinute).toBe(100);
    expect(computeHeatLevel('1e2').stage).toBe('blazing');
    expect(computeHeatLevel('0x10').commentsPerMinute).toBe(16);
    expect(computeHeatLevel('0x10').stage).toBe('warm');
  });

  it('treats non-numeric strings as 0 / idle', () => {
    for (const v of ['abc', 'synthetic', '8abc', '--10', 'NaN', 'Infinity']) {
      expect(computeHeatLevel(v).commentsPerMinute).toBe(0);
      expect(computeHeatLevel(v).stage).toBe('idle');
      expect(computeHeatLevel(v).score).toBe(0);
    }
  });

  it('treats full-width digits and emoji strings as 0 / idle', () => {
    expect(computeHeatLevel('８').commentsPerMinute).toBe(0);
    expect(computeHeatLevel('１２３').commentsPerMinute).toBe(0);
    expect(computeHeatLevel('３０').stage).toBe('idle');
    expect(computeHeatLevel('🔥').commentsPerMinute).toBe(0);
    expect(computeHeatLevel('🔥🔥').commentsPerMinute).toBe(0);
    expect(computeHeatLevel('🌙').stage).toBe('idle');
    expect(computeHeatLevel('あ').commentsPerMinute).toBe(0);
  });

  it('coerces boolean true to 1 and single-element numeric array to its value', () => {
    expect(computeHeatLevel(true).commentsPerMinute).toBe(1);
    expect(computeHeatLevel(true).score).toBe(1);
    expect(computeHeatLevel(true).stage).toBe('idle');
    expect(computeHeatLevel([30]).commentsPerMinute).toBe(30);
    expect(computeHeatLevel([30]).stage).toBe('hot');
  });
});

describe('computeHeatLevel - return shape', () => {
  it('always returns exactly stage, score, label, and commentsPerMinute', () => {
    for (const v of [0, 8, 30, 100, null, 'synthetic-x']) {
      const result = computeHeatLevel(v);
      expect(Object.keys(result).sort()).toEqual([
        'commentsPerMinute',
        'label',
        'score',
        'stage',
      ]);
      expect(typeof result.stage).toBe('string');
      expect(typeof result.score).toBe('number');
      expect(typeof result.label).toBe('string');
      expect(typeof result.commentsPerMinute).toBe('number');
    }
  });

  it('returns a fresh object on each call', () => {
    const a = computeHeatLevel(30);
    const b = computeHeatLevel(30);
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
  });
});