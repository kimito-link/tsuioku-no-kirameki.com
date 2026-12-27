import { describe, it, expect } from 'vitest';
import { needsYtVenue, showsVenueButton } from './ytVenueBoot.js';

describe('ytVenueBoot: 会場は配信の視聴ページだけに載せる', () => {
  it('YouTube は視聴ページだけ', () => {
    expect(needsYtVenue('https://www.youtube.com/watch?v=abc')).toBe(true);
    expect(needsYtVenue('https://www.youtube.com/')).toBe(false);
    expect(needsYtVenue('https://www.youtube.com/results?search_query=x')).toBe(false);
  });
  it('ABEMA は放送・イベント・番組のページだけ(0.1.2082・#608 の取り込み)', () => {
    expect(needsYtVenue('https://abema.tv/now-on-air/shogi')).toBe(true);
    expect(needsYtVenue('https://abema.tv/live-event/abc-123')).toBe(true);
    expect(needsYtVenue('https://abema.tv/video/episode/194-25_s2_p1')).toBe(true); // v0.1.2322: 見逃しにも会場のボタン
    expect(needsYtVenue('https://abema.tv/')).toBe(false);
    expect(needsYtVenue('https://abema.tv/timetable')).toBe(false);
  });
  it('他のサービスの配信ページ', () => {
    expect(needsYtVenue('https://kick.com/testkick')).toBe(true);
    expect(needsYtVenue('https://kick.com/')).toBe(false);
    // v0.1.2263(りんく 11-28「会場モードは全部のサービスで」): 録画・動画のページにも会場を載せる
    expect(needsYtVenue('https://kick.com/xqc/videos/01a20f53-0dd8-717a-9448-de51354741b0')).toBe(true);
    expect(needsYtVenue('https://www.twitch.tv/videos/2938022552')).toBe(true);
    expect(needsYtVenue('https://www.twitch.tv/directory')).toBe(false);
    expect(needsYtVenue('https://twitcasting.tv/c:someone/movie/843232645')).toBe(true);
    expect(needsYtVenue('https://www.twitch.tv/kimito_link')).toBe(true);
    expect(needsYtVenue('https://www.tiktok.com/@example_user/video/7282612548646554922')).toBe(true);
    expect(needsYtVenue('https://www.tiktok.com/@example_user/live')).toBe(true);
    expect(needsYtVenue('https://whowatch.tv/viewer/24680')).toBe(true);
    expect(needsYtVenue('https://example.com/watch')).toBe(false);
  });
  it('YouTube のチャンネル形式ライブ(/@名前/live・/channel/UC…/live・/c/・/user/・/名前/live)も会場を載せ、ボタンも出す', () => {
    const channelLives = [
      'https://www.youtube.com/@ANNnewsCH/live',
      'https://www.youtube.com/@ANNnewsCH/live/',
      'https://www.youtube.com/channel/UCGCZAYq5Xxojl_tSXcVJhiQ/live',
      'https://www.youtube.com/c/ANNnewsCH/live',
      'https://www.youtube.com/user/ANNnewsCH/live',
      'https://www.youtube.com/weathernews/live',
    ];
    for (const url of channelLives) {
      expect(needsYtVenue(url), url).toBe(true);
      expect(showsVenueButton(url), url).toBe(true);
    }
    const notLives = [
      'https://www.youtube.com/@ANNnewsCH',
      'https://www.youtube.com/@ANNnewsCH/videos',
      'https://www.youtube.com/@ANNnewsCH/streams',
      'https://www.youtube.com/feed/live',
      'https://www.youtube.com/gaming/live',
      'https://www.youtube.com/live_chat?v=0pEmNWpYIBY',
    ];
    for (const url of notLives) {
      expect(needsYtVenue(url), url).toBe(false);
      expect(showsVenueButton(url), url).toBe(false);
    }
    expect(showsVenueButton('https://www.youtube.com/watch?v=0pEmNWpYIBY')).toBe(true);
    expect(showsVenueButton('https://www.youtube.com/live/0pEmNWpYIBY')).toBe(true);
    expect(showsVenueButton('https://www.youtube.com/shorts/0pEmNWpYIBY')).toBe(true);
    expect(showsVenueButton('https://www.youtube.com/watch')).toBe(false);
    expect(showsVenueButton('https://www.youtube.com/live')).toBe(false);
  });
});
