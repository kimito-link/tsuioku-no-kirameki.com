import { describe, expect, it } from 'vitest';
import {
  instagrammerDateText,
  instagrammerEngagementRate,
  instagrammerProfileFromCard,
  instagrammerProfileHtml,
} from './instagrammerProfile.js';
import { sectionVideoPageChapterHtml } from './platform/marketingVideoChapter.js';

const wrap = (card, extra = {}) => ({ videoId: 'igpost:Dhc3fSample', at: 1_767_000_000_000, card, ...extra });

describe('インスタグラマーのプロフィール', () => {
  it('保存済みのカードにある名前・アイコン・いいね・コメントだけを使う', () => {
    const p = instagrammerProfileFromCard(wrap({
      platform: 'instagram',
      ownerId: 'sample_gram',
      ownerName: 'サンプル',
      ownerIconUrl: 'https://scontent.cdninstagram.com/sample.jpg',
      viewCount: 900,
      facts: { likes: 120, commentTotal: 30 },
    }));
    expect(p).toMatchObject({
      username: 'sample_gram',
      name: 'サンプル',
      likes: 120,
      comments: 30,
      views: 900,
      followers: null,
      engagement: null,
    });
    const html = instagrammerProfileHtml(p);
    expect(html).toContain('インスタグラマーのプロフィール');
    expect(html).toContain('サンプル');
    expect(html).toContain('@sample_gram');
    expect(html).toContain('未取得');
    expect(html).not.toContain('配信者');
  });

  it('この端末に保存済みのフォロワー数があれば反応率を計算する', () => {
    const now = 1_767_000_000_000;
    const p = instagrammerProfileFromCard(wrap({
      platform: 'instagram',
      ownerId: 'sample_gram',
      ownerName: 'サンプル',
      facts: { likes: 80, commentTotal: 20 },
    }), { nowMs: now, influenceCache: { 'ig:sample_gram': { count: 1000, at: now } } });
    expect(p?.followers).toBe(1000);
    expect(p?.engagement).toBeCloseTo(0.1);
    expect(instagrammerProfileHtml(p)).toContain('10%');
  });

  it('いいね・コメント・フォロワーのどれかが無ければ反応率は作らない', () => {
    expect(instagrammerEngagementRate(10, 2, null)).toBeNull();
    expect(instagrammerEngagementRate(null, 2, 100)).toBeNull();
    expect(instagrammerEngagementRate(10, null, 100)).toBeNull();
    expect(instagrammerEngagementRate(10, 2, 0)).toBeNull();
  });

  it('Instagram 以外のカードからは作らない', () => {
    expect(instagrammerProfileFromCard(wrap({ platform: 'tiktok', ownerName: 'x' }))).toBeNull();
  });

  it('Instagram の動画レポートにだけプロフィールを出し、ほかのサービスの動画レポートは変えない', () => {
    const base = {
      contentKind: 'video',
      facts: { likes: 3, commentTotal: 1 },
      comments: [],
      title: '題',
    };
    const profile = instagrammerProfileFromCard(wrap({
      platform: 'instagram',
      ownerId: 'sample_gram',
      ownerName: 'サンプル',
      facts: { likes: 3, commentTotal: 1 },
    }));
    const ig = sectionVideoPageChapterHtml({ ...base, platformId: 'instagram', instagrammer: profile });
    expect(ig).toContain('インスタグラマーのプロフィール');
    expect(ig).not.toContain('配信者');
    for (const platformId of ['youtube', 'niconico', 'tiktok', 'twitch', 'kick']) {
      const before = sectionVideoPageChapterHtml({ ...base, platformId });
      const after = sectionVideoPageChapterHtml({ ...base, platformId, instagrammer: profile });
      expect(after).toBe(before);
      expect(after).not.toContain('インスタグラマーのプロフィール');
    }
    const live = sectionVideoPageChapterHtml({ ...base, platformId: 'instagram', contentKind: 'live', instagrammer: profile });
    expect(live).toBe('');
  });
});

describe('日時の書き方', () => {
  it('PC の時間帯によらず、日本時間で書く', () => {
    expect(instagrammerDateText(Date.UTC(2026, 11, 30, 19, 30))).toBe('2026/12/31 04:30');
  });
});
