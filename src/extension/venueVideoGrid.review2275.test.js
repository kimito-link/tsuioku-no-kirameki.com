// @vitest-environment happy-dom
// Codex 読取専用レビュー: 動画の席の見出しは、席が出てから更新し、閉じたらライブの人数に戻す
import { describe, it, expect, vi } from 'vitest';
import { createVenueVideoGrid } from './venueVideoGrid.js';

function board(people) {
  return {
    contentKind: 'video',
    rows: people.map((p, i) => ({
      id: p.id, name: p.name, avatarUrl: '', pageAgeMs: 1000 * i, pageOrder: i, commentCount: p.comments.length,
      comments: p.comments.map((t) => ({ text: t, timeText: '1日前' })),
    })),
  };
}

function setup({ getVideoBoard, open = true, liveKey = 'lv1' } = {}) {
  const root = document.createElement('div');
  const title = document.createElement('div');
  title.className = 'nlsb-title';
  title.textContent = '会場参加者 0人';
  const seatsHost = document.createElement('div');
  const topBarList = document.createElement('div');
  root.append(title, seatsHost, topBarList);
  document.body.appendChild(root);
  const hoverDataByEl = new WeakMap();
  const state = { open, liveKey };
  const syncLiveHeadcount = vi.fn(() => { title.textContent = '会場参加者 33人'; });
  const grid = createVenueVideoGrid({
    seatsHost, topBarList, getRoot: () => root, isOpen: () => state.open, liveKey: () => state.liveKey,
    getVideoBoard, hoverDataByEl, closeHoverCard: () => {},
    buildTile: (p) => {
      const el = document.createElement('span');
      el.className = 'nl-story-userlane-cell';
      el.innerHTML = '<span class="nl-story-userlane-meta"><span class="nl-story-userlane-meta__name"></span></span>';
      el.querySelector('.nl-story-userlane-meta__name').textContent = p.name;
      return el;
    },
    displayName: (n) => n, platformId: 'youtube',
    syncLiveHeadcount,
  });
  return { root, title, grid, state, syncLiveHeadcount };
}

const flush = async () => { for (let i = 0; i < 5; i += 1) await Promise.resolve(); };

describe('v0.1.2275 動画の席の見出し人数', () => {
  it('席が出る前には 0 人のままで、出てから人数を書く', async () => {
    const t = setup({ getVideoBoard: async () => board([
      { id: 'UC1', name: '@a', comments: ['hi'] },
      { id: 'UC2', name: '@b', comments: ['yo'] },
    ]) });
    expect(t.title.textContent).toBe('会場参加者 0人');
    t.grid.sync('video');
    expect(t.title.textContent).toBe('会場参加者 0人');
    await flush();
    expect(t.grid.isOn()).toBe(true);
    expect(t.grid.seatCount()).toBe(2);
    expect(t.title.textContent).toBe('会場参加者 2人');
    expect(t.grid.sentimentCounts().neutral + t.grid.sentimentCounts().positive + t.grid.sentimentCounts().negative).toBe(2);
  });

  it('ライブに戻したら共有の見出し更新を呼び、ライブの人数に戻す', async () => {
    const t = setup({ getVideoBoard: async () => board([{ id: 'UC1', name: '@a', comments: ['hi'] }]) });
    t.grid.sync('video'); await flush();
    expect(t.title.textContent).toBe('会場参加者 1人');
    t.grid.sync('live');
    expect(t.grid.isOn()).toBe(false);
    expect(t.syncLiveHeadcount).toHaveBeenCalled();
    expect(t.title.textContent).toBe('会場参加者 33人');
  });
});
