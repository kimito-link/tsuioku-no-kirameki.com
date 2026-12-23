/** @vitest-environment happy-dom */
/**
 * 2026-12-22: 同じ動画・同じ人の「返信の数」を、会場と横の欄で同じ決め方で数える(videoReplyTally.js)。
 *   前は会場(videoRepliesReceivedBy)が「チャンネル…|本文」、横の欄の顔の札(viewerBehaviorLiveLayout.js)が「id|本文」で別々に重ねていた。
 *   人ごとの返信(creatorReplies / viewerReplies)は本文を 180 字で切るが、コメントごとの返信(comments[].replies)は切らないので、
 *   180 字より長い返信は会場だけ別の返信として2回数え、返信の一覧にも2回出ていた(横の欄の札は 1)。
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ytVideoCommentAuthorsFromInnertube, ytVideoCommentsFromInnertube } from '../youtube/ytVideoWatchMeta.js';
import { buildYtVideoWatchCardModel } from '../youtube/ytVideoWatchCard.js';
import { buildVideoVenueGridModel } from '../videoVenueGrid.js';
import { hydrateViewerBehaviorLiveLayout } from '../../extension/viewerBehaviorLiveLayout.js';
import { videoReplyDedupeKey, videoReplyCountOf } from './videoReplyTally.js';

const FIX = join(dirname(fileURLToPath(import.meta.url)), '../youtube/fixtures/real-dom');
const readJson = (/** @type {string} */ name) => JSON.parse(readFileSync(join(FIX, name), 'utf8'));
const NOW = Date.parse('2026-11-26T10:37:00+09:00');
const CATMOON = 'UCQPtmz2L7pJyxqPcCZLo9-w';

/** mlfY1WYFpEc の公開キャプチャ。@mickx_dreamer_YT の返信の本文だけ、同じページにある 500 字ほどの歌詞のコメントに差し替える */
function longReplyCard() {
  const page = readJson('mlfY1WYFpEc.comments-page1.json');
  const replyViewer = readJson('mlfY1WYFpEc.reply-viewer.json');
  const replyAbingdon = readJson('mlfY1WYFpEc.reply-abingdonboyse.json');
  const longText = page.frameworkUpdates.entityBatchUpdate.mutations
    .map((/** @type {any} */ m) => String(m?.payload?.commentEntityPayload?.properties?.content?.content || ''))
    .find((/** @type {string} */ t) => t.length > 400);
  expect(longText && longText.length).toBeGreaterThan(180);
  replyViewer.frameworkUpdates.entityBatchUpdate.mutations[0].payload.commentEntityPayload.properties.content.content = longText;
  const comments = ytVideoCommentsFromInnertube({ page, replyViewer, replyAbingdon }, { nowMs: NOW });
  return buildYtVideoWatchCardModel({
    videoId: 'mlfY1WYFpEc',
    viewCount: 135321,
    videoAuthors: ytVideoCommentAuthorsFromInnertube(page, { nowMs: NOW }),
    videoComments: comments,
    nowMs: NOW,
  });
}

describe('返信の数は会場と横の欄で同じ(180 字より長い返信)', () => {
  it('会場の席: 長い返信を1件と数え、一覧にも1回だけ出す', () => {
    const card = longReplyCard();
    const seat = buildVideoVenueGridModel(card.behavior)?.bands[0]?.seats.find((s) => s.userId === CATMOON);
    expect(seat).toBeTruthy();
    expect(seat.replyCount).toBe(1);
    expect(seat.replies.map((/** @type {any} */ r) => r.name)).toEqual(['@mickx_dreamer_YT']);
  });

  it('横の欄の顔の札も同じ 1 件', () => {
    const card = longReplyCard();
    document.body.innerHTML = '<div id="host"><div data-live-lane-host></div></div>';
    const host = /** @type {HTMLElement} */ (document.getElementById('host'));
    hydrateViewerBehaviorLiveLayout(host, card.behavior, { document });
    const badge = host.querySelector(`[data-user-key="u:${CATMOON}"] .nl-story-userlane-reply-badge`);
    expect(badge?.textContent).toBe('💬1');
    const row = card.behavior.rows.find((/** @type {any} */ r) => r.id === CATMOON);
    expect(videoReplyCountOf(row)).toBe(1);
  });

  it('重ねる鍵: 人は channelId → id → @ハンドル → 名前、本文は空白をまとめて 180 字まで', () => {
    const long = 'あ'.repeat(200);
    expect(videoReplyDedupeKey({ channelId: 'UC1', id: 'x', text: long })).toBe(videoReplyDedupeKey({ id: 'UC1', text: `${long.slice(0, 180)}` }));
    expect(videoReplyDedupeKey({ handle: '@a', text: ' ありがとう\n ' })).toBe('@a|ありがとう');
    expect(videoReplyDedupeKey({ id: 'A', text: 'ありがとう' })).not.toBe(videoReplyDedupeKey({ id: 'B', text: 'ありがとう' }));
    expect(videoReplyDedupeKey({})).toBe('');
  });
});
