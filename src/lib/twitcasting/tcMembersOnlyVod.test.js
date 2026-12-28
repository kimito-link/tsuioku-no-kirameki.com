/** @vitest-environment happy-dom */
// ツイキャスのメンバーシップ限定の録画(2026-12-04 実測: revol_ution00/movie/824111653・romi_lele/movie/843382496)。
//   ページには「メンバーシップ限定」の鍵だけが出て、動画もコメント欄も無い。ページ自身の一覧(c=list)は {"comments":[]}。
//   読めないのは本当なので数は作らない。ただ「まだ読めません」(待てば読めるように聞こえる)ではなく、本当の理由を言う。
import { describe, it, expect } from 'vitest';
import { createTcVodCommentWalk } from './tcVodCommentWalk.js';
import { tcMovieMembersOnly } from './tcPageInfo.js';
import { readVodWatchDom } from '../videoWatch/vodCommentsFromDom.js';
import { buildVodVideoWatchCardModel } from '../videoWatch/videoWatchCard.js';
import { videoRecordedHowTo } from '../videoWatch/videoTopStats.js';
import { videoBoardFromWatchCard } from '../youtube/ytVenueStandaloneVideo.js';
import { VIDEO_GRID_EMPTY_HINT_MEMBERS, VIDEO_GRID_EMPTY_HINT_REPLAY, videoGridEmptyHint } from '../videoVenueGrid.js';

/** 実ページ(ログインなし)の鍵の部分と同じ形。文字は作り物 */
const LOCKED = `<main><div class="tw-page tw-basic-page"><div class="tw-basic-page-single-column">
  <h2 data-is-userpage="true" data-is-bordered="true">ためしの録画</h2>
  <div class="tw-player-page-lock-membership-gate"><div class="tw-membership-gate " data-is-white="false">
    <div class="tw-membership-gate-title">メンバーシップ限定</div>
    <div class="tw-membership-gate-description">「ためしのプラン」プラン以上に入会すると視聴できます</div>
    <a href="https://twitcasting.tv/membershipjoindetail.php?u=example" class="tw-button-primary tw-button-primary-membership">入会する</a>
  </div></div></div></div></main>`;
/** 見られる録画(鍵が無い)。文字は作り物 */
const OPEN = '<main><div id="comment-list-app"></div></main>';
/** 一覧(c=list)の1行と同じ形。文字は作り物 */
const ROW = { type: 'comment', id: 101, message: 'ためしの一言', createdAt: 1_700_000_000_000, author: { id: 'tameshi1', name: 'ためし', screenName: 'tameshi1', profileImage: '' }, isAnonymous: false };

const parse = (/** @type {string} */ html) => new DOMParser().parseFromString(html, 'text/html');
const page = { platform: 'twitcasting', videoId: '824111653', ownerId: 'example_user', pageKey: 'tcmov:example_user/824111653' };

/** 録画の入口(vod-video-watch-entry.js の refresh)と同じ順でカードを作る */
async function cardFor(/** @type {string} */ html, /** @type {any[]} */ comments = []) {
  const walk = createTcVodCommentWalk({ fetchJson: async () => ({ comments }), sleep: async () => {}, initialPages: 2 });
  await walk.ensure(page.ownerId, page.videoId);
  const doc = parse(html);
  const read = readVodWatchDom(doc, page, { tcRows: walk.rows(page.ownerId, page.videoId) });
  const card = buildVodVideoWatchCardModel({
    platform: page.platform, videoId: page.videoId, pageKey: page.pageKey, title: read.title, viewCount: read.viewCount,
    ownerId: page.ownerId, ownerName: read.ownerName, videoAuthors: read.authors, facts: read.facts, pageSignals: read.pageSignals,
    ...(read.access ? { access: read.access } : {}), nowMs: 1,
  });
  return { walk, read, card };
}

describe('ツイキャスのメンバーシップ限定の録画', () => {
  it('ページの鍵を読む(見られる録画では読まない)', () => {
    expect(tcMovieMembersOnly(parse(LOCKED))).toBe(true);
    expect(tcMovieMembersOnly(parse(OPEN))).toBe(false);
    expect(tcMovieMembersOnly(null)).toBe(false);
  });

  it('一覧が空のまま 0 件(数は作らない)・会場と横の欄は本当の理由を言う', async () => {
    const { walk, read, card } = await cardFor(LOCKED);
    expect(walk.feedState(page.ownerId, page.videoId)).toMatchObject({ loaded: 0, loading: false, done: true, hasMore: false });
    expect(read.access).toBe('members');
    expect(read.authors).toEqual([]);
    expect(card?.videoAuthorCount).toBe(0);
    expect(card?.emptyHint).toBe(VIDEO_GRID_EMPTY_HINT_MEMBERS);
    // 横の欄の「この録画のデータ」
    expect(card?.recordedSummary).toBe(VIDEO_GRID_EMPTY_HINT_MEMBERS);
    // 横の欄の記録の札
    expect(videoRecordedHowTo(card, null)).toBe('メンバー限定で読めません');
    // 会場の空の案内(venueVideoGrid の paintEmptyVideoGrid と同じ呼び方)
    const board = /** @type {any} */ (videoBoardFromWatchCard(card));
    expect(videoGridEmptyHint({ emptyHint: board?.emptyHint, platform: board?.platform })).toBe(VIDEO_GRID_EMPTY_HINT_MEMBERS);
  });

  it('鍵の無い録画で、まだ並んでいないときは、再生すると並ぶと言う', async () => {
    const { read, card } = await cardFor('<main></main>');
    expect(read.access).toBeUndefined();
    expect(card?.emptyHint).toBeUndefined();
    expect(card?.recordedSummary).toBe(VIDEO_GRID_EMPTY_HINT_REPLAY);
    expect(videoRecordedHowTo(card, null)).toBe('再生すると増える');
  });

  it('鍵があってもコメントが読めていれば(入会済みなど)案内は出さない', async () => {
    const { card } = await cardFor(LOCKED, [ROW]);
    expect(card?.videoAuthorCount).toBeGreaterThan(0);
    expect(card?.emptyHint).toBeUndefined();
  });
});
