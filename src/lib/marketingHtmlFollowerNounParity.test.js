import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { sectionVideoPageChapterHtml } from './platform/marketingVideoChapter.js';
import { FOLLOWER_NOUN } from './platform/followerCountSample.js';

/**
 * マーケHTML の配信者プロフィールの札と、動画の章の「〇〇の情報」で、フォロワー数の呼び方を
 * 横の欄・KPI と同じ正本(FOLLOWER_NOUN)にそろえる。全10サービス、ライブと動画の両方。
 * 数字は合成の見本で、ページの実数ではない。
 */
const PLATFORMS = ['niconico', 'youtube', 'twitch', 'kick', 'twitcasting', 'whowatch', 'showroom', 'mixch', 'tiktok', 'abema'];
const T0 = Date.parse('2026-03-01T03:00:00.000Z');
const MIN = 60_000;
const NOUN = /** @type {Record<string, string>} */ (FOLLOWER_NOUN);

/** @param {string} platform */
function commentsFor(platform) {
  const liveId = platform === 'niconico' ? 'lv351735139' : 'lv900000000001';
  return Array.from({ length: 12 }, (_, i) => ({
    id: 'c' + i,
    liveId,
    commentNo: String(i + 1),
    text: 'sample ' + i,
    userId: String(8000000000 + (i % 4)),
    nickname: 'viewer-' + (i % 4),
    avatarUrl: '',
    capturedAt: T0 + i * MIN,
    ...(platform === 'niconico' ? {} : { ytKind: 'text', ytPlatform: platform }),
  }));
}

/** @param {string} html */
function profileChip(html) {
  const start = html.indexOf('class="mkt-bcaster__chips"');
  if (start < 0) return '';
  return html.slice(html.indexOf('>', start) + 1, html.indexOf('</div>', start)).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

describe('マーケHTML: 配信者プロフィールのフォロワー数の呼び方は全サービスで横の欄と同じ', () => {
  beforeEach(() => {
    process.env.TZ = 'UTC';
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-03-01T06:00:00.000Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it.each(PLATFORMS)('%s ライブ: プロフィールの札がサービスの言葉で出る', (platform) => {
    const comments = commentsFor(platform);
    const liveId = platform === 'niconico' ? 'lv351735139' : 'lv900000000001';
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, liveId), {
      ...(platform === 'niconico' ? {} : { platform }),
      commentsForAnalytics: comments,
      broadcasterProfile: { userId: '', nickname: '配信者見本', avatarUrl: '', pageUrl: '', followerCount: 4321 },
    });
    expect(profileChip(html)).toBe(`${NOUN[platform]} 4,321`);
  });

  it.each(PLATFORMS)('%s 動画: プロフィールの札がサービスの言葉で出る', (platform) => {
    const comments = commentsFor(platform);
    const liveId = platform === 'niconico' ? 'lv351735139' : 'lv900000000001';
    const facts = { platform, contentKind: 'video' };
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, liveId, { contentKind: 'video' }), {
      ...(platform === 'niconico' ? {} : { platform }),
      contentKind: 'video',
      pageFacts: facts,
      commentsForAnalytics: comments,
      broadcasterProfile: { userId: '', nickname: '配信者見本', avatarUrl: '', pageUrl: '', followerCount: 4321 },
      videoReport: { platformId: platform, contentKind: 'video', facts, title: '題', head: null, related: [] },
    });
    expect(profileChip(html)).toBe(`${NOUN[platform]} 4,321`);
  });

  it('ニコ生の札は今までどおり「フォロワー」', () => {
    const comments = commentsFor('niconico');
    const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, 'lv351735139'), {
      commentsForAnalytics: comments,
      broadcasterProfile: { userId: '', nickname: '配信者見本', avatarUrl: '', pageUrl: '', followerCount: 10 },
    });
    expect(profileChip(html)).toBe('フォロワー 10');
  });
});

describe('マーケHTML: 動画の章の頭のフォロワー数の呼び方', () => {
  it.each(PLATFORMS)('%s 動画の情報の行がサービスの言葉', (platform) => {
    const html = sectionVideoPageChapterHtml({
      platformId: platform,
      contentKind: 'video',
      facts: { platform, contentKind: 'video' },
      comments: [],
      title: '題',
      head: { channelName: '配信者見本', channelUrl: '', subscribersText: '4,321', description: '' },
      related: [],
    });
    const want = platform === 'youtube' ? '登録者' : NOUN[platform];
    expect(html).toContain(`<tr><th>${want}</th><td>4,321</td></tr>`);
    if (platform !== 'youtube') expect(html).not.toContain('<tr><th>登録者</th>');
  });
});

