// @vitest-environment happy-dom
// v0.1.2365 りんく「話題は？」「動画の会場にも話題を」: 動画・録画の会場でも、ライブと同じ「場の空気・話題」の 1 行バーを出す。
//   原因: 会場の帯に getVideoBoard()(非同期=Promise)をそのまま渡していて、帯が本文を読めず動画では 1 行バーが出なかった。
//   直し方: 会場の席が既に読んだボード(lastBoard)を同期で渡す。新しい読み取り・タイマーは作らない。ライブは今までどおり。
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createVenueVideoGrid } from './venueVideoGrid.js';
import { createVenueStatStrip } from '../lib/venueStatStrip.js';

const TEXTS = ['ポケモン かわいい', 'ポケモン 最高', 'ピカチュウ がんばれ', 'ピカチュウ かわいい', 'ポケモン すごい', 'ピカチュウ 最高'];
function board(platform) {
  return {
    contentKind: 'video',
    platform,
    rows: TEXTS.map((t, i) => ({ id: `tw:p${i}`, name: `p${i}`, avatarUrl: '', pageAgeMs: 0, pageOrder: i, commentCount: 1, comments: [{ text: t, timeText: '0:1' + i }] })),
  };
}
function setup(platform) {
  const root = document.createElement('div');
  const title = document.createElement('div');
  title.className = 'nlsb-title';
  const seatsHost = document.createElement('div');
  const topBarList = document.createElement('div');
  root.append(title, seatsHost, topBarList);
  document.body.appendChild(root);
  const grid = createVenueVideoGrid({
    seatsHost, topBarList, getRoot: () => root, isOpen: () => true, liveKey: () => 'lv1',
    getVideoBoard: async () => board(platform), hoverDataByEl: new WeakMap(), closeHoverCard: () => {},
    buildTile: () => document.createElement('span'), displayName: (n) => n, platformId: platform,
  });
  return { grid, root };
}
const flush = async () => { for (let i = 0; i < 8; i += 1) await Promise.resolve(); };

describe('v0.1.2365 動画・録画の会場の話題 1 行バー(全サービス)', () => {
  for (const platform of ['youtube', 'twitch', 'kick', 'niconico', 'twitcasting', 'tiktok']) {
    it(`${platform}: 席が読んだボードを帯に渡すと、ライブと同じ 1 行バーが出る`, async () => {
      const t = setup(platform);
      expect(t.grid.lastBoard()).toBeNull(); // 読む前は null(Promise を渡さない)
      t.grid.sync('video');
      await flush();
      const b = t.grid.lastBoard();
      expect(b && Array.isArray(b.rows)).toBe(true);
      const strip = createVenueStatStrip(document, { platform });
      const wrap = document.createElement('div');
      wrap.appendChild(strip.el);
      document.body.appendChild(wrap);
      strip.paint(null, [null, b, null]);
      const atm = /** @type {HTMLElement} */ (wrap.querySelector('.nlsb-atm'));
      expect(atm).toBeTruthy();
      expect(atm.hidden).toBe(false);
      expect(atm.classList.contains('nlsb-atm--slim')).toBe(true); // ライブと同じ見た目(1 行)
      expect(atm.querySelector('.nlsb-atm-slim__voice')?.textContent).toBeTruthy();
    });
  }

  it('ライブ(種類が live)では lastBoard は null(ライブの帯はレーンの鏡のまま)', async () => {
    const t = setup('youtube');
    t.grid.sync('video');
    await flush();
    t.grid.sync('live');
    await flush();
    expect(t.grid.lastBoard()).toBeNull();
  });

  it('reset(別の動画・閉じた)で前の動画の話題を引きずらない', async () => {
    const t = setup('youtube');
    t.grid.sync('video');
    await flush();
    t.grid.reset();
    expect(t.grid.lastBoard()).toBeNull();
  });

  it('会場の帯は Promise を渡さず、毎回 storage を読まない', () => {
    const src = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'venueBar.js'), 'utf8');
    expect(src).not.toMatch(/statStrip\.paint\(model, \[laneMirrorSnap, typeof options\.getVideoBoard === 'function' \? options\.getVideoBoard\(\)/);
    expect(src).toMatch(/statStrip\.paint\(model, \[laneMirrorSnap, videoBoardForStrip\(\)/);
  });
});
