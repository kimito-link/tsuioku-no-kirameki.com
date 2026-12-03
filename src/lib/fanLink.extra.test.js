import { describe, it, expect } from 'vitest';
import {
  FAN_TOKEN_RE,
  FAN_LINK_TTL_SECONDS,
  DEFAULT_FAN_REALTIME_HOURLY_LIMIT,
  DEFAULT_FAN_REALTIME_MONTHLY_LIMIT,
  FAN_SNAPSHOT_CDN_SECONDS,
  isFanToken,
  fanKeys,
  fanRealtimeVerdict,
  fanViewUrl,
} from './fanLink.js';

const VALID_TOKEN = 'fan_' + 'A'.repeat(22);

describe('constants', () => {
  it('FAN_LINK_TTL_SECONDS is 30 days in seconds', () => {
    expect(FAN_LINK_TTL_SECONDS).toBe(2592000);
    expect(FAN_LINK_TTL_SECONDS).toBe(30 * 24 * 60 * 60);
  });

  it('default realtime limits and CDN seconds', () => {
    expect(DEFAULT_FAN_REALTIME_HOURLY_LIMIT).toBe(30);
    expect(DEFAULT_FAN_REALTIME_MONTHLY_LIMIT).toBe(3000);
    expect(FAN_SNAPSHOT_CDN_SECONDS).toBe(5);
  });

  it('FAN_TOKEN_RE is the anchored fan_ + 22 base64url chars pattern', () => {
    expect(FAN_TOKEN_RE).toBeInstanceOf(RegExp);
    expect(FAN_TOKEN_RE.test(VALID_TOKEN)).toBe(true);
    expect(FAN_TOKEN_RE.test('fan_' + 'A'.repeat(21))).toBe(false);
    expect(FAN_TOKEN_RE.test('fan_' + 'A'.repeat(23))).toBe(false);
  });
});

describe('isFanToken', () => {
  it('accepts exactly 22 chars of A-Z a-z 0-9 _ - after fan_', () => {
    expect(isFanToken(VALID_TOKEN)).toBe(true);
    expect(isFanToken('fan_' + 'z'.repeat(22))).toBe(true);
    expect(isFanToken('fan_' + '0'.repeat(22))).toBe(true);
    expect(isFanToken('fan_' + '_'.repeat(22))).toBe(true);
    expect(isFanToken('fan_' + '-'.repeat(22))).toBe(true);
    expect(isFanToken('fan_ABCDEFGHIJabcdefghij_-')).toBe(true);
    expect(isFanToken('fan_0123456789_-ABCDEFGHIJ')).toBe(true);
  });

  it('rejects wrong lengths', () => {
    expect(isFanToken('fan_')).toBe(false);
    expect(isFanToken('fan_' + 'A'.repeat(1))).toBe(false);
    expect(isFanToken('fan_' + 'A'.repeat(21))).toBe(false);
    expect(isFanToken('fan_' + 'A'.repeat(23))).toBe(false);
    expect(isFanToken('fan_' + 'A'.repeat(100))).toBe(false);
    expect(isFanToken('fan_' + 'A'.repeat(10000))).toBe(false);
  });

  it('fan_ のあとに _ が続いても、許可文字 22 字なら受理する', () => {
    // 'fan__' + A×21 はプレフィックス 'fan_' + 許可文字 ('_' + A×21) であり、不正な区切りではない
    expect(isFanToken('fan__' + 'A'.repeat(21))).toBe(true);
  });

  it('rejects wrong prefix, case and separators', () => {
    expect(isFanToken('Fan_' + 'A'.repeat(22))).toBe(false);
    expect(isFanToken('FAN_' + 'A'.repeat(22))).toBe(false);
    expect(isFanToken('fan' + 'A'.repeat(22))).toBe(false);
    expect(isFanToken('fan-' + 'A'.repeat(22))).toBe(false);
    expect(isFanToken('xfan_' + 'A'.repeat(22))).toBe(false);
    expect(isFanToken(' fan_' + 'A'.repeat(22))).toBe(false);
  });

  it('rejects trailing characters, whitespace and newlines', () => {
    expect(isFanToken(VALID_TOKEN + ' ')).toBe(false);
    expect(isFanToken(VALID_TOKEN + '\n')).toBe(false);
    expect(isFanToken(VALID_TOKEN + 'A')).toBe(false);
    expect(isFanToken(' ' + VALID_TOKEN)).toBe(false);
    expect(isFanToken('fan_' + 'A'.repeat(21) + ' ')).toBe(false);
    expect(isFanToken('fan_' + 'A'.repeat(11) + '\n' + 'A'.repeat(10))).toBe(false);
  });

  it('rejects characters outside base64url alphabet', () => {
    expect(isFanToken('fan_' + 'A'.repeat(21) + '+')).toBe(false);
    expect(isFanToken('fan_' + 'A'.repeat(21) + '/')).toBe(false);
    expect(isFanToken('fan_' + 'A'.repeat(21) + '=')).toBe(false);
    expect(isFanToken('fan_' + 'A'.repeat(21) + '.')).toBe(false);
    expect(isFanToken('fan_' + 'A'.repeat(21) + '!')).toBe(false);
    expect(isFanToken('fan_' + 'A'.repeat(21) + '@')).toBe(false);
    expect(isFanToken('fan_' + 'A'.repeat(21) + '%')).toBe(false);
  });

  it('rejects full-width characters, Japanese and emoji', () => {
    expect(isFanToken('fan_' + 'Ａ'.repeat(22))).toBe(false);
    expect(isFanToken('fan_' + 'あ'.repeat(22))).toBe(false);
    expect(isFanToken('fan_' + 'ＡＢＣＤＥＦＧＨＩＪＫＬＭＮＯＰＱＲＳＴＵＶ')).toBe(false);
    expect(isFanToken('fan_' + '😀'.repeat(22))).toBe(false);
    expect(isFanToken('fan_' + 'A'.repeat(21) + '😀')).toBe(false);
    expect(isFanToken('ｆａｎ_' + 'A'.repeat(22))).toBe(false);
  });

  it('rejects empty, null, undefined and non-strings', () => {
    expect(isFanToken('')).toBe(false);
    expect(isFanToken(null)).toBe(false);
    expect(isFanToken(undefined)).toBe(false);
    expect(isFanToken(0)).toBe(false);
    expect(isFanToken(123)).toBe(false);
    expect(isFanToken(true)).toBe(false);
    expect(isFanToken(false)).toBe(false);
    expect(isFanToken(NaN)).toBe(false);
    expect(isFanToken({})).toBe(false);
    expect(isFanToken([])).toBe(false);
    expect(isFanToken([VALID_TOKEN])).toBe(false);
  });
});

describe('fanKeys', () => {
  it('builds each key exactly', () => {
    expect(fanKeys.fan(VALID_TOKEN)).toBe(`fan:link:${VALID_TOKEN}`);
    expect(fanKeys.owner('owner-token-0001')).toBe('fan:owner:owner-token-0001');
    expect(fanKeys.rtHour('owner-token-0001', '2026010112')).toBe('fan:rt:owner-token-0001:2026010112');
    expect(fanKeys.rtMonth('202601')).toBe('fan:rtm:202601');
  });

  it('interpolates empty strings as empty', () => {
    expect(fanKeys.fan('')).toBe('fan:link:');
    expect(fanKeys.owner('')).toBe('fan:owner:');
    expect(fanKeys.rtHour('', '')).toBe('fan:rt::');
    expect(fanKeys.rtMonth('')).toBe('fan:rtm:');
  });

  it('interpolates null and undefined as their string forms', () => {
    expect(fanKeys.fan(null)).toBe('fan:link:null');
    expect(fanKeys.fan(undefined)).toBe('fan:link:undefined');
    expect(fanKeys.owner(null)).toBe('fan:owner:null');
    expect(fanKeys.rtHour(null, undefined)).toBe('fan:rt:null:undefined');
    expect(fanKeys.rtMonth(undefined)).toBe('fan:rtm:undefined');
  });

  it('does not encode spaces, Japanese, full-width or emoji', () => {
    expect(fanKeys.fan('a b')).toBe('fan:link:a b');
    expect(fanKeys.owner('あいう')).toBe('fan:owner:あいう');
    expect(fanKeys.rtHour('ＡＢＣ', '２０２６')).toBe('fan:rt:ＡＢＣ:２０２６');
    expect(fanKeys.rtMonth('😀')).toBe('fan:rtm:😀');
    expect(fanKeys.fan('a:b:c')).toBe('fan:link:a:b:c');
  });

  it('handles huge values without truncation', () => {
    const huge = 'x'.repeat(10000);
    expect(fanKeys.fan(huge)).toBe('fan:link:' + huge);
    expect(fanKeys.fan(huge)).toHaveLength(9 + 10000);
    expect(fanKeys.rtMonth(huge)).toBe('fan:rtm:' + huge);
  });

  it('exposes exactly the four key builders', () => {
    expect(Object.keys(fanKeys).sort()).toEqual(['fan', 'owner', 'rtHour', 'rtMonth']);
  });
});

describe('fanRealtimeVerdict', () => {
  it('allows zero and missing counts', () => {
    expect(fanRealtimeVerdict({ hourCount: 0, monthCount: 0 })).toEqual({ allow: true, reason: 'ok' });
    expect(fanRealtimeVerdict({})).toEqual({ allow: true, reason: 'ok' });
    expect(fanRealtimeVerdict({ hourCount: undefined, monthCount: undefined })).toEqual({ allow: true, reason: 'ok' });
    expect(fanRealtimeVerdict({ hourCount: null, monthCount: null })).toEqual({ allow: true, reason: 'ok' });
  });

  it('allows counts exactly at the default limits', () => {
    expect(fanRealtimeVerdict({ hourCount: 30, monthCount: 0 })).toEqual({ allow: true, reason: 'ok' });
    expect(fanRealtimeVerdict({ hourCount: 0, monthCount: 3000 })).toEqual({ allow: true, reason: 'ok' });
    expect(fanRealtimeVerdict({ hourCount: 29, monthCount: 2999 })).toEqual({ allow: true, reason: 'ok' });
  });

  it('denies one over the default hour limit', () => {
    expect(fanRealtimeVerdict({ hourCount: 31, monthCount: 0 })).toEqual({ allow: false, reason: 'fan_hour_limit' });
    expect(fanRealtimeVerdict({ hourCount: 31, monthCount: 3000 })).toEqual({ allow: false, reason: 'fan_hour_limit' });
  });

  it('denies one over the default month limit when hour is within limit', () => {
    expect(fanRealtimeVerdict({ hourCount: 0, monthCount: 3001 })).toEqual({ allow: false, reason: 'fan_month_limit' });
    expect(fanRealtimeVerdict({ hourCount: 30, monthCount: 3001 })).toEqual({ allow: false, reason: 'fan_month_limit' });
  });

  it('reports hour limit first when both limits are exceeded', () => {
    expect(fanRealtimeVerdict({ hourCount: 31, monthCount: 3001 })).toEqual({ allow: false, reason: 'fan_hour_limit' });
    expect(fanRealtimeVerdict({ hourCount: 1000000, monthCount: 1000000 })).toEqual({ allow: false, reason: 'fan_hour_limit' });
  });

  it('uses custom limits with strict greater-than comparison', () => {
    expect(fanRealtimeVerdict({ hourCount: 5, hourLimit: 5, monthCount: 7, monthLimit: 7 })).toEqual({ allow: true, reason: 'ok' });
    expect(fanRealtimeVerdict({ hourCount: 6, hourLimit: 5, monthCount: 0, monthLimit: 7 })).toEqual({ allow: false, reason: 'fan_hour_limit' });
    expect(fanRealtimeVerdict({ hourCount: 5, hourLimit: 5, monthCount: 8, monthLimit: 7 })).toEqual({ allow: false, reason: 'fan_month_limit' });
    expect(fanRealtimeVerdict({ hourCount: 1, hourLimit: 1, monthCount: 1, monthLimit: 1 })).toEqual({ allow: true, reason: 'ok' });
  });

  it('falls back to defaults for non-positive or non-numeric limits', () => {
    expect(fanRealtimeVerdict({ hourCount: 30, hourLimit: 0, monthCount: 3000, monthLimit: 0 })).toEqual({ allow: true, reason: 'ok' });
    expect(fanRealtimeVerdict({ hourCount: 31, hourLimit: 0, monthCount: 0 })).toEqual({ allow: false, reason: 'fan_hour_limit' });
    expect(fanRealtimeVerdict({ hourCount: 0, monthCount: 3001, monthLimit: 0 })).toEqual({ allow: false, reason: 'fan_month_limit' });
    expect(fanRealtimeVerdict({ hourCount: 31, hourLimit: -5, monthCount: 0 })).toEqual({ allow: false, reason: 'fan_hour_limit' });
    expect(fanRealtimeVerdict({ hourCount: 31, hourLimit: NaN, monthCount: 0 })).toEqual({ allow: false, reason: 'fan_hour_limit' });
    expect(fanRealtimeVerdict({ hourCount: 31, hourLimit: '', monthCount: 0 })).toEqual({ allow: false, reason: 'fan_hour_limit' });
    expect(fanRealtimeVerdict({ hourCount: 31, hourLimit: null, monthCount: 0 })).toEqual({ allow: false, reason: 'fan_hour_limit' });
    expect(fanRealtimeVerdict({ hourCount: 31, hourLimit: undefined, monthCount: 0 })).toEqual({ allow: false, reason: 'fan_hour_limit' });
    expect(fanRealtimeVerdict({ hourCount: 0, monthCount: 3001, monthLimit: 'abc' })).toEqual({ allow: false, reason: 'fan_month_limit' });
  });

  it('accepts numeric string limits and counts', () => {
    expect(fanRealtimeVerdict({ hourCount: '30', monthCount: '3000' })).toEqual({ allow: true, reason: 'ok' });
    expect(fanRealtimeVerdict({ hourCount: '31', monthCount: 0 })).toEqual({ allow: false, reason: 'fan_hour_limit' });
    expect(fanRealtimeVerdict({ hourCount: 0, monthCount: '3001' })).toEqual({ allow: false, reason: 'fan_month_limit' });
    expect(fanRealtimeVerdict({ hourCount: 10, hourLimit: '10', monthCount: 0 })).toEqual({ allow: true, reason: 'ok' });
    expect(fanRealtimeVerdict({ hourCount: 11, hourLimit: '10', monthCount: 0 })).toEqual({ allow: false, reason: 'fan_hour_limit' });
  });

  it('treats non-numeric and empty counts as 0', () => {
    expect(fanRealtimeVerdict({ hourCount: NaN, monthCount: NaN })).toEqual({ allow: true, reason: 'ok' });
    expect(fanRealtimeVerdict({ hourCount: '', monthCount: '' })).toEqual({ allow: true, reason: 'ok' });
    expect(fanRealtimeVerdict({ hourCount: 'abc', monthCount: 'xyz' })).toEqual({ allow: true, reason: 'ok' });
    expect(fanRealtimeVerdict({ hourCount: 'あ', monthCount: '😀' })).toEqual({ allow: true, reason: 'ok' });
  });

  it('allows negative counts and denies fractional counts just over the limit', () => {
    expect(fanRealtimeVerdict({ hourCount: -1, monthCount: -100 })).toEqual({ allow: true, reason: 'ok' });
    expect(fanRealtimeVerdict({ hourCount: -Infinity, monthCount: -Infinity })).toEqual({ allow: true, reason: 'ok' });
    expect(fanRealtimeVerdict({ hourCount: 30.1, monthCount: 0 })).toEqual({ allow: false, reason: 'fan_hour_limit' });
    expect(fanRealtimeVerdict({ hourCount: 0, monthCount: 3000.5 })).toEqual({ allow: false, reason: 'fan_month_limit' });
    expect(fanRealtimeVerdict({ hourCount: 29.9, monthCount: 2999.9 })).toEqual({ allow: true, reason: 'ok' });
  });

  it('denies huge and infinite counts', () => {
    expect(fanRealtimeVerdict({ hourCount: 1e9, monthCount: 0 })).toEqual({ allow: false, reason: 'fan_hour_limit' });
    expect(fanRealtimeVerdict({ hourCount: 0, monthCount: 1e12 })).toEqual({ allow: false, reason: 'fan_month_limit' });
    expect(fanRealtimeVerdict({ hourCount: Infinity, monthCount: 0 })).toEqual({ allow: false, reason: 'fan_hour_limit' });
    expect(fanRealtimeVerdict({ hourCount: 0, monthCount: Infinity })).toEqual({ allow: false, reason: 'fan_month_limit' });
  });

  it('allows any finite count when the corresponding limit is Infinity', () => {
    expect(fanRealtimeVerdict({ hourCount: 1e9, hourLimit: Infinity, monthCount: 0 })).toEqual({ allow: true, reason: 'ok' });
    expect(fanRealtimeVerdict({ hourCount: 0, monthCount: 1e12, monthLimit: Infinity })).toEqual({ allow: true, reason: 'ok' });
  });

  it('throws TypeError for null or undefined argument', () => {
    expect(() => fanRealtimeVerdict(null)).toThrow(TypeError);
    expect(() => fanRealtimeVerdict(undefined)).toThrow(TypeError);
    expect(() => fanRealtimeVerdict()).toThrow(TypeError);
  });
});

describe('fanViewUrl', () => {
  it('builds a basic URL', () => {
    expect(fanViewUrl('https://example.com', VALID_TOKEN)).toBe(`https://example.com/live-view?v=${VALID_TOKEN}`);
    expect(fanViewUrl('http://localhost:3000', 'fan_test-token_0000000000')).toBe('http://localhost:3000/live-view?v=fan_test-token_0000000000');
  });

  it('strips one or more trailing slashes from the origin only', () => {
    expect(fanViewUrl('https://example.com/', VALID_TOKEN)).toBe(`https://example.com/live-view?v=${VALID_TOKEN}`);
    expect(fanViewUrl('https://example.com///', VALID_TOKEN)).toBe(`https://example.com/live-view?v=${VALID_TOKEN}`);
    expect(fanViewUrl('https://example.com/path/', 'abc')).toBe('https://example.com/path/live-view?v=abc');
    expect(fanViewUrl('https://example.com/path//', 'abc')).toBe('https://example.com/path/live-view?v=abc');
    expect(fanViewUrl('https://example.com/a/b', 'abc')).toBe('https://example.com/a/b/live-view?v=abc');
    expect(fanViewUrl('/', 'abc')).toBe('/live-view?v=abc');
    expect(fanViewUrl('///', 'abc')).toBe('/live-view?v=abc');
  });

  it('uses an empty origin for empty, null, undefined, 0 and false origins', () => {
    expect(fanViewUrl('', 'abc')).toBe('/live-view?v=abc');
    expect(fanViewUrl(null, 'abc')).toBe('/live-view?v=abc');
    expect(fanViewUrl(undefined, 'abc')).toBe('/live-view?v=abc');
    expect(fanViewUrl(0, 'abc')).toBe('/live-view?v=abc');
    expect(fanViewUrl(false, 'abc')).toBe('/live-view?v=abc');
  });

  it('stringifies non-string origins', () => {
    expect(fanViewUrl(12345, 'abc')).toBe('12345/live-view?v=abc');
    expect(fanViewUrl(true, 'abc')).toBe('true/live-view?v=abc');
  });

  it('does not trim spaces in the origin', () => {
    expect(fanViewUrl(' https://example.com ', 'abc')).toBe(' https://example.com /live-view?v=abc');
    expect(fanViewUrl('https://example.com/ ', 'abc')).toBe('https://example.com/ /live-view?v=abc');
  });

  it('keeps full-width and Japanese characters in the origin as-is', () => {
    expect(fanViewUrl('https://ｅｘａｍｐｌｅ.com', 'abc')).toBe('https://ｅｘａｍｐｌｅ.com/live-view?v=abc');
    expect(fanViewUrl('https://example.com/あ', 'abc')).toBe('https://example.com/あ/live-view?v=abc');
  });

  it('passes an empty token as an empty v parameter', () => {
    expect(fanViewUrl('https://example.com', '')).toBe('https://example.com/live-view?v=');
  });

  it('stringifies null and undefined tokens via encodeURIComponent', () => {
    expect(fanViewUrl('https://example.com', null)).toBe('https://example.com/live-view?v=null');
    expect(fanViewUrl('https://example.com', undefined)).toBe('https://example.com/live-view?v=undefined');
  });

  it('URL-encodes spaces and reserved characters in the token', () => {
    expect(fanViewUrl('https://example.com', 'a b')).toBe('https://example.com/live-view?v=a%20b');
    expect(fanViewUrl('https://example.com', 'a&b=c')).toBe('https://example.com/live-view?v=a%26b%3Dc');
    expect(fanViewUrl('https://example.com', 'a?b#c')).toBe('https://example.com/live-view?v=a%3Fb%23c');
    expect(fanViewUrl('https://example.com', 'a/b')).toBe('https://example.com/live-view?v=a%2Fb');
    expect(fanViewUrl('https://example.com', 'a+b')).toBe('https://example.com/live-view?v=a%2Bb');
    expect(fanViewUrl('https://example.com', '100%')).toBe('https://example.com/live-view?v=100%25');
  });

  it('URL-encodes Japanese, full-width and emoji tokens', () => {
    expect(fanViewUrl('https://example.com', 'あいう')).toBe('https://example.com/live-view?v=%E3%81%82%E3%81%84%E3%81%86');
    expect(fanViewUrl('https://example.com', 'Ａ')).toBe('https://example.com/live-view?v=%EF%BC%A1');
    expect(fanViewUrl('https://example.com', '😀')).toBe('https://example.com/live-view?v=%F0%9F%98%80');
  });

  it('leaves valid fan tokens unchanged', () => {
    expect(fanViewUrl('https://example.com', 'fan_ABCDEFGHIJabcdefghij_-')).toBe('https://example.com/live-view?v=fan_ABCDEFGHIJabcdefghij_-');
  });

  it('handles huge origins and tokens without truncation', () => {
    const hugeOrigin = 'https://example.com/' + 'p'.repeat(1000);
    const hugeToken = 't'.repeat(10000);
    expect(fanViewUrl(hugeOrigin, 'abc')).toBe(hugeOrigin + '/live-view?v=abc');
    expect(fanViewUrl('https://example.com', hugeToken)).toBe('https://example.com/live-view?v=' + hugeToken);
  });
});
