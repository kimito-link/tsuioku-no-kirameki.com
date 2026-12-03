import { describe, it, expect } from 'vitest';
import { isVideoVenueContentKind } from './videoVenueKind.js';

describe('isVideoVenueContentKind extra: exact matches and near misses', () => {
  it('returns true only for the exact lowercase kinds', () => {
    expect(isVideoVenueContentKind('video')).toBe(true);
    expect(isVideoVenueContentKind('live_replay')).toBe(true);
  });

  it('returns false for live and other similar strings', () => {
    expect(isVideoVenueContentKind('live')).toBe(false);
    expect(isVideoVenueContentKind('videos')).toBe(false);
    expect(isVideoVenueContentKind('vide')).toBe(false);
    expect(isVideoVenueContentKind('videoo')).toBe(false);
    expect(isVideoVenueContentKind('live_repla')).toBe(false);
    expect(isVideoVenueContentKind('live_replayy')).toBe(false);
    expect(isVideoVenueContentKind('live__replay')).toBe(false);
    expect(isVideoVenueContentKind('live-replay')).toBe(false);
    expect(isVideoVenueContentKind('live replay')).toBe(false);
    expect(isVideoVenueContentKind('liveReplay')).toBe(false);
    expect(isVideoVenueContentKind('premiere')).toBe(false);
    expect(isVideoVenueContentKind('archive')).toBe(false);
    expect(isVideoVenueContentKind('unknown')).toBe(false);
  });

  it('is case-sensitive', () => {
    expect(isVideoVenueContentKind('VIDEO')).toBe(false);
    expect(isVideoVenueContentKind('Video')).toBe(false);
    expect(isVideoVenueContentKind('vIdEo')).toBe(false);
    expect(isVideoVenueContentKind('LIVE_REPLAY')).toBe(false);
    expect(isVideoVenueContentKind('Live_Replay')).toBe(false);
    expect(isVideoVenueContentKind('live_Replay')).toBe(false);
  });

  it('rejects strings with interior or non-trimmed extra characters', () => {
    expect(isVideoVenueContentKind('vid eo')).toBe(false);
    expect(isVideoVenueContentKind('live_ replay')).toBe(false);
    expect(isVideoVenueContentKind('video/live_replay')).toBe(false);
    expect(isVideoVenueContentKind('video,live_replay')).toBe(false);
    expect(isVideoVenueContentKind('video.')).toBe(false);
    expect(isVideoVenueContentKind('.video')).toBe(false);
    expect(isVideoVenueContentKind('video\u0000')).toBe(false);
    expect(isVideoVenueContentKind('\u0000video')).toBe(false);
  });
});

describe('isVideoVenueContentKind extra: whitespace trimming', () => {
  it('trims leading and trailing ASCII whitespace', () => {
    expect(isVideoVenueContentKind(' video')).toBe(true);
    expect(isVideoVenueContentKind('video ')).toBe(true);
    expect(isVideoVenueContentKind('  video  ')).toBe(true);
    expect(isVideoVenueContentKind('\tvideo\t')).toBe(true);
    expect(isVideoVenueContentKind('\nvideo\n')).toBe(true);
    expect(isVideoVenueContentKind('\r\nvideo\r\n')).toBe(true);
    expect(isVideoVenueContentKind('\vvideo\f')).toBe(true);
    expect(isVideoVenueContentKind(' \t\n live_replay \r\n ')).toBe(true);
  });

  it('trims Unicode whitespace removed by String.prototype.trim', () => {
    expect(isVideoVenueContentKind('\u00a0video\u00a0')).toBe(true);
    expect(isVideoVenueContentKind('\u3000video\u3000')).toBe(true);
    expect(isVideoVenueContentKind('\u3000 live_replay \u3000')).toBe(true);
    expect(isVideoVenueContentKind('\ufeffvideo\ufeff')).toBe(true);
  });

  it('returns false for empty and whitespace-only strings', () => {
    expect(isVideoVenueContentKind('')).toBe(false);
    expect(isVideoVenueContentKind(' ')).toBe(false);
    expect(isVideoVenueContentKind('   ')).toBe(false);
    expect(isVideoVenueContentKind('\t\n\r ')).toBe(false);
    expect(isVideoVenueContentKind('\u3000')).toBe(false);
    expect(isVideoVenueContentKind('\u00a0')).toBe(false);
  });

  it('does not treat a trimmed live as true', () => {
    expect(isVideoVenueContentKind('  live  ')).toBe(false);
    expect(isVideoVenueContentKind('\tlive\n')).toBe(false);
  });
});

describe('isVideoVenueContentKind extra: null, undefined and falsy inputs', () => {
  it('returns false for null and undefined', () => {
    expect(isVideoVenueContentKind(null)).toBe(false);
    expect(isVideoVenueContentKind(undefined)).toBe(false);
    expect(isVideoVenueContentKind()).toBe(false);
  });

  it('returns false for falsy primitives because they become an empty string', () => {
    expect(isVideoVenueContentKind(false)).toBe(false);
    expect(isVideoVenueContentKind(0)).toBe(false);
    expect(isVideoVenueContentKind(-0)).toBe(false);
    expect(isVideoVenueContentKind(0n)).toBe(false);
    expect(isVideoVenueContentKind(NaN)).toBe(false);
  });
});

describe('isVideoVenueContentKind extra: numbers, booleans and symbols', () => {
  it('returns false for numbers whose string form is not a matching kind', () => {
    expect(isVideoVenueContentKind(1)).toBe(false);
    expect(isVideoVenueContentKind(-1)).toBe(false);
    expect(isVideoVenueContentKind(123)).toBe(false);
    expect(isVideoVenueContentKind(3.14)).toBe(false);
    expect(isVideoVenueContentKind(Infinity)).toBe(false);
    expect(isVideoVenueContentKind(-Infinity)).toBe(false);
    expect(isVideoVenueContentKind(10n)).toBe(false);
    expect(isVideoVenueContentKind(Number.MAX_SAFE_INTEGER)).toBe(false);
    expect(isVideoVenueContentKind(Number.MAX_VALUE)).toBe(false);
  });

  it('returns false for boolean true', () => {
    expect(isVideoVenueContentKind(true)).toBe(false);
  });

  it('returns false for symbols', () => {
    expect(isVideoVenueContentKind(Symbol('video'))).toBe(false);
    expect(isVideoVenueContentKind(Symbol('live_replay'))).toBe(false);
    expect(isVideoVenueContentKind(Symbol())).toBe(false);
  });

  it('returns false for boxed string objects with non-matching or matching values via String conversion', () => {
    // String(new String('video')) is 'video'
    expect(isVideoVenueContentKind(new String('video'))).toBe(true);
    expect(isVideoVenueContentKind(new String(' live_replay '))).toBe(true);
    expect(isVideoVenueContentKind(new String('VIDEO'))).toBe(false);
    expect(isVideoVenueContentKind(new String(''))).toBe(false);
  });
});

describe('isVideoVenueContentKind extra: arrays', () => {
  it('uses the array string conversion', () => {
    expect(isVideoVenueContentKind([])).toBe(false);
    expect(isVideoVenueContentKind([null])).toBe(false);
    expect(isVideoVenueContentKind([undefined])).toBe(false);
    expect(isVideoVenueContentKind([''])).toBe(false);
    expect(isVideoVenueContentKind(['video'])).toBe(true);
    expect(isVideoVenueContentKind(['live_replay'])).toBe(true);
    expect(isVideoVenueContentKind([' video '])).toBe(true);
    expect(isVideoVenueContentKind([['video']])).toBe(true);
    expect(isVideoVenueContentKind([['live_replay']])).toBe(true);
  });

  it('returns false for multi-element arrays because they join with commas', () => {
    expect(isVideoVenueContentKind(['video', 'live_replay'])).toBe(false);
    expect(isVideoVenueContentKind(['video', 'video'])).toBe(false);
    expect(isVideoVenueContentKind(['', 'video'])).toBe(false);
    expect(isVideoVenueContentKind(['live'])).toBe(false);
    expect(isVideoVenueContentKind(['VIDEO'])).toBe(false);
    expect(isVideoVenueContentKind([0])).toBe(false);
    expect(isVideoVenueContentKind([true])).toBe(false);
  });
});

describe('isVideoVenueContentKind extra: objects', () => {
  it('returns false for plain objects and other built-in objects', () => {
    expect(isVideoVenueContentKind({})).toBe(false);
    expect(isVideoVenueContentKind({ kind: 'video' })).toBe(false);
    expect(isVideoVenueContentKind({ contentKind: 'video' })).toBe(false);
    expect(isVideoVenueContentKind(new Date(0))).toBe(false);
    expect(isVideoVenueContentKind(/video/)).toBe(false);
    expect(isVideoVenueContentKind(() => 'video')).toBe(false);
  });

  it('honours a custom toString via String conversion', () => {
    expect(isVideoVenueContentKind({ toString: () => 'video' })).toBe(true);
    expect(isVideoVenueContentKind({ toString: () => 'live_replay' })).toBe(true);
    expect(isVideoVenueContentKind({ toString: () => '  video  ' })).toBe(true);
    expect(isVideoVenueContentKind({ toString: () => '\tlive_replay\n' })).toBe(true);
    expect(isVideoVenueContentKind({ toString: () => 'VIDEO' })).toBe(false);
    expect(isVideoVenueContentKind({ toString: () => 'live' })).toBe(false);
    expect(isVideoVenueContentKind({ toString: () => '' })).toBe(false);
  });

  it('propagates an error thrown by a custom toString', () => {
    const throwing = {
      toString() {
        throw new Error('synthetic toString failure');
      },
    };
    expect(() => isVideoVenueContentKind(throwing)).toThrow(
      'synthetic toString failure',
    );
  });

  it('throws for a null-prototype object with no string conversion', () => {
    const bare = Object.create(null);
    expect(() => isVideoVenueContentKind(bare)).toThrow(TypeError);
  });
});

describe('isVideoVenueContentKind extra: full-width, emoji and other scripts', () => {
  it('returns false for full-width equivalents', () => {
    expect(isVideoVenueContentKind('ｖｉｄｅｏ')).toBe(false);
    expect(isVideoVenueContentKind('ｌｉｖｅ＿ｒｅｐｌａｙ')).toBe(false);
    expect(isVideoVenueContentKind('ｌｉｖｅ')).toBe(false);
    expect(isVideoVenueContentKind('ＶＩＤＥＯ')).toBe(false);
    expect(isVideoVenueContentKind('ビデオ')).toBe(false);
    expect(isVideoVenueContentKind('動画')).toBe(false);
  });

  it('returns false for emoji and strings containing emoji', () => {
    expect(isVideoVenueContentKind('🎬')).toBe(false);
    expect(isVideoVenueContentKind('📺')).toBe(false);
    expect(isVideoVenueContentKind('video🎬')).toBe(false);
    expect(isVideoVenueContentKind('🎬video')).toBe(false);
    expect(isVideoVenueContentKind('🎬 video 🎬')).toBe(false);
    expect(isVideoVenueContentKind(' live_replay 🔁')).toBe(false);
  });

  it('returns false for mixed or decorated matching words', () => {
    expect(isVideoVenueContentKind('v i d e o')).toBe(false);
    expect(isVideoVenueContentKind('v\u200bideo')).toBe(false);
    expect(isVideoVenueContentKind('video\u200b')).toBe(false);
  });
});

describe('isVideoVenueContentKind extra: very large values', () => {
  it('handles very long non-matching strings', () => {
    expect(isVideoVenueContentKind('a'.repeat(100000))).toBe(false);
    expect(isVideoVenueContentKind('video'.repeat(10000))).toBe(false);
    expect(isVideoVenueContentKind('live_replay'.repeat(10000))).toBe(false);
    expect(isVideoVenueContentKind(' '.repeat(100000))).toBe(false);
  });

  it('still trims a matching kind surrounded by very long whitespace', () => {
    expect(
      isVideoVenueContentKind(`${' '.repeat(50000)}video${' '.repeat(50000)}`),
    ).toBe(true);
    expect(
      isVideoVenueContentKind(
        `${'\t'.repeat(50000)}live_replay${'\n'.repeat(50000)}`,
      ),
    ).toBe(true);
  });

  it('returns false when a matching kind is followed by a very long suffix', () => {
    expect(isVideoVenueContentKind(`video${'x'.repeat(100000)}`)).toBe(false);
    expect(isVideoVenueContentKind(`${'x'.repeat(100000)}video`)).toBe(false);
  });
});