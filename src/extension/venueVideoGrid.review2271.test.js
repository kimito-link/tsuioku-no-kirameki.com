// @vitest-environment happy-dom
// TNKC-52: Codex の読取専用レビュー 4 件の再現と修正の確認(0.1.2271)
import { describe, it, expect, vi } from 'vitest';
import { createVenueVideoGrid } from './venueVideoGrid.js';
import { buildVideoVenueGridModel } from '../lib/videoVenueGrid.js';

const NOW = Date.UTC(2026, 10, 29, 0, 0, 0);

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
  const seatsHost = document.createElement('div');
  const topBarList = document.createElement('div');
  root.append(seatsHost, topBarList);
  document.body.appendChild(root);
  const hoverDataByEl = new WeakMap();
  const state = { open, liveKey };
  const otherClick = vi.fn();
  topBarList.addEventListener('click', otherClick);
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
  });
  /** 上の顔(ライブと同じ形)を足す */
  const addFace = (uid, name) => {
    const cell = document.createElement('div');
    cell.className = 'nlsb-topbar-cell';
    cell.innerHTML = '<span class="nl-story-userlane-cell"><span class="nl-story-userlane-meta"><span class="nl-story-userlane-meta__name"></span></span></span>';
    cell.querySelector('.nl-story-userlane-meta__name').textContent = name;
    topBarList.appendChild(cell);
    hoverDataByEl.set(cell, { uid, displayName: name });
    return cell;
  };
  return { root, seatsHost, grid, state, hoverDataByEl, addFace, otherClick };
}

const flush = async () => { for (let i = 0; i < 5; i += 1) await Promise.resolve(); };

describe('#1 ライブへ切り替えた後に、処理中だった動画の読み取りで動画の席が復活しない', () => {
  it.each(['reset', 'live'])('%s 後は前の動画の完了を待たずに録画の席を出す', async (via) => {
    let finishOld;
    const old = new Promise((resolve) => { finishOld = resolve; });
    const next = board([{ id: 'UC2', name: '@b', comments: ['次の録画'] }]);
    const getVideoBoard = vi.fn().mockReturnValueOnce(old).mockResolvedValue(next);
    const t = setup({ getVideoBoard });
    t.grid.sync('video');
    await flush();
    t.grid.sync('video'); // 読み取り中にも更新が届いた
    if (via === 'reset') t.grid.reset();
    else t.grid.sync('live');
    t.state.liveKey = 'lv2';
    t.grid.sync('live_replay');
    await flush();
    expect(t.seatsHost.textContent).toContain('次の録画');
    finishOld(board([{ id: 'UC1', name: '@a', comments: ['前の動画'] }]));
    await flush();
    expect(t.grid.lastBoard()).toBe(next);
    expect(getVideoBoard).toHaveBeenCalledTimes(2);
  });

  it('同じ動画のカードが一時的に読めなくても席と吹き出しを残す', async () => {
    const known = board([{ id: 'UC1', name: '@a', comments: ['残る発言'] }]);
    const getVideoBoard = vi.fn().mockResolvedValueOnce(known).mockResolvedValueOnce(null)
      .mockResolvedValue({ ...board([]), commentTotal: 0 });
    const t = setup({ getVideoBoard });
    const clock = vi.spyOn(Date, 'now').mockReturnValue(NOW);
    try {
      t.grid.sync('video'); await flush();
      clock.mockReturnValue(NOW + 5000);
      t.grid.sync('video'); await flush();
      expect(t.grid.headCount()).toBe(1);
      expect(t.seatsHost.textContent).toContain('残る発言');
      expect(t.grid.lastBoard()).toBe(known);
      clock.mockReturnValue(NOW + 10000);
      t.grid.sync('video'); await flush();
      expect(t.grid.headCount()).toBe(0);
      expect(t.seatsHost.textContent).not.toContain('残る発言');
    } finally {
      clock.mockRestore();
    }
  });

  it('sync(video) → sync(live) (同じ liveKey) → 読み取り完了 でも off のまま', async () => {
    let resolve;
    const getVideoBoard = vi.fn(() => new Promise((r) => { resolve = r; }));
    const t = setup({ getVideoBoard });
    t.grid.sync('video');
    await flush(); // 読み取りが始まってから
    expect(getVideoBoard).toHaveBeenCalledTimes(1);
    t.grid.sync('live');
    resolve(board([{ id: 'UC1', name: '@a', comments: ['hi'] }]));
    await flush();
    expect(t.grid.isOn()).toBe(false);
    expect(t.root.classList.contains('nlsb-vgrid-on')).toBe(false);
  });
  it('reset の後に返った古い読み取りも捨てる', async () => {
    let resolve;
    const t = setup({ getVideoBoard: () => new Promise((r) => { resolve = r; }) });
    t.grid.sync('video');
    await flush();
    t.grid.reset();
    resolve(board([{ id: 'UC1', name: '@a', comments: ['hi'] }]));
    await flush();
    expect(t.grid.isOn()).toBe(false);
  });
  it('ライブから動画へ戻れば、待たずに読み直して出す', async () => {
    const t = setup({ getVideoBoard: async () => board([{ id: 'UC1', name: '@a', comments: ['hi'] }]) });
    t.grid.sync('video'); await flush();
    expect(t.grid.isOn()).toBe(true);
    t.grid.sync('live');
    expect(t.grid.isOn()).toBe(false);
    t.grid.sync('video'); await flush();
    expect(t.grid.isOn()).toBe(true);
  });
});

describe('#2 同じ名前の別人へは飛ばない', () => {
  const people = [{ id: 'UCother', name: '@taro', comments: ['別人のコメント'] }];
  it('id が違えば、同名(@ の有無も)でも飛ばず、普段のクリックを止めない', async () => {
    const t = setup({ getVideoBoard: async () => board(people) });
    t.grid.sync('video'); await flush();
    for (const name of ['@taro', 'taro']) {
      const cell = t.addFace('UCme', name);
      cell.firstElementChild.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));
    }
    expect(t.seatsHost.querySelector('.nlsb-vgrid-jump')).toBeNull();
    expect(t.otherClick).toHaveBeenCalledTimes(2);
  });
  it('内部の番号の顔でも、札の id の行(ハンドル)が同じなら飛ぶ(YouTube の実際の形)', async () => {
    const t = setup({ getVideoBoard: async () => board(people) });
    t.grid.sync('video'); await flush();
    const cell = t.addFace('812345678', '@taro');
    const idLine = document.createElement('span');
    idLine.className = 'nl-story-userlane-meta__id';
    idLine.textContent = 'taro';
    cell.querySelector('.nl-story-userlane-meta').appendChild(idLine);
    cell.firstElementChild.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));
    expect(t.seatsHost.querySelector('.nlsb-vgrid-jump')?.dataset.vgridKey).toBe('u:UCother');
  });
  it('lastAt が少し動くだけでは描き直さない(ホバー・ジャンプの光を消さない)', () => {
    const b1 = board([{ id: 'UC1', name: '@a', comments: ['hi'] }]);
    b1.rows[0].pageAt = NOW - 1000;
    const b2 = JSON.parse(JSON.stringify(b1));
    b2.rows[0].pageAt = NOW - 1003;
    expect(buildVideoVenueGridModel(b1, { nowMs: NOW }).sig).toBe(buildVideoVenueGridModel(b2, { nowMs: NOW }).sig);
  });
  it('同じ id(ハンドル)なら飛ぶ', async () => {
    const t = setup({ getVideoBoard: async () => board(people) });
    t.grid.sync('video'); await flush();
    const cell = t.addFace('taro', '@taro'); // 席の札の id は @ を外したハンドル(tileUserIdOf)
    cell.firstElementChild.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));
    expect(t.seatsHost.querySelector('.nlsb-vgrid-jump')?.dataset.vgridKey).toBe('u:UCother');
    expect(t.otherClick).toHaveBeenCalledTimes(1); // 発言パネルも開く(その人のページへはパネルから)
  });
  it('id が無いときだけ名前で補い、候補が2人以上なら飛ばない', async () => {
    const two = [{ id: 'UC1', name: '@hana', comments: ['x'] }, { id: 'UC2', name: '@hana', comments: ['y'] }, { id: 'UC3', name: '@solo', comments: ['z'] }];
    const t = setup({ getVideoBoard: async () => board(two) });
    t.grid.sync('video'); await flush();
    t.addFace('', '@hana').firstElementChild.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));
    expect(t.seatsHost.querySelector('.nlsb-vgrid-jump')).toBeNull();
    expect(t.otherClick).toHaveBeenCalledTimes(1);
    t.addFace('', 'solo').firstElementChild.dispatchEvent(new MouseEvent('click', { bubbles: true, button: 0 }));
    expect(t.seatsHost.querySelector('.nlsb-vgrid-jump')?.dataset.vgridKey).toBe('u:UC3');
  });
});

describe('#3 先頭のコメントが同じでも、件数・最近の発言が変われば席のホバーを新しくする', () => {
  it('model.sig が件数・recentTexts・tileUserId で変わる', () => {
    const a = buildVideoVenueGridModel(board([{ id: 'UC1', name: '@a', comments: ['hi'] }]), { nowMs: NOW });
    const b = buildVideoVenueGridModel(board([{ id: 'UC1', name: '@a', comments: ['hi', 'second'] }]), { nowMs: NOW });
    const c = buildVideoVenueGridModel(board([{ id: 'UC1', name: 'a2', comments: ['hi'] }]), { nowMs: NOW });
    expect(b.sig).not.toBe(a.sig);
    expect(c.sig).not.toBe(a.sig);
  });
  it('1件 → 2件 でホバーのデータも 2件になる', async () => {
    let cur = board([{ id: 'UC1', name: '@a', comments: ['hi'] }]);
    const t = setup({ getVideoBoard: async () => cur });
    const spy = vi.spyOn(Date, 'now');
    spy.mockReturnValue(NOW);
    t.grid.sync('video'); await flush();
    const tile1 = t.seatsHost.querySelector('.nlsb-vgrid-unit .nl-story-userlane-cell');
    expect(t.hoverDataByEl.get(tile1).count).toBe(1);
    cur = board([{ id: 'UC1', name: '@a', comments: ['hi', 'second'] }]);
    spy.mockReturnValue(NOW + 6000);
    t.grid.sync('video'); await flush();
    const tile2 = t.seatsHost.querySelector('.nlsb-vgrid-unit .nl-story-userlane-cell');
    expect(t.hoverDataByEl.get(tile2).count).toBe(2);
    expect(t.hoverDataByEl.get(tile2).recentTexts).toEqual(['hi', 'second']);
    spy.mockRestore();
  });
});

describe('#4 読めない・空のときは冷開きの間隔で、人が居るあとは 5 秒に 1 回', () => {
  it.each([
    ['ボード無し', async () => null],
    ['読み取り失敗', async () => { throw new Error('boom'); }],
  ])('%s: 同じ秒に 5 回 sync しても読むのは 1 回・1.5 秒後にまた読む', async (_, impl) => {
    const getVideoBoard = vi.fn(impl);
    const t = setup({ getVideoBoard });
    const spy = vi.spyOn(Date, 'now');
    spy.mockReturnValue(NOW);
    for (let i = 0; i < 5; i += 1) { t.grid.sync('video'); await flush(); }
    expect(getVideoBoard).toHaveBeenCalledTimes(1);
    spy.mockReturnValue(NOW + 1499);
    t.grid.sync('video'); await flush();
    expect(getVideoBoard).toHaveBeenCalledTimes(1);
    spy.mockReturnValue(NOW + 1500);
    t.grid.sync('video'); await flush();
    expect(getVideoBoard).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });

  it('本文が無くても名前がある人は席にいるので、冷開きの 1.5 秒では読み直さない', async () => {
    const getVideoBoard = vi.fn(async () => board([{ id: 'UC1', name: '@a', comments: [''] }]));
    const t = setup({ getVideoBoard });
    const spy = vi.spyOn(Date, 'now');
    spy.mockReturnValue(NOW);
    t.grid.sync('video'); await flush();
    expect(getVideoBoard).toHaveBeenCalledTimes(1);
    spy.mockReturnValue(NOW + 1500);
    t.grid.sync('video'); await flush();
    expect(getVideoBoard).toHaveBeenCalledTimes(1);
    spy.mockReturnValue(NOW + 5000);
    t.grid.sync('video'); await flush();
    expect(getVideoBoard).toHaveBeenCalledTimes(2);
    spy.mockRestore();
  });
});

describe('v0.1.2281 カード増加ですぐ取り直す', () => {
  it('読み取り中にカードが増えたら、終わったあと間隔を待たずに取り直す', async () => {
    let resolve;
    let cur = board([{ id: 'UC1', name: '@a', comments: ['hi'] }]);
    const getVideoBoard = vi.fn(() => new Promise((r) => { resolve = r; }));
    const t = setup({ getVideoBoard });
    const spy = vi.spyOn(Date, 'now');
    spy.mockReturnValue(NOW);
    t.grid.sync('video');
    await flush(); // 読み取りが始まってから
    expect(getVideoBoard).toHaveBeenCalledTimes(1);
    cur = board([
      { id: 'UC1', name: '@a', comments: ['hi'] },
      { id: 'UC2', name: '@b', comments: ['yo'] },
    ]);
    document.dispatchEvent(new CustomEvent('nlsb-video-board-changed'));
    expect(getVideoBoard).toHaveBeenCalledTimes(1);
    resolve(board([{ id: 'UC1', name: '@a', comments: ['hi'] }]));
    getVideoBoard.mockImplementation(async () => cur);
    for (let i = 0; i < 20; i += 1) await Promise.resolve();
    expect(getVideoBoard).toHaveBeenCalledTimes(2);
    expect(t.grid.seatCount()).toBe(2);
    spy.mockRestore();
  });
});
