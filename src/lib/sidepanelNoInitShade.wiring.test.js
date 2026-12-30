import { buildSync } from 'esbuild';
import { Window } from 'happy-dom';
import { runInNewContext } from 'node:vm';
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

/*
 * 2026-12-30「サイドパネルの POP がすぐに表示されない」
 * 横の欄の中の POP は、中身が描けたあとも読み込みの幕(#nlInitialLoadShade)に覆われていた。
 * 幕を畳む処理は 2.3MB の popup.js の中にあり、初回 refresh か実データ待ちまで呼ばれない。
 * popup.js より前に走る dist/cloak-failsafe.js が、横の欄のときだけ印を付け、CSS で幕を出さない。
 */
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const read = (rel) => readFileSync(join(root, rel), 'utf8').replace(/\r\n/g, '\n');
const stripComments = (t) => t.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/^\s*\/\/.*$/gm, ' ').replace(/<!--[\s\S]*?-->/g, ' ');

describe('横の欄では読み込みの幕を最初から出さない', () => {
  it('popup.js より前に読む cloak-failsafe が、横の欄のときだけ印を付ける', () => {
    const src = stripComments(read('src/extension/cloak-failsafe-entry.js'));
    const block = src.match(/if\s*\(!shouldUseCloak\([\s\S]{0,900}?\n\}/);
    expect(block).not.toBeNull();
    expect(block?.[0]).toContain("classList.add('nl-sidepanel-no-init-shade')");
    expect(src.replace(block[0], '')).not.toContain('nl-sidepanel-no-init-shade');
    const html = stripComments(read('extension/popup.html'));
    const early = html.indexOf('<script src="dist/cloak-failsafe.js">');
    expect(early).toBeGreaterThan(-1);
    expect(early).toBeLessThan(html.indexOf('</head>'));
    expect(early).toBeLessThan(html.indexOf('<script src="dist/popup.js">'));
  });

  it('印があるとき読み込みの幕を表示しない', () => {
    const html = stripComments(read('extension/popup.html'));
    expect(html).toMatch(/html\.nl-sidepanel-no-init-shade\s+\.nl-init-shade\s*\{\s*display:\s*none;/);
  });

  it('横の欄では、DOM が組み上がったら幕を畳み、800ms 待ちをしない', () => {
    const entry = stripComments(read('src/extension/popup-entry.js'));
    expect(entry).toMatch(/const wait = INLINE_SIDE_PANEL \? 0 :/);
    expect(entry).toMatch(/if \(INLINE_SIDE_PANEL && wait === 0\) finishShadeDismiss\(\);/);
    expect(entry).toMatch(/if \(INLINE_SIDE_PANEL\) \{\s*const revealSidePanelShadeAfterShellPaint/);
    expect(entry).toContain("document.addEventListener('DOMContentLoaded', revealSidePanelShadeAfterShellPaint");
    const start = entry.indexOf('const revealSidePanelShadeAfterShellPaint');
    expect(entry.slice(start, start + 700)).toContain("window.dispatchEvent(new Event('nl-sidepanel-wired'))");
  });

  it('別窓 popup の読み込みの幕と CSS の保険は残す', () => {
    const html = read('extension/popup.html');
    expect(html).toContain('id="nlInitialLoadShade"');
    expect(html).toMatch(/@keyframes nl-init-shade-css-failsafe/);
  });
});

describe('横の欄は popup.js の配線が終わるまで操作できない', () => {
  const bundle = buildSync({
    entryPoints: [join(root, 'src/extension/cloak-failsafe-entry.js')],
    bundle: true, write: false, format: 'iife', platform: 'browser', target: 'chrome100'
  }).outputFiles[0].text;
  const html = read('extension/popup.html');
  const css = [...html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');

  /** @param {string} search */
  function open(search) {
    const win = new Window({ url: 'https://example.test/popup.html' + search });
    win.document.write('<!DOCTYPE html><html><head></head><body><div class="nl-sidepanel-wiring-loading" data-nl-loading="text" role="status">読み込み中</div><div class="nl-main"><button id="shareCardBtn"><span>シェア</span></button><a id="link" href="https://example.test/">link</a><div id="roomHeatSummary"><span id="roomHeatMeta">+0件 / 0人</span></div></div></body></html>');
    const relevant = css.replace(/\/\*[\s\S]*?\*\//g, ' ');
    const rules = [...relevant.matchAll(/html(?:\.nl-sidepanel-no-init-shade|\[data-nl-sidepanel-wiring[^\]]*\])[^{}]*\{[^{}]*\}/g)].map((m) => m[0]).join('\n');
    const style = win.document.createElement('style');
    style.textContent = rules;
    win.document.head.appendChild(style);
    Object.defineProperty(win.document, 'readyState', { configurable: true, get: () => ready });
    let ready = 'loading';
    runInNewContext(bundle, {
      window: win, document: win.document, location: win.location,
      setTimeout: () => 0, URLSearchParams, Event: win.Event
    });
    return {
      win,
      finish() {
        ready = 'interactive';
        win.document.dispatchEvent(new win.Event('DOMContentLoaded', { bubbles: true }));
        win.dispatchEvent(new win.Event('nl-sidepanel-wired'));
      }
    };
  }

  it('配線前はボタンと仮の数字を見せず、押しても届かない。配線後は元に戻る', async () => {
    const o = open('?inline=1&dock=sidepanel');
    try {
      const d = o.win.document;
      const button = d.getElementById('shareCardBtn');
      const heat = d.getElementById('roomHeatMeta');
      const link = d.getElementById('link');
      if (!button || !heat || !link) throw new Error('fixture');
      let clicks = 0;
      button.addEventListener('click', () => { clicks += 1; });
      const click = () => {
        const e = new o.win.Event('click', { bubbles: true, cancelable: true });
        button.dispatchEvent(e);
        return e;
      };
      expect(click().defaultPrevented).toBe(true);
      expect(clicks).toBe(0);
      expect(o.win.getComputedStyle(button).opacity).toBe('0');
      expect(o.win.getComputedStyle(link).opacity).toBe('0');
      expect(o.win.getComputedStyle(heat).visibility).toBe('hidden');
      expect(d.documentElement.getAttribute('aria-busy')).toBe('true');
      const loading = d.querySelector('.nl-sidepanel-wiring-loading');
      if (!loading) throw new Error('loading fixture');
      expect(o.win.getComputedStyle(loading).display).toBe('block');
      expect(html).toContain('<div class="nl-sidepanel-wiring-loading" data-nl-loading="text" role="status">読み込み中</div>');
      o.finish();
      click();
      expect(clicks).toBe(1);
      expect(d.documentElement.hasAttribute('data-nl-sidepanel-wiring')).toBe(false);
      expect(button.matches("html[data-nl-sidepanel-wiring] button")).toBe(false);
      expect(heat.matches('html[data-nl-sidepanel-wiring] #roomHeatMeta')).toBe(false);
      expect(d.documentElement.hasAttribute('aria-busy')).toBe(false);
      expect(d.querySelector('.nl-sidepanel-wiring-loading')).toBeNull();
    } finally {
      await o.win.happyDOM.close();
    }
  });

  it('ページ内パネルと別窓 popup の操作は従来どおり', async () => {
    for (const search of ['', '?inline=1&lv=lv1', '?toolbar=1']) {
      const o = open(search);
      try {
        const button = o.win.document.getElementById('shareCardBtn');
        if (!button) throw new Error('fixture');
        const e = new o.win.Event('click', { bubbles: true, cancelable: true });
        button.dispatchEvent(e);
        expect(e.defaultPrevented).toBe(false);
        expect(o.win.getComputedStyle(button).opacity).not.toBe('0');
      } finally {
        await o.win.happyDOM.close();
      }
    }
  });
});
