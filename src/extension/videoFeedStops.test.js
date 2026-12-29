// @vitest-environment happy-dom
import { it, expect, vi, beforeEach, afterEach } from 'vitest';
import { accumulatedVideoCard } from '../lib/videoWatch/videoRecordedCard.js';
import { videoLoadState } from '../lib/videoWatch/videoTopStats.js';
import { buildVodVideoWatchCardModel } from '../lib/videoWatch/videoWatchCard.js';
import { createIgPostFeed } from './igPostFeed.js';
import { createVenueVideoGrid } from './venueVideoGrid.js';
vi.mock('./influenceCacheClient.js', async (o) => ({ ...(await o()), rememberInfluenceCounts: vi.fn(), scheduleInfluenceRead: vi.fn() }));
const row = (commentId, over = {}) => ({ commentId, parentId: '', username: `u${commentId}`, name: '', avatarUrl: '', text: 'あ', postedAtMs: 1, likeCount: null, replyCount: null, verified: false, ...over });
const comments = (mediaId, rows, over = {}) => window.dispatchEvent(new MessageEvent('message', { source: window, data: { source: 'nl-ig-main', t: 'comments', page: { mediaId, rows, hasMore: true, total: 9, ...over } } }));
beforeEach(() => vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); document.body.innerHTML = ''; });

it('返信を読み終えたら「返信があとN件」が消える', () => {
  const mk = (feed) => { // vod-video-watch-entry.js:287-301 と同じ組み立て
    const card = buildVodVideoWatchCardModel({ platform: 'instagram', videoId: 'DSampleAb1_', pageKey: 'igpost:DSampleAb1_', title: 't', viewCount: 1, videoAuthors: [{ id: 'a', name: 'a', avatarUrl: '', postedAtMs: 1, commentCount: 1, comments: [{ text: 'x' }] }], facts: { commentTotal: 3 }, nowMs: 1 });
    return Object.assign({ ...card, videoId: 'igpost:DSampleAb1_' }, { commentFeed: feed }, feed.unreadReplies ? { unreadReplies: feed.unreadReplies } : {});
  };
  const rows = ['1', '2', '3'].map((id) => ({ id, channelId: 'a', author: 'a', text: id }));
  const first = accumulatedVideoCard(null, mk({ loaded: 1, total: 3, hasMore: true, done: false, auto: true, unreadReplies: 2 }), rows.slice(0, 1), 'k');
  const last = accumulatedVideoCard(first, mk({ loaded: 3, total: 3, hasMore: false, done: true, auto: true, unreadReplies: 0 }), rows, 'k');
  expect(videoLoadState(last)).toEqual({ state: 'done', label: '✓ 読み込み完了' });
});

it('返信のボタンを押しても何も届かなければ、3回で止まる', async () => {
  const feed = createIgPostFeed({ onChange: () => {} });
  comments('100', [row('1', { replyCount: 500 })], { hasMore: false, total: 999 });
  document.body.innerHTML = Array.from({ length: 60 }, () => '<button>返信2件を見る</button>').join('');
  let n = 0;
  document.body.addEventListener('click', () => { n += 1; });
  for (let i = 0; i < 60 && feed.feedState('100').auto; i += 1) { const m = feed.more('100'); await vi.runAllTimersAsync(); await m; }
  expect(n).toBeLessThanOrEqual(3);
});

it('コメント欄を一度閉じても、開き直せば返信の続きを読める', async () => {
  const feed = createIgPostFeed({ onChange: () => {} });
  comments('100', [row('1', { replyCount: 2 })], { hasMore: false, total: 9 });
  let m = feed.more('100'); await vi.runAllTimersAsync(); await m; // 欄が閉じている
  document.body.innerHTML = '<button>返信2件を見る</button>';
  const click = vi.fn(); document.querySelector('button').addEventListener('click', click);
  m = feed.more('100'); await vi.runAllTimersAsync(); await m;
  expect(click).toHaveBeenCalledTimes(1);
});

it('名前のリンクだけがあってボタンが無くても、あとでボタンが出れば返信の続きを読む', async () => {
  const feed = createIgPostFeed({ onChange: () => {} });
  comments('100', [row('1', { replyCount: 2 })], { hasMore: false, total: 9 });
  document.body.innerHTML = '<a href="/u1/">u1</a>';
  let m = feed.more('100'); await vi.runAllTimersAsync(); await m;
  expect(feed.feedState('100')).toMatchObject({ hasMore: false, done: true });
  document.body.insertAdjacentHTML('beforeend', '<button>返信2件を見る</button>');
  const click = vi.fn(); document.querySelector('button').addEventListener('click', click);
  m = feed.more('100'); await vi.runAllTimersAsync(); await m;
  expect(click).toHaveBeenCalledTimes(1);
});

function grid(feedState, n = 3) {
  const root = document.createElement('div'); const seatsHost = document.createElement('div'); const topBarList = document.createElement('div');
  root.append(seatsHost, topBarList); document.body.append(root);
  const ios = [];
  vi.stubGlobal('IntersectionObserver', class { constructor(cb) { this.cb = cb; ios.push(this); } observe() {} disconnect() {} });
  const cur = { feed: feedState }; const ls = []; const request = vi.fn();
  const g = createVenueVideoGrid({ seatsHost, topBarList, getRoot: () => root, isOpen: () => true, liveKey: () => 'k', hoverDataByEl: new WeakMap(), closeHoverCard: () => {},
    getVideoBoard: async () => ({ contentKind: 'video', platform: 'youtube', rows: Array.from({ length: n }, (_, i) => ({ id: `UC${i}`, name: `@${i}`, avatarUrl: '', pageAgeMs: 0, pageOrder: i, commentCount: 1, comments: [{ text: 'a', timeText: '1日前' }] })) }),
    buildTile: () => { const e = document.createElement('span'); e.innerHTML = '<span class="nl-story-userlane-meta"></span>'; return e; }, displayName: (x) => x, platformId: 'youtube',
    commentFeed: { getState: () => cur.feed, request, onChange: (cb) => ls.push(cb), alsoReread: true } });
  const push = (p) => { cur.feed = { ...cur.feed, ...p }; for (const cb of ls) cb(); };
  return { g, ios, request, push, seatsHost, cur };
}
it('一度送ったあと「止める」を押したら、送り直すまで頼まない', async () => {
  const t = grid({ loaded: 20, hasMore: true, loading: true, mode: 'all' });
  t.g.sync('video'); await vi.advanceTimersByTimeAsync(50);
  t.ios[0].cb([{ isIntersecting: true }]);
  t.seatsHost.dispatchEvent(new Event('wheel')); await vi.advanceTimersByTimeAsync(3000);
  t.request.mockClear();
  t.push({ loaded: 40 });
  const stop = document.querySelector('[data-vgrid-feed="stop"]'); 
  stop.click();
  t.push({ loading: false, mode: '' });
  await vi.advanceTimersByTimeAsync(30000);
  expect(t.request.mock.calls).toEqual([['stop']]);
});
it('上限(auto:false)のあと、一度だけ送ったことがある人に、自動で続きを頼み続けない', async () => {
  const t = grid({ loaded: 20, hasMore: true, loading: false, auto: true });
  t.g.sync('video'); await vi.advanceTimersByTimeAsync(50);
  t.ios[0].cb([{ isIntersecting: true }]);
  t.seatsHost.dispatchEvent(new Event('wheel'));
  await vi.advanceTimersByTimeAsync(100);
  t.push({ auto: false, loaded: 400 }); t.request.mockClear();
  for (let i = 0; i < 30; i += 1) { await vi.advanceTimersByTimeAsync(2500); if (t.request.mock.calls.length > i) t.push({ loaded: 400 + 10 * (i + 1) }); }
  expect(t.request.mock.calls.length).toBeLessThanOrEqual(1);
});
