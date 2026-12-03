import { describe, it, expect } from 'vitest';
import { decideActiveVideoIdWrite, YT_ACTIVE_VIDEO_MIN_GAP_MS } from './ytActiveVideoId.js';

describe('YT_ACTIVE_VIDEO_MIN_GAP_MS', () => {
  it('is 2000', () => {
    expect(YT_ACTIVE_VIDEO_MIN_GAP_MS).toBe(2000);
  });
});

describe('decideActiveVideoIdWrite - empty / nextId', () => {
  it('returns empty when s is null', () => {
    expect(decideActiveVideoIdWrite(null)).toEqual({ write: false, reason: 'empty' });
  });

  it('returns empty when s is undefined', () => {
    expect(decideActiveVideoIdWrite(undefined)).toEqual({ write: false, reason: 'empty' });
  });

  it('returns empty when s is omitted', () => {
    expect(decideActiveVideoIdWrite()).toEqual({ write: false, reason: 'empty' });
  });

  it('returns empty for an empty object', () => {
    expect(decideActiveVideoIdWrite({})).toEqual({ write: false, reason: 'empty' });
  });

  it('returns empty when nextId is an empty string', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: '', currentId: 'vid_old' })).toEqual({ write: false, reason: 'empty' });
  });

  it('returns empty when nextId is null', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: null, currentId: 'vid_old' })).toEqual({ write: false, reason: 'empty' });
  });

  it('returns empty when nextId is undefined', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: undefined, currentId: 'vid_old' })).toEqual({ write: false, reason: 'empty' });
  });

  it('returns empty when nextId is whitespace only (spaces)', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: '   ', currentId: 'vid_old' })).toEqual({ write: false, reason: 'empty' });
  });

  it('returns empty when nextId is whitespace only (tabs and newlines)', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: '\t\n\r ', currentId: 'vid_old' })).toEqual({ write: false, reason: 'empty' });
  });

  it('returns empty when nextId is a full-width space only', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: '　', currentId: 'vid_old' })).toEqual({ write: false, reason: 'empty' });
  });

  it('returns empty when nextId is 0', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 0, currentId: 'vid_old' })).toEqual({ write: false, reason: 'empty' });
  });

  it('returns empty when nextId is false', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: false, currentId: 'vid_old' })).toEqual({ write: false, reason: 'empty' });
  });

  it('checks empty before not-visible', () => {
    expect(decideActiveVideoIdWrite({ tabActive: false, nextId: '', currentId: 'vid_old' })).toEqual({ write: false, reason: 'empty' });
    expect(decideActiveVideoIdWrite({ tabActive: 1, nextId: null })).toEqual({ write: false, reason: 'empty' });
  });

  it('treats a numeric nextId as its string form', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 123, currentId: 'vid_old' })).toEqual({ write: true, reason: 'ok' });
  });

  it('treats a numeric nextId equal to a string currentId as same', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 123, currentId: '123' })).toEqual({ write: false, reason: 'same' });
  });

  it('trims nextId before comparing and writing', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: '  vid_a  ', currentId: 'vid_old' })).toEqual({ write: true, reason: 'ok' });
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: '  vid_a  ', currentId: 'vid_a' })).toEqual({ write: false, reason: 'same' });
  });
});

describe('decideActiveVideoIdWrite - not-visible / tabActive', () => {
  it('returns ok when tabActive is exactly true and nothing else blocks', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old' })).toEqual({ write: true, reason: 'ok' });
  });

  it('returns not-visible when tabActive is false', () => {
    expect(decideActiveVideoIdWrite({ tabActive: false, nextId: 'vid_a', currentId: 'vid_old' })).toEqual({ write: false, reason: 'not-visible' });
  });

  it('returns not-visible when tabActive is unspecified', () => {
    expect(decideActiveVideoIdWrite({ nextId: 'vid_a', currentId: 'vid_old' })).toEqual({ write: false, reason: 'not-visible' });
  });

  it('returns not-visible when tabActive is undefined', () => {
    expect(decideActiveVideoIdWrite({ tabActive: undefined, nextId: 'vid_a', currentId: 'vid_old' })).toEqual({ write: false, reason: 'not-visible' });
  });

  it('returns not-visible when tabActive is null', () => {
    expect(decideActiveVideoIdWrite({ tabActive: null, nextId: 'vid_a', currentId: 'vid_old' })).toEqual({ write: false, reason: 'not-visible' });
  });

  it('returns not-visible when tabActive is 1 (truthy but not true)', () => {
    expect(decideActiveVideoIdWrite({ tabActive: 1, nextId: 'vid_a', currentId: 'vid_old' })).toEqual({ write: false, reason: 'not-visible' });
  });

  it("returns not-visible when tabActive is the string 'true'", () => {
    expect(decideActiveVideoIdWrite({ tabActive: 'true', nextId: 'vid_a', currentId: 'vid_old' })).toEqual({ write: false, reason: 'not-visible' });
  });

  it('returns not-visible when tabActive is 0', () => {
    expect(decideActiveVideoIdWrite({ tabActive: 0, nextId: 'vid_a', currentId: 'vid_old' })).toEqual({ write: false, reason: 'not-visible' });
  });

  it('checks not-visible before same and unfocused', () => {
    expect(decideActiveVideoIdWrite({ tabActive: false, nextId: 'vid_a', currentId: 'vid_a' })).toEqual({ write: false, reason: 'not-visible' });
    expect(decideActiveVideoIdWrite({ tabActive: false, windowFocused: false, nextId: 'vid_a', currentId: 'vid_old' })).toEqual({ write: false, reason: 'not-visible' });
  });
});

describe('decideActiveVideoIdWrite - unfocused / windowFocused', () => {
  it('returns unfocused when windowFocused is false and currentId differs', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, windowFocused: false, nextId: 'vid_a', currentId: 'vid_old' })).toEqual({ write: false, reason: 'unfocused' });
  });

  it('returns ok when windowFocused is true', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, windowFocused: true, nextId: 'vid_a', currentId: 'vid_old' })).toEqual({ write: true, reason: 'ok' });
  });

  it('can write when windowFocused is false but currentId is empty', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, windowFocused: false, nextId: 'vid_a', currentId: '' })).toEqual({ write: true, reason: 'ok' });
  });

  it('can write when windowFocused is false but currentId is unspecified', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, windowFocused: false, nextId: 'vid_a' })).toEqual({ write: true, reason: 'ok' });
  });

  it('can write when windowFocused is false but currentId is null', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, windowFocused: false, nextId: 'vid_a', currentId: null })).toEqual({ write: true, reason: 'ok' });
  });

  it('can write when windowFocused is false but currentId is whitespace only', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, windowFocused: false, nextId: 'vid_a', currentId: '   ' })).toEqual({ write: true, reason: 'ok' });
  });

  it('returns same, not unfocused, when windowFocused is false and ids are the same', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, windowFocused: false, nextId: 'vid_a', currentId: 'vid_a' })).toEqual({ write: false, reason: 'same' });
  });

  it('does not treat windowFocused null as known focus, so it can write', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, windowFocused: null, nextId: 'vid_a', currentId: 'vid_old' })).toEqual({ write: true, reason: 'ok' });
  });

  it('does not treat windowFocused undefined as known focus, so it can write', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, windowFocused: undefined, nextId: 'vid_a', currentId: 'vid_old' })).toEqual({ write: true, reason: 'ok' });
  });

  it('does not treat unspecified windowFocused as known focus, so it can write', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old' })).toEqual({ write: true, reason: 'ok' });
  });

  it('does not treat windowFocused 1 as known focus', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, windowFocused: 1, nextId: 'vid_a', currentId: 'vid_old' })).toEqual({ write: true, reason: 'ok' });
  });

  it("does not treat windowFocused 'false' as known focus", () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, windowFocused: 'false', nextId: 'vid_a', currentId: 'vid_old' })).toEqual({ write: true, reason: 'ok' });
  });

  it("does not treat windowFocused 'true' as known focus, but it also does not block", () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, windowFocused: 'true', nextId: 'vid_a', currentId: 'vid_old' })).toEqual({ write: true, reason: 'ok' });
  });

  it('does not treat windowFocused 0 as known focus', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, windowFocused: 0, nextId: 'vid_a', currentId: 'vid_old' })).toEqual({ write: true, reason: 'ok' });
  });

  it('checks unfocused before debounce', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, windowFocused: false, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: 10000, now: 10001, minGapMs: 2000 })).toEqual({ write: false, reason: 'unfocused' });
  });
});

describe('decideActiveVideoIdWrite - same / currentId', () => {
  it('returns same when currentId and nextId are identical', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_a' })).toEqual({ write: false, reason: 'same' });
  });

  it('returns same when ids match after trimming', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: '  vid_a  ' })).toEqual({ write: false, reason: 'same' });
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: '\tvid_a\n', currentId: 'vid_a' })).toEqual({ write: false, reason: 'same' });
  });

  it('is case-sensitive for same', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'VID_A' })).toEqual({ write: true, reason: 'ok' });
  });

  it('returns ok when currentId is null and nextId is present', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: null })).toEqual({ write: true, reason: 'ok' });
  });

  it('returns ok when currentId is a number different from nextId', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 999 })).toEqual({ write: true, reason: 'ok' });
  });

  it('checks same before debounce', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_a', lastSetAt: 10000, now: 10001, minGapMs: 2000 })).toEqual({ write: false, reason: 'same' });
  });
});

describe('decideActiveVideoIdWrite - debounce / lastSetAt / minGapMs', () => {
  it('returns debounce when now - lastSetAt is less than the default gap', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: 10000, now: 11000 })).toEqual({ write: false, reason: 'debounce' });
  });

  it('returns debounce when now - lastSetAt is exactly minGapMs - 1 (default)', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: 10000, now: 10000 + 2000 - 1 })).toEqual({ write: false, reason: 'debounce' });
  });

  it('returns ok when now - lastSetAt is exactly minGapMs (default)', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: 10000, now: 10000 + 2000 })).toEqual({ write: true, reason: 'ok' });
  });

  it('returns ok when now - lastSetAt is greater than minGapMs (default)', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: 10000, now: 10000 + 2001 })).toEqual({ write: true, reason: 'ok' });
  });

  it('returns debounce when now - lastSetAt is exactly custom minGapMs - 1', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: 10000, now: 14999, minGapMs: 5000 })).toEqual({ write: false, reason: 'debounce' });
  });

  it('returns ok when now - lastSetAt is exactly custom minGapMs', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: 10000, now: 15000, minGapMs: 5000 })).toEqual({ write: true, reason: 'ok' });
  });

  it('does not debounce when lastSetAt is 0', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: 0, now: 1, minGapMs: 2000 })).toEqual({ write: true, reason: 'ok' });
  });

  it('does not debounce when lastSetAt is unspecified', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', now: 1, minGapMs: 2000 })).toEqual({ write: true, reason: 'ok' });
  });

  it('does not debounce when lastSetAt is null', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: null, now: 1, minGapMs: 2000 })).toEqual({ write: true, reason: 'ok' });
  });

  it('does not debounce when lastSetAt is negative', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: -5000, now: 1, minGapMs: 2000 })).toEqual({ write: true, reason: 'ok' });
  });

  it('does not debounce when lastSetAt is NaN', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: NaN, now: 1, minGapMs: 2000 })).toEqual({ write: true, reason: 'ok' });
  });

  it('debounces when now is unspecified (treated as 0) and lastSetAt is positive', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: 10000, minGapMs: 2000 })).toEqual({ write: false, reason: 'debounce' });
  });

  it('debounces when now is before lastSetAt', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: 10000, now: 9000, minGapMs: 2000 })).toEqual({ write: false, reason: 'debounce' });
  });

  it('with minGapMs 0, does not debounce when now equals lastSetAt', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: 10000, now: 10000, minGapMs: 0 })).toEqual({ write: true, reason: 'ok' });
  });

  it('with minGapMs 0, does not debounce when now is after lastSetAt', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: 10000, now: 10001, minGapMs: 0 })).toEqual({ write: true, reason: 'ok' });
  });

  it('uses the default 2000 when minGapMs is unspecified', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: 10000, now: 11999 })).toEqual({ write: false, reason: 'debounce' });
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: 10000, now: 12000 })).toEqual({ write: true, reason: 'ok' });
  });

  it('uses the default 2000 when minGapMs is NaN', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: 10000, now: 11999, minGapMs: NaN })).toEqual({ write: false, reason: 'debounce' });
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: 10000, now: 12000, minGapMs: NaN })).toEqual({ write: true, reason: 'ok' });
  });

  it('uses the default 2000 when minGapMs is undefined', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: 10000, now: 11999, minGapMs: undefined })).toEqual({ write: false, reason: 'debounce' });
  });

  it('uses the default 2000 when minGapMs is Infinity', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: 10000, now: 11999, minGapMs: Infinity })).toEqual({ write: false, reason: 'debounce' });
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: 10000, now: 12000, minGapMs: Infinity })).toEqual({ write: true, reason: 'ok' });
  });

  it('uses the default 2000 when minGapMs is a non-numeric string', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: 10000, now: 11999, minGapMs: 'abc' })).toEqual({ write: false, reason: 'debounce' });
  });

  it('accepts a numeric string minGapMs via Number conversion', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: 10000, now: 10099, minGapMs: '100' })).toEqual({ write: false, reason: 'debounce' });
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: 10000, now: 10100, minGapMs: '100' })).toEqual({ write: true, reason: 'ok' });
  });

  it('with a negative minGapMs, does not debounce for a non-negative elapsed time', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: 10000, now: 10000, minGapMs: -1000 })).toEqual({ write: true, reason: 'ok' });
  });
});

describe('decideActiveVideoIdWrite - ok and unusual ids', () => {
  it('returns ok for a basic change with no timing information', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, windowFocused: true, nextId: 'vid_a', currentId: 'vid_old' })).toEqual({ write: true, reason: 'ok' });
  });

  it('returns ok when currentId is unspecified', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a' })).toEqual({ write: true, reason: 'ok' });
  });

  it('handles a very long nextId', () => {
    const longId = 'vid_' + 'a'.repeat(10000);
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: longId, currentId: 'vid_old' })).toEqual({ write: true, reason: 'ok' });
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: longId, currentId: longId })).toEqual({ write: false, reason: 'same' });
  });

  it('handles a very long currentId different from nextId', () => {
    const longId = 'vid_' + 'b'.repeat(10000);
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: longId })).toEqual({ write: true, reason: 'ok' });
  });

  it('does not normalize full-width characters, so a full-width id differs from a half-width id', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'ｖｉｄ＿ａ', currentId: 'vid_a' })).toEqual({ write: true, reason: 'ok' });
  });

  it('returns same for identical full-width ids', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'ｖｉｄ＿ａ', currentId: 'ｖｉｄ＿ａ' })).toEqual({ write: false, reason: 'same' });
  });

  it('handles full-width text as a non-empty id', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'あいうえお', currentId: 'vid_old' })).toEqual({ write: true, reason: 'ok' });
  });

  it('handles emoji in ids', () => {
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_🎬', currentId: 'vid_old' })).toEqual({ write: true, reason: 'ok' });
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_🎬', currentId: 'vid_🎬' })).toEqual({ write: false, reason: 'same' });
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: '🎬', currentId: 'vid_old' })).toEqual({ write: true, reason: 'ok' });
  });

  it('handles huge numeric timestamps', () => {
    const last = Number.MAX_SAFE_INTEGER - 10000;
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: last, now: last + 1999, minGapMs: 2000 })).toEqual({ write: false, reason: 'debounce' });
    expect(decideActiveVideoIdWrite({ tabActive: true, nextId: 'vid_a', currentId: 'vid_old', lastSetAt: last, now: last + 2000, minGapMs: 2000 })).toEqual({ write: true, reason: 'ok' });
  });

  it('does not mutate its input', () => {
    const s = { tabActive: true, windowFocused: true, nextId: ' vid_a ', currentId: ' vid_old ', lastSetAt: 10000, now: 20000, minGapMs: 2000 };
    const snapshot = { ...s };
    expect(decideActiveVideoIdWrite(s)).toEqual({ write: true, reason: 'ok' });
    expect(s).toEqual(snapshot);
  });
});