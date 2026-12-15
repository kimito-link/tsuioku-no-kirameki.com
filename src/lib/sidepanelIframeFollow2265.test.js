// v0.1.2265: 同じタブで Twitch ライブからニコ生へ移ったら、横の欄はニコ生版(lv 付き)へ
import { describe, expect, it } from 'vitest';
import { nextSidepanelIframeSrc } from './sidepanelIframeSrc.js';

const NICO_BASE = 'popup.html?inline=1&dock=sidepanel';
const YT_TWITCH = 'yt-sidepanel.html?inline=1&dock=sidepanel&stream=twitch%3Asomeone&site=twitch';

describe('nextSidepanelIframeSrc: Twitch ライブ → ニコ生', () => {
  it('いま yt-sidepanel でも、ニコ生の URL なら nico の src に lv を付けて切り替える', () => {
    const next = nextSidepanelIframeSrc({
      tabUrl: 'https://live.nicovideo.jp/watch/lv351841372',
      currentSrc: YT_TWITCH,
      nicoBase: NICO_BASE,
      shownLv: '',
    });
    expect(next).toBeTruthy();
    expect(String(next)).not.toContain('yt-sidepanel.html');
    expect(String(next)).toContain('lv=lv351841372');
    expect(String(next)).toContain('popup.html');
  });
  it('ニコ生のまま同じ lv なら付け替えない', () => {
    const cur = `${NICO_BASE}&lv=lv351841372`;
    expect(nextSidepanelIframeSrc({
      tabUrl: 'https://live.nicovideo.jp/watch/lv351841372',
      currentSrc: cur,
      nicoBase: NICO_BASE,
      shownLv: 'lv351841372',
    })).toBeNull();
  });
  it('動画・録画の再読み込みでは、配信キー付きの中身に付け替えない', () => {
    const siteOnly = (site) => `yt-sidepanel.html?inline=1&dock=sidepanel&site=${site}`;
    expect(nextSidepanelIframeSrc({
      tabUrl: 'https://abema.tv/video/episode/90-2069_s1_p2',
      currentSrc: siteOnly('abema'),
      nicoBase: NICO_BASE,
    })).toBeNull();
    expect(nextSidepanelIframeSrc({
      tabUrl: 'https://www.twitch.tv/videos/2940252213',
      currentSrc: siteOnly('twitch'),
      nicoBase: NICO_BASE,
    })).toBeNull();
    expect(nextSidepanelIframeSrc({
      tabUrl: 'https://kick.com/sirgime/videos/01a20e11-4ea8-7eba-b3ef-a132654bb4bf',
      currentSrc: siteOnly('kick'),
      nicoBase: NICO_BASE,
    })).toBeNull();
    expect(nextSidepanelIframeSrc({
      tabUrl: 'https://www.nicovideo.jp/watch/sm9',
      currentSrc: NICO_BASE,
      nicoBase: NICO_BASE,
    })).toBeNull();
    // 開き直しの最初（中身が空）は、配信キーを焼かず動画用の中身にする
    const abemaFirst = String(nextSidepanelIframeSrc({
      tabUrl: 'https://abema.tv/video/episode/90-2069_s1_p2',
      currentSrc: '',
      nicoBase: NICO_BASE,
    }));
    expect(abemaFirst).toContain('site=abema');
    expect(abemaFirst).not.toContain('stream=');
    expect(nextSidepanelIframeSrc({
      tabUrl: 'https://www.nicovideo.jp/watch/sm9',
      currentSrc: `${NICO_BASE}&lv=lv351841372`,
      nicoBase: NICO_BASE,
    })).toBe(NICO_BASE);
  });
  it('ライブ配信は今までどおり配信キーで付け替える', () => {
    const twitch = String(nextSidepanelIframeSrc({
      tabUrl: 'https://www.twitch.tv/someone',
      currentSrc: NICO_BASE,
      nicoBase: NICO_BASE,
    }));
    expect(twitch).toContain('yt-sidepanel.html');
    expect(twitch).toContain('stream=');
    const abemaLive = String(nextSidepanelIframeSrc({
      tabUrl: 'https://abema.tv/now-on-air/abema-news',
      currentSrc: NICO_BASE,
      nicoBase: NICO_BASE,
    }));
    expect(abemaLive).toContain('abema');
    expect(abemaLive).toContain('stream=');
    const yt = String(nextSidepanelIframeSrc({
      tabUrl: 'https://www.youtube.com/watch?v=kKl0E22tU78',
      currentSrc: NICO_BASE,
      nicoBase: NICO_BASE,
    }));
    expect(yt).toContain(`stream=${encodeURIComponent('yt:kKl0E22tU78')}`);
  });
  it('ニコ生から Twitch へ戻るときは YouTube 版へ', () => {
    const next = nextSidepanelIframeSrc({
      tabUrl: 'https://www.twitch.tv/someone',
      currentSrc: `${NICO_BASE}&lv=lv351841372`,
      nicoBase: NICO_BASE,
      shownLv: 'lv351841372',
    });
    expect(String(next)).toContain('yt-sidepanel.html');
    expect(String(next)).toContain('twitch');
  });
});
