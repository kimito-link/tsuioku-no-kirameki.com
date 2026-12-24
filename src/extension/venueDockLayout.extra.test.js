/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { placeVenueDock, placeVideoGridChrome, VENUE_DOCK_LAYOUT_CSS } from './venueDockLayout.js';

/** 実際に DOM を組み、上からの並び(バー → 応援者トップ → 席 → 数字 → 発言欄)を確かめる。 */
const el = (/** @type {string} */ cls, tag = 'div') => Object.assign(document.createElement(tag), { className: cls });

function build({ compose = true, video = false } = {}) {
  const root = el(`nlsb-root${video ? ' nlsb-vgrid-on' : ''}`);
  const toolsHost = el('nlsb-tools');
  toolsHost.append(el('nlsb-menu'));
  const parts = {
    seating: el('nlsb-seating'),
    title: el('nlsb-title'),
    topBar: el('nlsb-topbar'),
    seatsHost: el('nlsb-seats'),
    scrollBits: [el('nlsb-seats-top-btn', 'button'), el('nlsb-seats-hint', 'p')],
    header: el('nlsb-header'),
    composeBox: compose ? el('nlsb-compose', 'form') : null,
    controls: { windowHost: el('nlsb-window-buttons'), toolsHost }
  };
  root.append(parts.seating);
  document.body.replaceChildren(root);
  placeVenueDock(parts);
  return { root, ...parts, bar: /** @type {Element} */ (parts.seating.querySelector('.nlsb-bar')), order: () => [...parts.seating.children].map((c) => c.className) };
}
const settle = () => new Promise((r) => { setTimeout(r, 0); });

describe('placeVenueDock の並び', () => {
  it('バー → 応援者トップ → 席 → 数字 → 発言欄。ボタンは発言欄の右', () => {
    const v = build();
    expect(v.order()).toEqual(['nlsb-bar', 'nlsb-toprow', 'nlsb-seats', 'nlsb-seats-top-btn', 'nlsb-seats-hint', 'nlsb-header', 'nlsb-compose']);
    expect(v.composeBox?.lastElementChild).toBe(v.controls.toolsHost);
    expect([...v.bar.children].map((c) => c.classList[0])).toEqual(['nlsb-title', 'nlsb-atm', 'nlsb-window-buttons']);
  });

  it('発言欄の無いページでも、下の端にボタンが並ぶ', () => {
    const v = build({ compose: false });
    expect(v.order().at(-1)).toBe('nlsb-tools');
    expect(VENUE_DOCK_LAYOUT_CSS).toMatch(/\.nlsb-seating > \.nlsb-tools\s*\{[^}]*grid-area:\s*compose;/);
  });
});

describe('狭い窓', () => {
  it('480〜660px では道具のボタンを数字の行の右に置き、段を増やさない(席の顔が隠れた)', () => {
    const mid = (VENUE_DOCK_LAYOUT_CSS.split('@media (480px <= width <= 660px)')[1] || '').split('@media')[0];
    expect(mid).toMatch(/\.nlsb-compose > \.nlsb-tools \{ position: absolute;/);
    expect(mid).not.toContain('flex-wrap: wrap');
  });

  it('480px 未満では道具のボタンを次の行へ送り、発言欄は送信ボタン以外の幅を使う', () => {
    const narrow = VENUE_DOCK_LAYOUT_CSS.split('@media (width < 480px) {')[1] || '';
    expect(narrow).toMatch(/\.nlsb-compose \{ flex-wrap: wrap; \}/);
    expect(narrow).toMatch(/\.nlsb-compose-field \{ flex-basis: calc\(100% - 80px\); \}/);
  });
});

describe('場の空気', () => {
  it('コメントが来るまでは「まだコメントなし」、本物が来たら入れ替わって1つだけ', async () => {
    const v = build();
    expect(v.bar.querySelector('.nlsb-atm')?.textContent).toContain('まだコメントなし');
    const real = el('nlsb-atm');
    v.header.append(real);
    await settle();
    expect([...v.seating.querySelectorAll('.nlsb-atm')]).toEqual([real]);
    expect(real.parentElement).toBe(v.bar);
    real.hidden = true;
    await settle();
    expect(real.hidden).toBe(false);
  });
});

describe('動画の席の案内', () => {
  it('案内と読み込みの様子はメニューへ移り、動画のときだけ出る', async () => {
    const v = build({ video: true });
    const host = el('nlsb-vgrid');
    const body = el('nlsb-vgrid-body');
    host.append(el('nlsb-vgrid-caption', 'p'), el('nlsb-vgrid-feed', 'p'), body);
    v.seatsHost.append(host);
    placeVideoGridChrome(host);
    const meta = /** @type {HTMLElement} */ (v.seating.querySelector('.nlsb-menu > .nlsb-vgrid-meta'));
    expect([...meta.children].map((c) => c.className)).toEqual(['nlsb-vgrid-feed', 'nlsb-vgrid-caption']);
    expect([...host.children]).toEqual([body]);
    expect(meta.hidden).toBe(false);
    v.root.classList.remove('nlsb-vgrid-on');
    await settle();
    expect(meta.hidden).toBe(true);
  });
});
