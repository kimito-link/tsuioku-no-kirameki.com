import { describe, expect, it } from 'vitest';
import {
  VENUE_VIDEO_PLATFORMS,
  VOD_WATCH_PLATFORMS,
  venueVideoPageFromUrl,
  venueVideoSummarySeed,
  vodIdentityFromPageKey,
  vodPageHrefFromPageKey,
  vodWatchPageFromUrl,
} from './vodWatchUrl.js';

// 全サービスの録画・動画の鍵。ownerId が無いサービスは ''。
const ROUND_TRIPS = [
  {
    pageKey: 'twvod:123456',
    platform: 'twitch',
    videoId: '123456',
    ownerId: '',
    href: 'https://www.twitch.tv/videos/123456',
  },
  {
    pageKey: 'kkvod:sample_chan/abcde-1234',
    platform: 'kick',
    videoId: 'abcde-1234',
    ownerId: 'sample_chan',
    href: 'https://kick.com/sample_chan/videos/abcde-1234',
  },
  {
    pageKey: 'tcmov:sample_user/99',
    platform: 'twitcasting',
    videoId: '99',
    ownerId: 'sample_user',
    href: 'https://twitcasting.tv/sample_user/movie/99',
  },
  {
    pageKey: 'abep:sample-1_ep2',
    platform: 'abema',
    videoId: 'sample-1_ep2',
    ownerId: '',
    href: 'https://abema.tv/video/episode/sample-1_ep2',
  },
  {
    pageKey: 'ttvid:sample.user/12345678901',
    platform: 'tiktok',
    videoId: '12345678901',
    ownerId: 'sample.user',
    href: 'https://www.tiktok.com/@sample.user/video/12345678901',
  },
  {
    pageKey: 'srpl:sample_room/m90251',
    platform: 'showroom',
    videoId: 'm90251',
    ownerId: 'sample_room',
    href: 'https://www.showroom-live.com/premium_live/sample_room/m90251',
  },
  {
    pageKey: 'mxarc:12345678/987654321',
    platform: 'mixch',
    videoId: '987654321',
    ownerId: '12345678',
    href: 'https://mixch.tv/u/12345678/live_archives/987654321',
  },
  {
    pageKey: 'mxoff:abc123',
    platform: 'mixch',
    videoId: 'abc123',
    ownerId: '',
    href: 'https://mixch.tv/official/archive/abc123',
  },
  {
    pageKey: 'mxmov:HNnBL3fV',
    platform: 'mixch',
    videoId: 'HNnBL3fV',
    ownerId: '',
    href: 'https://mixch.tv/m/HNnBL3fV',
  },
  {
    pageKey: 'wwarc:12345',
    platform: 'whowatch',
    videoId: '12345',
    ownerId: '',
    href: 'https://whowatch.tv/archives/12345',
  },
];

describe('録画・動画の鍵 → URL → 鍵の往復', () => {
  it.each(ROUND_TRIPS)(
    '$pageKey は $platform の URL になり、戻すと同じ鍵になる',
    ({ pageKey, platform, videoId, ownerId, href }) => {
      expect(vodIdentityFromPageKey(pageKey)).toEqual({ platform, videoId, pageKey, ownerId });
      expect(vodPageHrefFromPageKey(pageKey)).toBe(href);
      expect(vodWatchPageFromUrl(href)).toMatchObject({ platform, videoId, pageKey, ownerId });
      // 会場を出すサービスは録画・動画の全サービスを含むので、こちらでも同じ鍵になる
      expect(venueVideoPageFromUrl(href)).toMatchObject({ platform, videoId, pageKey, ownerId });
    },
  );

  it('鍵の前後の空白は落として読む', () => {
    expect(vodIdentityFromPageKey('  twvod:123456\n')).toEqual({
      platform: 'twitch',
      videoId: '123456',
      pageKey: 'twvod:123456',
      ownerId: '',
    });
    expect(vodPageHrefFromPageKey('\twwarc:12345 ')).toBe('https://whowatch.tv/archives/12345');
  });
});

describe('録画・動画でない鍵', () => {
  it.each([
    'mxoff:series', // 公式番組の一覧であって、個別の動画ではない
    'mxoff:SERIES',
    'lv123456', // ライブの鍵
    'sm12345', // ニコニコ動画の鍵は録画の鍵ではない
    '',
    '   ',
    null,
    undefined,
  ])('%s は null / 空文字', (key) => {
    expect(vodIdentityFromPageKey(key)).toBeNull();
    expect(vodPageHrefFromPageKey(key)).toBe('');
  });

  it.each([
    'twvod:1234', // 数字が短すぎる
    'kkvod:sample_chan/ab1', // 動画 id が短すぎる
    'ttvid:a/12345678901', // 所有者 id が短すぎる
    'abep:-sample', // 先頭は英数字だけ
    'tcmov:sample_user/abc', // 録画 id は数字だけ
  ])('形が合わない鍵 %s は null / 空文字', (key) => {
    expect(vodIdentityFromPageKey(key)).toBeNull();
    expect(vodPageHrefFromPageKey(key)).toBe('');
  });
});

describe('venueVideoPageFromUrl とニコニコ動画・YouTube', () => {
  it('ニコニコ動画の通常動画は会場だけに出て、録画としては読まない', () => {
    const href = 'https://www.nicovideo.jp/watch/sm12345';
    expect(venueVideoPageFromUrl(href)).toEqual({
      platform: 'niconico',
      videoId: 'sm12345',
      pageKey: 'sm12345',
      ownerId: '',
      href,
    });
    expect(vodWatchPageFromUrl(href)).toBeNull();
  });

  it('YouTube とニコニコ生放送はどちらでも null', () => {
    const youtube = 'https://www.youtube.com/watch?v=sample12345';
    expect(venueVideoPageFromUrl(youtube)).toBeNull();
    expect(vodWatchPageFromUrl(youtube)).toBeNull();

    const live = 'https://live.nicovideo.jp/watch/lv123456';
    expect(venueVideoPageFromUrl(live)).toBeNull();
    expect(vodWatchPageFromUrl(live)).toBeNull();
  });

  it.each(['', null, undefined])('空の URL %s はどちらでも null', (raw) => {
    expect(venueVideoPageFromUrl(raw)).toBeNull();
    expect(vodWatchPageFromUrl(raw)).toBeNull();
  });
});

describe('venueVideoSummarySeed', () => {
  it('まとめがあれば、ライブの鍵でもそのまとめをそのまま返す', () => {
    const summary = { contentKind: 'live', isLive: true, recordedCount: 12 };
    expect(venueVideoSummarySeed('lv123456', { lv123456: summary }, null)).toBe(summary);
    // kind 'video' のカードよりまとめが優先される
    expect(
      venueVideoSummarySeed('lv123456', { lv123456: summary }, { card: { kind: 'video' } }),
    ).toBe(summary);
  });

  it('まとめが無くても録画の鍵なら動画として始める', () => {
    const seed = { contentKind: 'video', isLive: false };
    expect(venueVideoSummarySeed('twvod:123456', null, null)).toEqual(seed);
    expect(venueVideoSummarySeed('mxoff:abc123', {}, undefined)).toEqual(seed);
    // まとめの欄が空（null）なら、無いものとして種を作る
    expect(venueVideoSummarySeed('wwarc:12345', { 'wwarc:12345': null }, null)).toEqual(seed);
  });

  it("kind 'video' のカードなら、録画の鍵でなくても動画として始める", () => {
    expect(venueVideoSummarySeed('lv123456', null, { card: { kind: 'video' } })).toEqual({
      contentKind: 'video',
      isLive: false,
    });
  });

  it('まとめも録画の鍵も動画カードも無ければ null', () => {
    expect(venueVideoSummarySeed('lv123456', null, null)).toBeNull();
    expect(venueVideoSummarySeed('lv123456', {}, { card: { kind: 'live' } })).toBeNull();
    expect(venueVideoSummarySeed('mxoff:series', null, null)).toBeNull();
    expect(venueVideoSummarySeed('', null, { card: {} })).toBeNull();
    expect(venueVideoSummarySeed(null, 'まとめではない', null)).toBeNull();
  });
});

describe('会場を出すサービスの並び', () => {
  it('VENUE_VIDEO_PLATFORMS は VOD_WATCH_PLATFORMS に niconico を足した並び', () => {
    expect(VOD_WATCH_PLATFORMS).toEqual([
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
    expect(VENUE_VIDEO_PLATFORMS).toEqual([...VOD_WATCH_PLATFORMS, 'niconico']);
    expect(VENUE_VIDEO_PLATFORMS).toEqual([
      'twitch',
      'kick',
      'twitcasting',
      'abema',
      'tiktok',
      'showroom',
      'mixch',
      'whowatch',
      'instagram',
      'niconico',
    ]);
    expect(Object.isFrozen(VOD_WATCH_PLATFORMS)).toBe(true);
    expect(Object.isFrozen(VENUE_VIDEO_PLATFORMS)).toBe(true);
  });
});
