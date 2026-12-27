// v0.1.2322(りんく 12-01「ニコニコ動画だと会場モードがでてない」「すべてのぷらっとふぉーむぬけもれなくやって」):
//   「🏟 会場モード」のボタン(視聴ページの中の会場)を、対応している全サービスの動画・アーカイブ・ライブのページに出す決まりを固定する。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  VOD_WATCH_PLATFORMS,
  VENUE_VIDEO_PLATFORMS,
  venueVideoPageFromUrl,
  vodWatchPageFromUrl,
} from './vodWatchUrl.js';
import { VOD_VIDEO_SERVICES, videoIdentityFromUrl } from './videoIdentity.js';
import { needsYtVenue } from '../youtube/ytVenueBoot.js';
import { needsNicoEngineFrame } from '../nicoEngineBoot.js';
import { venuePagePlatformId } from '../platform/venuePagePlatform.js';
import { ytMergedStorageKey, YT_MERGED_SHARED_KEYS } from '../youtube/ytMergedIsolation.js';
import {
  VIDEO_WATCH_CARD_KEYS,
  KEY_YT_VIDEO_WATCH_CARD,
  KEY_NICO_VIDEO_WATCH_CARD,
  KEY_VOD_VIDEO_WATCH_CARD,
  KEY_NICO_CHANNEL_COMMENTERS,
} from '../storageKeys.js';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

/** サービス × ページの種類(りんくの実機で確かめる表と同じ並び)。ニコ生のライブだけは記録エンジン(content.js)の会場 */
const VIDEO_PAGES = [
  ['youtube', 'https://www.youtube.com/watch?v=PqJNc9KVIZE'],
  ['youtube', 'https://www.youtube.com/shorts/3V9uNVrIhfg'],
  ['niconico', 'https://www.nicovideo.jp/watch/sm26391854'],
  ['niconico', 'https://www.nicovideo.jp/watch/so38016254'],
  ['twitch', 'https://www.twitch.tv/videos/2946030685'],
  ['kick', 'https://kick.com/yokoyamamidori/videos/01a22fc2-9cc8-73b0-b504-aa87d2a8e9f9'],
  ['twitcasting', 'https://twitcasting.tv/c:kutuna_/movie/843552564'],
  ['showroom', 'https://www.showroom-live.com/premium_live/nil_room/m90251'],
  ['abema', 'https://abema.tv/video/episode/19-174_s1_p1'],
  ['mixch', 'https://mixch.tv/u/17526391/live_archives/987654321'],
  ['mixch', 'https://mixch.tv/official/archive/2700'],
  ['tiktok', 'https://www.tiktok.com/@kajisac_room/video/7712815446562491669'],
  ['whowatch', 'https://whowatch.tv/archives/77835643'],
];
const LIVE_PAGES = [
  ['youtube', 'https://www.youtube.com/watch?v=jfKfPfyJRdk'],
  ['youtube', 'https://www.youtube.com/live/jfKfPfyJRdk'],
  ['twitch', 'https://www.twitch.tv/k4sen'],
  ['kick', 'https://kick.com/yokoyamamidori'],
  ['showroom', 'https://www.showroom-live.com/r/8081a10222508'],
  ['abema', 'https://abema.tv/now-on-air/abema-news'],
  ['mixch', 'https://mixch.tv/u/19024635/live'],
  ['tiktok', 'https://www.tiktok.com/@musubisu.jp/live'],
  ['whowatch', 'https://whowatch.tv/viewer/78172731'],
];

describe('会場モードのボタン: 全サービスの動画・アーカイブのページ (v0.1.2322)', () => {
  it.each(VIDEO_PAGES)('%s の動画・アーカイブ %s に会場を載せる', (_svc, url) => {
    expect(needsYtVenue(url)).toBe(true);
  });

  it.each(VIDEO_PAGES.filter(([s]) => s !== 'youtube'))('%s の動画 %s は動画の鍵(横の欄と同じ鍵)で会場を開く', (svc, url) => {
    const page = venueVideoPageFromUrl(url);
    expect(page?.platform).toBe(svc);
    // 書く側(ページの入口)と読む側(会場)の鍵が1つ(videoIdentityFromUrl)
    expect(page?.pageKey).toBe(videoIdentityFromUrl(url)?.key);
  });

  it('録画として読めるサービスは全部、会場のボタンも出す(足し忘れが起きない形)', () => {
    for (const p of VOD_WATCH_PLATFORMS) expect(VENUE_VIDEO_PLATFORMS).toContain(p);
    expect([...VOD_WATCH_PLATFORMS].sort()).toEqual([...VOD_VIDEO_SERVICES].sort());
    expect(VENUE_VIDEO_PLATFORMS).toContain('niconico');
  });

  it('ミクチャのアーカイブは配信(/live)と取り違えず、アーカイブの鍵で開く', () => {
    expect(venueVideoPageFromUrl('https://mixch.tv/u/17526391/live_archives/987654321')?.pageKey).toBe('mxarc:17526391/987654321');
    expect(venueVideoPageFromUrl('https://mixch.tv/u/19024635/live')).toBe(null);
  });

  it('ミクチャのムービー(/m/<id>)も会場のボタンと動画の鍵で開く', () => {
    const url = 'https://mixch.tv/m/HNnBL3fV';
    expect(needsYtVenue(url)).toBe(true);
    expect(venueVideoPageFromUrl(url)?.pageKey).toBe('mxmov:HNnBL3fV');
    expect(videoIdentityFromUrl(url)?.key).toBe('mxmov:HNnBL3fV');
  });

  it('ニコニコ動画: 動画のページだけ(ニコ生・一覧・トップは対象外)・記録エンジンは今まで通り載せない', () => {
    expect(venueVideoPageFromUrl('https://www.nicovideo.jp/watch/sm9')).toMatchObject({ platform: 'niconico', videoId: 'sm9', pageKey: 'sm9' });
    expect(venueVideoPageFromUrl('https://live.nicovideo.jp/watch/lv351927475')).toBe(null);
    expect(venueVideoPageFromUrl('https://www.nicovideo.jp/')).toBe(null);
    expect(venueVideoPageFromUrl('https://www.nicovideo.jp/ranking')).toBe(null);
    expect(needsYtVenue('https://live.nicovideo.jp/watch/lv351927475')).toBe(false);
    expect(needsNicoEngineFrame('https://www.nicovideo.jp/watch/sm9', { isTop: true })).toBe(false);
    expect(vodWatchPageFromUrl('https://www.nicovideo.jp/watch/sm9')).toBe(null);
  });
});

describe('会場モードのボタン: 全サービスのライブのページ (変えない)', () => {
  it.each(LIVE_PAGES)('%s のライブ %s に会場を載せる(録画の鍵は使わない)', (_svc, url) => {
    expect(needsYtVenue(url)).toBe(true);
    expect(venueVideoPageFromUrl(url)).toBe(null);
  });
  it('ニコ生のライブは記録エンジン(content.js)の会場のまま', () => {
    expect(needsNicoEngineFrame('https://live.nicovideo.jp/watch/lv351927475', { isTop: true })).toBe(true);
  });
  it('トップや一覧には載せない(低スペックの PC で固まらない)', () => {
    for (const url of ['https://www.youtube.com/', 'https://www.twitch.tv/directory', 'https://kick.com/', 'https://abema.tv/', 'https://www.tiktok.com/explore']) {
      expect(needsYtVenue(url)).toBe(false);
    }
  });
});

describe('入口: どのサービスのページにも会場を頼む口がある', () => {
  const manifest = JSON.parse(read('../../../extension/manifest.json'));
  const bootFiles = new Set(['dist/yt-page-boot.js', 'dist/yt-venue-inline.js', 'dist/content-boot.js']);
  it.each([
    'https://www.youtube.com/', 'https://www.nicovideo.jp/', 'https://www.twitch.tv/', 'https://kick.com/', 'https://twitcasting.tv/',
    'https://www.showroom-live.com/', 'https://abema.tv/', 'https://mixch.tv/', 'https://www.tiktok.com/', 'https://whowatch.tv/',
  ])('%s', (origin) => {
    const host = new URL(origin).hostname;
    const hit = manifest.content_scripts.some((cs) => cs.matches.some((m) => {
      const mh = new URL(m.replace('*.', 'x.').replace(/\*$/, '')).hostname;
      return (mh === host || (m.includes('*.') && host.endsWith(mh.slice(1)))) && cs.js.some((f) => bootFiles.has(f));
    }));
    expect(hit).toBe(true);
  });
  it('ニコ動の入口(content-boot.js)は判定 needsYtVenue だけで、上の枠に1回だけ会場を頼む', () => {
    const boot = read('../../extension/content-boot.js');
    expect(boot).toContain("import { needsYtVenue, showsVenueButton } from '../lib/youtube/ytVenueBoot.js';");
    expect(boot).toContain("file: 'dist/yt-venue-inline.js'");
    expect(boot).toContain('if (root.__NLS_YT_VENUE_BOOT_ASKED__ || !isTop()) return;');
    expect(boot).not.toMatch(/MutationObserver/);
    const bg = read('../../../extension/background.js');
    expect(bg).toMatch(/NLS_BOOT_FILES = new Set\(\[[^\]]*'dist\/yt-venue-inline\.js'/);
  });
});

describe('会場の中: ニコ動を YouTube と取り違えない・カードは1つの並びで読む', () => {
  it('ページのサービス', () => {
    expect(venuePagePlatformId('www.youtube.com')).toBe('youtube');
    expect(venuePagePlatformId('www.nicovideo.jp')).toBe('niconico');
    expect(venuePagePlatformId('www.twitch.tv')).toBe('twitch');
    expect(venuePagePlatformId('twitcasting.tv')).toBe('twitcasting');
  });
  it('動画のカードの置き場は YouTube・ニコ動・録画の3つ', () => {
    expect([...VIDEO_WATCH_CARD_KEYS]).toEqual([KEY_YT_VIDEO_WATCH_CARD, KEY_NICO_VIDEO_WATCH_CARD, KEY_VOD_VIDEO_WATCH_CARD]);
  });
  it('会場・別窓・background・席はこの並びだけを読む(書き分けない)', () => {
    for (const rel of [
      '../../../extension-youtube/src/venue-inline-entry.js',
      '../../../extension-youtube/src/ytVenueStandaloneSources.js',
      '../../extension/venueVideoGrid.js',
    ]) {
      const src = read(rel);
      expect(src).toContain('VIDEO_WATCH_CARD_KEYS');
      expect(src).not.toMatch(/\[KEY_YT_VIDEO_WATCH_CARD, KEY_VOD_VIDEO_WATCH_CARD\]/);
    }
    const bg = read('../../../extension-youtube/src/background-entry.js');
    const ask = bg.slice(bg.indexOf("message.type === 'YT_GET_STREAM_COMMENTS'"), bg.indexOf("message.type === 'YT_GET_EXT_ASSET'"));
    expect(ask).toContain('VIDEO_WATCH_CARD_KEYS.map((k) => bag?.[k])');
  });
  it('ニコ動のページの会場は動画のコメント欄へ書く(2026-12-19)・コメント欄の無い録画は発言の欄を出さない', () => {
    const src = read('../../../extension-youtube/src/venue-inline-entry.js');
    expect(src).toContain("const IS_TWITCH_PAGE = STAT_PLATFORM !== 'youtube';");
    expect(src).toContain('...(venueCanPostHere() ? { postComment: postFromVenue } : {}),');
    expect(src).toContain('if (id) return postVideoComment(document, id.service, text);');
  });
  it('同じページのニコ動の入口の投稿者の索引は仕切らない(「ライブにも来た人」を消さない)', () => {
    expect(YT_MERGED_SHARED_KEYS).toContain(KEY_NICO_CHANNEL_COMMENTERS);
    expect(ytMergedStorageKey(KEY_NICO_CHANNEL_COMMENTERS)).toBe(KEY_NICO_CHANNEL_COMMENTERS);
    expect(ytMergedStorageKey(KEY_NICO_VIDEO_WATCH_CARD)).toBe(KEY_NICO_VIDEO_WATCH_CARD);
    // ほかのキーは今まで通り仕切る
    expect(ytMergedStorageKey('nls_settings_v1')).toBe('ytm:nls_settings_v1');
  });
});
