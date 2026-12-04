import { describe, it, expect, vi } from 'vitest';
import { Window } from 'happy-dom';
import { videoCommentFeedLine, videoCommentFeedMore } from '../videoWatch/videoCommentFeedBar.js';
import { buildYtVideoWatchCardModel, ytVideoWatchCardInnerHtml } from './ytVideoWatchCard.js';
import { buildNicoVideoVenue, nicoVideoVenueInnerHtml, NICO_VIDEO_VENUE_SEATS_SHOWN } from '../niconico/nicoVideoVenueHtml.js';
import { buildViewerBehaviorBoard } from '../viewerBehavior.js';
import { hydrateNicoVideoVenueMore, NICO_VIDEO_VENUE_RETRY_LIMIT } from '../../extension/hydrateNicoVideoVenueMore.js';
import { askVideoCommentsMore, hasMoreVideoComments } from '../../extension/viewerBehaviorBoardPaint.js';

const NOW = Date.UTC(2026, 10, 28, 3, 0, 0);

function people(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: `u${i}`,
    name: `n${i}`,
    channelUrl: `https://www.youtube.com/@n${i}`,
    commentCount: 1,
    pageOrder: i,
    comments: [{ text: `本文${i}` }],
  }));
}

describe('v0.1.2308 横の欄: 全部読む・続きを読む・件数は同じ文', () => {
  it('まだ何も無いときは全部読むと続きを読むの両方', () => {
    const html = ytVideoWatchCardInnerHtml(buildYtVideoWatchCardModel({ videoId: 'abcdefghijk' }));
    expect(html).toContain('data-yt-feed="all"');
    expect(html).toContain('全部読む');
    expect(html).toContain('data-yt-feed="more"');
    expect(html).toContain('続きを読む');
  });

  it('件数の文は会場と同じ videoCommentFeedLine', () => {
    const state = { loaded: 40, total: 491, hasMore: true };
    const model = buildYtVideoWatchCardModel({ videoId: 'abcdefghijk', commentFeed: state });
    expect(model.feedText).toBe(videoCommentFeedLine(state).text);
    expect(model.feedText).toBe('40 / 491 件 読み込み済み');
    const html = ytVideoWatchCardInnerHtml(model);
    expect(html).toContain('40 / 491 件 読み込み済み');
    expect(html).toContain('続きを読む');
  });

  it('全部読んでいるあいだは止めるだけで、続きを読むは出さない', () => {
    const state = { loaded: 40, total: 491, loading: true, mode: 'all', hasMore: true };
    expect(videoCommentFeedMore(state)).toBeNull();
    const html = ytVideoWatchCardInnerHtml(buildYtVideoWatchCardModel({ videoId: 'abcdefghijk', commentFeed: state }));
    expect(html).toContain('止める');
    expect(html).not.toContain('続きを読む');
  });

  it('上の階の続きが無いと分かったあとは続きを読むを出さない', () => {
    expect(videoCommentFeedMore({ loaded: 20, hasMore: false, done: false })).toBeNull();
    expect(videoCommentFeedMore({ loaded: 0, hasMore: false })).toMatchObject({ action: 'more' });
    expect(videoCommentFeedMore({})).toMatchObject({ label: '続きを読む' });
  });
});

describe('v0.1.2308 気持ちの色の一覧はほか N 人で切らない', () => {
  it('30人は最初の24席と続きを見る。押すと残りを足す', () => {
    const board = buildViewerBehaviorBoard({ visiblePeople: people(30), nowMs: NOW, contentKind: 'video', platform: 'youtube' });
    const venue = buildNicoVideoVenue(board);
    expect(venue.seatCount).toBe(NICO_VIDEO_VENUE_SEATS_SHOWN);
    expect(venue.hiddenCount).toBe(6);
    const html = nicoVideoVenueInnerHtml(venue, 'youtube');
    expect(html).not.toContain('ほか');
    expect(html).not.toContain('<details');
    expect(html).toContain('続きを見る（あと 6 人）');
    expect(html.match(/class="nlsb-nvv__seat"/g)).toHaveLength(24);
    const w = new Window();
    const host = w.document.createElement('div');
    host.innerHTML = html;
    host.__nlsbBoard = board;
    w.document.body.appendChild(host);
    hydrateNicoVideoVenueMore(host);
    host.querySelector('[data-nl-nvv-more]').click();
    expect(host.querySelectorAll('.nlsb-nvv__seat')).toHaveLength(30);
    expect(host.querySelector('[data-nl-nvv-more]')).toBeNull();
    expect(host.querySelector('.nlsb-nvv__more')?.textContent).toBe('すべて表示しました'); // v0.1.2354: 同じ行で
    expect(host.textContent).not.toContain('ほか');
  });
});

// v0.1.2354 りんく 12-03: 一番下まで送ったら押さなくても続きが出る。全員出したらコメントの続きを 1 ページ頼む('all' は使わない)
describe('v0.1.2354 横の欄の動画の会場: 下まで送ると続きを出す', () => {
  /** @param {number} n */
  function mount(n) {
    const board = buildViewerBehaviorBoard({ visiblePeople: people(n), nowMs: NOW, contentKind: 'video', platform: 'youtube' });
    const w = new Window();
    const host = w.document.createElement('div');
    host.innerHTML = nicoVideoVenueInnerHtml(buildNicoVideoVenue(board), 'youtube');
    host.__nlsbBoard = board;
    w.document.body.appendChild(host);
    const onReachEnd = vi.fn();
    hydrateNicoVideoVenueMore(host, { onReachEnd });
    const scroll = () => w.document.dispatchEvent(new w.Event('scroll'));
    return { host, onReachEnd, scroll };
  }

  it('v0.1.2376: 行を通り過ぎて下まで送っても(行が画面の上)、席を足し続ける。行が画面のずっと下なら足さない', async () => {
    vi.useFakeTimers();
    try {
      const t = mount(200);
      const line = () => t.host.querySelector('.nlsb-nvv__more');
      const at = (top) => { line().getBoundingClientRect = () => ({ top, bottom: top + 20, left: 0, right: 0, width: 0, height: 20 }); };
      at(-5000); // 通り過ぎた
      t.onReachEnd.mockReturnValue('inflight');
      t.scroll();
      await vi.advanceTimersByTimeAsync(10);
      expect(t.host.querySelectorAll('.nlsb-nvv__seat').length).toBeGreaterThan(24);
      const t2 = mount(200);
      t2.host.querySelector('.nlsb-nvv__more').getBoundingClientRect = () => ({ top: 99999, bottom: 99999, left: 0, right: 0, width: 0, height: 20 });
      t2.scroll();
      await vi.advanceTimersByTimeAsync(10);
      expect(t2.host.querySelectorAll('.nlsb-nvv__seat')).toHaveLength(24);
    } finally {
      vi.useRealTimers();
    }
  });

  it('v0.1.2376: カードの HTML(30 人)の後に箱から戻した名簿(50 人)が来たら、残りの人数を直す(席の数は同じでも)', () => {
    const { host } = mount(30);
    expect(host.querySelector('[data-nl-nvv-more]')?.textContent).toBe('▼ 続きを見る（あと 6 人）');
    host.__nlsbBoard = buildViewerBehaviorBoard({ visiblePeople: people(50), nowMs: NOW, contentKind: 'video', platform: 'youtube' });
    hydrateNicoVideoVenueMore(host, { onReachEnd: vi.fn() });
    expect(host.querySelectorAll('.nlsb-nvv__seat')).toHaveLength(24);
    expect(host.querySelector('[data-nl-nvv-more]')?.textContent).toBe('▼ 続きを見る（あと 26 人）');
  });

  it('ボタンは色付きの「▼ 続きを見る（あと N 人）」', () => {
    const { host } = mount(30);
    expect(host.querySelector('[data-nl-nvv-more]')?.textContent).toBe('▼ 続きを見る（あと 6 人）');
  });

  it('v0.1.2375: 下まで送ると席を足し、同じ回でコメントの続きも頼む(2 秒に 1 回まで・重ねない)', async () => {
    vi.useFakeTimers();
    try {
      const t = mount(30);
      t.onReachEnd.mockReturnValue(true);
      t.scroll();
      await vi.advanceTimersByTimeAsync(10);
      expect(t.host.querySelectorAll('.nlsb-nvv__seat')).toHaveLength(30);
      expect(t.onReachEnd).toHaveBeenCalledTimes(1);
      t.scroll(); // 頼んだ直後(結果待ち)は重ねない
      await vi.advanceTimersByTimeAsync(500);
      expect(t.onReachEnd).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('v0.1.2375: 隠れた人が残っていても、下端に来たら続きのコメントを頼む(全員出し切るのを待たない)', async () => {
    vi.useFakeTimers();
    try {
      const t = mount(200); // 24 席 + 隠れた 176 人
      t.onReachEnd.mockReturnValue('started');
      t.scroll();
      await vi.advanceTimersByTimeAsync(10);
      expect(t.host.querySelector('[data-nl-nvv-more]')).not.toBeNull(); // まだ隠れた人がいる
      expect(t.onReachEnd).toHaveBeenCalledTimes(1);
      expect(t.onReachEnd.mock.calls[0][0]).toEqual({ issue: true });
    } finally {
      vi.useRealTimers();
    }
  });

  it('v0.1.2354: 増えなければ間をあけて再試行し、届いたら描き直しのたびに続ける。続きが無いと言われたら止まる', async () => {
    vi.useFakeTimers();
    try {
      const t = mount(24);
      t.onReachEnd.mockReturnValue(true);
      t.scroll();
      await vi.advanceTimersByTimeAsync(100);
      expect(t.onReachEnd).toHaveBeenCalledTimes(1);
      // 何も届かない(失敗・0 件): 4 秒あけて再試行、次は 8 秒
      await vi.advanceTimersByTimeAsync(4100);
      expect(t.onReachEnd).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(7000);
      expect(t.onReachEnd).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1200);
      expect(t.onReachEnd).toHaveBeenCalledTimes(3);
      // 届いた(人が増えた)→ 描き直しで、スクロールを待たずに席を足し、そのあとまた続きを頼む
      const bigger = buildViewerBehaviorBoard({ visiblePeople: people(40), nowMs: NOW, contentKind: 'video', platform: 'youtube' });
      t.host.__nlsbBoard = bigger;
      hydrateNicoVideoVenueMore(t.host, { onReachEnd: t.onReachEnd });
      await vi.advanceTimersByTimeAsync(100);
      expect(t.host.querySelectorAll('.nlsb-nvv__seat').length).toBeGreaterThan(24);
      await vi.advanceTimersByTimeAsync(5000);
      expect(t.onReachEnd.mock.calls.length).toBeGreaterThanOrEqual(4);
      // 続きが無い(false): それ以上は頼まない
      t.onReachEnd.mockReturnValue(false);
      await vi.advanceTimersByTimeAsync(40000);
      const n = t.onReachEnd.mock.calls.length;
      await vi.advanceTimersByTimeAsync(120000);
      expect(t.onReachEnd.mock.calls.length).toBe(n);
    } finally {
      vi.useRealTimers();
    }
  });

  it('v0.1.2359(レビュー③): 増えない空振りが上限まで続いたら自動では頼まない。押したらまた読む', async () => {
    vi.useFakeTimers();
    try {
      const board = buildViewerBehaviorBoard({ visiblePeople: people(24), nowMs: NOW, contentKind: 'video', platform: 'youtube' });
      const w = new Window();
      const host = w.document.createElement('div');
      host.innerHTML = nicoVideoVenueInnerHtml(buildNicoVideoVenue(board), 'youtube');
      host.__nlsbBoard = board;
      w.document.body.appendChild(host);
      const onReachEnd = vi.fn(() => true);
      hydrateNicoVideoVenueMore(host, { onReachEnd, hasMoreFeed: () => true });
      w.document.dispatchEvent(new w.Event('scroll'));
      await vi.advanceTimersByTimeAsync(600000);
      // 1 回目 + 再試行 5 回で止まる(4→8→16→30→30 秒)
      expect(onReachEnd).toHaveBeenCalledTimes(1 + NICO_VIDEO_VENUE_RETRY_LIMIT);
      w.document.dispatchEvent(new w.Event('scroll'));
      await vi.advanceTimersByTimeAsync(600000);
      expect(onReachEnd).toHaveBeenCalledTimes(1 + NICO_VIDEO_VENUE_RETRY_LIMIT);
      // 人が「▼ 続きを見る」を押したら数え直して読む
      /** @type {any} */ (host.querySelector('[data-nl-nvv-feed]')).click();
      await vi.advanceTimersByTimeAsync(100);
      expect(onReachEnd).toHaveBeenCalledTimes(2 + NICO_VIDEO_VENUE_RETRY_LIMIT);
    } finally {
      vi.useRealTimers();
    }
  });

  it('v0.1.2359(再レビューA): 読み込みがバックオフより遅くても、読み込み中は数えず予算も戻さない(0 件が確定した分だけ数えて上限で止まる)', async () => {
    vi.useFakeTimers();
    try {
      const board = buildViewerBehaviorBoard({ visiblePeople: people(24), nowMs: NOW, contentKind: 'video', platform: 'youtube' });
      const w = new Window();
      const host = w.document.createElement('div');
      host.innerHTML = nicoVideoVenueInnerHtml(buildNicoVideoVenue(board), 'youtube');
      host.__nlsbBoard = board;
      w.document.body.appendChild(host);
      let loading = false;
      let sent = 0;
      const onReachEnd = vi.fn(() => {
        if (loading) return 'busy';
        sent += 1;
        loading = true;
        // 1 回の読み込みに 8 秒(最初の再試行の 4 秒より遅い)。0 件で終わり、描き直す
        setTimeout(() => {
          loading = false;
          hydrateNicoVideoVenueMore(host, { onReachEnd, hasMoreFeed: () => true });
        }, 8000);
        return true;
      });
      hydrateNicoVideoVenueMore(host, { onReachEnd, hasMoreFeed: () => true });
      w.document.dispatchEvent(new w.Event('scroll'));
      await vi.advanceTimersByTimeAsync(600000);
      expect(onReachEnd.mock.results.some((r) => r.value === 'busy')).toBe(true); // 途中を見に来ている
      expect(sent).toBe(1 + NICO_VIDEO_VENUE_RETRY_LIMIT);
      await vi.advanceTimersByTimeAsync(600000);
      expect(sent).toBe(1 + NICO_VIDEO_VENUE_RETRY_LIMIT);
    } finally {
      vi.useRealTimers();
    }
  });

  it('v0.1.2359(再レビューA): 横の欄の進捗が読み込み中なら、続きの合図は「途中」を返す(終わり扱いにしない)', () => {
    const w = new Window();
    const el = w.document.createElement('div');
    el.innerHTML = ytVideoWatchCardInnerHtml(buildYtVideoWatchCardModel({
      videoId: 'abcdefghijk',
      commentFeed: { loaded: 40, total: 491, loading: true, mode: 'more', hasMore: true },
    }));
    expect(el.querySelector('[data-yt-feed]')).toBeNull(); // ボタンは消えている
    expect(askVideoCommentsMore(/** @type {any} */ (el))).toBe('inflight');
  });

  it('v0.1.2359: 遅い 0 件のあいだコールバックが false（ボタンが無い）でも、予算を戻さず送り続けない', async () => {
    vi.useFakeTimers();
    try {
      const board = buildViewerBehaviorBoard({ visiblePeople: people(24), nowMs: NOW, contentKind: 'video', platform: 'youtube' });
      const w = new Window();
      const host = w.document.createElement('div');
      host.innerHTML = nicoVideoVenueInnerHtml(buildNicoVideoVenue(board), 'youtube');
      host.__nlsbBoard = board;
      w.document.body.appendChild(host);
      let loading = false;
      let sent = 0;
      const onReachEnd = vi.fn(() => {
        if (loading) return false; // 旧バグ: 読み込み中を「もう無い」と返す
        sent += 1;
        loading = true;
        setTimeout(() => {
          loading = false;
          hydrateNicoVideoVenueMore(host, { onReachEnd, hasMoreFeed: () => true });
        }, 8000);
        return 'started';
      });
      hydrateNicoVideoVenueMore(host, { onReachEnd, hasMoreFeed: () => true });
      w.document.dispatchEvent(new w.Event('scroll'));
      await vi.advanceTimersByTimeAsync(7000);
      expect(sent).toBe(1); // 8 秒かかる応答の途中では次を送らない
      await vi.advanceTimersByTimeAsync(600000);
      expect(sent).toBe(1 + NICO_VIDEO_VENUE_RETRY_LIMIT); // 10 分で 75 回にはならない
      await vi.advanceTimersByTimeAsync(600000);
      expect(sent).toBe(1 + NICO_VIDEO_VENUE_RETRY_LIMIT);
    } finally {
      vi.useRealTimers();
    }
  });

  it('v0.1.2359: commentsTotal が無くても、同じ人のコメントが増えれば失敗に数えない', async () => {
    vi.useFakeTimers();
    try {
      let extra = 0;
      const make = () => {
        const ps = people(24);
        ps[0] = { ...ps[0], commentCount: 1 + extra, comments: Array.from({ length: 1 + extra }, (_, i) => ({ text: `本文0-${i}` })) };
        const board = buildViewerBehaviorBoard({ visiblePeople: ps, nowMs: NOW, contentKind: 'video', platform: 'youtube' });
        delete board.commentsTotal;
        return board;
      };
      const board = make();
      const w = new Window();
      const host = w.document.createElement('div');
      host.innerHTML = nicoVideoVenueInnerHtml(buildNicoVideoVenue(board), 'youtube');
      host.__nlsbBoard = board;
      w.document.body.appendChild(host);
      let loading = false;
      let sent = 0;
      const onReachEnd = vi.fn(() => {
        if (loading) return 'inflight';
        sent += 1;
        loading = true;
        setTimeout(() => {
          loading = false;
          extra += 1;
          host.__nlsbBoard = make();
          hydrateNicoVideoVenueMore(host, { onReachEnd, hasMoreFeed: () => true });
        }, 1000);
        return 'started';
      });
      hydrateNicoVideoVenueMore(host, { onReachEnd, hasMoreFeed: () => true });
      w.document.dispatchEvent(new w.Event('scroll'));
      await vi.advanceTimersByTimeAsync(600000);
      expect(host.__nlsbBoard.rows).toHaveLength(24);
      expect(host.__nlsbBoard.commentsTotal).toBeUndefined();
      expect(sent).toBeGreaterThan(1 + NICO_VIDEO_VENUE_RETRY_LIMIT + 10);
    } finally {
      vi.useRealTimers();
    }
  });

  it('v0.1.2359: 20/338 で続きボタンが無くても、進捗が残っていれば more を 1 回頼む', async () => {
    const sendMessage = vi.fn(() => Promise.resolve());
    vi.stubGlobal('chrome', { tabs: { query: vi.fn(async () => []), sendMessage } });
    try {
      const w = new Window();
      const el = w.document.createElement('div');
      el.innerHTML = ytVideoWatchCardInnerHtml(buildYtVideoWatchCardModel({
        videoId: 'abcdefghijk',
        commentFeed: { loaded: 20, total: 338, hasMore: false },
      }));
      expect(el.querySelector('[data-yt-feed="more"]')).toBeNull();
      expect(el.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('20');
      expect(el.querySelector('[role="progressbar"]')?.getAttribute('aria-valuemax')).toBe('338');
      expect(hasMoreVideoComments(el)).toBe(true);
      expect(askVideoCommentsMore(/** @type {any} */ (el))).toBe('started');
      expect(sendMessage).not.toHaveBeenCalled(); // タブが無いので届かない。頼んだこと自体は started
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('v0.1.2359: 行が窓の外でも、中のスクロールが下端なら続きを頼む', async () => {
    vi.useFakeTimers();
    try {
      const board = buildViewerBehaviorBoard({ visiblePeople: people(10), nowMs: NOW, contentKind: 'video', platform: 'youtube' });
      const w = new Window();
      const host = w.document.createElement('div');
      host.innerHTML = nicoVideoVenueInnerHtml(buildNicoVideoVenue(board), 'youtube');
      host.__nlsbBoard = board;
      w.document.body.appendChild(host);
      const line = host.querySelector('.nlsb-nvv__more');
      if (!line) throw new Error('more line');
      line.getBoundingClientRect = () => ({ top: 4000, bottom: 4040, left: 0, right: 10, width: 10, height: 40, x: 0, y: 4000, toJSON() { return {}; } });
      Object.defineProperty(host, 'scrollHeight', { configurable: true, value: 900 });
      Object.defineProperty(host, 'clientHeight', { configurable: true, value: 400 });
      Object.defineProperty(host, 'scrollTop', { configurable: true, value: 500 });
      const onReachEnd = vi.fn(() => 'done');
      hydrateNicoVideoVenueMore(host, { onReachEnd, hasMoreFeed: () => true });
      w.document.dispatchEvent(new w.Event('scroll'));
      await vi.advanceTimersByTimeAsync(80);
      expect(onReachEnd).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it('v0.1.2359(再レビューB): 同じ人の新しいコメントが増えれば「届いた」として数え、6 ページで止まらない', async () => {
    vi.useFakeTimers();
    try {
      let extra = 0;
      const make = () => {
        const ps = people(24);
        ps[0] = { ...ps[0], commentCount: 1 + extra, comments: Array.from({ length: 1 + extra }, (_, i) => ({ text: `本文0-${i}` })) };
        return buildViewerBehaviorBoard({ visiblePeople: ps, nowMs: NOW, contentKind: 'video', platform: 'youtube' });
      };
      const board = make();
      const w = new Window();
      const host = w.document.createElement('div');
      host.innerHTML = nicoVideoVenueInnerHtml(buildNicoVideoVenue(board), 'youtube');
      host.__nlsbBoard = board;
      w.document.body.appendChild(host);
      let loading = false;
      let sent = 0;
      const onReachEnd = vi.fn(() => {
        if (loading) return 'busy';
        sent += 1;
        loading = true;
        setTimeout(() => {
          loading = false;
          extra += 1; // 投稿者は 24 人のまま、コメントだけ 1 件増える
          host.__nlsbBoard = make();
          hydrateNicoVideoVenueMore(host, { onReachEnd, hasMoreFeed: () => true });
        }, 1000);
        return true;
      });
      hydrateNicoVideoVenueMore(host, { onReachEnd, hasMoreFeed: () => true });
      w.document.dispatchEvent(new w.Event('scroll'));
      await vi.advanceTimersByTimeAsync(600000);
      expect(host.__nlsbBoard.rows).toHaveLength(24);
      expect(sent).toBeGreaterThan(1 + NICO_VIDEO_VENUE_RETRY_LIMIT + 10);
    } finally {
      vi.useRealTimers();
    }
  });

  it('v0.1.2359(レビュー④): document の scroll リスナーは host ごとに 1 つ。host を捨てたら外す', () => {
    const board = buildViewerBehaviorBoard({ visiblePeople: people(30), nowMs: NOW, contentKind: 'video', platform: 'youtube' });
    const w = new Window();
    const add = vi.spyOn(w.document, 'addEventListener');
    const remove = vi.spyOn(w.document, 'removeEventListener');
    const host = w.document.createElement('div');
    host.innerHTML = nicoVideoVenueInnerHtml(buildNicoVideoVenue(board), 'youtube');
    host.__nlsbBoard = board;
    w.document.body.appendChild(host);
    const onReachEnd = vi.fn(() => true);
    hydrateNicoVideoVenueMore(host, { onReachEnd });
    hydrateNicoVideoVenueMore(host, { onReachEnd }); // 描き直し: 付け足さない
    hydrateNicoVideoVenueMore(host, { onReachEnd });
    const scrolls = () => add.mock.calls.filter((c) => c[0] === 'scroll');
    expect(scrolls()).toHaveLength(1);
    const fn = scrolls()[0][1];
    // 横の欄が描き直されて host が捨てられた: 次のスクロールで自分を外す
    host.remove();
    w.document.dispatchEvent(new w.Event('scroll'));
    expect(remove.mock.calls.some((c) => c[0] === 'scroll' && c[1] === fn)).toBe(true);
    // 新しい host にはまた 1 つだけ
    const host2 = w.document.createElement('div');
    host2.innerHTML = nicoVideoVenueInnerHtml(buildNicoVideoVenue(board), 'youtube');
    host2.__nlsbBoard = board;
    w.document.body.appendChild(host2);
    hydrateNicoVideoVenueMore(host2, { onReachEnd });
    expect(scrolls()).toHaveLength(2);
    w.document.dispatchEvent(new w.Event('scroll'));
    expect(remove.mock.calls.filter((c) => c[0] === 'scroll')).toHaveLength(1);
  });

  it('v0.1.2354: 全員描いてもコメントの続きがあれば「すべて表示しました」ではなく「▼ 続きを見る」', () => {
    const board = buildViewerBehaviorBoard({ visiblePeople: people(10), nowMs: NOW, contentKind: 'video', platform: 'youtube' });
    const w = new Window();
    const host = w.document.createElement('div');
    host.innerHTML = nicoVideoVenueInnerHtml(buildNicoVideoVenue(board), 'youtube');
    host.__nlsbBoard = board;
    w.document.body.appendChild(host);
    let more = true;
    hydrateNicoVideoVenueMore(host, { onReachEnd: () => true, hasMoreFeed: () => more });
    expect(host.querySelector('.nlsb-nvv__more')?.textContent).toBe('▼ 続きを見る（コメントの続きを読み込みます）');
    more = false;
    hydrateNicoVideoVenueMore(host, { onReachEnd: () => true, hasMoreFeed: () => more });
    expect(host.querySelector('.nlsb-nvv__more')?.textContent).toBe('すべて表示しました');
  });

  it('人がいないときは「すべて表示しました」も出さない', () => {
    const { host } = mount(0);
    expect(host.querySelector('.nlsb-nvv__more')).toBeNull();
  });

  it('v0.1.2364: 失敗の表示を見ているだけでは送らず、待ちのあとと手動で新しい more を出す', async () => {
    const sendMessage = vi.fn(() => Promise.resolve());
    vi.stubGlobal('chrome', {
      tabs: {
        query: vi.fn(async () => [{ id: 7, url: 'https://www.youtube.com/watch?v=abcdefghijk' }]),
        sendMessage,
      },
    });
    try {
      const w = new Window();
      const card = w.document.createElement('div');
      card.innerHTML = ytVideoWatchCardInnerHtml(buildYtVideoWatchCardModel({
        videoId: 'abcdefghijk',
        commentFeed: { loaded: 0, total: 1120, error: 'failed', hasMore: true },
      }));
      expect(card.textContent).toContain('続きを読めませんでした');
      expect(askVideoCommentsMore(/** @type {any} */ (card))).toBe('failed');
      await Promise.resolve();
      await Promise.resolve();
      expect(sendMessage).not.toHaveBeenCalled();
      expect(askVideoCommentsMore(/** @type {any} */ (card), { issue: true })).toBe('started');
      await Promise.resolve();
      await Promise.resolve();
      expect(sendMessage).toHaveBeenCalled();
      const sent = sendMessage.mock.calls[0][1];
      expect(sent.detail).toBe('more:abcdefghijk');
    } finally {
      vi.unstubAllGlobals();
    }

    vi.useFakeTimers();
    try {
      const board = buildViewerBehaviorBoard({ visiblePeople: people(24), nowMs: NOW, contentKind: 'video', platform: 'youtube' });
      const w = new Window();
      const host = w.document.createElement('div');
      host.innerHTML = nicoVideoVenueInnerHtml(buildNicoVideoVenue(board), 'youtube');
      host.__nlsbBoard = board;
      w.document.body.appendChild(host);
      /** @type {boolean[]} */
      const seen = [];
      const onReachEnd = vi.fn((/** @type {any} */ opts) => {
        const issue = !!(opts && opts.issue === true);
        seen.push(issue);
        return issue ? 'started' : 'failed';
      });
      hydrateNicoVideoVenueMore(host, { onReachEnd, hasMoreFeed: () => true });
      w.document.dispatchEvent(new w.Event('scroll'));
      await vi.advanceTimersByTimeAsync(100);
      expect(seen).toEqual([true]);
      await vi.advanceTimersByTimeAsync(4000);
      expect(seen).toEqual([true, false]);
      /** @type {any} */ (host.querySelector('[data-nl-nvv-feed]')).click();
      await vi.advanceTimersByTimeAsync(100);
      expect(seen[2]).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });
});
