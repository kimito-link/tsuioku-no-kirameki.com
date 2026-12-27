// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
import { venueTopBarEmpty, wireVenueTopBarMode, withoutBroadcaster } from './venueTopBarMode.js';

describe('会場の上の帯の切り替え(出せる順位だけをボタンにする)', () => {
  const setup = (platformId) => {
    const label = document.createElement('div');
    const repaint = vi.fn();
    const bar = wireVenueTopBarMode(label, repaint, undefined, platformId);
    const shown = () => [...label.querySelectorAll('button')].filter((b) => !b.hidden).map((b) => b.textContent);
    return { bar, repaint, shown, press: (text) => [...label.querySelectorAll('button')].find((b) => b.textContent === text)?.click() };
  };

  it('サービスごとのボタン', () => {
    expect(setup('youtube').shown()).toEqual(['応援', '影響力']);
    expect(setup(undefined).shown()).toEqual(['応援', '影響力']);
    expect(setup('instagram').shown()).toEqual(['応援', 'いいね']);
    expect(setup('abema').shown()).toEqual(['応援']);
  });

  it('Instagram: いいねの多い順。同じ数は同じ順位、付いていない人は入れない', () => {
    const { bar, press, repaint } = setup('instagram');
    const support = [{ rank: 1, participant: { key: 'a' } }];
    bar.setSource(support, () => [{ key: 'a' }, { key: 'b', likeTotal: 3 }, { key: 'c', likeTotal: 12 }, { key: 'd', likeTotal: 3 }], true);
    expect(bar.list()).toBe(support);
    press('いいね');
    expect(repaint).toHaveBeenCalledTimes(1);
    expect(bar.list().map((x) => [x.rank, x.participant.key, x.likes])).toEqual([[1, 'c', 12], [2, 'b', 3], [2, 'd', 3]]);
    expect(venueTopBarEmpty(bar.mode()).textContent).toBe('コメントに反応が付いた人はまだいません');
  });

  it('ニコニコ動画だけ「ニコる」になり、配信へ移ると応援に戻る', () => {
    const { bar, press, shown } = setup('niconico');
    expect(shown()).toEqual(['応援', '影響力']);
    bar.setSource([], () => [], true);
    expect(shown()).toEqual(['応援', 'ニコる']);
    press('ニコる');
    expect(bar.mode()).toBe('likes');
    bar.setSource([], () => [], false);
    expect(bar.mode()).toBe('support');
    expect(shown()).toEqual(['応援', '影響力']);
  });
});

describe('withoutBroadcaster(会場の影響力の順位から配信者を外す)', () => {
  it('ツイキャス: 配信者ページの名前とコメントの login が合えば外す(会社PC で1位に配信者が出ていた)', () => {
    const people = [
      { key: 'u:1', userId: '9000001', name: 'ゆめぴりか', login: 'niko_yumepirika', channelId: 'tc:niko_yumepirika' },
      { key: 'u:2', userId: '9000002', name: 'はな', login: 'c:hana', channelId: 'tc:c:hana' },
    ];
    const out = withoutBroadcaster(people, { snapshot: { broadcasterUserId: '9999999', broadcasterPageUrl: 'https://twitcasting.tv/niko_yumepirika' } });
    expect(out.map((p) => p.key)).toEqual(['u:2']);
  });
  it('ふわっち: 配信ページが番号でも表示名が同じなら外す', () => {
    const people = [
      { key: 'u:1', userId: '9000001', name: 'めふ', login: 'w:mefu3', channelId: 'ww:5551' },
      { key: 'u:2', userId: '9000002', name: 'はな', login: 'w:hana', channelId: 'ww:301' },
    ];
    const out = withoutBroadcaster(people, { snapshot: { broadcasterName: 'めふ', broadcasterPageUrl: 'https://whowatch.tv/viewer/78819065' } });
    expect(out.map((p) => p.key)).toEqual(['u:2']);
  });
  it('ID が同じなら外す・手がかりが無ければそのまま', () => {
    const people = [{ key: 'u:1', userId: '123', name: 'a' }, { key: 'u:2', userId: '456', name: 'b' }];
    expect(withoutBroadcaster(people, { uid: '123' }).map((p) => p.key)).toEqual(['u:2']);
    expect(withoutBroadcaster(people, { uid: '', snapshot: null })).toBe(people);
  });
});
