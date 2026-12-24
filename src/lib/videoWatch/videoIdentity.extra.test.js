import { describe, it, expect } from 'vitest';
import {
  VOD_VIDEO_SERVICES,
  videoCardWrapMatchesIdentity,
  videoCardWrapKey,
  videoPageUrlOfTab,
} from './videoIdentity.js';

describe('VOD_VIDEO_SERVICES', () => {
  it('is the exact frozen list in order', () => {
    expect([...VOD_VIDEO_SERVICES]).toEqual([
      'twitch',
      'kick',
      'twitcasting',
      'abema',
      'tiktok',
      'showroom',
      'mixch',
      'whowatch',
      'instagram',
    ]);
    expect(VOD_VIDEO_SERVICES.length).toBe(9);
    expect(Object.isFrozen(VOD_VIDEO_SERVICES)).toBe(true);
  });

  it('does not contain youtube / niconico / unknown services', () => {
    expect(VOD_VIDEO_SERVICES.includes('youtube')).toBe(false);
    expect(VOD_VIDEO_SERVICES.includes('niconico')).toBe(false);
    expect(VOD_VIDEO_SERVICES.includes('')).toBe(false);
    expect(VOD_VIDEO_SERVICES.includes('Twitch')).toBe(false);
    expect(VOD_VIDEO_SERVICES.includes(' twitch')).toBe(false);
  });
});

describe('videoPageUrlOfTab (extra)', () => {
  it('returns empty string for null / undefined / non-object tabs', () => {
    expect(videoPageUrlOfTab(null)).toBe('');
    expect(videoPageUrlOfTab(undefined)).toBe('');
    expect(videoPageUrlOfTab('')).toBe('');
    expect(videoPageUrlOfTab('https://example.com/watch?v=AAAAAAAAAAA')).toBe('');
    expect(videoPageUrlOfTab(0)).toBe('');
    expect(videoPageUrlOfTab(123)).toBe('');
    expect(videoPageUrlOfTab(true)).toBe('');
    expect(videoPageUrlOfTab(false)).toBe('');
    expect(videoPageUrlOfTab(() => {})).toBe('');
  });

  it('returns empty string for objects without usable url fields', () => {
    expect(videoPageUrlOfTab({})).toBe('');
    expect(videoPageUrlOfTab([])).toBe('');
    expect(videoPageUrlOfTab({ url: '' })).toBe('');
    expect(videoPageUrlOfTab({ pendingUrl: '' })).toBe('');
    expect(videoPageUrlOfTab({ __ytUrl: '' })).toBe('');
    expect(videoPageUrlOfTab({ __ytUrl: null, url: undefined, pendingUrl: '' })).toBe('');
    expect(videoPageUrlOfTab({ __ytUrl: undefined, url: null, pendingUrl: null })).toBe('');
    expect(videoPageUrlOfTab({ other: 'https://example.com/x' })).toBe('');
  });

  it('falls back __ytUrl -> url -> pendingUrl only on falsy values', () => {
    expect(
      videoPageUrlOfTab({
        __ytUrl: '',
        url: '',
        pendingUrl: 'https://example.com/pending',
      }),
    ).toBe('https://example.com/pending');
    expect(
      videoPageUrlOfTab({
        __ytUrl: null,
        url: 'https://example.com/from-url',
        pendingUrl: 'https://example.com/pending',
      }),
    ).toBe('https://example.com/from-url');
    expect(
      videoPageUrlOfTab({
        __ytUrl: undefined,
        url: undefined,
        pendingUrl: 'https://example.com/only-pending',
      }),
    ).toBe('https://example.com/only-pending');
    expect(
      videoPageUrlOfTab({
        __ytUrl: 0,
        url: 'https://example.com/after-zero',
        pendingUrl: 'https://example.com/pending',
      }),
    ).toBe('https://example.com/after-zero');
    expect(
      videoPageUrlOfTab({
        __ytUrl: false,
        url: '',
        pendingUrl: 'https://example.com/after-false',
      }),
    ).toBe('https://example.com/after-false');
  });

  it('does not fall back when the higher-priority field is whitespace only', () => {
    expect(
      videoPageUrlOfTab({
        __ytUrl: '   ',
        url: 'https://example.com/from-url',
        pendingUrl: 'https://example.com/pending',
      }),
    ).toBe('');
    expect(
      videoPageUrlOfTab({
        __ytUrl: '',
        url: ' \t\n ',
        pendingUrl: 'https://example.com/pending',
      }),
    ).toBe('');
    expect(videoPageUrlOfTab({ pendingUrl: '   ' })).toBe('');
    expect(videoPageUrlOfTab({ url: '　' })).toBe('');
  });

  it('trims surrounding whitespace but preserves inner content', () => {
    expect(videoPageUrlOfTab({ pendingUrl: '  https://example.com/p  ' })).toBe(
      'https://example.com/p',
    );
    expect(videoPageUrlOfTab({ url: '\thttps://example.com/a b\n' })).toBe(
      'https://example.com/a b',
    );
    expect(videoPageUrlOfTab({ __ytUrl: '  https://example.com/ x ' })).toBe(
      'https://example.com/ x',
    );
  });

  it('stringifies truthy non-string field values', () => {
    expect(videoPageUrlOfTab({ __ytUrl: 12345 })).toBe('12345');
    expect(videoPageUrlOfTab({ url: true })).toBe('true');
    expect(videoPageUrlOfTab({ pendingUrl: 987 })).toBe('987');
  });

  it('preserves fullwidth characters, emoji, and huge values', () => {
    expect(videoPageUrlOfTab({ url: 'https://example.com/ｐａｇｅ' })).toBe(
      'https://example.com/ｐａｇｅ',
    );
    expect(videoPageUrlOfTab({ url: 'https://example.com/watch?x=😀🎬' })).toBe(
      'https://example.com/watch?x=😀🎬',
    );
    const huge = `https://example.com/${'a'.repeat(10000)}`;
    expect(videoPageUrlOfTab({ pendingUrl: huge })).toBe(huge);
    expect(videoPageUrlOfTab({ pendingUrl: `  ${huge}  ` })).toBe(huge);
  });
});

describe('videoCardWrapKey (extra)', () => {
  it('returns empty string for null / undefined / non-object wraps', () => {
    expect(videoCardWrapKey(null)).toBe('');
    expect(videoCardWrapKey(undefined)).toBe('');
    expect(videoCardWrapKey('')).toBe('');
    expect(videoCardWrapKey('sm1')).toBe('');
    expect(videoCardWrapKey(0)).toBe('');
    expect(videoCardWrapKey(123)).toBe('');
    expect(videoCardWrapKey(true)).toBe('');
    expect(videoCardWrapKey(() => {})).toBe('');
  });

  it('returns empty string when neither identityKey nor videoId is usable', () => {
    expect(videoCardWrapKey({})).toBe('');
    expect(videoCardWrapKey([])).toBe('');
    expect(videoCardWrapKey({ videoId: '' })).toBe('');
    expect(videoCardWrapKey({ identityKey: '' })).toBe('');
    expect(videoCardWrapKey({ identityKey: '', videoId: '' })).toBe('');
    expect(videoCardWrapKey({ identityKey: null, videoId: undefined })).toBe('');
    expect(videoCardWrapKey({ identityKey: undefined, videoId: null })).toBe('');
    expect(videoCardWrapKey({ other: 'sm1' })).toBe('');
  });

  it('prefers identityKey over videoId', () => {
    expect(videoCardWrapKey({ identityKey: 'kkvod:test/1', videoId: 'AAAAAAAAAAA' })).toBe(
      'kkvod:test/1',
    );
    expect(videoCardWrapKey({ identityKey: 'twvod:123', videoId: 'sm1' })).toBe('twvod:123');
  });

  it('falls back to videoId when identityKey is falsy', () => {
    expect(videoCardWrapKey({ identityKey: '', videoId: 'sm1' })).toBe('sm1');
    expect(videoCardWrapKey({ identityKey: null, videoId: 'sm1' })).toBe('sm1');
    expect(videoCardWrapKey({ identityKey: undefined, videoId: 'sm1' })).toBe('sm1');
    expect(videoCardWrapKey({ identityKey: 0, videoId: 'sm1' })).toBe('sm1');
    expect(videoCardWrapKey({ identityKey: false, videoId: 'AAAAAAAAAAA' })).toBe(
      'AAAAAAAAAAA',
    );
  });

  it('does not fall back when identityKey is whitespace only', () => {
    expect(videoCardWrapKey({ identityKey: '   ', videoId: 'sm1' })).toBe('');
    expect(videoCardWrapKey({ identityKey: '　', videoId: 'sm1' })).toBe('');
    expect(videoCardWrapKey({ videoId: '   ' })).toBe('');
  });

  it('trims surrounding whitespace but preserves inner content', () => {
    expect(videoCardWrapKey({ videoId: '  sm1  ' })).toBe('sm1');
    expect(videoCardWrapKey({ identityKey: '\tkkvod:test/1\n', videoId: 'sm1' })).toBe(
      'kkvod:test/1',
    );
    expect(videoCardWrapKey({ videoId: 'tw vod:1 2' })).toBe('tw vod:1 2');
  });

  it('stringifies truthy non-string values', () => {
    expect(videoCardWrapKey({ identityKey: 12345, videoId: 'sm1' })).toBe('12345');
    expect(videoCardWrapKey({ videoId: 123 })).toBe('123');
    expect(videoCardWrapKey({ videoId: true })).toBe('true');
  });

  it('preserves fullwidth characters, emoji, and huge values', () => {
    expect(videoCardWrapKey({ videoId: 'ｓｍ１２３' })).toBe('ｓｍ１２３');
    expect(videoCardWrapKey({ videoId: '😀🎬abc' })).toBe('😀🎬abc');
    const huge = 'k'.repeat(10000);
    expect(videoCardWrapKey({ videoId: huge })).toBe(huge);
    expect(videoCardWrapKey({ identityKey: `  ${huge}  `, videoId: 'sm1' })).toBe(huge);
  });
});

describe('videoCardWrapMatchesIdentity (extra)', () => {
  const ytIdentity = { service: 'youtube', videoId: 'AAAAAAAAAAA', key: 'AAAAAAAAAAA' };
  const nicoIdentity = { service: 'niconico', videoId: 'sm1', key: 'sm1' };

  it('returns false when identity is missing or has no key', () => {
    const wrap = { videoId: 'AAAAAAAAAAA' };
    expect(videoCardWrapMatchesIdentity(wrap, null, 'youtube')).toBe(false);
    expect(videoCardWrapMatchesIdentity(wrap, undefined, 'youtube')).toBe(false);
    expect(videoCardWrapMatchesIdentity(wrap, '', 'youtube')).toBe(false);
    expect(videoCardWrapMatchesIdentity(wrap, 123, 'youtube')).toBe(false);
    expect(videoCardWrapMatchesIdentity(wrap, {}, 'youtube')).toBe(false);
    expect(
      videoCardWrapMatchesIdentity(wrap, { service: 'youtube', videoId: 'AAAAAAAAAAA' }, 'youtube'),
    ).toBe(false);
    expect(
      videoCardWrapMatchesIdentity(
        wrap,
        { service: 'youtube', videoId: 'AAAAAAAAAAA', key: '' },
        'youtube',
      ),
    ).toBe(false);
    expect(
      videoCardWrapMatchesIdentity(
        wrap,
        { service: 'youtube', videoId: 'AAAAAAAAAAA', key: null },
        'youtube',
      ),
    ).toBe(false);
    expect(
      videoCardWrapMatchesIdentity(
        wrap,
        { service: 'youtube', videoId: 'AAAAAAAAAAA', key: 0 },
        'youtube',
      ),
    ).toBe(false);
    expect(
      videoCardWrapMatchesIdentity(wrap, { service: 'youtube', key: false }, 'youtube'),
    ).toBe(false);
  });

  it('returns false when wrap is missing, non-object, or has an empty key', () => {
    expect(videoCardWrapMatchesIdentity(null, ytIdentity, 'youtube')).toBe(false);
    expect(videoCardWrapMatchesIdentity(undefined, ytIdentity, 'youtube')).toBe(false);
    expect(videoCardWrapMatchesIdentity('', ytIdentity, 'youtube')).toBe(false);
    expect(videoCardWrapMatchesIdentity('AAAAAAAAAAA', ytIdentity, 'youtube')).toBe(false);
    expect(videoCardWrapMatchesIdentity(123, ytIdentity, 'youtube')).toBe(false);
    expect(videoCardWrapMatchesIdentity(true, ytIdentity, 'youtube')).toBe(false);
    expect(videoCardWrapMatchesIdentity({}, ytIdentity, 'youtube')).toBe(false);
    expect(videoCardWrapMatchesIdentity([], ytIdentity, 'youtube')).toBe(false);
    expect(videoCardWrapMatchesIdentity({ videoId: '' }, ytIdentity, 'youtube')).toBe(false);
    expect(videoCardWrapMatchesIdentity({ videoId: '   ' }, ytIdentity, 'youtube')).toBe(false);
    expect(
      videoCardWrapMatchesIdentity({ identityKey: '', videoId: '' }, ytIdentity, 'youtube'),
    ).toBe(false);
  });

  it('matches only on exact key equality after trimming the wrap key', () => {
    expect(videoCardWrapMatchesIdentity({ videoId: 'AAAAAAAAAAA' }, ytIdentity, 'youtube')).toBe(
      true,
    );
    expect(videoCardWrapMatchesIdentity({ videoId: '  AAAAAAAAAAA  ' }, ytIdentity, 'youtube')).toBe(
      true,
    );
    expect(videoCardWrapMatchesIdentity({ videoId: 'AAAAAAAAAAB' }, ytIdentity, 'youtube')).toBe(
      false,
    );
    expect(videoCardWrapMatchesIdentity({ videoId: 'aaaaaaaaaaa' }, ytIdentity, 'youtube')).toBe(
      false,
    );
    expect(videoCardWrapMatchesIdentity({ videoId: 'AAAAAAAAAA' }, ytIdentity, 'youtube')).toBe(
      false,
    );
  });

  it('does not trim identity.key', () => {
    const spaced = { service: 'youtube', videoId: 'AAAAAAAAAAA', key: ' AAAAAAAAAAA ' };
    expect(videoCardWrapMatchesIdentity({ videoId: 'AAAAAAAAAAA' }, spaced, 'youtube')).toBe(
      false,
    );
    expect(
      videoCardWrapMatchesIdentity({ videoId: '  AAAAAAAAAAA  ' }, spaced, 'youtube'),
    ).toBe(false);
    const trailing = { service: 'niconico', videoId: 'sm1', key: 'sm1 ' };
    expect(videoCardWrapMatchesIdentity({ videoId: 'sm1' }, trailing, 'niconico')).toBe(false);
  });

  it('compares keys with strict type equality', () => {
    const numericKey = { service: 'youtube', videoId: '123', key: 123 };
    expect(videoCardWrapMatchesIdentity({ videoId: '123' }, numericKey, 'youtube')).toBe(false);
    expect(videoCardWrapMatchesIdentity({ videoId: 123 }, numericKey, 'youtube')).toBe(false);
  });

  it('uses wrap identityKey in preference to wrap videoId', () => {
    const kickIdentity = { service: 'kick', videoId: 'kkvod:test/1', key: 'kkvod:test/1' };
    const wrap = { identityKey: 'kkvod:test/1', videoId: 'AAAAAAAAAAA' };
    expect(videoCardWrapMatchesIdentity(wrap, kickIdentity, 'vod')).toBe(true);
    expect(videoCardWrapMatchesIdentity(wrap, ytIdentity, 'vod')).toBe(false);
    expect(videoCardWrapMatchesIdentity(wrap, ytIdentity, 'unknown')).toBe(false);
    expect(
      videoCardWrapMatchesIdentity(
        { identityKey: '', videoId: 'AAAAAAAAAAA' },
        ytIdentity,
        'youtube',
      ),
    ).toBe(true);
    expect(
      videoCardWrapMatchesIdentity(
        { identityKey: '   ', videoId: 'AAAAAAAAAAA' },
        ytIdentity,
        'youtube',
      ),
    ).toBe(false);
  });

  it('enforces the youtube slot strictly', () => {
    expect(videoCardWrapMatchesIdentity({ videoId: 'sm1' }, nicoIdentity, 'youtube')).toBe(false);
    expect(
      videoCardWrapMatchesIdentity(
        { videoId: 'twvod:123' },
        { service: 'twitch', videoId: 'twvod:123', key: 'twvod:123' },
        'youtube',
      ),
    ).toBe(false);
    expect(
      videoCardWrapMatchesIdentity(
        { videoId: 'AAAAAAAAAAA' },
        { service: 'YouTube', videoId: 'AAAAAAAAAAA', key: 'AAAAAAAAAAA' },
        'youtube',
      ),
    ).toBe(false);
    expect(
      videoCardWrapMatchesIdentity(
        { videoId: 'AAAAAAAAAAA' },
        { service: ' youtube', videoId: 'AAAAAAAAAAA', key: 'AAAAAAAAAAA' },
        'youtube',
      ),
    ).toBe(false);
    expect(
      videoCardWrapMatchesIdentity(
        { videoId: 'AAAAAAAAAAA' },
        { videoId: 'AAAAAAAAAAA', key: 'AAAAAAAAAAA' },
        'youtube',
      ),
    ).toBe(false);
  });

  it('enforces the niconico slot strictly', () => {
    expect(videoCardWrapMatchesIdentity({ videoId: 'AAAAAAAAAAA' }, ytIdentity, 'niconico')).toBe(
      false,
    );
    expect(
      videoCardWrapMatchesIdentity(
        { videoId: 'twvod:123' },
        { service: 'twitch', videoId: 'twvod:123', key: 'twvod:123' },
        'niconico',
      ),
    ).toBe(false);
    expect(
      videoCardWrapMatchesIdentity(
        { videoId: 'sm1' },
        { service: 'Niconico', videoId: 'sm1', key: 'sm1' },
        'niconico',
      ),
    ).toBe(false);
    expect(
      videoCardWrapMatchesIdentity(
        { videoId: 'sm1' },
        { service: 'niconico ', videoId: 'sm1', key: 'sm1' },
        'niconico',
      ),
    ).toBe(false);
  });

  it('accepts every VOD_VIDEO_SERVICES service in the vod slot', () => {
    for (const service of [
      'twitch',
      'kick',
      'twitcasting',
      'abema',
      'tiktok',
      'showroom',
      'mixch',
      'whowatch',
    ]) {
      const identity = { service, videoId: 'twvod:123', key: 'twvod:123' };
      expect(videoCardWrapMatchesIdentity({ videoId: 'twvod:123' }, identity, 'vod')).toBe(true);
      expect(videoCardWrapMatchesIdentity({ videoId: 'twvod:124' }, identity, 'vod')).toBe(false);
      expect(videoCardWrapMatchesIdentity({ videoId: 'twvod:123' }, identity, 'youtube')).toBe(
        false,
      );
      expect(videoCardWrapMatchesIdentity({ videoId: 'twvod:123' }, identity, 'niconico')).toBe(
        false,
      );
    }
  });

  it('rejects non-VOD services in the vod slot', () => {
    expect(videoCardWrapMatchesIdentity({ videoId: 'AAAAAAAAAAA' }, ytIdentity, 'vod')).toBe(
      false,
    );
    expect(videoCardWrapMatchesIdentity({ videoId: 'sm1' }, nicoIdentity, 'vod')).toBe(false);
    for (const service of ['', 'Twitch', ' twitch', 'twitch ', 'unknown', 'vod', 'youtube2']) {
      const identity = { service, videoId: 'twvod:123', key: 'twvod:123' };
      expect(videoCardWrapMatchesIdentity({ videoId: 'twvod:123' }, identity, 'vod')).toBe(false);
    }
    expect(
      videoCardWrapMatchesIdentity(
        { videoId: 'twvod:123' },
        { videoId: 'twvod:123', key: 'twvod:123' },
        'vod',
      ),
    ).toBe(false);
  });

  it('applies no service restriction for unknown slot values', () => {
    const twitchIdentity = { service: 'twitch', videoId: 'twvod:123', key: 'twvod:123' };
    for (const slot of ['unknown', '', 'VOD', 'Youtube', ' vod', 'vod ', 'archive', null, undefined, 0]) {
      expect(videoCardWrapMatchesIdentity({ videoId: 'AAAAAAAAAAA' }, ytIdentity, slot)).toBe(
        true,
      );
      expect(videoCardWrapMatchesIdentity({ videoId: 'sm1' }, nicoIdentity, slot)).toBe(true);
      expect(videoCardWrapMatchesIdentity({ videoId: 'twvod:123' }, twitchIdentity, slot)).toBe(
        true,
      );
      expect(videoCardWrapMatchesIdentity({ videoId: 'nope' }, ytIdentity, slot)).toBe(false);
    }
    expect(
      videoCardWrapMatchesIdentity(
        { videoId: 'sm1' },
        { videoId: 'sm1', key: 'sm1' },
        'something-else',
      ),
    ).toBe(true);
  });

  it('handles fullwidth, emoji, and huge keys exactly', () => {
    const fullwidth = { service: 'niconico', videoId: 'ｓｍ１', key: 'ｓｍ１' };
    expect(videoCardWrapMatchesIdentity({ videoId: 'ｓｍ１' }, fullwidth, 'niconico')).toBe(true);
    expect(videoCardWrapMatchesIdentity({ videoId: 'sm1' }, fullwidth, 'niconico')).toBe(false);

    const emoji = { service: 'youtube', videoId: '😀🎬', key: '😀🎬' };
    expect(videoCardWrapMatchesIdentity({ videoId: '😀🎬' }, emoji, 'youtube')).toBe(true);
    expect(videoCardWrapMatchesIdentity({ videoId: '😀' }, emoji, 'youtube')).toBe(false);

    const hugeKey = 'h'.repeat(10000);
    const hugeIdentity = { service: 'youtube', videoId: hugeKey, key: hugeKey };
    expect(videoCardWrapMatchesIdentity({ videoId: hugeKey }, hugeIdentity, 'youtube')).toBe(
      true,
    );
    expect(
      videoCardWrapMatchesIdentity({ videoId: `${hugeKey}h` }, hugeIdentity, 'youtube'),
    ).toBe(false);
    expect(
      videoCardWrapMatchesIdentity({ identityKey: hugeKey, videoId: 'sm1' }, hugeIdentity, 'youtube'),
    ).toBe(true);
  });
});
