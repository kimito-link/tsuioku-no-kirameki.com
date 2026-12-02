import { describe, it, expect, afterEach } from 'vitest';
import { setYtLvMetaResolver, ytLvMetaForLv } from './ytLvKeyBridge.js';

afterEach(() => {
  setYtLvMetaResolver(null);
});

describe('ytLvMetaForLv - no resolver registered', () => {
  it('returns null for a normal lv string', () => {
    expect(ytLvMetaForLv('lv123456789')).toBeNull();
  });

  it('returns null for an empty string', () => {
    expect(ytLvMetaForLv('')).toBeNull();
  });

  it('returns null for null', () => {
    expect(ytLvMetaForLv(null)).toBeNull();
  });

  it('returns null for undefined', () => {
    expect(ytLvMetaForLv(undefined)).toBeNull();
  });

  it('returns null when called with no argument', () => {
    expect(ytLvMetaForLv()).toBeNull();
  });

  it('returns null for a number', () => {
    expect(ytLvMetaForLv(123456789)).toBeNull();
  });

  it('returns null for zero', () => {
    expect(ytLvMetaForLv(0)).toBeNull();
  });

  it('returns null for a huge string', () => {
    expect(ytLvMetaForLv('lv' + '9'.repeat(10000))).toBeNull();
  });

  it('returns null for full-width characters', () => {
    expect(ytLvMetaForLv('ｌｖ１２３４５')).toBeNull();
  });

  it('returns null for emoji', () => {
    expect(ytLvMetaForLv('lv🎉🔴✨')).toBeNull();
  });
});

describe('setYtLvMetaResolver - non-function values clear the resolver', () => {
  it.each([
    ['null', null],
    ['undefined', undefined],
    ['empty string', ''],
    ['string', 'resolver'],
    ['zero', 0],
    ['number', 42],
    ['boolean true', true],
    ['boolean false', false],
    ['plain object', { platform: 'youtube', channelId: 'UCxxxx' }],
    ['array', ['youtube']],
    ['NaN', NaN],
  ])('setting %s does not register a resolver', (_label, value) => {
    setYtLvMetaResolver(value);
    expect(ytLvMetaForLv('lv123')).toBeNull();
  });

  it('calling with no argument clears the resolver', () => {
    setYtLvMetaResolver(() => ({ platform: 'youtube', channelId: 'UCabc' }));
    expect(ytLvMetaForLv('lv123')).toEqual({ platform: 'youtube', channelId: 'UCabc' });
    setYtLvMetaResolver();
    expect(ytLvMetaForLv('lv123')).toBeNull();
  });

  it('setting null after a valid resolver clears it', () => {
    setYtLvMetaResolver(() => ({ platform: 'youtube', channelId: 'UCabc' }));
    setYtLvMetaResolver(null);
    expect(ytLvMetaForLv('lv123')).toBeNull();
  });

  it('setting a non-function after a valid resolver clears it', () => {
    setYtLvMetaResolver(() => ({ platform: 'youtube', channelId: 'UCabc' }));
    setYtLvMetaResolver('not-a-function');
    expect(ytLvMetaForLv('lv123')).toBeNull();
  });

  it('a later valid resolver replaces an earlier one', () => {
    setYtLvMetaResolver(() => ({ platform: 'youtube', channelId: 'UCfirst' }));
    setYtLvMetaResolver(() => ({ platform: 'twitch', channelId: 'second' }));
    expect(ytLvMetaForLv('lv123')).toEqual({ platform: 'twitch', channelId: 'second' });
  });
});

describe('ytLvMetaForLv - resolver return value handling', () => {
  it('returns platform and channelId for a complete meta', () => {
    setYtLvMetaResolver(() => ({ platform: 'youtube', channelId: 'UCsynthetic123' }));
    expect(ytLvMetaForLv('lv999')).toEqual({
      platform: 'youtube',
      channelId: 'UCsynthetic123',
    });
  });

  it('defaults channelId to empty string when channelId is missing', () => {
    setYtLvMetaResolver(() => ({ platform: 'youtube' }));
    expect(ytLvMetaForLv('lv999')).toEqual({ platform: 'youtube', channelId: '' });
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ['false', false],
    ['zero', 0],
    ['empty string', ''],
    ['NaN', NaN],
  ])('returns null when resolver returns %s', (_label, ret) => {
    setYtLvMetaResolver(() => ret);
    expect(ytLvMetaForLv('lv123')).toBeNull();
  });

  it('returns null when resolver returns an empty object', () => {
    setYtLvMetaResolver(() => ({}));
    expect(ytLvMetaForLv('lv123')).toBeNull();
  });

  it.each([
    ['empty string', ''],
    ['null', null],
    ['undefined', undefined],
    ['zero', 0],
    ['false', false],
    ['NaN', NaN],
  ])('returns null when platform is %s', (_label, platform) => {
    setYtLvMetaResolver(() => ({ platform, channelId: 'UCabc' }));
    expect(ytLvMetaForLv('lv123')).toBeNull();
  });

  it('returns null when platform property is missing', () => {
    setYtLvMetaResolver(() => ({ channelId: 'UCabc' }));
    expect(ytLvMetaForLv('lv123')).toBeNull();
  });

  it('stringifies a numeric platform', () => {
    setYtLvMetaResolver(() => ({ platform: 123, channelId: 'UCabc' }));
    expect(ytLvMetaForLv('lv123')).toEqual({ platform: '123', channelId: 'UCabc' });
  });

  it('stringifies a boolean true platform', () => {
    setYtLvMetaResolver(() => ({ platform: true, channelId: 'UCabc' }));
    expect(ytLvMetaForLv('lv123')).toEqual({ platform: 'true', channelId: 'UCabc' });
  });

  it.each([
    ['null', null, ''],
    ['undefined', undefined, ''],
    ['empty string', '', ''],
    ['zero', 0, ''],
    ['false', false, ''],
    ['NaN', NaN, ''],
    ['number 12345', 12345, '12345'],
    ['boolean true', true, 'true'],
  ])('normalizes channelId %s to %j', (_label, channelId, expected) => {
    setYtLvMetaResolver(() => ({ platform: 'youtube', channelId }));
    expect(ytLvMetaForLv('lv123')).toEqual({ platform: 'youtube', channelId: expected });
  });

  it('stringifies an object channelId', () => {
    setYtLvMetaResolver(() => ({ platform: 'youtube', channelId: {} }));
    expect(ytLvMetaForLv('lv123')).toEqual({
      platform: 'youtube',
      channelId: '[object Object]',
    });
  });

  it('stringifies an array channelId', () => {
    setYtLvMetaResolver(() => ({ platform: 'youtube', channelId: ['UC', 'abc'] }));
    expect(ytLvMetaForLv('lv123')).toEqual({ platform: 'youtube', channelId: 'UC,abc' });
  });

  it('drops extra properties from the returned meta', () => {
    setYtLvMetaResolver(() => ({
      platform: 'youtube',
      channelId: 'UCabc',
      title: '作り物のタイトル',
      extra: 123,
    }));
    expect(ytLvMetaForLv('lv123')).toEqual({ platform: 'youtube', channelId: 'UCabc' });
  });

  it('preserves full-width platform and channelId', () => {
    setYtLvMetaResolver(() => ({ platform: 'ようつべ', channelId: 'ＵＣ全角１２３' }));
    expect(ytLvMetaForLv('lv123')).toEqual({
      platform: 'ようつべ',
      channelId: 'ＵＣ全角１２３',
    });
  });

  it('preserves emoji in platform and channelId', () => {
    setYtLvMetaResolver(() => ({ platform: 'youtube🎉', channelId: 'UC🔴✨' }));
    expect(ytLvMetaForLv('lv123')).toEqual({ platform: 'youtube🎉', channelId: 'UC🔴✨' });
  });

  it('preserves a whitespace-only platform because it is truthy', () => {
    setYtLvMetaResolver(() => ({ platform: ' ', channelId: 'UCabc' }));
    expect(ytLvMetaForLv('lv123')).toEqual({ platform: ' ', channelId: 'UCabc' });
  });

  it('preserves a huge platform and channelId', () => {
    const hugePlatform = 'p'.repeat(10000);
    const hugeChannelId = 'c'.repeat(10000);
    setYtLvMetaResolver(() => ({ platform: hugePlatform, channelId: hugeChannelId }));
    expect(ytLvMetaForLv('lv123')).toEqual({
      platform: hugePlatform,
      channelId: hugeChannelId,
    });
  });

  it('handles a resolver returning a non-object truthy primitive without platform', () => {
    setYtLvMetaResolver(() => 'youtube');
    expect(ytLvMetaForLv('lv123')).toBeNull();
  });

  it('handles a resolver returning a number without platform', () => {
    setYtLvMetaResolver(() => 42);
    expect(ytLvMetaForLv('lv123')).toBeNull();
  });
});

describe('ytLvMetaForLv - argument passed to the resolver', () => {
  it('passes a normal lv string through unchanged', () => {
    let received;
    setYtLvMetaResolver((lv) => {
      received = lv;
      return { platform: 'youtube', channelId: 'UCabc' };
    });
    ytLvMetaForLv('lv123456789');
    expect(received).toBe('lv123456789');
  });

  it.each([
    ['null', null, ''],
    ['undefined', undefined, ''],
    ['empty string', '', ''],
    ['zero', 0, ''],
    ['false', false, ''],
    ['NaN', NaN, ''],
  ])('converts lv %s to %j before calling the resolver', (_label, lv, expected) => {
    let received;
    setYtLvMetaResolver((arg) => {
      received = arg;
      return { platform: 'youtube', channelId: 'UCabc' };
    });
    ytLvMetaForLv(lv);
    expect(received).toBe(expected);
  });

  it('converts a numeric lv to its string form', () => {
    let received;
    setYtLvMetaResolver((arg) => {
      received = arg;
      return { platform: 'youtube', channelId: 'UCabc' };
    });
    ytLvMetaForLv(12345);
    expect(received).toBe('12345');
  });

  it('converts a boolean true lv to "true"', () => {
    let received;
    setYtLvMetaResolver((arg) => {
      received = arg;
      return { platform: 'youtube', channelId: 'UCabc' };
    });
    ytLvMetaForLv(true);
    expect(received).toBe('true');
  });

  it('converts an object lv via String()', () => {
    let received;
    setYtLvMetaResolver((arg) => {
      received = arg;
      return { platform: 'youtube', channelId: 'UCabc' };
    });
    ytLvMetaForLv({});
    expect(received).toBe('[object Object]');
  });

  it('converts an array lv via String()', () => {
    let received;
    setYtLvMetaResolver((arg) => {
      received = arg;
      return { platform: 'youtube', channelId: 'UCabc' };
    });
    ytLvMetaForLv(['lv', '123']);
    expect(received).toBe('lv,123');
  });

  it('passes a whitespace-only lv through unchanged', () => {
    let received;
    setYtLvMetaResolver((arg) => {
      received = arg;
      return { platform: 'youtube', channelId: 'UCabc' };
    });
    ytLvMetaForLv('   ');
    expect(received).toBe('   ');
  });

  it('passes full-width lv through unchanged', () => {
    let received;
    setYtLvMetaResolver((arg) => {
      received = arg;
      return { platform: 'youtube', channelId: 'UCabc' };
    });
    ytLvMetaForLv('ｌｖテスト１２３');
    expect(received).toBe('ｌｖテスト１２３');
  });

  it('passes emoji lv through unchanged', () => {
    let received;
    setYtLvMetaResolver((arg) => {
      received = arg;
      return { platform: 'youtube', channelId: 'UCabc' };
    });
    ytLvMetaForLv('lv🎉🔴');
    expect(received).toBe('lv🎉🔴');
  });

  it('passes a huge lv through unchanged', () => {
    const huge = 'lv' + 'x'.repeat(100000);
    let received;
    setYtLvMetaResolver((arg) => {
      received = arg;
      return { platform: 'youtube', channelId: 'UCabc' };
    });
    ytLvMetaForLv(huge);
    expect(received).toBe(huge);
    expect(received.length).toBe(100002);
  });

  it('can resolve different results per lv', () => {
    setYtLvMetaResolver((lv) =>
      lv === 'lv111'
        ? { platform: 'youtube', channelId: 'UCone' }
        : lv === 'lv222'
          ? { platform: 'youtube', channelId: 'UCtwo' }
          : null,
    );
    expect(ytLvMetaForLv('lv111')).toEqual({ platform: 'youtube', channelId: 'UCone' });
    expect(ytLvMetaForLv('lv222')).toEqual({ platform: 'youtube', channelId: 'UCtwo' });
    expect(ytLvMetaForLv('lv333')).toBeNull();
    expect(ytLvMetaForLv('')).toBeNull();
  });
});

describe('ytLvMetaForLv - resolver throwing', () => {
  it('returns null when the resolver throws an Error', () => {
    setYtLvMetaResolver(() => {
      throw new Error('synthetic failure');
    });
    expect(ytLvMetaForLv('lv123')).toBeNull();
  });

  it('returns null when the resolver throws a non-Error value', () => {
    setYtLvMetaResolver(() => {
      throw 'synthetic string failure';
    });
    expect(ytLvMetaForLv('lv123')).toBeNull();
  });

  it('returns null when the resolver throws null', () => {
    setYtLvMetaResolver(() => {
      throw null;
    });
    expect(ytLvMetaForLv('lv123')).toBeNull();
  });

  it('does not throw for any lv when the resolver throws', () => {
    setYtLvMetaResolver(() => {
      throw new Error('always fails');
    });
    expect(() => ytLvMetaForLv('lv123')).not.toThrow();
    expect(() => ytLvMetaForLv(null)).not.toThrow();
    expect(() => ytLvMetaForLv(undefined)).not.toThrow();
    expect(() => ytLvMetaForLv('🎉'.repeat(1000))).not.toThrow();
  });
});
