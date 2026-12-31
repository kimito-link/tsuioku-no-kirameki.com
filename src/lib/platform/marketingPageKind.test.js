/**
 * 投稿・投稿動画のレポートに、配信のための章と言葉を出さない。
 *   2026-12-31: Instagram の投稿のレポートに「視聴維持率」「沈黙ゾーン」「配信の長さ」「ギフト」が並んでいた。
 */
import { describe, expect, it } from 'vitest';
import { reportPageKindOf, hiddenChaptersFor } from './marketingPlatformPlan.js';
import { aggregateMarketingReport } from '../marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../marketingChartsHtml.js';
import { buildBroadcasterProfileMarketingCardHtml } from '../broadcasterProfileCard.js';
import { buildOperatorReportModel } from '../marketingOperatorReport.js';
import { renderOperatorReportHtml } from '../marketingOperatorReportHtml.js';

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
  it('読む人が知りたい順の章を本文に出し、今までの表は折りたたみの中に残す', () => {
    const [main, folded] = html.slice(html.indexOf('<main')).split('id="mkt-appendix"');
    const heads = [...main.matchAll(/<h2 class="ig-report-heading">([^<]*)<\/h2>/g)].map((m) => m[1]);
    expect(heads.slice(0, 5)).toEqual(['この投稿で分かったこと', '投稿の成績', 'コメントで話されていたこと', '質問と、本人の返信', '投稿の中身と投稿者']);
    expect(folded).toContain('id="mkt-video-page"');
    expect(build('youtube', 'video')).not.toContain('ig-report');
  });
  it('話題の人数は上の章だけに出し、折りたたみの中で別の数を出さない', () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({ id: `t${i}`, userId: `ig:t${i}`, name: `t${i}`, text: ['Throw away the boxes', 'My boxes are in the drawer', 'Boxes everywhere again', 'Love this so much', 'Happy new year', 'What a lovely video'][i % 6], capturedAt: 1_790_000_000_000 + i * 1000 }));
    const make = (platform) => buildMarketingDashboardHtml(aggregateMarketingReport(rows, 'lv900000001', { contentKind: 'video' }), {
      platform, contentKind: 'video', commentsForAnalytics: rows,
      videoReport: { platformId: platform, contentKind: 'video', title: '合成の題', facts: { commentCount: 12 } },
    });
    expect(make('instagram').split('id="mkt-appendix"')[1]).not.toContain('<th>よく出た話題</th>');
    expect(make('youtube')).toContain('<th>よく出た話題</th>');
  });
  it('コメントの章は残る', () => {
    for (const id of ['mkt-kpi', 'mkt-top-users', 'mkt-video-page', 'mkt-unique-words']) expect(html, id).toContain(`id="${id}"`);
  });
});

describe('運営者向けの章の言葉', () => {
  /** @param {string} platformId @param {string} contentKind @param {boolean} withPast */
  const op = (platformId, contentKind, withPast, pageKey = '') => {
    const prefix = platformId === 'mixch' ? 'mx' : 'ig';
    const rows = comments.map((c) => ({ ...c, userId: `${prefix}:10${c.userId.slice(1)}` }));
    return visible(renderOperatorReportHtml(buildOperatorReportModel({
    platformId, contentKind, pageKind: reportPageKindOf(platformId, contentKind, pageKey), liveId: 'lv900000001', comments: rows,
    pastBroadcasts: withPast ? [{ liveId: 'lv900000002', comments: rows.slice(0, 5) }] : [],
    followerSamples: [{ at: T0, count: 1000 }],
    influenceCache: Object.fromEntries(rows.map((c) => [c.userId, { count: 20_000, at: Date.now() }])),
    }))).join('\n');
  };
  it.each([true, false])('投稿には、過去の記録が有っても無くても配信の言葉が出ない(過去=%s)', (withPast) => {
    expect(op('instagram', 'video', withPast).split('\n').filter((s) => LIVE_WORDS.test(s))).toEqual([]);
  });
  it('配信の録画と見逃しは、配信の言葉のまま', () => {
    for (const [p, k] of [['twitch', 'video'], ['niconico', 'live_replay'], ['youtube', 'live_replay']]) {
      const text = op(p, k, true);
      expect(text, p).toContain('以前の配信で');
      expect(text, p).not.toContain('以前の記録');
    }
  });
  it('ミクチャの投稿動画は、録画と同じ扱いにしない', () => {
    expect(op('mixch', 'video', true, 'mxmov:123')).toContain('投稿者の1割以上');
    expect(op('mixch', 'video', true, 'mxlive:123')).toContain('配信者の1割以上');
  });
});

it('顔の無い人の丸に、呼び方の1文字目が入る', () => {
  const card = (creatorNoun) => buildBroadcasterProfileMarketingCardHtml(/** @type {any} */ ({ name: '合成の人', userId: 'u9', sns: [] }), { platformId: 'instagram', creatorNoun });
  expect(card('投稿者')).toContain('aria-hidden="true">投</span>');
  expect(card(undefined)).toContain('aria-hidden="true">配</span>');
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
