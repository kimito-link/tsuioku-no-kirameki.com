import { describe, expect, it } from 'vitest';
import { formatOfficialStreamAgeMinutes } from './formatOfficialStreamAgeMinutes.js';

describe('formatOfficialStreamAgeMinutes: 丸めと7日の境界', () => {
  it.each(['', NaN, Infinity, -Infinity, -0.1, 'invalid'])('不正・未取得の値から経過時間を作らない (%#)', input => {
    expect(formatOfficialStreamAgeMinutes(input)).toBe('');
  });
  it.each([
    [0, '0分'], [0.49, '0分'], [0.5, '1分'],
    [59.49, '59分'], [59.5, '1時間'],
    [10079.49, '167時間59分'], [10079.5, '7日'], [10080, '7日'],
    [525600, '1年'], [' 60 ', '1時間'],
    [Number.MAX_SAFE_INTEGER, '17136984883年164日'],
  ])('%s分の実測表示は%s', (input, expected) => {
    expect(formatOfficialStreamAgeMinutes(input)).toBe(expected);
  });
});
