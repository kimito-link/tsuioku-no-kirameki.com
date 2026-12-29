// @vitest-environment happy-dom
// v0.1.2303 りんく 11-30「ユーザーはすべてのこめんとがみたいはず」「遅滞ロードは？」:
//   動画の会場は最初に VIDEO_GRID_PAGE_SEATS 席だけ描き、下まで送る(またはボタン)と同じ数ずつ足す。
//   全部描いたら、コメントの続きを 1 ページ読む合図(more)を送る。「コメントを全部読む」「止める」は合図を送るだけ。
import { describe, it, expect, vi, afterEach } from 'vitest';
import { buildVideoTopSupporters } from '../lib/videoWatch/videoTopSupporters.js';
import { videoLoadState, videoRecordedHowTo } from '../lib/videoWatch/videoTopStats.js';
import { hydrateNicoVideoVenueMore } from './hydrateNicoVideoVenueMore.js';
import { videoFeedEndLine, videoFeedExhausted, videoHasNoComments } from '../lib/videoWatch/videoCommentFeedBar.js';
import { createVenueVideoGrid, VIDEO_GRID_PAGE_SEATS, VIDEO_GRID_RETRY_LIMIT } from './venueVideoGrid.js';
import { videoCommentFeedLine } from '../lib/videoWatch/videoCommentFeedBar.js';

/** @param {number} n */
function board(n) {
  return {
    contentKind: 'video',
    platform: 'youtube',
    rows: Array.from({ length: n }, (_, i) => ({
      id: `UC${String(i).padStart(22, '0')}`, name: `@p${i}`, avatarUrl: '', pageAgeMs: 0, pageOrder: i, commentCount: 1,
      comments: [{ text: `こんにちは ${i}`, timeText: '1日前' }],
    })),
  };
}

function setup({ people = 150, feedState = /** @type {any} */ ({}), withFeed = true } = {}) {
  const root = document.createElement('div');
  const title = document.createElement('div');
  title.className = 'nlsb-title';
  const seatsHost = document.createElement('div');
  const topBarList = document.createElement('div');
  root.append(title, seatsHost, topBarList);
  document.body.appendChild(root);
  const cur = { board: board(people), feed: feedState };
  /** @type {(() => void)[]} */
  const feedListeners = [];
  const request = vi.fn();
  const retryFaces = vi.fn();
  /** @type {WeakMap<HTMLElement, any>} */
  const hoverDataByEl = new WeakMap();
  const grid = createVenueVideoGrid({
    seatsHost, topBarList, getRoot: () => root, isOpen: () => true, liveKey: () => 'lv1',
    getVideoBoard: async () => cur.board, hoverDataByEl, closeHoverCard: () => {},
    buildTile: (p) => {
      const el = document.createElement('span');
      el.className = 'nl-story-userlane-cell';
      el.innerHTML = '<span class="nl-story-userlane-meta"></span>';
      el.dataset.name = p.name;
      el.dataset.avatar = p.avatar;
      return el;
    },
    displayName: (n) => n, platformId: 'youtube', retryFaces,
    ...(withFeed ? { commentFeed: { getState: () => cur.feed, request, onChange: (/** @type {() => void} */ cb) => feedListeners.push(cb) } } : {}),
  });
  const units = () => seatsHost.querySelectorAll('.nlsb-vgrid-unit');
  const more = () => /** @type {HTMLButtonElement} */ (seatsHost.querySelector('.nlsb-vgrid-more'));
  const feedBar = () => /** @type {HTMLElement} */ (seatsHost.querySelector('.nlsb-vgrid-feed'));
  return { hoverDataByEl, root, title, seatsHost, grid, cur, request, retryFaces, units, more, feedBar, feedListeners };
}
const flush = async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); };

describe('v0.1.2303 動画の会場: 全員を数え、見える分だけ描く(遅延ロード)', () => {
  it('見えている60席が同じでも、読み足した人数を段と見出しの両方に出す', async () => {
    const t = setup({ people: 80 });
    const clock = vi.spyOn(Date, 'now').mockReturnValue(100000);
    try {
      t.grid.sync('video'); await flush();
      const first = t.units()[0];
      t.cur.board = board(100);
      clock.mockReturnValue(105000);
      t.grid.sync('video'); await flush();
      expect(t.title.textContent).toBe('会場参加者 100人');
      expect(t.seatsHost.querySelector('.nl-story-userlane-tier-hint').textContent).toContain('100人');
      expect(t.units()[0]).toBe(first);
    } finally {
      clock.mockRestore();
    }
  });

  it('最初は 60 席だけ描き、見出しの人数は全員', async () => {
    const t = setup({ people: 150 });
    t.grid.sync('video');
    await flush();
    expect(t.units()).toHaveLength(VIDEO_GRID_PAGE_SEATS);
    expect(t.grid.seatCount()).toBe(VIDEO_GRID_PAGE_SEATS);
    expect(t.grid.headCount()).toBe(150);
    expect(t.grid.titleText()).toBe('会場参加者 150人');
    expect(t.title.textContent).toBe('会場参加者 150人');
    expect(t.more().hidden).toBe(false);
    expect(t.more().textContent).toBe('▼ 続きを見る（あと 90 人）');
  });

  it('ボタン(下まで送ったときと同じ)で 60 席ずつ足す。描いた席は作り直さない', async () => {
    const t = setup({ people: 150 });
    t.grid.sync('video');
    await flush();
    const first = t.units()[0];
    t.more().click();
    await flush();
    expect(t.units()).toHaveLength(120);
    expect(t.units()[0]).toBe(first);
    t.more().click();
    await flush();
    expect(t.units()).toHaveLength(150);
    // 全部描いたら、コメントの続きを読む一言に変わる(押しても同じ)
    expect(t.more().textContent).toBe('▼ 続きを見る（コメントの続きを読み込みます）');
    expect(t.request).not.toHaveBeenCalled();
    t.more().click();
    expect(t.request).toHaveBeenCalledWith('more');
  });

  it('席を足すときに、先に描いた人のアイコンが届いていれば、その席だけ描き直す', async () => {
    const t = setup({ people: 150 });
    t.grid.sync('video');
    await flush();
    const [first, second] = t.units();
    t.cur.board.rows[1].avatarUrl = 'https://yt3.ggpht.com/late=s88';
    t.more().click();
    await flush();
    expect(t.units()).toHaveLength(120);
    expect(t.units()[0]).toBe(first);
    expect(t.units()[1]).not.toBe(second);
    expect(t.units()[1].querySelector('[data-avatar]').dataset.avatar).toBe('https://yt3.ggpht.com/late=s88');
  });

  it('席を読み直すたびに、読めなかった顔の見回りを頼む', async () => {
    const t = setup({ people: 5 });
    t.grid.sync('video');
    await flush();
    expect(t.retryFaces).toHaveBeenCalledTimes(1);
  });

  it('v0.1.2329/2354: 下端の一言が見えたら、押さなくても続きの席を足す。続きのコメントは、スクロールしなくても読む', async () => {
    vi.useFakeTimers();
    /** @type {any[]} */
    const ios = [];
    vi.stubGlobal('IntersectionObserver', class {
      /** @param {any} cb */
      constructor(cb) { this.cb = cb; ios.push(this); }
      observe() {}
      disconnect() {}
    });
    try {
      const t = setup({ people: 200, feedState: { loaded: 20, total: 7496, hasMore: true } });
      t.grid.sync('video');
      await vi.advanceTimersByTimeAsync(10);
      expect(t.units()).toHaveLength(60);
      expect(ios).toHaveLength(1);
      // 目印が見えた(下まで送った): 押さなくても 60 席ずつ足す。低スペック機のため 1.2 秒に 1 回まで
      ios[0].cb([{ isIntersecting: true }]);
      await vi.advanceTimersByTimeAsync(100);
      expect(t.units()).toHaveLength(120);
      await vi.advanceTimersByTimeAsync(300);
      expect(t.units()).toHaveLength(120);
      await vi.advanceTimersByTimeAsync(1300);
      expect(t.units()).toHaveLength(180);
      await vi.advanceTimersByTimeAsync(1300);
      expect(t.units()).toHaveLength(200);
      // 全部描いたら、開いて見ているだけで続きを読む(2026-12-29)。届くたびに次の 1 ページ
      await vi.advanceTimersByTimeAsync(2100);
      expect(t.request).toHaveBeenCalledTimes(1);
      for (let i = 0; i < 6; i += 1) {
        t.cur.feed = { ...t.cur.feed, loading: true };
        for (const cb of t.feedListeners) cb();
        t.cur.feed = { ...t.cur.feed, loading: false, loaded: t.cur.feed.loaded + 20 };
        for (const cb of t.feedListeners) cb();
        await vi.advanceTimersByTimeAsync(2100);
      }
      expect(t.request).toHaveBeenCalledTimes(7);
      expect(t.request.mock.calls.every((c) => c[0] === 'more')).toBe(true);
      // 目印が見えなくなっても続ける。人が止めたら(全部読む→途中)、下まで送るまで頼まない
      ios[0].cb([{ isIntersecting: false }]);
      const push = (/** @type {any} */ patch) => { t.cur.feed = { ...t.cur.feed, ...patch }; for (const cb of t.feedListeners) cb(); };
      push({ loading: false, loaded: 200 });
      await vi.advanceTimersByTimeAsync(2100);
      expect(t.request).toHaveBeenCalledTimes(8);
      push({ loading: true, mode: 'all', loaded: 220 });
      push({ loading: false, mode: '' });
      await vi.advanceTimersByTimeAsync(60000);
      expect(t.request).toHaveBeenCalledTimes(8);
      ios[0].cb([{ isIntersecting: true }]);
      t.seatsHost.dispatchEvent(new Event('wheel'));
      await vi.advanceTimersByTimeAsync(2100);
      expect(t.request).toHaveBeenCalledTimes(9);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('v0.1.2359: 目印が「見えていない」ままでも、下まで送っていれば「あと N 人」の席を足す', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('IntersectionObserver', class {
      /** @param {any} cb */
      constructor(cb) { this.cb = cb; }
      observe() {}
      disconnect() {}
    });
    try {
      const t = setup({ people: 79, feedState: { loaded: 20, total: 338, hasMore: true } });
      t.grid.sync('video');
      await vi.advanceTimersByTimeAsync(10);
      expect(t.units()).toHaveLength(60);
      expect(t.more().textContent).toContain('あと 19 人');
      Object.defineProperty(t.seatsHost, 'scrollTop', { configurable: true, get: () => 500 });
      Object.defineProperty(t.seatsHost, 'clientHeight', { configurable: true, get: () => 400 });
      Object.defineProperty(t.seatsHost, 'scrollHeight', { configurable: true, get: () => 860 });
      t.seatsHost.dispatchEvent(new Event('scroll'));
      await vi.advanceTimersByTimeAsync(100);
      expect(t.units().length).toBeGreaterThan(60);
      expect(t.more().textContent).not.toContain('あと 19 人');
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('v0.1.2354: 読み込み中は重ねない・失敗/0 件は間をあけて再試行・全部読んだら止まる', async () => {
    vi.useFakeTimers();
    /** @type {any[]} */
    const ios = [];
    vi.stubGlobal('IntersectionObserver', class {
      /** @param {any} cb */
      constructor(cb) { this.cb = cb; ios.push(this); }
      observe() {}
      disconnect() {}
    });
    try {
      const t = setup({ people: 10, feedState: { loaded: 20, total: 7496, hasMore: true } });
      const tell = () => { for (const cb of t.feedListeners) cb(); };
      t.grid.sync('video');
      await vi.advanceTimersByTimeAsync(10);
      ios[0].cb([{ isIntersecting: true }]);
      t.seatsHost.dispatchEvent(new Event('wheel'));
      await vi.advanceTimersByTimeAsync(100);
      expect(t.request).toHaveBeenCalledTimes(1);
      // 読み込み中: 何秒たっても重ねて頼まない
      t.cur.feed = { ...t.cur.feed, loading: true };
      tell();
      await vi.advanceTimersByTimeAsync(40000);
      expect(t.request).toHaveBeenCalledTimes(1);
      // 失敗: 4 秒あけて再試行
      t.cur.feed = { ...t.cur.feed, loading: false, error: 'failed' };
      tell();
      await vi.advanceTimersByTimeAsync(3500);
      expect(t.request).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(700);
      expect(t.request).toHaveBeenCalledTimes(2);
      // 0 件(読み込んで終わったのに件数が増えない): 次は 8 秒あける
      t.cur.feed = { ...t.cur.feed, loading: true, error: '' };
      tell();
      t.cur.feed = { ...t.cur.feed, loading: false };
      tell();
      await vi.advanceTimersByTimeAsync(7500);
      expect(t.request).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(700);
      expect(t.request).toHaveBeenCalledTimes(3);
      // 知らせが 1 つも来ない: 15 秒待ってから 0 件扱いで再試行(止まりきらない)
      await vi.advanceTimersByTimeAsync(15000 + 16000 + 500);
      expect(t.request).toHaveBeenCalledTimes(4);
      // 増えたら間隔は元に戻る(2 秒)
      t.cur.feed = { ...t.cur.feed, loading: true };
      tell();
      t.cur.feed = { ...t.cur.feed, loading: false, loaded: 40 };
      tell();
      await vi.advanceTimersByTimeAsync(2100);
      expect(t.request).toHaveBeenCalledTimes(5);
      // 本当に全部読んだ(done)ときだけ止まる
      t.cur.feed = { ...t.cur.feed, loading: false, loaded: 60, done: true, hasMore: false };
      tell();
      await vi.advanceTimersByTimeAsync(120000);
      expect(t.request).toHaveBeenCalledTimes(5);
      expect(t.request.mock.calls.every((c) => c[0] === 'more')).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('v0.1.2359(レビュー①): 429(busy)・失敗が続いたら上限で自動の再試行をやめ、押したらまた読む', async () => {
    vi.useFakeTimers();
    /** @type {any[]} */
    const ios = [];
    vi.stubGlobal('IntersectionObserver', class {
      /** @param {any} cb */
      constructor(cb) { this.cb = cb; ios.push(this); }
      observe() {}
      disconnect() {}
    });
    try {
      const t = setup({ people: 10, feedState: { loaded: 20, total: 7496, hasMore: true } });
      const tell = () => { for (const cb of t.feedListeners) cb(); };
      t.grid.sync('video');
      await vi.advanceTimersByTimeAsync(10);
      ios[0].cb([{ isIntersecting: true }]);
      t.seatsHost.dispatchEvent(new Event('wheel'));
      await vi.advanceTimersByTimeAsync(100);
      expect(t.request).toHaveBeenCalledTimes(1);
      // 頼むたびに 429(busy)で返る。4→8→16→30→30 秒と間をあけ、5 回空振りしたら自動ではもう頼まない
      for (let i = 0; i < 12; i += 1) {
        t.cur.feed = { ...t.cur.feed, loading: true, error: '' };
        tell();
        t.cur.feed = { ...t.cur.feed, loading: false, error: 'busy' };
        tell();
        await vi.advanceTimersByTimeAsync(31000);
      }
      expect(t.request).toHaveBeenCalledTimes(1 + VIDEO_GRID_RETRY_LIMIT - 1);
      await vi.advanceTimersByTimeAsync(600000);
      expect(t.request).toHaveBeenCalledTimes(VIDEO_GRID_RETRY_LIMIT);
      // 人が押したら数え直してすぐ読む
      t.more().click();
      expect(t.request).toHaveBeenCalledTimes(VIDEO_GRID_RETRY_LIMIT + 1);
      expect(t.request.mock.calls.every((c) => c[0] === 'more')).toBe(true);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('v0.1.2359(レビュー②): 上の階を読み終えた(hasMore=false・返信だけ残る)ら、done でなくても頼まない', async () => {
    vi.useFakeTimers();
    /** @type {any[]} */
    const ios = [];
    vi.stubGlobal('IntersectionObserver', class {
      /** @param {any} cb */
      constructor(cb) { this.cb = cb; ios.push(this); }
      observe() {}
      disconnect() {}
    });
    try {
      const t = setup({ people: 10, feedState: { loaded: 40, total: 60, hasMore: false, done: false } });
      t.grid.sync('video');
      await vi.advanceTimersByTimeAsync(10);
      expect(t.more().textContent).toBe('コメントは最後まで表示しました（返信は開くと読みます）');
      ios[0].cb([{ isIntersecting: true }]);
      t.seatsHost.dispatchEvent(new Event('wheel'));
      for (const cb of t.feedListeners) cb();
      await vi.advanceTimersByTimeAsync(120000);
      t.more().click();
      expect(t.request).not.toHaveBeenCalled();
      expect(videoFeedExhausted({ loaded: 40, hasMore: false })).toBe(true);
      expect(videoFeedExhausted({ loaded: 0, hasMore: false })).toBe(false); // まだ 1 件も読んでいないときは読む
      expect(videoFeedExhausted({ loaded: 40, hasMore: true })).toBe(false);
    } finally {
      vi.unstubAllGlobals();
      vi.useRealTimers();
    }
  });

  it('「コメントを全部読む」と「止める」は合図だけ。読んだ数が変わったら1行だけ描き直す', async () => {
    const t = setup({ people: 20, feedState: { loaded: 20, total: 7496, hasMore: true } });
    t.grid.sync('video');
    await flush();
    expect(t.feedBar().hidden).toBe(false);
    expect(t.feedBar().textContent).toContain('20 / 7,496 件 読み込み済み');
    expect(t.feedBar().querySelector('.nlsb-feed-progress__bar')).toBeTruthy();
    expect(t.feedBar().querySelector('[data-vgrid-feed="all"]')?.textContent).toBe('全部読む');
    /** @type {HTMLButtonElement} */ (t.feedBar().querySelector('button')).click();
    expect(t.request).toHaveBeenLastCalledWith('all');
    t.cur.feed = { loaded: 240, total: 7496, loading: true, mode: 'all', hasMore: true };
    for (const cb of t.feedListeners) cb();
    expect(t.feedBar().textContent).toContain('240 / 7,496 件 読み込み済み');
    expect(t.feedBar().textContent).toContain('続きを読み込み中');
    /** @type {HTMLButtonElement} */ (t.feedBar().querySelector('button')).click();
    expect(t.request).toHaveBeenLastCalledWith('stop');
  });
});

it('会場の人物の詳細のギフトは、応援者ランキングと同じ数', async () => {
  const t = setup({ people: 3 });
  /** @type {any} */ (t.cur.board.rows[1]).giftCount = 4;
  t.grid.sync('video');
  await flush();
  const details = [...t.seatsHost.querySelectorAll('.nl-story-userlane-cell')].map((el) => t.hoverDataByEl.get(/** @type {HTMLElement} */ (el)));
  const ranked = new Map(buildVideoTopSupporters(t.cur.board).map((x) => [x.participant.name, x.participant]));
  expect(details).toHaveLength(3);
  for (const d of details) expect({ hasGift: d.hasGift, giftCount: d.giftCount }).toEqual({ hasGift: ranked.get(d.displayName).hasGift, giftCount: ranked.get(d.displayName).giftCount });
  expect(details.find((d) => d.displayName === '@p1')).toMatchObject({ hasGift: true, giftCount: 4 });
});

describe('途中まで読んで止まったとき、会場・記録の札・進捗・横の欄が同じことを言う', () => {
  /** 横の欄の一番下の行 @param {any} feed */
  const sideLine = (feed) => {
    const host = document.createElement('div');
    host.innerHTML = '<p class="nlsb-nvv__more nlsb-nvv__more--done">すべて表示しました</p>';
    hydrateNicoVideoVenueMore(host, { endLine: () => videoFeedEndLine(feed) });
    return host.textContent;
  };
  const FAILED = '▼ 続きを読めませんでした。もう一度読む';
  const LOGIN = 'ログインすると古いコメントも読めます';
  const PREMIUM = '古いコメントはプレミアム会員だけ読めます';
  // ニコ動は失敗すると hasMore:false も一緒に届いていた。どちらの形でも「すべて表示しました」にしない
  it.each([
    ['失敗(続きの印なし)', { error: 'failed', hasMore: false, done: false }, FAILED, 'stopped', '続きの取得に失敗しました', '続きを読めませんでした'],
    ['失敗(続きの印あり)', { error: 'read_failed', hasMore: true, done: false }, FAILED, 'stopped', '続きの取得に失敗しました', '続きを読めませんでした'],
    ['ログインの壁', { error: 'login', hasMore: false, done: false }, LOGIN, 'none', LOGIN, LOGIN],
    ['会員の壁', { error: 'premium', hasMore: false, done: false }, PREMIUM, 'none', PREMIUM, PREMIUM],
    ['上限', { hasMore: false, done: true, full: true }, '読み込めるのはここまでです', 'partial', '読み込み上限まで到達', '1 本の動画で読み込めるのはここまでです'],
    ['読み終わり', { hasMore: false, done: true }, 'ページが出すコメントはここまでです', 'partial', '残り 20 件はページに出ていません', '一覧の最後まで読み込み済み'],
  ])('%s', async (_name, st, end, state, howTo, bar) => {
    const feed = { loaded: 40, total: 60, ...st };
    const t = setup({ people: 10, feedState: feed });
    t.grid.sync('video');
    await flush();
    expect(t.more().textContent).toBe(end);
    expect(sideLine(feed)).toBe(end);
    const card = { platform: 'niconico', readComments: 40, facts: { commentTotal: 60 }, commentFeed: feed };
    expect(videoLoadState(card).state).toBe(state);
    expect(videoRecordedHowTo(card, 40)).toBe(howTo);
    expect(videoCommentFeedLine(feed)?.status).toContain(bar);
    t.more().click();
    expect(t.request).toHaveBeenCalledTimes(end === FAILED ? 1 : 0);
  });
});

describe('videoCommentFeedLine(数は作らない・正直に)', () => {
  it('状態ごとの文とボタン', () => {
    expect(videoCommentFeedLine(null)).toBeNull();
    expect(videoCommentFeedLine({})).toMatchObject({ text: '', action: 'all', actionLabel: '全部読む' });
    expect(videoCommentFeedLine({ loaded: 20 })).toMatchObject({ text: '20 件 読み込み済み', action: 'all' });
    expect(videoCommentFeedLine({ loaded: 7496, total: 7496, done: true })).toMatchObject({ text: '7,496 / 7,496 件 読み込み済み', status: '続きはもうありません', action: '' });
    expect(videoCommentFeedLine({ loaded: 300, total: 7496, error: 'busy' }).status).toContain('混み合っている');
    expect(videoCommentFeedLine({ loaded: 300, total: 7496, error: 'failed' })).toMatchObject({ action: 'all', actionLabel: 'もう一度読む' });
    expect(videoCommentFeedLine({ loaded: 20000, total: 90000, full: true }).action).toBe('');
    expect(videoCommentFeedLine({ loaded: 40, loading: true, mode: 'more' })).toMatchObject({ action: '', busy: true });
  });
});

// v0.1.2354 りんく 12-03「POP を動かさなくても、会場を押しただけで席が出るように」: 開いたときに最初の 1 ページ(more)を 1 回だけ。全部読むは自動で始めない
describe('v0.1.2354 動画の会場: 開いただけで最初の 1 ページを読む', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  /** 5 秒の間隔を越えて次の sync を読む */
  const later = (/** @type {number} */ ms) => vi.setSystemTime(Date.now() + ms);

  it('空の会場を開くと more を 1 回だけ頼み、all は頼まない。次の sync でも増えない', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t = setup({ people: 0, feedState: { loaded: 0 } });
    t.grid.sync('video');
    await flush();
    expect(t.request).toHaveBeenCalledTimes(1);
    expect(t.request).toHaveBeenCalledWith('more');
    later(6000);
    t.grid.sync('video');
    await flush();
    expect(t.request).toHaveBeenCalledTimes(1);
    expect(t.request).not.toHaveBeenCalledWith('all');
    vi.useRealTimers();
  });

  it('ショートも同じ: 読んでいるあいだは「読み込み中」、読めなかったときだけ今の案内を出す', async () => {
    const t = setup({ people: 0, feedState: { loaded: 0 } });
    t.cur.board = { ...board(0), isShorts: true };
    t.grid.sync('video');
    await flush();
    expect(t.request).toHaveBeenCalledWith('more');
    const cap = () => String(t.seatsHost.querySelector('.nlsb-vgrid-caption')?.textContent || '');
    expect(cap()).toBe('コメントを読み込んでいます…');
    t.cur.feed = { loaded: 0, done: true };
    t.grid.reset();
    t.grid.sync('video');
    await flush();
    expect(cap()).not.toBe('コメントを読み込んでいます…');
    expect(cap().length).toBeGreaterThan(0);
  });

  it('読み始めたあとでオフだと分かったら、「読み込んでいます…」をすぐ消してオフとだけ言う', async () => {
    const t = setup({ people: 0, feedState: { loaded: 0, loading: true } });
    t.grid.sync('video');
    await flush();
    const cap = () => String(t.seatsHost.querySelector('.nlsb-vgrid-caption')?.textContent || '');
    expect(cap()).toBe('コメントを読み込んでいます…');
    t.cur.feed = { loaded: 0, error: 'comments-off' };
    for (const cb of t.feedListeners) cb();
    expect(cap()).toBe('');
    expect(t.more().textContent).toBe('コメントはオフになっています');
  });

  it('読み込み中・完了・既に読んだ件数があるときは頼まない', async () => {
    for (const feed of [{ loading: true }, { done: true }, { loaded: 20 }, { error: 'failed' }, { full: true }]) {
      const t = setup({ people: 0, feedState: feed });
      t.grid.sync('video');
      await flush();
      expect(t.request).not.toHaveBeenCalled();
      t.root.remove();
    }
  });

  it('席がすでにあるときは more を自動で頼まない', async () => {
    const t = setup({ people: 20, feedState: { loaded: 0 } });
    t.grid.sync('video');
    await flush();
    expect(t.units().length).toBeGreaterThan(0);
    expect(t.request).not.toHaveBeenCalled();
  });

  it('前の記録で席が並んでいても、ページにまだ1件も届いていなければ(unread) 1 回だけ頼む', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t = setup({ people: 20, feedState: { loaded: 0, auto: false, unread: true } });
    t.grid.sync('video');
    await flush();
    expect(t.units().length).toBeGreaterThan(0);
    later(6000);
    t.grid.sync('video');
    await flush();
    expect(t.request.mock.calls).toEqual([['more']]);
  });

  it('reset のあと(別の動画)は、また 1 回だけ頼む', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const t = setup({ people: 0, feedState: { loaded: 0 } });
    t.grid.sync('video');
    await flush();
    t.grid.reset();
    later(6000);
    t.grid.sync('video');
    await flush();
    expect(t.request).toHaveBeenCalledTimes(2);
    expect(t.request.mock.calls.every((c) => c[0] === 'more')).toBe(true);
  });

  it('ライブは今までどおり何もしない(頼まない・合図も送らない)', async () => {
    const sendMessage = vi.fn(() => Promise.resolve());
    vi.stubGlobal('chrome', { runtime: { sendMessage } });
    const t = setup({ people: 0, feedState: { loaded: 0 } });
    t.grid.sync('live');
    await flush();
    expect(t.request).not.toHaveBeenCalled();
    const n = setup({ people: 0, withFeed: false });
    n.grid.sync('live');
    await flush();
    expect(sendMessage).not.toHaveBeenCalled();
  });

  it('commentFeed が無い動画ページは、人が居ないあいだ 1.5 秒の読み取りに相乗りして合図を送る', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const sendMessage = vi.fn(() => Promise.resolve());
    vi.stubGlobal('chrome', { runtime: { sendMessage } });
    const t = setup({ people: 0, withFeed: false });
    t.grid.sync('video');
    await flush();
    expect(sendMessage).toHaveBeenCalledTimes(1);
    expect(sendMessage).toHaveBeenCalledWith({ type: 'NLS_VIDEO_WATCH_REREAD', key: 'lv1', autoMore: true });
    t.grid.sync('video'); // 1.5 秒以内はもう送らない
    await flush();
    expect(sendMessage).toHaveBeenCalledTimes(1);
    later(1500);
    t.grid.sync('video');
    await flush();
    expect(sendMessage).toHaveBeenCalledTimes(2);
    later(6000);
    t.grid.sync('video');
    await flush();
    expect(sendMessage).toHaveBeenCalledTimes(3);
  });

  it('人が出たあとは 1.5 秒では読み直さない（キャッシュ済みの開きを遅くしない）', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const sendMessage = vi.fn(() => Promise.resolve());
    vi.stubGlobal('chrome', { runtime: { sendMessage } });
    const t = setup({ people: 3, withFeed: false });
    t.grid.sync('video');
    await flush();
    expect(t.grid.headCount()).toBe(3);
    expect(sendMessage).toHaveBeenCalledTimes(1);
    later(1500);
    t.grid.sync('video');
    await flush();
    expect(sendMessage).toHaveBeenCalledTimes(1);
    later(5000);
    t.grid.sync('video');
    await flush();
    expect(sendMessage).toHaveBeenCalledTimes(2);
  });

  it('全員を描き、コメントの続きも無ければ同じ行で「すべて表示しました」', async () => {
    const t = setup({ people: 20, feedState: { loaded: 20, total: 20, done: true } });
    t.grid.sync('video');
    await flush();
    expect(t.more().hidden).toBe(false);
    expect(t.more().textContent).toBe('すべて表示しました');
    expect(t.more().dataset.vgridMore).toBe('done');
  });

  it('読み直しを待つ間・読み損ねて止まったときは「すべて表示しました」と言わない', async () => {
    const t = setup({ people: 20, feedState: { loaded: 20, hasMore: true, error: 'failed', retrying: true } });
    t.grid.sync('video');
    await flush();
    expect(t.more().textContent).toBe('読み込み中…');
    expect(t.feedBar().textContent).toContain('少し待って続きを読みます');
    t.cur.feed = { loaded: 20, hasMore: true, error: 'failed' };
    for (const cb of t.feedListeners) cb();
    await flush();
    expect(t.more().textContent).toBe('▼ 続きを読めませんでした。もう一度読む');
    t.more().click();
    expect(t.request).toHaveBeenCalledWith('more');
  });

  it('commentFeed がある(YouTube)ページは合図を送らない', async () => {
    const sendMessage = vi.fn(() => Promise.resolve());
    vi.stubGlobal('chrome', { runtime: { sendMessage } });
    const t = setup({ people: 0, feedState: { loaded: 0 } });
    t.grid.sync('video');
    await flush();
    expect(sendMessage).not.toHaveBeenCalled();
  });
});

describe('まだ誰も出せていない会場でも、理由ともう一度読むボタンを出す', () => {
  it.each([
    ['失敗', { loaded: 0, error: 'failed' }, '▼ コメントを読めませんでした。もう一度読む', true],
    ['ログインの壁', { loaded: 0, error: 'login' }, 'ログインすると古いコメントも読めます', false],
    ['読み直しを待つ間', { loaded: 0, error: 'busy', retrying: true }, '読み込み中…', true],
  ])('%s(公式の件数が 0 と出ていても「まだありません」と言わない)', async (_name, feedState, text, again) => {
    const t = setup({ people: 0, feedState });
    t.grid.sync('video');
    await flush();
    expect(t.more().hidden).toBe(false);
    expect(t.more().textContent).toBe(text);
    t.request.mockClear();
    t.more().click();
    expect(t.request.mock.calls).toEqual(again ? [['more']] : []);
    expect(videoHasNoComments(feedState, 0)).toBe(false);
  });
});
