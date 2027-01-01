import { describe, expect, it } from 'vitest';
import { countOwnerReplies, ownerRepliesText } from './postOwnerReplies.js';
import { videoCardExportComments } from '../videoWatch/videoCardMarketingSource.js';
import { aggregateMarketingReport } from '../marketingAggregate.js';
import { buildMarketingDashboardHtml } from '../marketingChartsHtml.js';

const AT = Date.UTC(2026, 11, 20, 3);
const row = (/** @type {string} */ id, /** @type {string} */ who, over = {}) => ({ id, text: `本文 ${id}`, name: who, channelId: `ig:${who}`, platform: 'instagram', recordedAt: AT, postedAtMs: AT, ...over });
const rows = [
  row('a', 'fan.one'), row('b', 'fan.two'),
  row('c', 'owner', { parentId: 'a', replyLevel: 1, isCreator: true }),
  row('d', 'owner', { parentId: 'b', replyLevel: 1, isCreator: true }),
  row('e', 'fan.two', { parentId: 'a', replyLevel: 1 }),
  row('f', 'owner', { isCreator: true }),
];
const html = (/** @type {any[]} */ videoRows, platform = 'instagram', owner = 'owner') => {
  const comments = videoCardExportComments({ card: { platform, videoRows, pageKey: 'X' }, videoId: 'X' }, 'lv1');
  return buildMarketingDashboardHtml(aggregateMarketingReport(/** @type {any} */ (comments), 'lv1', { contentKind: 'video' }), {
    platform, contentKind: 'video', commentsForAnalytics: comments, broadcasterUserId: 'ig:owner',
    videoReport: { platformId: platform, contentKind: 'video', facts: {}, title: '題', ownerName: owner },
  });
};
const cell = (/** @type {string} */ h) => h.match(/<th>本人が返信した数<\/th><td>([^<]*)<\/td>/)?.[1];

describe('本人が返信した数', () => {
  it('投稿した本人の返信だけを数える。本人が自分で書いたコメントは返信に入れない', () => {
    expect(cell(html(rows))).toBe('2 件（読めた返信 3 件のうち）');
  });
  it('本人の返信が無いと分かるときだけ 0 件と書く', () => {
    const fans = rows.filter((r) => !('isCreator' in r));
    expect(cell(html(fans))).toBe('0 件（読めた返信 1 件のうち）');
    expect(cell(html(fans, 'instagram', ''))).toBe('確認できず（読めた返信は 1 件）');
  });
  it('返信が読めていないときは 0 件と書かない', () => {
    expect(cell(html(rows.slice(0, 2)))).toBe('未取得（返信がまだ読めていません）');
  });
  it('本人の印が付かないサービスは、確認できずと書く', () => {
    expect(ownerRepliesText(countOwnerReplies([{ isReply: true }], { platformId: 'tiktok', ownerKnown: true }))).toBe('確認できず（読めた返信は 1 件）');
  });
  it('YouTube の画面から足した返信（isReply の印が無い行）も数える', () => {
    const screen = [{ replyLevel: 1, parentId: 'a', isCreator: true }, { parentId: 'a', isCreator: false }];
    expect(countOwnerReplies(screen, { platformId: 'youtube', ownerKnown: true })).toEqual({ read: 2, byOwner: 1 });
  });
  it('YouTube で本人の印を1つも読めていないときは、チャンネル名が分かっていても 0 件と書かない', () => {
    const fans = [{ isReply: true }, { isReply: true }];
    expect(countOwnerReplies(fans, { platformId: 'youtube', ownerKnown: true }).byOwner).toBeNull();
    expect(countOwnerReplies([...fans, { isCreator: true }], { platformId: 'youtube', ownerKnown: true }).byOwner).toBe(0);
  });
});
