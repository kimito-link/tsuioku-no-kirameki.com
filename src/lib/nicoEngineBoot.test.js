import { describe, expect, it } from 'vitest';
import { needsNicoEngineFrame, shouldPollNicoEngine, needsNicoVideoWatchFrame } from './nicoEngineBoot.js';
import { readFileSync } from 'node:fs';
import { needsYtVenue } from './youtube/ytVenueBoot.js';

describe('needsNicoEngineFrame', () => {
  it('生放送の視聴だけ載せる', () => {
    expect(needsNicoEngineFrame('https://live.nicovideo.jp/watch/lv123')).toBe(true);
    expect(needsNicoEngineFrame('https://www.nicovideo.jp/watch/lv9')).toBe(true);
    expect(needsNicoEngineFrame('http://127.0.0.1:3456/watch/lv1/')).toBe(true);
    expect(needsNicoEngineFrame('https://www.nicovideo.jp/')).toBe(false);
    expect(needsNicoEngineFrame('https://www.nicovideo.jp/watch/sm123')).toBe(false);
    expect(needsNicoEngineFrame('https://www.nicovideo.jp/watch/sm123', { hasCommentPanel: true })).toBe(false);
    expect(needsNicoEngineFrame('https://www.nicovideo.jp/watch/so1', { hasCommentPanel: true })).toBe(false);
  });

  it('通常動画には小さい入口だけを載せる', () => {
    expect(needsNicoVideoWatchFrame('https://www.nicovideo.jp/watch/sm9', true)).toBe(true);
    expect(needsNicoVideoWatchFrame('https://www.nicovideo.jp/watch/so1', true)).toBe(true);
    expect(needsNicoVideoWatchFrame('https://www.nicovideo.jp/watch/sm9', false)).toBe(false);
    expect(needsNicoVideoWatchFrame('https://live.nicovideo.jp/watch/lv1', true)).toBe(false);
  });

  it('ギフトと貢献度の子フレームは載せる', () => {
    expect(needsNicoEngineFrame('https://koken.nicovideo.jp/embed')).toBe(true);
    expect(needsNicoEngineFrame('https://nicoad.nicovideo.jp/live/publish/lv42')).toBe(true);
    expect(needsNicoEngineFrame('https://audition.nicovideo.jp/embedded/richview/live')).toBe(true);
  });

  it('コメント欄が見えていれば about:blank でも載せる', () => {
    expect(needsNicoEngineFrame('about:blank', { hasCommentPanel: true })).toBe(true);
  });

  it('親フレームだけ URL の変化を見る', () => {
    expect(shouldPollNicoEngine('https://www.nicovideo.jp/', true)).toBe(true);
    expect(shouldPollNicoEngine('https://www.nicovideo.jp/', false)).toBe(false);
  });
});

describe('needsYtVenue', () => {
  it('配信の視聴ページだけ会場を載せる', () => {
    expect(needsYtVenue('https://www.youtube.com/watch?v=abcdefghijk')).toBe(true);
    expect(needsYtVenue('https://www.youtube.com/')).toBe(false);
    expect(needsYtVenue('https://www.youtube.com/feed/subscriptions')).toBe(false);
    expect(needsYtVenue('https://www.twitch.tv/somechannel')).toBe(true);
    expect(needsYtVenue('https://www.twitch.tv/directory')).toBe(false);
    expect(needsYtVenue('https://kick.com/somechannel')).toBe(true);
    expect(needsYtVenue('https://kick.com/')).toBe(false);
    expect(needsYtVenue('https://whowatch.tv/viewer/123')).toBe(true);
    expect(needsYtVenue('https://www.showroom-live.com/r/room')).toBe(true);
    expect(needsYtVenue('https://mixch.tv/u/1/live')).toBe(true);
    expect(needsYtVenue('https://www.tiktok.com/@name/live')).toBe(true);
    expect(needsYtVenue('https://www.tiktok.com/@name')).toBe(false);
  });

  it('視聴ページの入口は、開いてから何分たっても URL の移動を受け取る(2 分で止めない)', () => {
    for (const file of ['src/extension/yt-page-boot.js', 'src/extension/content-boot.js']) {
      expect(readFileSync(file, 'utf8')).toMatch(/onPageMove\(/);
    }
  });
});
