import { describe, it, expect } from 'vitest';
import { rememberLiveIcon, mergeLiveIconStore } from './liveIconStore.js';

describe('rememberLiveIcon', () => {
  it('trims and lowercases the name as the key and trims the url', () => {
    const store = {};
    expect(rememberLiveIcon(store, '  Test User A  ', '  https://example.invalid/a.png  ')).toBe(true);
    expect(store).toEqual({ 'test user a': 'https://example.invalid/a.png' });
    expect(Object.keys(store)).toEqual(['test user a']);
  });

  it('adds a new entry and returns true', () => {
    const store = {};
    expect(rememberLiveIcon(store, 'user-b', 'https://example.invalid/b.png')).toBe(true);
    expect(store).toEqual({ 'user-b': 'https://example.invalid/b.png' });
  });

  it('returns false for the same url and does not change order', () => {
    const store = {
      'user-a': 'https://example.invalid/a.png',
      'user-b': 'https://example.invalid/b.png',
      'user-c': 'https://example.invalid/c.png',
    };
    const beforeKeys = Object.keys(store);
    expect(rememberLiveIcon(store, 'USER-A', 'https://example.invalid/a.png')).toBe(false);
    expect(Object.keys(store)).toEqual(beforeKeys);
    expect(store).toEqual({
      'user-a': 'https://example.invalid/a.png',
      'user-b': 'https://example.invalid/b.png',
      'user-c': 'https://example.invalid/c.png',
    });
  });

  it('returns false for the same url with surrounding whitespace and does not change order', () => {
    const store = {
      'user-a': 'https://example.invalid/a.png',
      'user-b': 'https://example.invalid/b.png',
    };
    expect(rememberLiveIcon(store, ' user-a ', '  https://example.invalid/a.png  ')).toBe(false);
    expect(Object.keys(store)).toEqual(['user-a', 'user-b']);
  });

  it('returns true for a different url and moves the key to the end', () => {
    const store = {
      'user-a': 'https://example.invalid/a.png',
      'user-b': 'https://example.invalid/b.png',
      'user-c': 'https://example.invalid/c.png',
    };
    expect(rememberLiveIcon(store, 'User-A', 'https://example.invalid/a2.png')).toBe(true);
    expect(store['user-a']).toBe('https://example.invalid/a2.png');
    expect(Object.keys(store)).toEqual(['user-b', 'user-c', 'user-a']);
  });

  it('moves a middle key to the end when its url changes', () => {
    const store = {
      'user-a': 'https://example.invalid/a.png',
      'user-b': 'https://example.invalid/b.png',
      'user-c': 'https://example.invalid/c.png',
    };
    expect(rememberLiveIcon(store, 'user-b', 'https://example.invalid/b2.png')).toBe(true);
    expect(Object.keys(store)).toEqual(['user-a', 'user-c', 'user-b']);
  });

  it('keeps an already-last key last when its url changes', () => {
    const store = {
      'user-a': 'https://example.invalid/a.png',
      'user-b': 'https://example.invalid/b.png',
    };
    expect(rememberLiveIcon(store, 'user-b', 'https://example.invalid/b2.png')).toBe(true);
    expect(Object.keys(store)).toEqual(['user-a', 'user-b']);
    expect(store['user-b']).toBe('https://example.invalid/b2.png');
  });

  it('rejects http:// urls and does not change the store', () => {
    const store = { 'user-a': 'https://example.invalid/a.png' };
    expect(rememberLiveIcon(store, 'user-b', 'http://example.invalid/b.png')).toBe(false);
    expect(store).toEqual({ 'user-a': 'https://example.invalid/a.png' });
  });

  it('rejects data: urls and does not change the store', () => {
    const store = {};
    expect(rememberLiveIcon(store, 'user-a', 'data:image/png;base64,AAAA')).toBe(false);
    expect(store).toEqual({});
  });

  it('rejects empty, whitespace-only, null, and undefined urls', () => {
    const store = {};
    expect(rememberLiveIcon(store, 'user-a', '')).toBe(false);
    expect(rememberLiveIcon(store, 'user-a', '   ')).toBe(false);
    expect(rememberLiveIcon(store, 'user-a', null)).toBe(false);
    expect(rememberLiveIcon(store, 'user-a', undefined)).toBe(false);
    expect(store).toEqual({});
  });

  it('rejects urls that do not start with https:// after trimming', () => {
    const store = {};
    expect(rememberLiveIcon(store, 'user-a', 'https:example.invalid/a.png')).toBe(false);
    expect(rememberLiveIcon(store, 'user-a', 'HTTPS://example.invalid/a.png')).toBe(false);
    expect(rememberLiveIcon(store, 'user-a', '//example.invalid/a.png')).toBe(false);
    expect(rememberLiveIcon(store, 'user-a', 'ftp://example.invalid/a.png')).toBe(false);
    expect(store).toEqual({});
  });

  it('accepts a bare https:// prefix url as-is', () => {
    const store = {};
    expect(rememberLiveIcon(store, 'user-a', 'https://')).toBe(true);
    expect(store).toEqual({ 'user-a': 'https://' });
  });

  it('rejects empty, whitespace-only, null, and undefined names', () => {
    const store = {};
    expect(rememberLiveIcon(store, '', 'https://example.invalid/a.png')).toBe(false);
    expect(rememberLiveIcon(store, '   ', 'https://example.invalid/a.png')).toBe(false);
    expect(rememberLiveIcon(store, ' \t\n ', 'https://example.invalid/a.png')).toBe(false);
    expect(rememberLiveIcon(store, null, 'https://example.invalid/a.png')).toBe(false);
    expect(rememberLiveIcon(store, undefined, 'https://example.invalid/a.png')).toBe(false);
    expect(store).toEqual({});
  });

  it('returns false when store is null, undefined, or a string and does not throw', () => {
    expect(rememberLiveIcon(null, 'user-a', 'https://example.invalid/a.png')).toBe(false);
    expect(rememberLiveIcon(undefined, 'user-a', 'https://example.invalid/a.png')).toBe(false);
    expect(rememberLiveIcon('not-a-store', 'user-a', 'https://example.invalid/a.png')).toBe(false);
    expect(rememberLiveIcon(0, 'user-a', 'https://example.invalid/a.png')).toBe(false);
  });

  it('coerces non-string name and url via String conversion rules in the implementation', () => {
    const store = {};
    // name 0 -> String(0 || '') is '' so it is rejected
    expect(rememberLiveIcon(store, 0, 'https://example.invalid/a.png')).toBe(false);
    expect(store).toEqual({});
    // numeric name is stringified and lowercased
    expect(rememberLiveIcon(store, 123, 'https://example.invalid/a.png')).toBe(true);
    expect(store).toEqual({ '123': 'https://example.invalid/a.png' });
  });

  it('uses full-width characters lowercased as the key', () => {
    const store = {};
    expect(rememberLiveIcon(store, 'ＡＢＣ', 'https://example.invalid/a.png')).toBe(true);
    expect(Object.keys(store)).toEqual(['ａｂｃ']);
    expect(store['ａｂｃ']).toBe('https://example.invalid/a.png');
    // the same full-width name in lower form with the same url is a duplicate
    expect(rememberLiveIcon(store, 'ａｂｃ', 'https://example.invalid/a.png')).toBe(false);
    expect(Object.keys(store)).toEqual(['ａｂｃ']);
  });

  it('keeps full-width Japanese names as keys', () => {
    const store = {};
    expect(rememberLiveIcon(store, '　テスト　タロウ　', 'https://example.invalid/a.png')).toBe(true);
    expect(Object.keys(store)).toEqual(['テスト　タロウ']);
  });

  it('uses emoji names lowercased as the key', () => {
    const store = {};
    expect(rememberLiveIcon(store, '😀ABC🎉', 'https://example.invalid/a.png')).toBe(true);
    expect(Object.keys(store)).toEqual(['😀abc🎉']);
    expect(rememberLiveIcon(store, '😀abc🎉', 'https://example.invalid/a.png')).toBe(false);
    expect(rememberLiveIcon(store, '😀ABC🎉', 'https://example.invalid/b.png')).toBe(true);
    expect(store['😀abc🎉']).toBe('https://example.invalid/b.png');
  });

  it('handles a very long name and a very long url', () => {
    const store = {};
    const longName = 'x'.repeat(10000);
    const longUrl = 'https://example.invalid/' + 'a'.repeat(10000) + '.png';
    expect(rememberLiveIcon(store, longName, longUrl)).toBe(true);
    expect(store[longName]).toBe(longUrl);
    expect(rememberLiveIcon(store, longName.toUpperCase(), longUrl)).toBe(false);
  });

  it('does not treat a name with interior spaces as empty and preserves interior spaces', () => {
    const store = {};
    expect(rememberLiveIcon(store, 'a b  c', 'https://example.invalid/a.png')).toBe(true);
    expect(Object.keys(store)).toEqual(['a b  c']);
  });
});

describe('mergeLiveIconStore', () => {
  it('puts valid saved entries first and all of mine after', () => {
    const saved = {
      'user-a': 'https://example.invalid/a.png',
      'user-b': 'https://example.invalid/b.png',
    };
    const mine = { 'user-c': 'https://example.invalid/c.png' };
    const out = mergeLiveIconStore(saved, mine, 100);
    expect(out).toEqual({
      'user-a': 'https://example.invalid/a.png',
      'user-b': 'https://example.invalid/b.png',
      'user-c': 'https://example.invalid/c.png',
    });
    expect(Object.keys(out)).toEqual(['user-a', 'user-b', 'user-c']);
  });

  it('skips saved keys that mine already has and uses mine value and position', () => {
    const saved = {
      'user-a': 'https://example.invalid/old.png',
      'user-b': 'https://example.invalid/b.png',
    };
    const mine = { 'user-a': 'https://example.invalid/new.png' };
    const out = mergeLiveIconStore(saved, mine, 100);
    expect(out).toEqual({
      'user-b': 'https://example.invalid/b.png',
      'user-a': 'https://example.invalid/new.png',
    });
    expect(Object.keys(out)).toEqual(['user-b', 'user-a']);
  });

  it('only takes saved values that are strings starting with https://', () => {
    const saved = {
      a: 'https://example.invalid/a.png',
      b: 'http://example.invalid/b.png',
      c: 123,
      d: 'https://example.invalid/d.png',
      e: null,
      f: '',
      g: 'data:image/png;base64,AAAA',
      h: undefined,
      i: { url: 'https://example.invalid/i.png' },
      j: ['https://example.invalid/j.png'],
      k: true,
    };
    const out = mergeLiveIconStore(saved, {}, 100);
    expect(out).toEqual({
      a: 'https://example.invalid/a.png',
      d: 'https://example.invalid/d.png',
    });
    expect(Object.keys(out)).toEqual(['a', 'd']);
  });

  it('does not validate mine values at all', () => {
    const mine = {
      a: 'http://example.invalid/a.png',
      b: 123,
      c: null,
      d: '',
      e: 'not-a-url',
    };
    const out = mergeLiveIconStore({}, mine, 100);
    expect(out).toEqual({
      a: 'http://example.invalid/a.png',
      b: 123,
      c: null,
      d: '',
      e: 'not-a-url',
    });
    expect(Object.keys(out)).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('treats null, undefined, and string mine as {}', () => {
    const saved = { a: 'https://example.invalid/a.png' };
    expect(mergeLiveIconStore(saved, null, 100)).toEqual({ a: 'https://example.invalid/a.png' });
    expect(mergeLiveIconStore(saved, undefined, 100)).toEqual({ a: 'https://example.invalid/a.png' });
    expect(mergeLiveIconStore(saved, 'mine-as-string', 100)).toEqual({ a: 'https://example.invalid/a.png' });
    expect(mergeLiveIconStore(null, null, 100)).toEqual({});
    expect(mergeLiveIconStore(null, 'x', 100)).toEqual({});
  });

  it('matches the documented example with cap 3', () => {
    const saved = {
      a: 'https://example.invalid/a-saved.png',
      b: 'http://example.invalid/b.png',
      c: 42,
      d: 'https://example.invalid/d.png',
    };
    const mine = {
      a: 'https://example.invalid/a.png',
      e: 'https://example.invalid/e.png',
    };
    const out = mergeLiveIconStore(saved, mine, 3);
    expect(Object.keys(out)).toEqual(['d', 'a', 'e']);
    expect(out).toEqual({
      d: 'https://example.invalid/d.png',
      a: 'https://example.invalid/a.png',
      e: 'https://example.invalid/e.png',
    });
  });

  it('matches the documented example with cap 2', () => {
    const saved = {
      a: 'https://example.invalid/a-saved.png',
      b: 'http://example.invalid/b.png',
      c: 42,
      d: 'https://example.invalid/d.png',
    };
    const mine = {
      a: 'https://example.invalid/a.png',
      e: 'https://example.invalid/e.png',
    };
    const out = mergeLiveIconStore(saved, mine, 2);
    expect(Object.keys(out)).toEqual(['a', 'e']);
    expect(out).toEqual({
      a: 'https://example.invalid/a.png',
      e: 'https://example.invalid/e.png',
    });
  });

  it('drops from the oldest (front) when over the cap', () => {
    const saved = {
      a: 'https://example.invalid/a.png',
      b: 'https://example.invalid/b.png',
      c: 'https://example.invalid/c.png',
    };
    const mine = { d: 'https://example.invalid/d.png', e: 'https://example.invalid/e.png' };
    const out = mergeLiveIconStore(saved, mine, 3);
    expect(Object.keys(out)).toEqual(['c', 'd', 'e']);
  });

  it('keeps everything when the total equals the cap exactly', () => {
    const saved = { a: 'https://example.invalid/a.png' };
    const mine = { b: 'https://example.invalid/b.png' };
    expect(Object.keys(mergeLiveIconStore(saved, mine, 2))).toEqual(['a', 'b']);
  });

  it('keeps everything when the cap is larger than the total', () => {
    const saved = { a: 'https://example.invalid/a.png' };
    const mine = { b: 'https://example.invalid/b.png' };
    expect(Object.keys(mergeLiveIconStore(saved, mine, 9999))).toEqual(['a', 'b']);
  });

  it('floors a string cap via Number: "2.9" becomes 2', () => {
    const mine = {
      a: 'https://example.invalid/a.png',
      b: 'https://example.invalid/b.png',
      c: 'https://example.invalid/c.png',
    };
    const out = mergeLiveIconStore({}, mine, '2.9');
    expect(Object.keys(out)).toEqual(['b', 'c']);
  });

  it('floors a numeric fractional cap', () => {
    const mine = {
      a: 'https://example.invalid/a.png',
      b: 'https://example.invalid/b.png',
      c: 'https://example.invalid/c.png',
    };
    expect(Object.keys(mergeLiveIconStore({}, mine, 2.9))).toEqual(['b', 'c']);
    expect(Object.keys(mergeLiveIconStore({}, mine, 1.1))).toEqual(['c']);
  });

  it('returns {} when the cap is 0', () => {
    const saved = { a: 'https://example.invalid/a.png' };
    const mine = { b: 'https://example.invalid/b.png' };
    expect(mergeLiveIconStore(saved, mine, 0)).toEqual({});
  });

  it('treats a negative cap as 0', () => {
    const mine = { a: 'https://example.invalid/a.png' };
    expect(mergeLiveIconStore({}, mine, -1)).toEqual({});
    expect(mergeLiveIconStore({}, mine, -100)).toEqual({});
  });

  it('treats NaN, undefined, null, and non-numeric string caps as 0', () => {
    const mine = { a: 'https://example.invalid/a.png' };
    expect(mergeLiveIconStore({}, mine, NaN)).toEqual({});
    expect(mergeLiveIconStore({}, mine, undefined)).toEqual({});
    expect(mergeLiveIconStore({}, mine, null)).toEqual({});
    expect(mergeLiveIconStore({}, mine, 'x')).toEqual({});
    expect(mergeLiveIconStore({}, mine)).toEqual({});
  });

  it('accepts a numeric string cap', () => {
    const mine = {
      a: 'https://example.invalid/a.png',
      b: 'https://example.invalid/b.png',
      c: 'https://example.invalid/c.png',
    };
    expect(Object.keys(mergeLiveIconStore({}, mine, '2'))).toEqual(['b', 'c']);
    expect(Object.keys(mergeLiveIconStore({}, mine, ' 3 '))).toEqual(['a', 'b', 'c']);
  });

  it('does not throw for array, null, undefined, or string saved and ignores them', () => {
    const mine = { a: 'https://example.invalid/a.png' };
    expect(mergeLiveIconStore(['https://example.invalid/x.png'], mine, 100)).toEqual({
      a: 'https://example.invalid/a.png',
    });
    expect(mergeLiveIconStore(null, mine, 100)).toEqual({ a: 'https://example.invalid/a.png' });
    expect(mergeLiveIconStore(undefined, mine, 100)).toEqual({ a: 'https://example.invalid/a.png' });
    expect(mergeLiveIconStore('saved-as-string', mine, 100)).toEqual({ a: 'https://example.invalid/a.png' });
    expect(mergeLiveIconStore(123, mine, 100)).toEqual({ a: 'https://example.invalid/a.png' });
    expect(mergeLiveIconStore([], {}, 100)).toEqual({});
  });

  it('does not mutate saved', () => {
    const saved = {
      a: 'https://example.invalid/a-saved.png',
      b: 'http://example.invalid/b.png',
      c: 42,
      d: 'https://example.invalid/d.png',
    };
    const snapshot = { ...saved };
    const keysBefore = Object.keys(saved);
    mergeLiveIconStore(saved, { a: 'https://example.invalid/a.png', e: 'https://example.invalid/e.png' }, 2);
    expect(saved).toEqual(snapshot);
    expect(Object.keys(saved)).toEqual(keysBefore);
  });

  it('does not mutate mine', () => {
    const mine = { a: 'https://example.invalid/a.png', b: 'http://example.invalid/b.png' };
    const snapshot = { ...mine };
    mergeLiveIconStore({ c: 'https://example.invalid/c.png' }, mine, 1);
    expect(mine).toEqual(snapshot);
    expect(Object.keys(mine)).toEqual(['a', 'b']);
  });

  it('returns a new object, not saved or mine', () => {
    const saved = { a: 'https://example.invalid/a.png' };
    const mine = { b: 'https://example.invalid/b.png' };
    const out = mergeLiveIconStore(saved, mine, 100);
    expect(out).not.toBe(saved);
    expect(out).not.toBe(mine);
  });

  it('handles empty saved and empty mine', () => {
    expect(mergeLiveIconStore({}, {}, 100)).toEqual({});
    expect(mergeLiveIconStore(null, {}, 100)).toEqual({});
    expect(mergeLiveIconStore({}, null, 100)).toEqual({});
  });

  it('preserves full-width and emoji keys from saved and mine in order', () => {
    const saved = {
      'ａｂｃ': 'https://example.invalid/a.png',
      '😀abc🎉': 'https://example.invalid/b.png',
      'テスト': 'https://example.invalid/c.png',
    };
    const mine = { '😀xyz': 'https://example.invalid/d.png' };
    const out = mergeLiveIconStore(saved, mine, 100);
    expect(Object.keys(out)).toEqual(['ａｂｃ', '😀abc🎉', 'テスト', '😀xyz']);
  });

  it('skips a saved full-width key when mine has the same key, without case folding in merge', () => {
    const saved = {
      'ＡＢＣ': 'https://example.invalid/saved.png',
      'ａｂｃ': 'https://example.invalid/other.png',
    };
    const mine = { 'ＡＢＣ': 'https://example.invalid/mine.png' };
    const out = mergeLiveIconStore(saved, mine, 100);
    expect(Object.keys(out)).toEqual(['ａｂｃ', 'ＡＢＣ']);
    expect(out['ＡＢＣ']).toBe('https://example.invalid/mine.png');
    expect(out['ａｂｃ']).toBe('https://example.invalid/other.png');
  });

  it('handles a very large store and drops the oldest entries', () => {
    const saved = {};
    for (let i = 0; i < 1000; i += 1) {
      saved[`user-${i}`] = `https://example.invalid/${i}.png`;
    }
    const mine = { 'user-last': 'https://example.invalid/last.png' };
    const out = mergeLiveIconStore(saved, mine, 10);
    expect(Object.keys(out)).toEqual([
      'user-991',
      'user-992',
      'user-993',
      'user-994',
      'user-995',
      'user-996',
      'user-997',
      'user-998',
      'user-999',
      'user-last',
    ]);
    expect(Object.keys(out).length).toBe(10);
    expect(out['user-last']).toBe('https://example.invalid/last.png');
    expect(out['user-0']).toBeUndefined();
  });

  it('handles a very long key and a very long url value in saved', () => {
    const longKey = 'k'.repeat(5000);
    const longUrl = 'https://example.invalid/' + 'v'.repeat(5000) + '.png';
    const out = mergeLiveIconStore({ [longKey]: longUrl }, {}, 100);
    expect(out[longKey]).toBe(longUrl);
    expect(Object.keys(out)).toEqual([longKey]);
  });

  it('keeps a saved bare https:// value and drops an https value with leading space', () => {
    const saved = {
      a: 'https://',
      b: ' https://example.invalid/b.png',
    };
    const out = mergeLiveIconStore(saved, {}, 100);
    expect(out).toEqual({ a: 'https://' });
  });
});