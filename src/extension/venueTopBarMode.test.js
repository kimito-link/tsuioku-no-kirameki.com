import { describe, it, expect } from 'vitest';
import { withoutBroadcaster } from './venueTopBarMode.js';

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
