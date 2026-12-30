// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createVenueVideoGrid } from './venueVideoGrid.js';

const T0 = Date.UTC(2026, 11, 31);
const board = (id, text) => ({ contentKind: 'video', rows: [{ id, name: id, avatarUrl: '', pageAgeMs: 0, pageOrder: 0, commentCount: 1, comments: [{ text, timeText: '1日前' }] }] });
const flush = async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); };

function setup(getVideoBoard) {
  const root = document.createElement('div');
  const seatsHost = document.createElement('div');
  const topBarList = document.createElement('div');
  root.append(seatsHost, topBarList);
  document.body.appendChild(root);
  const grid = createVenueVideoGrid({
    seatsHost, topBarList, getRoot: () => root, isOpen: () => true, liveKey: () => 'v1', getVideoBoard,
    hoverDataByEl: new WeakMap(), closeHoverCard: () => {}, buildTile: () => document.createElement('span'),
    displayName: (n) => n, platformId: 'youtube'
  });
  return { grid, seatsHost };
}

describe('動画の会場で、返事の来ない読み取りがあっても次を読む', () => {
  let clock;
  beforeEach(() => { clock = vi.spyOn(Date, 'now').mockReturnValue(T0); });
  afterEach(() => { clock.mockRestore(); document.body.replaceChildren(); });

  it('15 秒待っても返事が無ければ読み直し、席を出す', async () => {
    const read = vi.fn().mockReturnValueOnce(new Promise(() => {})).mockResolvedValue(board('UC2', '届いた発言'));
    const t = setup(read);
    t.grid.sync('video'); await flush();
    clock.mockReturnValue(T0 + 14_000); t.grid.sync('video'); await flush();
    expect(read).toHaveBeenCalledTimes(1);
    clock.mockReturnValue(T0 + 15_000); t.grid.sync('video'); await flush();
    expect(read).toHaveBeenCalledTimes(2);
    expect(t.seatsHost.textContent).toContain('届いた発言');
  });

  it('待つのをやめた読み取りが後から返っても、新しい席を古い中身に戻さない', async () => {
    let late;
    const read = vi.fn().mockReturnValueOnce(new Promise((r) => { late = r; })).mockResolvedValue(board('UC2', '新しい発言'));
    const t = setup(read);
    t.grid.sync('video'); await flush();
    clock.mockReturnValue(T0 + 15_000); t.grid.sync('video'); await flush();
    late(board('UC1', '古い発言')); await flush();
    expect(t.seatsHost.textContent).toContain('新しい発言');
    expect(t.seatsHost.textContent).not.toContain('古い発言');
  });

  it('毎回 15 秒より遅い PC でも、返った分は席に出す', async () => {
    let first;
    const read = vi.fn().mockReturnValueOnce(new Promise((r) => { first = r; })).mockReturnValue(new Promise(() => {}));
    const t = setup(read);
    t.grid.sync('video'); await flush();
    clock.mockReturnValue(T0 + 15_000); t.grid.sync('video'); await flush();
    first(board('UC1', '遅れて届いた発言')); await flush();
    expect(t.seatsHost.textContent).toContain('遅れて届いた発言');
  });
});
