import { describe, it, expect } from 'vitest';
import {
  TW_STREAM_KEY_PREFIX,
  buildTwStreamKey,
  isTwStreamKey,
  twLoginOfStreamKey,
  twChannelUrlOfStreamKey,
  twChannelUrlOfLogin,
} from './twStreamKey.js';

// Fixed "now": UTC 2024-06-15 03:00 -> JST 2024-06-15 12:00 -> d2024061512
const NOW = Date.UTC(2024, 5, 15, 3, 0, 0);
const NOW_KEY = 'tw.test_user01.d2024061512';

describe('TW_STREAM_KEY_PREFIX', () => {
  it('is the exact prefix', () => {
    expect(TW_STREAM_KEY_PREFIX).toBe('tw.');
  });
});

describe('buildTwStreamKey login validation', () => {
  it('rejects login of length 2 and accepts length 3', () => {
    expect(buildTwStreamKey('ab', { streamId: '42' }, NOW)).toBe('');
    expect(buildTwStreamKey('abc', { streamId: '42' }, NOW)).toBe('tw.abc.42');
  });

  it('accepts login of length 25 and rejects length 26', () => {
    expect(buildTwStreamKey('a'.repeat(25), { streamId: '7' }, NOW)).toBe(
      `tw.${'a'.repeat(25)}.7`,
    );
    expect(buildTwStreamKey('a'.repeat(26), { streamId: '7' }, NOW)).toBe('');
    expect(buildTwStreamKey('abcdefghijklmnopqrstuvwxy', { streamId: '7' }, NOW)).toBe(
      'tw.abcdefghijklmnopqrstuvwxy.7',
    );
    expect(buildTwStreamKey('abcdefghijklmnopqrstuvwxyz', { streamId: '7' }, NOW)).toBe('');
  });

  it('lowercases an uppercase / mixed-case login', () => {
    expect(buildTwStreamKey('TEST_USER01', { streamId: '42' }, NOW)).toBe('tw.test_user01.42');
    expect(buildTwStreamKey('Test_User01', { streamId: '42' }, NOW)).toBe('tw.test_user01.42');
    expect(buildTwStreamKey('ABC', { streamId: '42' }, NOW)).toBe('tw.abc.42');
  });

  it('accepts digits-only and underscore-only logins that match the pattern', () => {
    expect(buildTwStreamKey('123', { streamId: '42' }, NOW)).toBe('tw.123.42');
    expect(buildTwStreamKey('___', { streamId: '42' }, NOW)).toBe('tw.___.42');
    expect(buildTwStreamKey(12345, { streamId: '42' }, NOW)).toBe('tw.12345.42');
  });

  it('rejects logins with symbols, spaces, hyphens or dots (no trimming)', () => {
    expect(buildTwStreamKey('test-user01', { streamId: '42' }, NOW)).toBe('');
    expect(buildTwStreamKey('test.user01', { streamId: '42' }, NOW)).toBe('');
    expect(buildTwStreamKey('test user01', { streamId: '42' }, NOW)).toBe('');
    expect(buildTwStreamKey('test@user01', { streamId: '42' }, NOW)).toBe('');
    expect(buildTwStreamKey('test#user01', { streamId: '42' }, NOW)).toBe('');
    expect(buildTwStreamKey(' test_user01', { streamId: '42' }, NOW)).toBe('');
    expect(buildTwStreamKey('test_user01 ', { streamId: '42' }, NOW)).toBe('');
    expect(buildTwStreamKey('test_user01\n', { streamId: '42' }, NOW)).toBe('');
  });

  it('rejects null / undefined / empty / falsy / fullwidth / emoji logins', () => {
    expect(buildTwStreamKey(null, { streamId: '42' }, NOW)).toBe('');
    expect(buildTwStreamKey(undefined, { streamId: '42' }, NOW)).toBe('');
    expect(buildTwStreamKey('', { streamId: '42' }, NOW)).toBe('');
    expect(buildTwStreamKey(0, { streamId: '42' }, NOW)).toBe('');
    expect(buildTwStreamKey(false, { streamId: '42' }, NOW)).toBe('');
    expect(buildTwStreamKey('　', { streamId: '42' }, NOW)).toBe('');
    expect(buildTwStreamKey('テストユーザー', { streamId: '42' }, NOW)).toBe('');
    expect(buildTwStreamKey('ｔｅｓｔ＿ｕｓｅｒ０１', { streamId: '42' }, NOW)).toBe('');
    expect(buildTwStreamKey('test😀user', { streamId: '42' }, NOW)).toBe('');
    expect(buildTwStreamKey('😀😀😀', { streamId: '42' }, NOW)).toBe('');
    expect(buildTwStreamKey('a'.repeat(1000), { streamId: '42' }, NOW)).toBe('');
  });
});

describe('buildTwStreamKey streamId handling', () => {
  it('accepts a numeric streamId and a numeric-string streamId', () => {
    expect(buildTwStreamKey('test_user01', { streamId: 987 }, NOW)).toBe('tw.test_user01.987');
    expect(buildTwStreamKey('test_user01', { streamId: '987' }, NOW)).toBe('tw.test_user01.987');
  });

  it("accepts streamId '0' as string and as number 0", () => {
    expect(buildTwStreamKey('test_user01', { streamId: '0' }, NOW)).toBe('tw.test_user01.0');
    expect(buildTwStreamKey('test_user01', { streamId: 0 }, NOW)).toBe('tw.test_user01.0');
  });

  it('trims surrounding whitespace from streamId and keeps leading zeros', () => {
    expect(buildTwStreamKey('test_user01', { streamId: '  00123  ' }, NOW)).toBe(
      'tw.test_user01.00123',
    );
    expect(buildTwStreamKey('test_user01', { streamId: '\t42\n' }, NOW)).toBe('tw.test_user01.42');
  });

  it('accepts a 20-digit streamId and falls back to a date key for 21 digits', () => {
    expect(buildTwStreamKey('test_user01', { streamId: '12345678901234567890' }, NOW)).toBe(
      'tw.test_user01.12345678901234567890',
    );
    expect(buildTwStreamKey('test_user01', { streamId: '123456789012345678901' }, NOW)).toBe(NOW_KEY);
    expect(buildTwStreamKey('test_user01', { streamId: '9'.repeat(100) }, NOW)).toBe(NOW_KEY);
  });

  it('falls back to a date key for negative, decimal, spaced, fullwidth or emoji streamIds', () => {
    expect(buildTwStreamKey('test_user01', { streamId: -123 }, NOW)).toBe(NOW_KEY);
    expect(buildTwStreamKey('test_user01', { streamId: '-123' }, NOW)).toBe(NOW_KEY);
    expect(buildTwStreamKey('test_user01', { streamId: '12.3' }, NOW)).toBe(NOW_KEY);
    expect(buildTwStreamKey('test_user01', { streamId: '12 34' }, NOW)).toBe(NOW_KEY);
    expect(buildTwStreamKey('test_user01', { streamId: '１２３４' }, NOW)).toBe(NOW_KEY);
    expect(buildTwStreamKey('test_user01', { streamId: '123😀' }, NOW)).toBe(NOW_KEY);
    expect(buildTwStreamKey('test_user01', { streamId: '' }, NOW)).toBe(NOW_KEY);
    expect(buildTwStreamKey('test_user01', { streamId: '   ' }, NOW)).toBe(NOW_KEY);
    expect(buildTwStreamKey('test_user01', { streamId: null }, NOW)).toBe(NOW_KEY);
    expect(buildTwStreamKey('test_user01', { streamId: undefined }, NOW)).toBe(NOW_KEY);
  });

  it('prefers a valid streamId over startedAtMs', () => {
    expect(
      buildTwStreamKey(
        'test_user01',
        { streamId: '555', startedAtMs: Date.UTC(2024, 0, 2, 0, 0, 0) },
        NOW,
      ),
    ).toBe('tw.test_user01.555');
  });

  it('throws when opts itself is null (default only applies to undefined)', () => {
    expect(() => buildTwStreamKey('test_user01', null, NOW)).toThrow(TypeError);
    expect(buildTwStreamKey('test_user01', undefined, NOW)).toBe(NOW_KEY);
    expect(buildTwStreamKey('test_user01', {}, NOW)).toBe(NOW_KEY);
  });
});

describe('buildTwStreamKey date fallback and JST boundary', () => {
  it('uses startedAtMs when it is positive', () => {
    // UTC 2024-01-02 00:00 -> JST 2024-01-02 09:00
    expect(
      buildTwStreamKey('test_user01', { startedAtMs: Date.UTC(2024, 0, 2, 0, 0, 0) }, NOW),
    ).toBe('tw.test_user01.d2024010209');
  });

  it('uses nowMs when startedAtMs is 0, negative, NaN, null or undefined', () => {
    expect(buildTwStreamKey('test_user01', { startedAtMs: 0 }, NOW)).toBe(NOW_KEY);
    expect(buildTwStreamKey('test_user01', { startedAtMs: -1 }, NOW)).toBe(NOW_KEY);
    expect(buildTwStreamKey('test_user01', { startedAtMs: -999999999 }, NOW)).toBe(NOW_KEY);
    expect(buildTwStreamKey('test_user01', { startedAtMs: NaN }, NOW)).toBe(NOW_KEY);
    expect(buildTwStreamKey('test_user01', { startedAtMs: null }, NOW)).toBe(NOW_KEY);
    expect(buildTwStreamKey('test_user01', { startedAtMs: undefined }, NOW)).toBe(NOW_KEY);
  });

  it('changes the JST date at UTC 15:00, not at UTC 00:00', () => {
    // UTC 2024-01-01 14:59 -> JST 2024-01-01 23:59
    expect(
      buildTwStreamKey('test_user01', { startedAtMs: Date.UTC(2024, 0, 1, 14, 59, 0) }, NOW),
    ).toBe('tw.test_user01.d2024010123');
    // UTC 2024-01-01 15:00 -> JST 2024-01-02 00:00
    expect(
      buildTwStreamKey('test_user01', { startedAtMs: Date.UTC(2024, 0, 1, 15, 0, 0) }, NOW),
    ).toBe('tw.test_user01.d2024010200');
  });

  it('rolls over month and year in JST', () => {
    // UTC 2023-12-31 14:59 -> JST 2023-12-31 23:59
    expect(
      buildTwStreamKey('test_user01', { startedAtMs: Date.UTC(2023, 11, 31, 14, 59, 0) }, NOW),
    ).toBe('tw.test_user01.d2023123123');
    // UTC 2023-12-31 15:00 -> JST 2024-01-01 00:00
    expect(
      buildTwStreamKey('test_user01', { startedAtMs: Date.UTC(2023, 11, 31, 15, 0, 0) }, NOW),
    ).toBe('tw.test_user01.d2024010100');
  });

  it('zero-pads month, day and hour in the stamp', () => {
    // UTC 2024-02-03 16:05 -> JST 2024-02-04 01:05 -> hour is padded, minutes are dropped
    expect(
      buildTwStreamKey('test_user01', { startedAtMs: Date.UTC(2024, 1, 3, 16, 5, 0) }, NOW),
    ).toBe('tw.test_user01.d2024020401');
  });
});

describe('isTwStreamKey', () => {
  it('accepts numeric ids of 1 to 20 digits, including 0', () => {
    expect(isTwStreamKey('tw.test_user01.1')).toBe(true);
    expect(isTwStreamKey('tw.test_user01.0')).toBe(true);
    expect(isTwStreamKey('tw.test_user01.12345678901234567890')).toBe(true);
    expect(isTwStreamKey('tw.test_user01.123456789012345678901')).toBe(false);
  });

  it('accepts d + exactly 10 digits and rejects d + 9 or 11 digits', () => {
    expect(isTwStreamKey('tw.test_user01.d2024061512')).toBe(true);
    expect(isTwStreamKey('tw.test_user01.d1234567890')).toBe(true);
    expect(isTwStreamKey('tw.test_user01.d202406151')).toBe(false);
    expect(isTwStreamKey('tw.test_user01.d123456789')).toBe(false);
    expect(isTwStreamKey('tw.test_user01.d20240615123')).toBe(false);
    expect(isTwStreamKey('tw.test_user01.d')).toBe(false);
  });

  it('checks login length 3 / 25 / 2 / 26 in the key', () => {
    expect(isTwStreamKey('tw.abc.42')).toBe(true);
    expect(isTwStreamKey(`tw.${'a'.repeat(25)}.42`)).toBe(true);
    expect(isTwStreamKey('tw.ab.42')).toBe(false);
    expect(isTwStreamKey(`tw.${'a'.repeat(26)}.42`)).toBe(false);
  });

  it('is case-sensitive for prefix, login and the d marker', () => {
    expect(isTwStreamKey('TW.test_user01.42')).toBe(false);
    expect(isTwStreamKey('tw.TEST_USER01.42')).toBe(false);
    expect(isTwStreamKey('tw.test_user01.D2024061512')).toBe(false);
  });

  it('rejects malformed, spaced, fullwidth, emoji and non-string keys', () => {
    expect(isTwStreamKey('tw.test_user01.')).toBe(false);
    expect(isTwStreamKey('tw.test_user01')).toBe(false);
    expect(isTwStreamKey('tw.test_user01.42 ')).toBe(false);
    expect(isTwStreamKey(' tw.test_user01.42')).toBe(false);
    expect(isTwStreamKey('tw.test_user01.42.extra')).toBe(false);
    expect(isTwStreamKey('tw.test-user01.42')).toBe(false);
    expect(isTwStreamKey('tw.ｔｅｓｔ＿ｕｓｅｒ０１.42')).toBe(false);
    expect(isTwStreamKey('tw.test😀user.42')).toBe(false);
    expect(isTwStreamKey('tw.test_user01.４２')).toBe(false);
    expect(isTwStreamKey('')).toBe(false);
    expect(isTwStreamKey(null)).toBe(false);
    expect(isTwStreamKey(undefined)).toBe(false);
    expect(isTwStreamKey(0)).toBe(false);
    expect(isTwStreamKey(123456)).toBe(false);
    expect(isTwStreamKey(false)).toBe(false);
  });

  it('accepts keys produced by buildTwStreamKey', () => {
    expect(isTwStreamKey(buildTwStreamKey('test_user01', { streamId: '42' }, NOW))).toBe(true);
    expect(isTwStreamKey(buildTwStreamKey('test_user01', {}, NOW))).toBe(true);
  });
});

describe('twLoginOfStreamKey', () => {
  it('extracts the login without validating the suffix', () => {
    expect(twLoginOfStreamKey('tw.test_user01.42')).toBe('test_user01');
    expect(twLoginOfStreamKey('tw.test_user01.d2024061512')).toBe('test_user01');
    expect(twLoginOfStreamKey('tw.test_user01.anything')).toBe('test_user01');
    expect(twLoginOfStreamKey('tw.test_user01.')).toBe('test_user01');
  });

  it('returns empty when there is no dot after the login', () => {
    expect(twLoginOfStreamKey('tw.test_user01')).toBe('');
    expect(twLoginOfStreamKey('tw.')).toBe('');
    expect(twLoginOfStreamKey('test_user01.42')).toBe('');
  });

  it('rejects uppercase, too short, too long, fullwidth and emoji logins in the key', () => {
    expect(twLoginOfStreamKey('tw.TEST_USER01.42')).toBe('');
    expect(twLoginOfStreamKey('tw.ab.42')).toBe('');
    expect(twLoginOfStreamKey(`tw.${'a'.repeat(26)}.42`)).toBe('');
    expect(twLoginOfStreamKey(`tw.${'a'.repeat(25)}.42`)).toBe('a'.repeat(25));
    expect(twLoginOfStreamKey('tw.テストユーザー.42')).toBe('');
    expect(twLoginOfStreamKey('tw.ｔｅｓｔ.42')).toBe('');
    expect(twLoginOfStreamKey('tw.test😀user.42')).toBe('');
  });

  it('returns empty for null / undefined / empty / numeric / spaced inputs', () => {
    expect(twLoginOfStreamKey(null)).toBe('');
    expect(twLoginOfStreamKey(undefined)).toBe('');
    expect(twLoginOfStreamKey('')).toBe('');
    expect(twLoginOfStreamKey(0)).toBe('');
    expect(twLoginOfStreamKey(123456)).toBe('');
    expect(twLoginOfStreamKey(' tw.test_user01.42')).toBe('');
  });
});

describe('twChannelUrlOfStreamKey', () => {
  it('builds the channel URL from a valid key', () => {
    expect(twChannelUrlOfStreamKey('tw.test_user01.42')).toBe('https://www.twitch.tv/test_user01');
    expect(twChannelUrlOfStreamKey('tw.abc.d2024061512')).toBe('https://www.twitch.tv/abc');
    expect(twChannelUrlOfStreamKey('tw.test_user01.')).toBe('https://www.twitch.tv/test_user01');
  });

  it('returns empty for keys with no extractable login', () => {
    expect(twChannelUrlOfStreamKey('tw.TEST_USER01.42')).toBe('');
    expect(twChannelUrlOfStreamKey('tw.ab.42')).toBe('');
    expect(twChannelUrlOfStreamKey('test_user01.42')).toBe('');
    expect(twChannelUrlOfStreamKey('')).toBe('');
    expect(twChannelUrlOfStreamKey(null)).toBe('');
    expect(twChannelUrlOfStreamKey(undefined)).toBe('');
    expect(twChannelUrlOfStreamKey(0)).toBe('');
    expect(twChannelUrlOfStreamKey(123456)).toBe('');
    expect(twChannelUrlOfStreamKey('tw.テストユーザー.42')).toBe('');
    expect(twChannelUrlOfStreamKey('tw.ｔｅｓｔ＿ｕｓｅｒ０１.42')).toBe('');
    expect(twChannelUrlOfStreamKey('tw.test😀user.42')).toBe('');
  });
});

describe('twChannelUrlOfLogin', () => {
  it('builds the URL and lowercases the login', () => {
    expect(twChannelUrlOfLogin('test_user01')).toBe('https://www.twitch.tv/test_user01');
    expect(twChannelUrlOfLogin('TEST_USER01')).toBe('https://www.twitch.tv/test_user01');
    expect(twChannelUrlOfLogin('Abc')).toBe('https://www.twitch.tv/abc');
  });

  it('checks login length 2 / 3 / 25 / 26', () => {
    expect(twChannelUrlOfLogin('ab')).toBe('');
    expect(twChannelUrlOfLogin('abc')).toBe('https://www.twitch.tv/abc');
    expect(twChannelUrlOfLogin('a'.repeat(25))).toBe(`https://www.twitch.tv/${'a'.repeat(25)}`);
    expect(twChannelUrlOfLogin('a'.repeat(26))).toBe('');
  });

  it('accepts a numeric login of 3 or more digits and rejects falsy numbers', () => {
    expect(twChannelUrlOfLogin(123)).toBe('https://www.twitch.tv/123');
    expect(twChannelUrlOfLogin(12)).toBe('');
    expect(twChannelUrlOfLogin(0)).toBe('');
  });

  it('returns empty for symbols, spaces, null, fullwidth and emoji logins', () => {
    expect(twChannelUrlOfLogin('test-user01')).toBe('');
    expect(twChannelUrlOfLogin('test user01')).toBe('');
    expect(twChannelUrlOfLogin(' test_user01')).toBe('');
    expect(twChannelUrlOfLogin(null)).toBe('');
    expect(twChannelUrlOfLogin(undefined)).toBe('');
    expect(twChannelUrlOfLogin('')).toBe('');
    expect(twChannelUrlOfLogin(false)).toBe('');
    expect(twChannelUrlOfLogin('テストユーザー')).toBe('');
    expect(twChannelUrlOfLogin('ｔｅｓｔ＿ｕｓｅｒ０１')).toBe('');
    expect(twChannelUrlOfLogin('test😀user')).toBe('');
    expect(twChannelUrlOfLogin('😀😀😀')).toBe('');
  });
});
