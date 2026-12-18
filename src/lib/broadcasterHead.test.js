import { describe, expect, it } from 'vitest';
import { broadcasterCountText, broadcasterHeadHtml, casterTitleText, vodOwnerPage } from './broadcasterHead.js';

describe('broadcasterCountText: 公式人数の共通表示', () => {
  it.each([
    ['niconico', { count: 872, rounded: false }, 'フォロワー 872'],
    ['youtube', 'チャンネル登録者数 13.9万人', 'チャンネル登録者 13.9万人'],
    ['twitch', { count: 12345, rounded: false }, 'フォロワー 12,345'],
    ['kick', { count: 12345, rounded: false }, 'フォロワー 12,345'],
    ['twitcasting', { count: 321, rounded: false }, 'サポーター 321'],
    ['whowatch', { count: 456, rounded: false }, 'フォロワー 456'],
    ['showroom', { count: 567, rounded: false }, 'フォロワー 567'],
    ['mixch', { count: 678, rounded: false }, 'ファン 678'],
    ['tiktok', { count: 789, rounded: false }, 'フォロワー 789'],
    ['abema', { count: 901, rounded: false }, 'フォロワー 901'],
  ])('%s の公式人数を表示する', (platform, sample, expected) => {
    expect(broadcasterCountText(sample, platform)).toBe(expected);
    expect(broadcasterHeadHtml({ name: '配信者', platform, count: sample })).toContain(`class="nl-caster-banner__count">${expected}</span>`);
  });

  it('人数を持たないサービスと不正値は出さない', () => {
    expect(broadcasterCountText(null, 'abema')).toBe('');
    expect(broadcasterCountText({ count: -1 }, 'twitch')).toBe('');
    expect(broadcasterHeadHtml({ name: '配信者', platform: 'abema', count: null })).not.toContain('nl-caster-banner__count');
  });

  it('TikTok の英語概数を日本語の公式人数表記にする', () => {
    expect(broadcasterCountText('98M Followers', 'tiktok')).toBe('フォロワー 9800万人');
  });
});

describe('broadcasterHeadHtml: POP の一番上の配信者カード', () => {
  it('アイコン・名前・登録者数・題・ボタンを1枚に出す', () => {
    const html = broadcasterHeadHtml({
      name: 'TMNETWORK',
      pageUrl: 'https://www.youtube.com/@TMNETWORK',
      iconUrl: 'https://yt3.ggpht.com/a.jpg',
      followLabel: 'チャンネルを見る',
      sub: 'チャンネル登録者数 20.1万人',
      title: 'TM NETWORK「COME ON EVERYBODY」Music Video',
    });
    expect(html).toContain('class="nl-caster-banner"');
    expect(html).toContain('class="nl-caster-banner__icon" src="https://yt3.ggpht.com/a.jpg"');
    expect(html).toContain('<span class="nl-caster-banner__name">TMNETWORK</span>');
    expect(html).toContain('チャンネル登録者数 20.1万人');
    expect(html).toContain('TM NETWORK「COME ON EVERYBODY」Music Video');
    expect(html).toContain('class="nl-caster-banner__follow" href="https://www.youtube.com/@TMNETWORK"');
  });

  it('名前が無ければ出さない・ページが無ければボタンを出さない', () => {
    expect(broadcasterHeadHtml({ name: ' ', title: 'x' })).toBe('');
    const html = broadcasterHeadHtml({ name: 'ABEMA', pageUrl: 'javascript:alert(1)', iconUrl: 'http://x/a.jpg' });
    expect(html).not.toContain('nl-caster-banner__follow');
    expect(html).not.toContain('http://x/a.jpg');
    expect(html).not.toContain('javascript:');
  });

  it('名前と題の HTML を逃がす', () => {
    expect(broadcasterHeadHtml({ name: '<b>a</b>', title: '"q"' })).toContain('&lt;b&gt;a&lt;/b&gt;');
  });
});

describe('vodOwnerPage: 録画の持ち主のページ', () => {
  it.each([
    ['kick', 'abc', 'https://kick.com/abc'],
    ['twitcasting', 'c:abc', 'https://twitcasting.tv/c:abc'],
    ['twitcasting', 'abc_1', 'https://twitcasting.tv/abc_1'],
    ['tiktok', 'user.x', 'https://www.tiktok.com/@user.x'],
    ['showroom', 'room1', 'https://www.showroom-live.com/r/room1'],
    ['mixch', '123', 'https://mixch.tv/u/123'],
    ['mixch', 'abc', ''],
    ['niconico', '456', 'https://www.nicovideo.jp/user/456'],
    ['twitch', 'abc', 'https://www.twitch.tv/abc'],
    ['abema', '', ''],
  ])('%s %s', (platform, id, url) => {
    expect(vodOwnerPage(platform, id).pageUrl).toBe(url);
  });
});

describe('casterTitleText: 題から名前の繰り返しと決まり文句を落とす', () => {
  it.each([
    ['ABEMA NEWSチャンネル', 'ABEMA NEWSチャンネル | 最新ニュース', '最新ニュース'],
    ['みなと', 'みなとの配信', ''],
    ['ばきたん', 'おは', 'おは'],
    ['a', '-', ''],
  ])('%s / %s', (name, title, want) => {
    expect(casterTitleText(name, title)).toBe(want);
  });

  it('顔が無いときはライブと同じ「未取得」の札を入れる', () => {
    const html = broadcasterHeadHtml({ name: '投稿者' });
    expect(html).toContain('src="data:image/svg+xml,');
    expect(html).toContain('data-fallback-src="data:image/svg+xml,');
  });
});

describe('録画の持ち主(Twitch)と題の後ろの名前', () => {
  it('Twitch のチャンネルページ', () => {
    expect(vodOwnerPage('twitch', 'obormentv')).toEqual({ pageUrl: 'https://www.twitch.tv/obormentv', followLabel: 'チャンネルを見る' });
    expect(vodOwnerPage('twitch', 'a.b')).toEqual({ pageUrl: '', followLabel: '' });
  });
  it('題の後ろに付いた名前も外す', () => {
    expect(casterTitleText('おぼです', 'Twitchで配信中 - おぼです')).toBe('Twitchで配信中');
  });
});

