// @vitest-environment happy-dom
// v0.1.2303 りんく 11-30「ユーザーはすべてのこめんとがみたいはず」「遅滞ロードは？」:
//   動画の会場は最初に VIDEO_GRID_PAGE_SEATS 席だけ描き、下まで送る(またはボタン)と同じ数ずつ足す。
//   全部描いたら、コメントの続きを 1 ページ読む合図(more)を送る。「コメントを全部読む」「止める」は合図を送るだけ。
import { describe, it, expect, vi } from 'vitest';
import { createVenueVideoGrid, VIDEO_GRID_PAGE_SEATS } from './venueVideoGrid.js';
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

function setup({ people = 150, feedState = /** @type {any} */ ({}) } = {}) {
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
  const grid = createVenueVideoGrid({
    seatsHost, topBarList, getRoot: () => root, isOpen: () => true, liveKey: () => 'lv1',
    getVideoBoard: async () => cur.board, hoverDataByEl: new WeakMap(), closeHoverCard: () => {},
    buildTile: (p) => {
      const el = document.createElement('span');
      el.className = 'nl-story-userlane-cell';
      el.innerHTML = '<span class="nl-story-userlane-meta"></span>';
      el.dataset.name = p.name;
      return el;
    },
    displayName: (n) => n, platformId: 'youtube',
    commentFeed: { getState: () => cur.feed, request, onChange: (cb) => feedListeners.push(cb) },
  });
  const units = () => seatsHost.querySelectorAll('.nlsb-vgrid-unit');
  const more = () => /** @type {HTMLButtonElement} */ (seatsHost.querySelector('.nlsb-vgrid-more'));
  const feedBar = () => /** @type {HTMLElement} */ (seatsHost.querySelector('.nlsb-vgrid-feed'));
  return { root, title, seatsHost, grid, cur, request, units, more, feedBar, feedListeners };
}
const flush = async () => { for (let i = 0; i < 6; i += 1) await Promise.resolve(); };

describe('v0.1.2303 動画の会場: 全員を数え、見える分だけ描く(遅延ロード)', () => {
  it('最初は 60 席だけ描き、見出しの人数は全員', async () => {
    const t = setup({ people: 150 });
    t.grid.sync('video');
    await flush();
    expect(t.units()).toHaveLength(VIDEO_GRID_PAGE_SEATS);
    expect(t.title.textContent).toBe('会場参加者 150人');
    expect(t.more().hidden).toBe(false);
    expect(t.more().textContent).toBe('続きの顔を見る（あと 90 人）');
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
    // 全部描いたら、コメントの続きを読むボタンに変わる
    expect(t.more().textContent).toBe('続きを読む');
    expect(t.request).not.toHaveBeenCalled();
    t.more().click();
    expect(t.request).toHaveBeenCalledWith('more');
  });

  it('下端まで送ると続きの顔を足す(1 回だけ・上へ戻してまた下ろしたら次)', async () => {
    const t = setup({ people: 200 });
    t.grid.sync('video');
    await flush();
    Object.defineProperty(t.seatsHost, 'scrollHeight', { configurable: true, value: 2000 });
    Object.defineProperty(t.seatsHost, 'clientHeight', { configurable: true, value: 400 });
    t.seatsHost.scrollTop = 1500;
    t.seatsHost.dispatchEvent(new Event('scroll'));
    t.seatsHost.dispatchEvent(new Event('scroll'));
    await flush();
    expect(t.units()).toHaveLength(120);
    t.seatsHost.scrollTop = 0;
    t.seatsHost.dispatchEvent(new Event('scroll'));
    t.seatsHost.scrollTop = 1500;
    t.seatsHost.dispatchEvent(new Event('scroll'));
    await flush();
    expect(t.units()).toHaveLength(180);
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
