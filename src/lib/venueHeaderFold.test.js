/** @vitest-environment happy-dom */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  VENUE_HEADER_FOLD_CSS,
  VENUE_HEADER_EXTRAS_OPEN_CLASS,
  countVenueHeaderFoldItems,
  createVenueHeaderFold,
  venueHeaderExtrasOpen,
  venueHeaderFoldLabel
} from './venueHeaderFold.js';
import { createVenueStatStrip } from './venueStatStrip.js';

function mountHeader() {
  const style = document.createElement('style');
  style.textContent = VENUE_HEADER_FOLD_CSS + `
    .nlsb-stat-strip { display: flex; }
    .nlsb-compose { display: flex; }
    .nlsb-comeview-btn { display: inline-flex; }
  `;
  document.head.appendChild(style);

  const header = document.createElement('div');
  header.className = 'nlsb-header';
  const compose = document.createElement('form');
  compose.className = 'nlsb-compose';
  const send = document.createElement('button');
  send.type = 'button';
  send.className = 'nlsb-comeview-btn';
  send.textContent = '送信';
  const voice = document.createElement('span');
  voice.className = 'nlsb-voice-status';
  voice.textContent = 'VOICEVOX が見つからないので、いまは PC の声で読んでいます';
  const gpu = document.createElement('span');
  gpu.className = 'nlsb-voice-gpu-tip';
  gpu.hidden = true;
  const strip = createVenueStatStrip(document, { platform: 'youtube' });
  const atm = document.createElement('div');
  atm.className = 'nlsb-atm';
  atm.textContent = '場の空気';
  header.append(compose, send, voice, gpu, strip.el, atm);
  document.body.appendChild(header);
  return { header, compose, send, voice, strip, atm };
}

describe('venueHeaderExtrasOpen / label', () => {
  it('未保存と false はしまったまま。true だけ開く', () => {
    expect(venueHeaderExtrasOpen(undefined)).toBe(false);
    expect(venueHeaderExtrasOpen(false)).toBe(false);
    expect(venueHeaderExtrasOpen('open')).toBe(false);
    expect(venueHeaderExtrasOpen(true)).toBe(true);
  });

  it('ボタン文言は ▾ / ▴ と件数', () => {
    expect(venueHeaderFoldLabel(8, false)).toBe('▾ ほか 8件');
    expect(venueHeaderFoldLabel(8, true)).toBe('▴ ほか 8件');
    expect(venueHeaderFoldLabel(-3, false)).toBe('▾ ほか 0件');
  });
});

describe('createVenueHeaderFold', () => {
  it('既定では数字・場の空気・読み上げ案内をしまい、発言欄とボタンは残す', () => {
    const { header, compose, send, voice, strip, atm } = mountHeader();
    const changes = [];
    const fold = createVenueHeaderFold(document, { onChange: (open) => changes.push(open) });
    header.appendChild(fold.el);
    fold.paint();

    const statCount = strip.el.querySelectorAll('.nlsb-stat:not([hidden])').length;
    expect(statCount).toBeGreaterThan(0);
    expect(countVenueHeaderFoldItems(header)).toBe(statCount + 2);
    expect(fold.el.textContent).toBe(`▾ ほか ${statCount + 2}件`);
    expect(header.classList.contains(VENUE_HEADER_EXTRAS_OPEN_CLASS)).toBe(false);
    expect(getComputedStyle(strip.el).display).toBe('none');
    expect(getComputedStyle(atm).display).toBe('none');
    expect(getComputedStyle(voice).display).toBe('none');
    expect(getComputedStyle(compose).display).not.toBe('none');
    expect(getComputedStyle(send).display).not.toBe('none');
    expect(changes).toEqual([]);
  });

  it('クリックで出て、もう一度でしまい、選択だけを伝える', () => {
    const { header, strip } = mountHeader();
    const changes = [];
    const fold = createVenueHeaderFold(document, { onChange: (open) => changes.push(open) });
    header.appendChild(fold.el);
    fold.paint();

    fold.el.click();
    expect(fold.isOpen()).toBe(true);
    expect(fold.touched()).toBe(true);
    expect(header.classList.contains(VENUE_HEADER_EXTRAS_OPEN_CLASS)).toBe(true);
    expect(getComputedStyle(strip.el).display).not.toBe('none');
    expect(fold.el.textContent?.startsWith('▴ ほか ')).toBe(true);
    expect(changes).toEqual([true]);

    fold.el.click();
    expect(fold.isOpen()).toBe(false);
    expect(getComputedStyle(strip.el).display).toBe('none');
    expect(changes).toEqual([true, false]);
  });

  it('保存の復元は onChange を呼ばない。hidden の案内と空の行は件数に入れない', () => {
    const { header, voice } = mountHeader();
    const changes = [];
    const fold = createVenueHeaderFold(document, { onChange: (open) => changes.push(open) });
    header.appendChild(fold.el);
    voice.textContent = '';
    const atm = header.querySelector('.nlsb-atm');
    if (atm) /** @type {HTMLElement} */ (atm).hidden = true;
    fold.setOpen(true);
    expect(fold.isOpen()).toBe(true);
    expect(fold.touched()).toBe(false);
    expect(changes).toEqual([]);
    const statCount = header.querySelectorAll('.nlsb-stat:not([hidden])').length;
    expect(countVenueHeaderFoldItems(header)).toBe(statCount);
    expect(fold.el.textContent).toBe(`▴ ほか ${statCount}件`);
  });

  it('数字が無くて hidden の欄は件数に入れない', () => {
    const { header, strip } = mountHeader();
    const fold = createVenueHeaderFold(document);
    header.appendChild(fold.el);
    const hidden = strip.el.querySelector('.nlsb-stat');
    if (!(hidden instanceof HTMLElement)) throw new Error('stat missing');
    hidden.hidden = true;
    fold.paint();
    const visible = header.querySelectorAll('.nlsb-stat:not([hidden])').length;
    expect(countVenueHeaderFoldItems(header)).toBe(visible + 2);
    expect(fold.el.textContent).toBe(`▾ ほか ${visible + 2}件`);
  });
});

describe('会場への配線', () => {
  it('venueBar が開閉と CSS と保存キーを使う', () => {
    const src = readFileSync(path.resolve('src/extension/venueBar.js'), 'utf8');
    const mount = readFileSync(path.resolve('src/extension/venueHeaderFoldMount.js'), 'utf8');
    expect(mount).toContain('createVenueHeaderFold');
    expect(src).toContain('mountVenueHeaderFold');
    expect(src).toContain('VENUE_HEADER_FOLD_CSS');
    expect(mount).toContain('KEY_VENUE_HEADER_EXTRAS');
    expect(src).toContain('headerFold.paint()');
    expect(src).not.toContain("'nls_venue_header_extras_v1'");
    expect(mount).not.toContain("'nls_venue_header_extras_v1'");
  });
});
