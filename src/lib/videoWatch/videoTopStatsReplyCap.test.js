/**
 * 2026-12-22: 横の欄の一番上の「コメント N 件・返信 M 件」の返信の数を、読み込んだコメント全部から数える。
 *   前はカードの videoRows(会場・マーケHTMLに渡す行。先頭 200 行で切る・VIDEO_ROWS_CAP)の中の返信だけを数えていたので、
 *   201 行目より後に読んだ返信が抜けていた。記録の件数(readComments)は上限なしなので、抜けた返信が「コメント」の側に足されていた。
 *   会場の席・横の欄の顔の札(videoReplyCountOf)は全員の行から数えるので、同じ動画で返信の合計が合わなかった。
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { ytVideoCommentAuthorsFromInnertube, ytVideoCommentsFromInnertube } from '../youtube/ytVideoWatchMeta.js';
import { buildYtVideoWatchCardModel } from '../youtube/ytVideoWatchCard.js';
import { videoTopStatsHtml, videoTopStatsModel } from './videoTopStats.js';
import { videoReplyCountOf } from './videoReplyTally.js';
import { compactVideoWatchCardForStorage } from './videoWatchCardStorage.js';
import { VIDEO_ROWS_CAP, videoCommentReadReplyCount } from './videoCommentRows.js';

const FIX = join(dirname(fileURLToPath(import.meta.url)), '../youtube/fixtures/real-dom');
const readJson = (/** @type {string} */ name) => JSON.parse(readFileSync(join(FIX, name), 'utf8'));
const NOW = Date.parse('2026-11-26T10:37:00+09:00');
const LATER_PARENTS = 120;

/**
 * mlfY1WYFpEc の公開キャプチャ(1ページ目の親 16 件と、開いた返信 2 件)のあとに、
 *   自動で読み進めた続きのページ(親 120 件と、それぞれへの返信 1 件)を足す。続きのページの行は作り物(形はキャプチャと同じ)。
 */
function bigVideoInput() {
  const page = readJson('mlfY1WYFpEc.comments-page1.json');
  const first = ytVideoCommentsFromInnertube(
    { page, replyViewer: readJson('mlfY1WYFpEc.reply-viewer.json'), replyAbingdon: readJson('mlfY1WYFpEc.reply-abingdonboyse.json') },
    { nowMs: NOW },
  );
  /** @type {any[]} */
  const later = [];
  for (let i = 0; i < LATER_PARENTS; i += 1) {
    const pid = `UgLaterParent${String(i).padStart(4, '0')}AaABAg`;
    later.push({ commentId: pid, channelId: `UCparent${i}`, name: `@parent${i}`, handle: `@parent${i}`, text: `続きのページのコメント ${i}`, replyLevel: 0, postedAtMs: NOW - 86_400_000 - i });
    later.push({ commentId: `${pid}.r1`, channelId: `UCreplier${i}`, name: `@replier${i}`, handle: `@replier${i}`, text: `返信 ${i}`, replyLevel: 1, parentId: pid, postedAtMs: NOW - 3_600_000 - i });
  }
  const authors = [
    ...ytVideoCommentAuthorsFromInnertube(page, { nowMs: NOW }),
    ...later.filter((c) => c.replyLevel === 0).map((c) => ({ channelId: c.channelId, name: c.name, handle: c.handle, commentId: c.commentId, text: c.text, postedAtMs: c.postedAtMs })),
  ];
  const comments = [...first, ...later];
  return { comments, authors };
}

function bigCard() {
  const { comments, authors } = bigVideoInput();
  return buildYtVideoWatchCardModel({
    videoId: 'mlfY1WYFpEc',
    viewCount: 135321,
    videoAuthors: authors,
    videoComments: comments,
    facts: { commentTotal: 300 },
    nowMs: NOW,
  });
}

describe('一番上の「返信 N 件」は読み込んだコメント全部から数える(200 行で切らない)', () => {
  it('読み込んだのは 258 件(親 136・返信 122)で、会場に渡す行は 200 行で切れている', () => {
    const { comments } = bigVideoInput();
    const replies = comments.filter((c) => Number(c.replyLevel) > 0 || String(c.parentId || '').trim());
    expect(comments.length).toBe(258);
    expect(replies.length).toBe(122);
    expect(videoCommentReadReplyCount(comments)).toBe(122);
    const card = bigCard();
    expect(card.readComments).toBe(258);
    expect(card.videoRows.length).toBe(VIDEO_ROWS_CAP);
  });

  it('記録の札の「コメント・返信」の分け方が、読み込んだ件数と合う', () => {
    const m = videoTopStatsModel(bigCard());
    expect(m?.recorded).toBe(258);
    expect(m?.replyCount).toBe(122);
    expect(m?.parentCount).toBe(136);
    const html = videoTopStatsHtml(bigCard());
    expect(html).toContain('コメント 136 件・返信 122 件');
    expect(html).toMatch(/data-nl-video-metric="replies"[^]*?>122</);
  });

  it('会場の席・横の欄の顔の札(videoReplyCountOf)の合計と同じ数', () => {
    const card = bigCard();
    const venueSum = card.behavior.rows.reduce((/** @type {number} */ acc, /** @type {any} */ r) => acc + videoReplyCountOf(r), 0);
    expect(venueSum).toBe(122);
    expect(videoTopStatsModel(card)?.replyCount).toBe(venueSum);
  });

  it('保存用に小さくしたカード(chrome.storage に書く形)でも同じ数', () => {
    const m = videoTopStatsModel(compactVideoWatchCardForStorage(bigCard()));
    expect(m?.replyCount).toBe(122);
    expect(m?.parentCount).toBe(136);
  });

  it('同じ commentId の返信・本文の無い行は数えない(記録の件数と同じ数え方)', () => {
    expect(videoCommentReadReplyCount([
      { commentId: 'a', text: '親', replyLevel: 0 },
      { commentId: 'a.1', text: '返信', parentId: 'a' },
      { commentId: 'a.1', text: '返信', parentId: 'a' },
      { commentId: 'a.2', text: '  ', parentId: 'a' },
      { commentId: 'a.3', text: '返信2', replyLevel: 1 },
      { text: '番号の無い返信', replyTo: '@x' },
    ])).toBe(3);
    expect(videoCommentReadReplyCount(null)).toBe(0);
  });

  it('readReplies を持たない古いカードは今までどおり行から数える', () => {
    const card = /** @type {any} */ (bigCard());
    delete card.readReplies;
    expect(videoTopStatsModel(card)?.replyCount).toBeLessThan(122);
  });
});
