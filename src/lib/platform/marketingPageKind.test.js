/**
 * 投稿・投稿動画のレポートに、配信のための章と言葉を出さない。
 *   2026-12-31: Instagram の投稿のレポートに「視聴維持率」「沈黙ゾーン」「配信の長さ」「ギフト」が並んでいた。
 */
import { describe, expect, it } from 'vitest';
import { reportPageKindOf, hiddenChaptersFor } from './marketingPlatformPlan.js';
import { aggregateMarketingReport } from '../marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../marketingChartsHtml.js';

const T0 = Date.UTC(2026, 11, 20, 3, 0, 0);
const comments = Array.from({ length: 60 }, (_, i) => ({
  id: `c${i}`, liveId: 'lv900000001', commentNo: String(i + 1),
  text: ['かわいい！', '場所はどこですか？', 'www', 'すごく素敵なお店ですね', 'ありがとう', '行きたい行きたい'][i % 6],
  userId: `u${i % 14}`, nickname: `合成${i % 14}`, capturedAt: T0 + i * 170_000,
}));

/** @param {string} platform @param {string} contentKind */
const build = (platform, contentKind) => buildMarketingDashboardHtml(
  aggregateMarketingReport(comments, 'lv900000001', { contentKind }),
  {
    platform, contentKind, commentsForAnalytics: comments,
    pastBroadcasts: [{ liveId: 'lv900000002', comments: comments.map((c) => ({ ...c, liveId: 'lv900000002', capturedAt: c.capturedAt - 86_400_000 * 7 })) }],
    broadcasterProfile: { name: '合成の人', userId: 'u99', followerCount: 1234 },
    mediaKitHtml: '<html><body><p>週 0.2 回配信</p></body></html>',
    ...(contentKind === 'video' ? { videoReport: { platformId: platform, contentKind, title: '合成の題', facts: { commentCount: 60, likeCount: 500 } } } : {}),
  },
);

/** 画面に出る文字だけ @param {string} html */
const visible = (html) => html
  .replace(/<(style|script|svg)\b[\s\S]*?<\/\1>/g, ' ')
  .replace(/<[^>]+>/g, '\n').split('\n').map((s) => s.trim()).filter(Boolean);

const LIVE_WORDS = /配信|放送|番組|ギフト|沈黙|同接|同時接続|視聴維持|来場|ちくらん|ピーク分|コメント\/分|区間の長さ|前の枠/;
const TIME_CHAPTERS = ['mkt-viewer-retention', 'mkt-survival', 'mkt-quarter', 'mkt-narrative', 'mkt-timeline', 'mkt-velocity', 'mkt-silence', 'mkt-laughter', 'mkt-sentiment', 'mkt-derived'];

describe('ページの種類', () => {
  it('配信・配信の録画・投稿動画・投稿を分ける', () => {
    expect(reportPageKindOf('instagram', 'video')).toBe('post');
    for (const p of ['youtube', 'niconico', 'tiktok']) expect(reportPageKindOf(p, 'video'), p).toBe('upload');
    for (const p of ['twitch', 'kick', 'twitcasting', 'abema', 'showroom', 'mixch', 'whowatch']) expect(reportPageKindOf(p, 'video'), p).toBe('recording');
    expect(reportPageKindOf('mixch', 'video', 'mxmov:123')).toBe('upload');
    for (const p of ['instagram', 'youtube', 'niconico', 'twitch']) {
      expect(reportPageKindOf(p, 'live'), p).toBe('live');
      expect(reportPageKindOf(p, 'live_replay'), p).toBe('live');
      expect(reportPageKindOf(p, ''), p).toBe('live');
    }
  });
  it('配信と配信の録画では何も隠さない', () => {
    expect(hiddenChaptersFor('live').size).toBe(0);
    expect(hiddenChaptersFor('recording').size).toBe(0);
  });
});

describe('Instagram の投稿のレポート', () => {
  const html = build('instagram', 'video');
  it('配信のための言葉が1つも出ない', () => {
    expect(visible(html).filter((s) => LIVE_WORDS.test(s))).toEqual([]);
  });
  it('隠す章は、目次にも本文にも無い', () => {
    for (const id of hiddenChaptersFor('post')) expect(html, id).not.toMatch(new RegExp(`(id="|href="#)${id}"`));
  });
  it('コメントの章は残る', () => {
    for (const id of ['mkt-kpi', 'mkt-top-users', 'mkt-video-page', 'mkt-unique-words']) expect(html, id).toContain(`id="${id}"`);
  });
});

describe('ほかのサービス', () => {
  it.each(['youtube', 'niconico', 'tiktok'])('%s の投稿動画に、時間の流れで読む配信の章が出ない', (p) => {
    const html = build(p, 'video');
    for (const id of TIME_CHAPTERS) expect(html, id).not.toContain(`id="${id}"`);
  });
  it.each(['niconico', 'youtube', 'twitch', 'instagram'])('%s の配信では今までどおり出る', (p) => {
    const html = build(p, 'live');
    for (const id of ['mkt-viewer-retention', 'mkt-timeline', 'mkt-velocity', 'mkt-quarter']) expect(html, id).toContain(`id="${id}"`);
  });
});
