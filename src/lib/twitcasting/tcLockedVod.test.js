/** @vitest-environment happy-dom */
// 合言葉つきのツイキャス録画(2026-12-31 実測・ログインなし): ページには動画もコメント欄も無く、一覧(c=list)は {"comments":[]}。
//   1件も読めていないのに、横の欄が「✓ 読み込み完了」、会場が「再生すると…並びます」と出ていた。
import { describe, it, expect } from 'vitest';
import { readVodWatchDom } from '../videoWatch/vodCommentsFromDom.js';
import { buildVodVideoWatchCardModel } from '../videoWatch/videoWatchCard.js';
import { videoLoadState, videoRecordedHowTo, videoTopStatsHtml } from '../videoWatch/videoTopStats.js';
import { videoGridEmptyHint } from '../videoVenueGrid.js';
import { createTcVodCommentWalk } from './tcVodCommentWalk.js';

/** 実ページと同じ形。文字は作り物 */
const PASSCODE = `<main><div class="tw-basic-page-single-column"><h2 data-is-userpage="true">ためしの録画</h2>
  <div class="tw-empty-state tw-player-page-lock-empty-state"><span class="tw-empty-state-text">閲覧するには合言葉が必要です</span>
  <form method="post"><input type="text" name="password"><button>送信</button></form></div></div></main>`;
const MEMBERS = '<main><div class="tw-player-page-lock-membership-gate"><div>メンバーシップ限定</div></div></main>';
const OPEN = '<main><div id="comment-list-app"></div></main>';
const ROW = { type: 'comment', id: 101, message: 'ためしの一言', createdAt: 1_700_000_000_000, author: { id: 'tameshi1', name: 'ためし', screenName: 'tameshi1', profileImage: '' }, isAnonymous: false };
const page = { platform: 'twitcasting', videoId: '824111653', ownerId: 'example_user', pageKey: 'tcmov:example_user/824111653' };

/** 録画の入口(vod-video-watch-entry.js の refresh)と同じ順。読み終わったところまで進める */
async function finishedCard(/** @type {string} */ html, /** @type {any[]} */ comments = []) {
  const walk = createTcVodCommentWalk({ fetchJson: async () => ({ comments }), sleep: async () => {}, initialPages: 2 });
  await walk.ensure(page.ownerId, page.videoId);
  const read = readVodWatchDom(new DOMParser().parseFromString(html, 'text/html'), page, { tcRows: walk.rows(page.ownerId, page.videoId) });
  const card = buildVodVideoWatchCardModel({
    platform: page.platform, videoId: page.videoId, pageKey: page.pageKey, title: read.title, viewCount: read.viewCount,
    ownerId: page.ownerId, ownerName: read.ownerName, videoAuthors: read.authors, facts: read.facts, pageSignals: read.pageSignals,
    ...(read.access ? { access: read.access } : {}), nowMs: 1,
  });
  return /** @type {any} */ ({ ...card, commentFeed: walk.feedState(page.ownerId, page.videoId) });
}

describe('鍵のかかったツイキャスの録画', () => {
  it.each([
    ['合言葉', PASSCODE, '合言葉つきの録画なので、合言葉を入れるまでコメントは読めません。', '合言葉が必要で読めません'],
    ['メンバーシップ', MEMBERS, 'メンバーシップ限定の録画なので、入会していないとコメントは読めません。', 'メンバー限定で読めません'],
  ])('%s: 読み終わっても「読み込み完了」と言わず、読めない理由を言う', async (_name, html, hint, howTo) => {
    const card = await finishedCard(html);
    expect(card.commentFeed.done).toBe(true);
    expect(videoLoadState(card)).toEqual({ state: 'none', label: '' });
    expect(videoRecordedHowTo(card, 0)).toBe(howTo);
    expect(videoTopStatsHtml(card)).toContain(howTo);
    expect(videoTopStatsHtml(card)).not.toContain('読み込み完了');
    expect(videoGridEmptyHint({ emptyHint: card.emptyHint, platform: 'twitcasting' })).toBe(hint);
  });

  it('鍵があっても読めていれば、ふつうの録画と同じ', async () => {
    const card = await finishedCard(PASSCODE, [ROW]);
    expect(card.emptyHint).toBeUndefined();
    expect(videoLoadState(card).state).toBe('done');
  });

  it('鍵の無い録画は今までどおり', async () => {
    const card = await finishedCard(OPEN);
    expect(card.emptyHint).toBeUndefined();
    expect(videoLoadState(card)).toEqual({ state: 'done', label: '✓ 読み込み完了' });
  });
});
