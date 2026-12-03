import { describe, it, expect, afterEach } from 'vitest';
import { prefersReducedMotion } from './prefersReducedMotion.js';

const QUERY = '(prefers-reduced-motion: reduce)';
const originalMatchMedia = globalThis.matchMedia;

function stubMatchMedia(impl) {
  globalThis.matchMedia = impl;
}

function stubReturning(value) {
  const calls = [];
  globalThis.matchMedia = function (...args) {
    calls.push({ args, thisValue: this });
    return value;
  };
  return calls;
}

afterEach(() => {
  if (originalMatchMedia === undefined) {
    delete globalThis.matchMedia;
  } else {
    globalThis.matchMedia = originalMatchMedia;
  }
});

describe('prefersReducedMotion: normal cases', () => {
  it('returns true when matches is true', () => {
    stubReturning({ matches: true });
    expect(prefersReducedMotion()).toBe(true);
  });

  it('returns false when matches is false', () => {
    stubReturning({ matches: false });
    expect(prefersReducedMotion()).toBe(false);
  });

  it('calls matchMedia with the exact query string', () => {
    const calls = stubReturning({ matches: true });
    prefersReducedMotion();
    expect(calls).toHaveLength(1);
    expect(calls[0].args).toEqual([QUERY]);
  });

  it('calls matchMedia with globalThis as this', () => {
    const calls = stubReturning({ matches: false });
    prefersReducedMotion();
    expect(calls[0].thisValue).toBe(globalThis);
  });

  it('returns a strict boolean, not the raw matches value', () => {
    stubReturning({ matches: true });
    const result = prefersReducedMotion();
    expect(result).toBe(true);
    expect(typeof result).toBe('boolean');
  });

  it('is consistent across repeated calls with the same stub', () => {
    stubReturning({ matches: true });
    expect(prefersReducedMotion()).toBe(true);
    expect(prefersReducedMotion()).toBe(true);
    expect(prefersReducedMotion()).toBe(true);
  });

  it('reflects a changed stub result on the next call', () => {
    stubReturning({ matches: true });
    expect(prefersReducedMotion()).toBe(true);
    stubReturning({ matches: false });
    expect(prefersReducedMotion()).toBe(false);
  });

  it('ignores arguments passed to prefersReducedMotion', () => {
    const calls = stubReturning({ matches: true });
    expect(prefersReducedMotion('reduce')).toBe(true);
    expect(prefersReducedMotion(null)).toBe(true);
    expect(prefersReducedMotion(undefined, 123, {})).toBe(true);
    expect(calls.every((c) => c.args[0] === QUERY)).toBe(true);
  });
});

describe('prefersReducedMotion: matchMedia missing or not a function', () => {
  it('returns false when matchMedia is undefined (deleted)', () => {
    delete globalThis.matchMedia;
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia is explicitly undefined', () => {
    stubMatchMedia(undefined);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia is null', () => {
    stubMatchMedia(null);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia is an empty string', () => {
    stubMatchMedia('');
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia is a non-empty string', () => {
    stubMatchMedia(QUERY);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia is a full-width string', () => {
    stubMatchMedia('ｍａｔｃｈＭｅｄｉａ');
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia is an emoji string', () => {
    stubMatchMedia('🎬✨');
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia is 0', () => {
    stubMatchMedia(0);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia is 1', () => {
    stubMatchMedia(1);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia is a huge number', () => {
    stubMatchMedia(Number.MAX_SAFE_INTEGER);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia is NaN', () => {
    stubMatchMedia(Number.NaN);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia is true', () => {
    stubMatchMedia(true);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia is false', () => {
    stubMatchMedia(false);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia is a plain object with matches', () => {
    stubMatchMedia({ matches: true });
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia is an array', () => {
    stubMatchMedia([{ matches: true }]);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia is a symbol', () => {
    stubMatchMedia(Symbol('matchMedia'));
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia is a bigint', () => {
    stubMatchMedia(10n);
    expect(prefersReducedMotion()).toBe(false);
  });
});

describe('prefersReducedMotion: matchMedia return value handling', () => {
  it('returns false when matchMedia returns null', () => {
    stubReturning(null);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia returns undefined', () => {
    stubReturning(undefined);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia returns an empty object', () => {
    stubReturning({});
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matches is undefined', () => {
    stubReturning({ matches: undefined });
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matches is null', () => {
    stubReturning({ matches: null });
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matches is an empty string', () => {
    stubReturning({ matches: '' });
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matches is 0', () => {
    stubReturning({ matches: 0 });
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matches is -0', () => {
    stubReturning({ matches: -0 });
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matches is NaN', () => {
    stubReturning({ matches: Number.NaN });
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matches is 0n', () => {
    stubReturning({ matches: 0n });
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia returns true (primitive has no matches)', () => {
    stubReturning(true);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia returns false', () => {
    stubReturning(false);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia returns a string', () => {
    stubReturning('true');
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia returns an empty string', () => {
    stubReturning('');
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia returns a number', () => {
    stubReturning(1);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia returns 0', () => {
    stubReturning(0);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns true when matches is 1', () => {
    stubReturning({ matches: 1 });
    expect(prefersReducedMotion()).toBe(true);
  });

  it('returns true when matches is -1', () => {
    stubReturning({ matches: -1 });
    expect(prefersReducedMotion()).toBe(true);
  });

  it('returns true when matches is a huge number', () => {
    stubReturning({ matches: Number.MAX_SAFE_INTEGER });
    expect(prefersReducedMotion()).toBe(true);
  });

  it('returns true when matches is Infinity', () => {
    stubReturning({ matches: Infinity });
    expect(prefersReducedMotion()).toBe(true);
  });

  it('returns true when matches is a non-empty string "false"', () => {
    stubReturning({ matches: 'false' });
    expect(prefersReducedMotion()).toBe(true);
  });

  it('returns true when matches is the string "true"', () => {
    stubReturning({ matches: 'true' });
    expect(prefersReducedMotion()).toBe(true);
  });

  it('returns true when matches is a single space', () => {
    stubReturning({ matches: ' ' });
    expect(prefersReducedMotion()).toBe(true);
  });

  it('returns true when matches is a full-width space', () => {
    stubReturning({ matches: '　' });
    expect(prefersReducedMotion()).toBe(true);
  });

  it('returns true when matches is a full-width string', () => {
    stubReturning({ matches: 'ｔｒｕｅ' });
    expect(prefersReducedMotion()).toBe(true);
  });

  it('returns true when matches is an emoji string', () => {
    stubReturning({ matches: '🎬' });
    expect(prefersReducedMotion()).toBe(true);
  });

  it('returns true when matches is a huge string', () => {
    stubReturning({ matches: 'x'.repeat(10000) });
    expect(prefersReducedMotion()).toBe(true);
  });

  it('returns true when matches is an empty object', () => {
    stubReturning({ matches: {} });
    expect(prefersReducedMotion()).toBe(true);
  });

  it('returns true when matches is an empty array', () => {
    stubReturning({ matches: [] });
    expect(prefersReducedMotion()).toBe(true);
  });

  it('returns true when matches is a non-empty array', () => {
    stubReturning({ matches: [false] });
    expect(prefersReducedMotion()).toBe(true);
  });

  it('returns true when matches is a symbol', () => {
    stubReturning({ matches: Symbol('reduce') });
    expect(prefersReducedMotion()).toBe(true);
  });

  it('returns true when matches is a non-zero bigint', () => {
    stubReturning({ matches: 1n });
    expect(prefersReducedMotion()).toBe(true);
  });

  it('ignores extra properties on the returned object', () => {
    stubReturning({ matches: true, media: 'no-preference', onchange: null, extra: '🎬' });
    expect(prefersReducedMotion()).toBe(true);
    stubReturning({ matches: false, media: QUERY });
    expect(prefersReducedMotion()).toBe(false);
  });
});

describe('prefersReducedMotion: exceptions fall back to false', () => {
  it('returns false when matchMedia throws an Error', () => {
    stubMatchMedia(() => {
      throw new Error('synthetic failure');
    });
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia throws a non-Error string', () => {
    stubMatchMedia(() => {
      throw 'synthetic string failure';
    });
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia throws null', () => {
    stubMatchMedia(() => {
      throw null;
    });
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when matchMedia throws undefined', () => {
    stubMatchMedia(() => {
      throw undefined;
    });
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when the matches getter throws', () => {
    const evil = {};
    Object.defineProperty(evil, 'matches', {
      get() {
        throw new Error('synthetic getter failure');
      },
    });
    stubReturning(evil);
    expect(prefersReducedMotion()).toBe(false);
  });

  it('returns false when accessing globalThis.matchMedia itself throws', () => {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'matchMedia');
    Object.defineProperty(globalThis, 'matchMedia', {
      configurable: true,
      get() {
        throw new Error('synthetic accessor failure');
      },
    });
    try {
      expect(prefersReducedMotion()).toBe(false);
    } finally {
      if (descriptor) {
        Object.defineProperty(globalThis, 'matchMedia', descriptor);
      } else {
        delete globalThis.matchMedia;
      }
    }
  });

  it('does not throw even when matchMedia throws on every call', () => {
    stubMatchMedia(() => {
      throw new RangeError('synthetic repeated failure');
    });
    expect(() => prefersReducedMotion()).not.toThrow();
    expect(prefersReducedMotion()).toBe(false);
    expect(prefersReducedMotion()).toBe(false);
  });
});

describe('prefersReducedMotion: stub restoration', () => {
  it('sees the stub installed in this test', () => {
    stubReturning({ matches: true });
    expect(typeof globalThis.matchMedia).toBe('function');
    expect(prefersReducedMotion()).toBe(true);
  });

  it('does not leak the previous test stub when matchMedia is deleted here', () => {
    delete globalThis.matchMedia;
    expect(prefersReducedMotion()).toBe(false);
  });
});
