// Instagram の投稿が、ほかのサービスの動画と同じ共通部品を通ってカードになるか(読み取り → 記録の行 → 控えから戻したカード)。
import { expect, it } from 'vitest';
import { venueItemsForPlatform } from '../platform/platformMetrics.js';
import { videoCommentRowsForStore } from '../videoWatch/videoCommentRows.js';
import { videoIdentityFromUrl } from '../videoWatch/videoIdentity.js';
import { accumulatedVideoCard, videoRecordedCommentId } from '../videoWatch/videoRecordedCard.js';
import { videoLoadState, videoTopStatsHtml, videoTopStatsModel, videoRecordedHowTo } from '../videoWatch/videoTopStats.js';
import { buildVodVideoWatchCardModel, vodCommentsInPageOrder, vodVideoWatchCardInnerHtml } from '../videoWatch/videoWatchCard.js';
import { readVodWatchDom } from '../videoWatch/vodCommentsFromDom.js';
import { vodPageHrefFromPageKey, vodWatchPageFromUrl } from '../videoWatch/vodWatchUrl.js';
import { videoCommentFeedLine } from '../videoWatch/videoCommentFeedBar.js';
import { videoGridEmptyHint } from '../videoVenueGrid.js';
import { influenceKeysForPerson } from '../influentialViewer.js';
import { igMediaIdFromShortcode, igPostsIn } from './igParse.js';

const CODE = 'DSampleAb1_';
const URL_ = `https://www.instagram.com/p/${CODE}/`;
const DAY = 86_400_000;
const comment = (commentId, username, text, over = {}) => ({ commentId, parentId: '', username, name: '', avatarUrl: 'https://a.cdninstagram.com/a.jpg', text, postedAtMs: Date.now() - 3 * DAY - 1000, likeCount: 2, replyCount: 0, verified: false, ...over });
const post = { code: CODE, mediaId: igMediaIdFromShortcode(CODE), caption: '\n夕方の海\n二行目', postedAtMs: Date.now() - 5 * DAY, views: null, likes: 1200, comments: 3, username: 'owner.san', name: 'おーなー', avatarUrl: 'https://a.cdninstagram.com/o.jpg' };

function cardOf(igRows, igPost, url = URL_) {
  const page = vodWatchPageFromUrl(url);
  const read = readVodWatchDom(/** @type {any} */ ({ location: { href: url } }), page, { igRows, igPost });
  const model = buildVodVideoWatchCardModel({ ...read, platform: 'instagram', videoId: page.videoId, pageKey: page.pageKey, videoAuthors: read.authors });
  const rows = videoCommentRowsForStore(vodCommentsInPageOrder(read.authors), { videoId: page.pageKey, platform: 'instagram' })
    .map((r) => ({ ...r, id: videoRecordedCommentId({ officialId: r.id }), ...(r.parentId ? { parentId: videoRecordedCommentId({ officialId: r.parentId }) } : {}) }));
  return { rows, card: accumulatedVideoCard(null, model, rows, 'vrec:x') };
}

it('同じ投稿は URL の形が違っても同じ鍵で、鍵から投稿のページへ戻れる', () => {
  const key = `igpost:${CODE}`;
  expect(videoIdentityFromUrl(URL_)).toEqual({ service: 'instagram', videoId: CODE, key });
  expect(videoIdentityFromUrl(`https://www.instagram.com/owner.san/reel/${CODE}/`)?.key).toBe(key);
  expect(vodPageHrefFromPageKey(key)).toBe(URL_);
});

it('題・数・人・返信・時期が共通のカードに入る', () => {
  const { card } = cardOf([
    comment('18000001', 'aoi.sample', 'きれいですね', { replyCount: 1 }),
    comment('18000002', 'owner.san', 'ありがとう', { parentId: '18000001', postedAtMs: Date.now() - 2 * DAY - 1000 }),
    comment('18000003', 'midori_sample', '行ってみたい', { name: 'みどり', verified: true }),
  ], post);
  expect(card).toMatchObject({ title: '夕方の海', ownerName: 'おーなー', ownerId: 'owner.san', readComments: 3 });
  const stats = videoTopStatsModel(card);
  expect(stats).toMatchObject({ recorded: 3, replyCount: 1, parentCount: 2, officialComments: 3, views: null });
  expect(stats?.chips.find((c) => c.key === 'likes')).toMatchObject({ label: 'いいね', value: 1200 });

  const people = new Map(card.behavior.rows.map((/** @type {any} */ r) => [r.id, r]));
  const aoi = people.get('ig:aoi.sample');
  expect(aoi).toMatchObject({ name: 'aoi.sample', handle: '@aoi.sample', channelUrl: 'https://www.instagram.com/aoi.sample/' });
  expect(aoi.comments[0]).toMatchObject({ text: 'きれいですね', timeText: '3 日前', likeCount: 2 });
  expect(aoi.comments[0].replies[0]).toMatchObject({ text: 'ありがとう', isCreator: true, handle: '@owner.san' });
  expect(people.get('ig:midori_sample')).toMatchObject({ name: 'みどり', verified: true });
});

it('コメントがまだ無いとき、本当の理由だけを言う', () => {
  const reels = `https://www.instagram.com/reels/${CODE}/`;
  expect(videoGridEmptyHint(cardOf([], { ...post, comments: 0 }).card)).toBe('この投稿には、まだコメントがありません。');
  expect(videoGridEmptyHint(cardOf([], post, reels).card)).toContain('コメントボタンを押すと');
  expect(cardOf([], null).card).toMatchObject({ title: '', viewCount: null });
});

it('投稿した人がコメントをオフにしている投稿では「まだ」と言わず、オフだと言う', () => {
  const [off] = igPostsIn({ code: CODE, pk: post.mediaId, comment_count: 0, comments_disabled: true, user: { username: 'owner.san' } });
  const [on] = igPostsIn({ code: CODE, pk: post.mediaId, comment_count: 0, comments_disabled: null, user: { username: 'owner.san' } });
  expect(vodVideoWatchCardInnerHtml(cardOf([], on).card)).toContain('まだコメントがありません');
  for (const url of [URL_, `https://www.instagram.com/reels/${CODE}/`]) {
    const card = { ...cardOf([], off, url).card, commentFeed: { loaded: 0, auto: false, hasMore: false, error: 'comments-off' } };
    const html = vodVideoWatchCardInnerHtml(card);
    expect(html).not.toMatch(/まだコメントがありません|待っていると|data-open-comments|もう一度読む/);
    expect(videoRecordedHowTo(card, 0)).toBe('コメントはオフになっています');
    expect(videoLoadState(card).label).toBe('');
  }
});

it('前に開いたときの「まだコメントがありません」を、オフだと分かったあとに残さない', () => {
  const page = vodWatchPageFromUrl(URL_);
  const observe = (igPost) => {
    const read = readVodWatchDom(/** @type {any} */ ({ location: { href: URL_ } }), page, { igRows: [], igPost });
    return buildVodVideoWatchCardModel({ ...read, platform: 'instagram', videoId: page.videoId, pageKey: page.pageKey, videoAuthors: read.authors });
  };
  const before = accumulatedVideoCard(null, observe({ ...post, comments: 0 }), [], 'vrec:x');
  expect(before.emptyHint).toContain('まだコメントがありません');
  const after = accumulatedVideoCard(before, observe({ ...post, comments: 0, commentsOff: true }), [], 'vrec:x');
  expect(videoGridEmptyHint(after)).not.toContain('まだコメントがありません');
});

it('続きは自動で読まないので、待っていれば増えるとは言わない', () => {
  const feed = (hasMore) => ({ platform: 'instagram', commentFeed: { loaded: 15, hasMore, done: !hasMore, auto: false } });
  expect(videoRecordedHowTo(feed(true), 15)).toBe('会場の「続きを見る」で増える');
  expect(videoRecordedHowTo(feed(false), 15)).toBe('最後まで読み込み済み');
});

it('ログインしていなくて続きが出ないときは、そう言う。もう一度読むとは勧めない', () => {
  const commentFeed = { loaded: 8, hasMore: true, done: false, auto: false, error: 'signed-out' };
  expect(videoRecordedHowTo({ platform: 'instagram', commentFeed }, 8)).toBe('ログインすると続きも読めます');
  expect(videoLoadState({ platform: 'instagram', commentFeed }).label).toBe('');
  expect(videoLoadState({ platform: 'youtube', commentFeed: { ...commentFeed, error: 'busy' } }).label).toBe('止まりました');
  expect(videoCommentFeedLine(commentFeed)).toMatchObject({ status: 'ログインすると続きも読めます', action: '' });
});

it('開き直して前の記録が足されたら、下の文も全部の人数で言う', () => {
  const before = cardOf([comment('18000001', 'aoi.sample', 'いい')], post);
  const now = cardOf([comment('18000002', 'midori_sample', '行きたい')], post);
  const card = accumulatedVideoCard(before.card, now.card, [...before.rows, ...now.rows], 'vrec:x');
  expect(vodVideoWatchCardInnerHtml(card, { head: false })).toContain('このPCに記録したコメントの投稿者は 2 人です。');
});

it('再生数の無い写真の投稿は、いいねを大きく1回だけ出す。再生数があれば再生数を出す', () => {
  const labels = (/** @type {any} */ p) => [...videoTopStatsHtml(cardOf([comment('18000001', 'aoi.sample', 'いい')], p).card).matchAll(/(?:stat-label|stats__label)">([^<]+)/g)].map((m) => m[1]);
  expect(labels(post)).not.toContain('再生数');
  expect(labels(post).filter((l) => l === 'いいね')).toHaveLength(1);
  expect(labels({ ...post, views: 5000 })).toEqual(expect.arrayContaining(['再生数', 'いいね']));
});

it('投稿者の顔の住所が長くても切らない(切ると表示できない)', () => {
  const avatarUrl = `https://a.cdninstagram.com/o.jpg?x=${'a'.repeat(700)}`;
  expect(cardOf([comment('18000001', 'aoi.sample', 'いい')], { ...post, avatarUrl }).card.ownerIconUrl).toBe(avatarUrl);
});

it('影響力の控えを引く鍵は Instagram の名前だけ(同じ名前の YouTube の人と取り違えない)', () => {
  expect(influenceKeysForPerson({ userId: 'ig:aoi.sample', handle: '@aoi.sample', login: 'aoi.sample' })).toEqual(['ig:aoi.sample']);
});

it('会場の帯も、ページと同じ「いいね」と呼ぶ', () => {
  const bag = { records: { text: '', isPlaceholder: true }, concurrent: { text: '', isPlaceholder: true }, streamAge: { text: '', isPlaceholder: true }, facts: { contentKind: 'video', likes: 1200 } };
  const label = (/** @type {string} */ id) => venueItemsForPlatform(id, bag)?.find((i) => i.key === 'likes')?.label;
  expect(label('instagram')).toBe('いいね');
  expect(label('youtube')).toBe('高評価');
});

it('シェアと再投稿の数を出し、読めない Facebook の分は「取りこぼし」に見せない', () => {
  // 2026-12-29 本物の投稿: コメント 56 件のうち「Facebookからのコメントが8件あります」
  const { card } = cardOf([comment('18000001', 'aoi.sample', 'きれい'), comment('18000002', 'ren.sample', 'すてき')], { ...post, comments: 6, shares: 1876, reposts: 44, fbComments: 4 });
  const done = { ...card, commentFeed: { loaded: 2, done: true, hasMore: false } };
  expect(videoTopStatsModel(done)?.chips).toEqual(expect.arrayContaining([expect.objectContaining({ label: 'シェア', value: 1876 }), expect.objectContaining({ label: '再投稿', value: 44 })]));
  expect(videoRecordedHowTo(done, 2)).toBe('残り 4 件は Facebook のコメントです');
});
