import { describe, expect, it } from 'vitest';
import {
  parseTwitchVodFromUrl,
  parseKickVodFromUrl,
  parseTwitcastingMovieFromUrl,
  parseAbemaEpisodeFromUrl,
  parseTiktokVideoFromUrl,
  parseShowroomPremiumLiveFromUrl,
  parseMixchArchiveFromUrl,
  parseWhowatchArchiveFromUrl,
  vodWatchPageFromUrl,
  venueVideoPageFromUrl,
  isVodVideoWatchUrl,
  vodPageHrefFromPageKey,
  vodIdentityFromPageKey,
} from './vodWatchUrl.js';
import { parseTwChannelFromUrl } from '../twitch/twIrcParse.js';
import { parseKickChannelFromUrl } from '../kick/kickChatParse.js';
import { parseTcUserFromUrl } from '../twitcasting/tcParse.js';
import { parseTtUniqueIdFromUrl } from '../tiktok/ttParse.js';
import { parseAbLoginFromUrl } from '../abema/abParse.js';

describe('通常動画（VOD）の URL 判定', () => {
  it('Twitch は /videos/<id> だけを通常動画とし、チャンネル配信はこれまでどおり', () => {
    const vod = parseTwitchVodFromUrl('https://www.twitch.tv/videos/2938022552');
    expect(vod).toMatchObject({ platform: 'twitch', videoId: '2938022552', pageKey: 'twvod:2938022552' });
    expect(parseTwitchVodFromUrl('https://www.twitch.tv/kimito_link')).toBeNull();
    expect(parseTwitchVodFromUrl('https://www.twitch.tv/videos')).toBeNull();
    expect(parseTwChannelFromUrl('https://www.twitch.tv/videos/2938022552')).toBe('');
    expect(parseTwChannelFromUrl('https://www.twitch.tv/kimito_link')).toBe('kimito_link');
  });

  it('Kick は /<ch>/videos/<id> だけ（一覧 /videos は対象外）。実測の ULID も受ける', () => {
    const vod = parseKickVodFromUrl('https://kick.com/xqc/videos/01a20f53-0dd8-717a-9448-de51354741b0');
    expect(vod).toMatchObject({
      platform: 'kick',
      videoId: '01a20f53-0dd8-717a-9448-de51354741b0',
      ownerId: 'xqc',
      pageKey: 'kkvod:xqc/01a20f53-0dd8-717a-9448-de51354741b0',
    });
    expect(parseKickVodFromUrl('https://kick.com/xqc/videos/140060512')).toMatchObject({ videoId: '140060512' });
    expect(parseKickVodFromUrl('https://kick.com/xqc/videos')).toBeNull();
    expect(parseKickVodFromUrl('https://kick.com/xqc')).toBeNull();
    expect(parseKickChannelFromUrl('https://kick.com/xqc/videos/01a20f53-0dd8-717a-9448-de51354741b0')).toBe('');
    expect(parseKickChannelFromUrl('https://kick.com/xqc')).toBe('xqc');
  });

  it('ツイキャスは /<user>/movie/<id> だけ。配信者ページはこれまでどおり空', () => {
    const vod = parseTwitcastingMovieFromUrl('https://twitcasting.tv/romi_lele/movie/843382496');
    expect(vod).toMatchObject({ platform: 'twitcasting', videoId: '843382496', ownerId: 'romi_lele', pageKey: 'tcmov:romi_lele/843382496' });
    expect(parseTcUserFromUrl('https://twitcasting.tv/romi_lele/movie/843382496')).toBe('');
    expect(parseTcUserFromUrl('https://twitcasting.tv/romi_lele')).toBe('romi_lele');
  });

  it('ABEMA は /video/episode/<id> を通常動画にする。放送中・イベントは対象外', () => {
    const vod = parseAbemaEpisodeFromUrl('https://abema.tv/video/episode/194-25_s2_p1?t=1');
    expect(vod).toMatchObject({ platform: 'abema', videoId: '194-25_s2_p1', pageKey: 'abep:194-25_s2_p1' });
    expect(parseAbemaEpisodeFromUrl('https://abema.tv/now-on-air/abema-news')).toBeNull();
    expect(parseAbemaEpisodeFromUrl('https://abema.tv/live-event/abc-123')).toBeNull();
    // 既存の login 変換は変えない（content 側でエピソードだけライブ開始しない）
    expect(parseAbLoginFromUrl('https://abema.tv/video/episode/194-25_s2_p1?t=1')).toBe('p-194-25_s2_p1');
    expect(parseAbLoginFromUrl('https://abema.tv/now-on-air/abema-news')).toBe('n-abema-news');
  });

  it('TikTok は /@user/video/<id> だけ。ライブ配信 /live は対象外', () => {
    const vod = parseTiktokVideoFromUrl('https://www.tiktok.com/@example_user/video/7282612548646554922');
    expect(vod).toMatchObject({ platform: 'tiktok', videoId: '7282612548646554922', ownerId: 'example_user' });
    expect(parseTiktokVideoFromUrl('https://www.tiktok.com/@example_user/live')).toBeNull();
    expect(parseTtUniqueIdFromUrl('https://www.tiktok.com/@example_user/video/7282612548646554922')).toBe('');
    expect(parseTtUniqueIdFromUrl('https://www.tiktok.com/@example_user/live')).toBe('example_user');
  });

  it('vodWatchPageFromUrl は5サービスだけをまとめ、関係ない URL は null', () => {
    expect(isVodVideoWatchUrl('https://www.youtube.com/watch?v=mlfY1WYFpEc')).toBe(false);
    expect(isVodVideoWatchUrl('https://www.nicovideo.jp/watch/sm9')).toBe(false);
    expect(isVodVideoWatchUrl('https://live.nicovideo.jp/watch/lv351841372')).toBe(false);
    expect(vodWatchPageFromUrl('https://www.twitch.tv/videos/2938022552')?.platform).toBe('twitch');
  });
});

describe('録画・動画の鍵からページ URL', () => {
  it('Twitch / Kick / ツイキャス / ABEMA / TikTok の鍵を公式の視聴 URL に戻す。知らない鍵は空', () => {
    expect(vodPageHrefFromPageKey('twvod:2940252213')).toBe('https://www.twitch.tv/videos/2940252213');
    expect(vodPageHrefFromPageKey('kkvod:xqc/01a20f53-0dd8-717a-9448-de51354741b0')).toBe(
      'https://kick.com/xqc/videos/01a20f53-0dd8-717a-9448-de51354741b0',
    );
    expect(vodPageHrefFromPageKey('tcmov:romi_lele/843382496')).toBe('https://twitcasting.tv/romi_lele/movie/843382496');
    expect(vodPageHrefFromPageKey('abep:194-25_s2_p1')).toBe('https://abema.tv/video/episode/194-25_s2_p1');
    expect(vodPageHrefFromPageKey('ttvid:user.name/12345678901')).toBe('https://www.tiktok.com/@user.name/video/12345678901');
    expect(vodPageHrefFromPageKey('tw.kimito_link.1')).toBe('');
    expect(vodPageHrefFromPageKey('')).toBe('');
  });

  it('鍵からサービスを読み、YouTube の配信キーや空は対象外', () => {
    expect(vodIdentityFromPageKey('twvod:2940252213')).toMatchObject({
      platform: 'twitch', videoId: '2940252213', pageKey: 'twvod:2940252213',
    });
    expect(vodIdentityFromPageKey('kkvod:xqc/01a20f53-0dd8-717a-9448-de51354741b0')?.platform).toBe('kick');
    expect(vodIdentityFromPageKey('tcmov:romi_lele/843382496')?.platform).toBe('twitcasting');
    expect(vodIdentityFromPageKey('abep:194-25_s2_p1')?.platform).toBe('abema');
    expect(vodIdentityFromPageKey('ttvid:user.name/12345678901')?.platform).toBe('tiktok');
    expect(vodIdentityFromPageKey('CKcv9q8A30A')).toBeNull();
    expect(vodIdentityFromPageKey('tw.kimito_link.1')).toBeNull();
    expect(vodIdentityFromPageKey('')).toBeNull();
  });

  it('SHOWROOM は premium_live/<room>/<id> だけを録画とし、ライブ /r/ は対象外', () => {
    const vod = parseShowroomPremiumLiveFromUrl('https://www.showroom-live.com/premium_live/nil_room/m90251');
    expect(vod).toMatchObject({
      platform: 'showroom', videoId: 'm90251', ownerId: 'nil_room', pageKey: 'srpl:nil_room/m90251',
    });
    expect(parseShowroomPremiumLiveFromUrl('https://www.showroom-live.com/r/nil_room')).toBeNull();
    expect(parseShowroomPremiumLiveFromUrl('https://www.showroom-live.com/premium_live/nil_room')).toBeNull();
    expect(vodWatchPageFromUrl('https://www.showroom-live.com/premium_live/nil_room/m90251')?.pageKey).toBe('srpl:nil_room/m90251');
    expect(venueVideoPageFromUrl('https://www.showroom-live.com/premium_live/nil_room/m90251')?.pageKey).toBe('srpl:nil_room/m90251'); // v0.1.2322: 会場のボタンも出す
    expect(vodPageHrefFromPageKey('srpl:nil_room/m90251')).toBe('https://www.showroom-live.com/premium_live/nil_room/m90251');
  });

  it('ミクチャは live_archives の 1 本と公式番組の個別だけ。一覧とライブは対象外', () => {
    const vod = parseMixchArchiveFromUrl('https://mixch.tv/u/17526391/live_archives/987654321');
    expect(vod).toMatchObject({
      platform: 'mixch', videoId: '987654321', ownerId: '17526391', pageKey: 'mxarc:17526391/987654321',
    });
    expect(parseMixchArchiveFromUrl('https://mixch.tv/u/17526391/live_archives')).toBeNull();
    expect(parseMixchArchiveFromUrl('https://mixch.tv/u/17526391/live')).toBeNull();
    expect(parseMixchArchiveFromUrl('https://mixch.tv/official/archive/series')).toBeNull();
    expect(parseMixchArchiveFromUrl('https://mixch.tv/official/archive/abc123')).toMatchObject({
      platform: 'mixch', videoId: 'abc123', pageKey: 'mxoff:abc123',
    });
    expect(vodPageHrefFromPageKey('mxarc:17526391/987654321')).toBe('https://mixch.tv/u/17526391/live_archives/987654321');
    expect(vodPageHrefFromPageKey('mxoff:abc123')).toBe('https://mixch.tv/official/archive/abc123');
    expect(venueVideoPageFromUrl('https://mixch.tv/u/17526391/live_archives/987654321')?.pageKey).toBe('mxarc:17526391/987654321'); // v0.1.2322: 会場のボタンも出す
  });

  it('ミクチャのムービー(/m/<id>)は動画・会場の対象になり、空パスや深いパスは対象外', () => {
    const mov = parseMixchArchiveFromUrl('https://mixch.tv/m/HNnBL3fV');
    expect(mov).toMatchObject({
      platform: 'mixch', videoId: 'HNnBL3fV', ownerId: '', pageKey: 'mxmov:HNnBL3fV',
    });
    expect(parseMixchArchiveFromUrl('https://www.mixch.tv/m/HNnBL3fV/')).toMatchObject({
      platform: 'mixch', videoId: 'HNnBL3fV', pageKey: 'mxmov:HNnBL3fV',
    });
    expect(parseMixchArchiveFromUrl('https://mixch.tv/m')).toBeNull();
    expect(parseMixchArchiveFromUrl('https://mixch.tv/m/')).toBeNull();
    expect(parseMixchArchiveFromUrl('https://mixch.tv/m/HNnBL3fV/comments')).toBeNull();
    expect(vodPageHrefFromPageKey('mxmov:HNnBL3fV')).toBe('https://mixch.tv/m/HNnBL3fV');
    expect(venueVideoPageFromUrl('https://mixch.tv/m/HNnBL3fV')?.pageKey).toBe('mxmov:HNnBL3fV');
  });

  it('ふわっちは /archives/<id> だけを受け皿にし、ライブ /viewer/ は対象外', () => {
    const vod = parseWhowatchArchiveFromUrl('https://whowatch.tv/archives/12345');
    expect(vod).toMatchObject({ platform: 'whowatch', videoId: '12345', pageKey: 'wwarc:12345' });
    expect(parseWhowatchArchiveFromUrl('https://whowatch.tv/archives')).toBeNull();
    expect(parseWhowatchArchiveFromUrl('https://whowatch.tv/viewer/12345')).toBeNull();
    expect(vodWatchPageFromUrl('https://whowatch.tv/viewer/12345')).toBeNull();
    expect(venueVideoPageFromUrl('https://whowatch.tv/archives/12345')?.pageKey).toBe('wwarc:12345'); // v0.1.2322: 会場のボタンも出す
    expect(vodPageHrefFromPageKey('wwarc:12345')).toBe('https://whowatch.tv/archives/12345');
  });
});
