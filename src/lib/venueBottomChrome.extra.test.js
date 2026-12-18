/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { placeVideoGridChrome, VENUE_DOCK_LAYOUT_CSS, placeVenueDock } from '../extension/venueDockLayout.js';
import { comeviewWindowPlacement } from './comeviewWindowPlacement.js';
import { VENUE_SCALE_CSS } from './venueScale.js';

const read = (p) => readFileSync(path.resolve(p), 'utf8');

describe('会場の上に残すのは顔の段と細い空気の帯だけ', () => {
  function build() {
    document.body.innerHTML = '';
    const root = document.createElement('div');
    root.className = 'nlsb-root nlsb-vgrid-on';
    const seating = document.createElement('div');
    seating.className = 'nlsb-seating';
    root.appendChild(seating);
    document.body.appendChild(root);
    const mk = (tag, cls) => Object.assign(document.createElement(tag), { className: cls });
    const seatsHost = mk('div', 'nlsb-seats');
    const header = mk('div', 'nlsb-header');
    const topBtn = mk('button', 'nlsb-seats-top-btn');
    topBtn.hidden = true;
    placeVenueDock({ seating, title: mk('div', 'nlsb-title'), topBar: mk('div', 'nlsb-topbar'), seatsHost, scrollBits: [topBtn, mk('p', 'nlsb-seats-hint')], header, composeBox: mk('form', 'nlsb-compose') });
    const host = mk('div', 'nlsb-vgrid');
    const caption = mk('p', 'nlsb-vgrid-caption');
    caption.dataset.guide = 'legend';
    const feed = mk('p', 'nlsb-vgrid-feed');
    const mood = mk('div', 'nlsb-vgrid-mood');
    const body = mk('div', 'nlsb-vgrid-body');
    host.append(caption, feed, mood, body);
    seatsHost.appendChild(host);
    placeVideoGridChrome(host);
    return { seating, seatsHost, header, topBtn, caption, feed, mood, body, host };
  }

  it('空気の帯は顔の段の下、案内と読み込みの様子は操作の列の上の1行へ移る', () => {
    const t = build();
    const kids = Array.from(t.seating.children).map((c) => c.className.split(' ')[0]);
    expect(kids.indexOf('nlsb-vgrid-mood')).toBeGreaterThan(kids.indexOf('nlsb-toprow'));
    expect(kids.indexOf('nlsb-vgrid-mood')).toBeLessThan(kids.indexOf('nlsb-seats'));
    expect(kids.indexOf('nlsb-vgrid-meta')).toBeGreaterThan(kids.indexOf('nlsb-seats'));
    expect(kids.indexOf('nlsb-vgrid-meta')).toBeLessThan(kids.indexOf('nlsb-header'));
    expect(t.mood.parentElement).toBe(t.seating);
    expect(t.feed.closest('.nlsb-vgrid-meta')).not.toBeNull();
    expect(t.caption.closest('.nlsb-vgrid-meta')).not.toBeNull();
    expect(t.body.parentElement).toBe(t.host);
  });

  it('案内は「?」で開き、「▲ 上へ」は下の操作の列に出る', () => {
    const t = build();
    const help = t.seating.querySelector('.nlsb-vgrid-help');
    expect(help).not.toBeNull();
    expect(t.caption.classList.contains('is-open')).toBe(false);
    help.click();
    expect(t.caption.classList.contains('is-open')).toBe(true);
    expect(help.getAttribute('aria-expanded')).toBe('true');
    expect(t.topBtn.parentElement).toBe(t.header);
    expect(t.topBtn.hidden).toBe(false);
    expect(VENUE_DOCK_LAYOUT_CSS).toContain("'legend']:not(.is-open) { display: none; }");
  });

  it('並べ替えでは会場の地を塗りつぶさない(動画の上の半透明は文字の後ろの暗い帯で読ませる・12/17 会議)', () => {
    expect(VENUE_DOCK_LAYOUT_CSS).not.toContain('background: rgb(9 13 19 / 94%);');
  });
  it('発言欄の無いページでも「ほか」の帯が一番下の段に出る', () => {
    expect(VENUE_DOCK_LAYOUT_CSS).toMatch(/\.nlsb-seating > \.nlsb-foldbar\s*\{[^}]*grid-row:\s*-2;/);
  });

  it('「小」でも箱が窓より広くならず、縦スクロールバーの場所を空ける', () => {
    expect(VENUE_SCALE_CSS).toContain('width: calc(100% / max(1, var(--nlsb-venue-user-zoom, 1)));');
    expect(VENUE_DOCK_LAYOUT_CSS).toContain('scrollbar-gutter: stable;');
    const seats = read('src/extension/venueBar.js');
    expect(seats).toContain('overflow-y: auto;');
  });
});

describe('コメビュの別窓は会場の下の操作に重ねない', () => {
  it('元の窓の右上に寄せ、下の操作の段を空ける', () => {
    const p = comeviewWindowPlacement({ left: 0, top: 0, width: 1280, height: 760 });
    expect(p.width).toBe(400);
    expect(p.left).toBe(880);
    expect(p.top).toBe(0);
    expect(p.height).toBeLessThanOrEqual(760 - 190);
  });

  it('元の窓が取れなければ今までの大きさ', () => {
    expect(comeviewWindowPlacement(null)).toEqual({ width: 400, height: 640 });
  });

  it('ニコ生版と YouTube 版の受け口が同じ置き方を使う', () => {
    expect(read('extension/background.js')).toContain('comeviewWindowPlacement(pw, { width: 400, height: 640 })');
    expect(read('extension-youtube/src/background-nico-relay.js')).toContain('comeviewWindowPlacement(pw, { width: 400, height: 640 })');
  });
});

describe('顔の段の下の名前', () => {
  it('白い字・下線なし・暗い札・省略', async () => {
    const { VENUE_DOCK_LAYOUT_CSS: css } = await import('../extension/venueDockLayout.js');
    expect(css).toContain('.nlsb-toprow .nlsb-topbar-cell .nl-story-userlane-meta {');
    expect(css).toContain('color: #f2f6fb;');
    expect(css).toContain('text-decoration: none;');
    expect(css).toContain('background: rgb(9 13 19 / 92%);');
    expect(css).toContain('text-overflow: ellipsis;');
  });
});
