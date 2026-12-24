// 横の欄は、どのサービスのどのページからどこへ移っても、前面タブのサービスの中身になる(2026-12-24 りんく「POPを開いても反応しません」)。
//   TikTok のおすすめを開いているのに、横の欄に YouTube の動画の記録が残っていた。サービス × ページの種類の全組み合わせで見る。
import { describe, expect, it } from 'vitest';
import { nextSidepanelIframeSrc } from './sidepanelIframeSrc.js';
import { isYtPanelSrc, readYtPanelSite, readYtPanelStreamKey } from './youtube/ytPanelRoute.js';
import { STREAM_PLATFORMS } from './platform/streamPlatform.js';

const NICO_BASE = 'popup.html?inline=1&dock=sidepanel';

/** サービス → ページの種類 → [URL, 焼かれる配信キー('' = 配信なし)] */
const PAGES = {
  niconico: {
    live: ['https://live.nicovideo.jp/watch/lv351841372', 'lv351841372'],
    video: ['https://www.nicovideo.jp/watch/sm9', ''],
    top: ['https://live.nicovideo.jp/', ''],
    videoTop: ['https://www.nicovideo.jp/video_top', ''],
  },
  youtube: {
    live: ['https://www.youtube.com/watch?v=jfKfPfyJRdk', 'yt:jfKfPfyJRdk'],
    shorts: ['https://www.youtube.com/shorts/3V9uNVrIhfg', 'yt:3V9uNVrIhfg'],
    top: ['https://www.youtube.com/', ''],
  },
  twitch: {
    live: ['https://www.twitch.tv/k4sen', 'twitch:k4sen'],
    video: ['https://www.twitch.tv/videos/2946030685', ''],
    top: ['https://www.twitch.tv/', ''],
  },
  kick: {
    live: ['https://kick.com/yokoyamamidori', 'kick:yokoyamamidori'],
    video: ['https://kick.com/yokoyamamidori/videos/01a22fc2-9cc8-73b0-b504-aa87d2a8e9f9', ''],
    top: ['https://kick.com/', ''],
  },
  tiktok: {
    live: ['https://www.tiktok.com/@musubisu.jp/live', 'tiktok:musubisu.jp'],
    video: ['https://www.tiktok.com/@kajisac_room/video/7712815446562491669', ''],
    top: ['https://www.tiktok.com/', ''],
    foryou: ['https://www.tiktok.com/foryou', ''],
    liveTop: ['https://www.tiktok.com/live', ''],
  },
  twitcasting: {
    live: ['https://twitcasting.tv/tj_ajianking', 'twitcasting:tj_ajianking'],
    video: ['https://twitcasting.tv/c:kutuna_/movie/843552564', ''],
    top: ['https://twitcasting.tv/', ''],
  },
  whowatch: {
    live: ['https://whowatch.tv/viewer/78172731', 'whowatch:78172731'],
    video: ['https://whowatch.tv/archives/77835643', ''],
    top: ['https://whowatch.tv/', ''],
  },
  showroom: {
    live: ['https://www.showroom-live.com/r/8081a10222508', 'showroom:8081a10222508'],
    video: ['https://www.showroom-live.com/premium_live/nil_room/m90251', ''],
    top: ['https://www.showroom-live.com/', ''],
  },
  mixch: {
    live: ['https://mixch.tv/u/19024635/live', 'mixch:19024635'],
    video: ['https://mixch.tv/u/17526391/live_archives/987654321', ''],
    top: ['https://mixch.tv/', ''],
  },
  abema: {
    live: ['https://abema.tv/now-on-air/abema-news', 'abema:n-abema-news'],
    video: ['https://abema.tv/video/episode/19-174_s1_p1', ''],
    top: ['https://abema.tv/', ''],
  },
  instagram: {
    post: ['https://www.instagram.com/p/DSampleAb1_/', ''],
    reel: ['https://www.instagram.com/reels/DSampleAb2_/', ''],
    top: ['https://www.instagram.com/', ''],
  },
};

const ALL = Object.entries(PAGES).flatMap(([service, pages]) => Object.entries(pages).map(([kind, [url, key]]) => ({ service, kind, url, key })));

const lvOf = (/** @type {string} */ src) => /[?&]lv=([^&]+)/.exec(src)?.[1] || '';
/** 開いた直後は候補が無いとき素の中身(sidepanelIframeLoader.js) */
const open = (/** @type {string} */ tabUrl) => nextSidepanelIframeSrc({ tabUrl, currentSrc: '', nicoBase: NICO_BASE, shownLv: '' }) || NICO_BASE;
const move = (/** @type {string} */ src, /** @type {string} */ tabUrl) => nextSidepanelIframeSrc({ tabUrl, currentSrc: src, nicoBase: NICO_BASE, shownLv: lvOf(src) }) || src;
const serviceOf = (/** @type {string} */ src) => (isYtPanelSrc(src) ? readYtPanelSite(src) : 'niconico');
const keyOf = (/** @type {string} */ src) => (isYtPanelSrc(src) ? readYtPanelStreamKey(src) : lvOf(src));

describe('横の欄: サービスをまたいだタブの移動の全組み合わせ', () => {
  it('対応しているサービスが表に全部ある', () => {
    expect(Object.keys(PAGES).sort()).toEqual(['niconico', 'youtube', ...Object.values(STREAM_PLATFORMS).map((p) => p.id)].sort());
  });

  it.each(ALL)('$service の $kind で開くと、そのサービスの中身', ({ service, url, key }) => {
    expect(serviceOf(open(url))).toBe(service);
    expect(keyOf(open(url))).toBe(key);
  });

  it.each(ALL)('$service の $kind から、ほかの全部のページへ移る', (from) => {
    const wrong = ALL.filter((to) => {
      const src = move(open(from.url), to.url);
      // 配信の番号が無いページは、同じサービスの中なら前の配信を保ってよい
      const kept = !to.key && from.service === to.service && keyOf(src) === from.key;
      return serviceOf(src) !== to.service || !(keyOf(src) === to.key || kept);
    }).map((to) => `${to.service}/${to.kind}`);
    expect(wrong).toEqual([]);
  });

  it('対応していないサイトへ移っても、今の中身を保つ', () => {
    for (const p of ALL) expect(move(open(p.url), 'https://example.com/')).toBe(open(p.url));
  });
});
