import { buildSync } from 'esbuild';
import { Window } from 'happy-dom';
import { runInNewContext } from 'node:vm';
import { describe, it, expect } from 'vitest';
import { shouldUseCloak } from './cloakNotForSidePanel.js';
import { readInlineModeFlags } from './inlineModeFlags.js';
import { readFileSync, readdirSync } from 'node:fs';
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
    win.document.write('<!DOCTYPE html><html><head></head><body><div class="nl-sidepanel-wiring-loading" data-nl-loading="text" role="status">読み込み中</div><div class="nl-main"><button id="shareCardBtn"><span>シェア</span></button><a id="link" href="https://example.test/">link</a><div id="roomHeatSummary"><span id="roomHeatMeta">+0件 / 0人</span><span id="roomHeatNote">増加は少なめ（この5分で増えた件数）</span></div></div></body></html>');
    const relevant = css.replace(/\/\*[\s\S]*?\*\//g, ' ');
    const rules = [...relevant.matchAll(/html(?:\.nl-sidepanel-no-init-shade|\[data-nl-sidepanel-wiring[^\]]*\])[^{}]*\{[^{}]*\}/g)].map((m) => m[0]).join('\n');
    const style = win.document.createElement('style');
    style.textContent = rules;
    win.document.head.appendChild(style);
    Object.defineProperty(win.document, 'readyState', { configurable: true, get: () => ready });
    let ready = 'loading';
    runInNewContext(bundle, {
      window: win, document: win.document, location: win.location,
      setTimeout: () => 0, clearTimeout: () => {}, URLSearchParams, Event: win.Event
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
      expect(heat.textContent).toBe('—');
      expect(d.getElementById('roomHeatNote')?.textContent).toBe('');
      expect(d.documentElement.hasAttribute('aria-busy')).toBe(false);
      expect(d.querySelector('.nl-sidepanel-wiring-loading')).toBeNull();
    } finally {
      await o.win.happyDOM.close();
    }
  });

  it('popup 側が表示の印を直接外したときも操作が届く', async () => {
    const o = open('?inline=1&dock=sidepanel');
    try {
      const d = o.win.document;
      const button = d.getElementById('shareCardBtn');
      if (!button) throw new Error('fixture');
      let clicks = 0;
      button.addEventListener('click', () => { clicks += 1; });
      d.documentElement.removeAttribute('data-nl-sidepanel-wiring');
      const e = new o.win.Event('click', { bubbles: true, cancelable: true });
      button.dispatchEvent(e);
      expect(e.defaultPrevented).toBe(false);
      expect(clicks).toBe(1);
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

describe('横の欄の配線待ちは永久に続かない', () => {
  const bundle = buildSync({
    entryPoints: [join(root, 'src/extension/cloak-failsafe-entry.js')],
    bundle: true, write: false, format: 'iife', platform: 'browser', target: 'chrome100'
  }).outputFiles[0].text;

  it('popup.js から知らせが来なくても、5秒で cloak 側が覆いと操作止めを外す', async () => {
    const win = new Window({ url: 'https://example.test/popup.html?inline=1&dock=sidepanel' });
    try {
      win.document.write('<!DOCTYPE html><html><head></head><body><div class="nl-sidepanel-wiring-loading" data-nl-loading="text">読み込み中</div><button id="b">押す</button></body></html>');
      /** @type {{fn: () => void, ms: number, cleared: boolean}[]} */
      const timers = [];
      runInNewContext(bundle, {
        window: win, document: win.document, location: win.location, URLSearchParams, Event: win.Event,
        /** @param {() => void} fn @param {number} ms */
        setTimeout: (fn, ms) => timers.push({ fn, ms, cleared: false }),
        /** @param {number} id */
        clearTimeout: (id) => { if (timers[id - 1]) timers[id - 1].cleared = true; }
      });
      const d = win.document;
      expect(d.documentElement.hasAttribute('data-nl-sidepanel-wiring')).toBe(true);
      const deadline = timers.filter((t) => t.ms === 5000);
      expect(deadline).toHaveLength(1);
      deadline[0].fn();
      expect(d.documentElement.hasAttribute('data-nl-sidepanel-wiring')).toBe(false);
      expect(d.documentElement.hasAttribute('aria-busy')).toBe(false);
      expect(d.querySelector('.nl-sidepanel-wiring-loading')).toBeNull();
      const e = new win.Event('click', { bubbles: true, cancelable: true });
      d.getElementById('b')?.dispatchEvent(e);
      expect(e.defaultPrevented).toBe(false);
    } finally {
      await win.happyDOM.close();
    }
  });

  it('同じ住所なら shouldUseCloak と INLINE_SIDE_PANEL の判定が食い違わない', () => {
    const urls = [
      '', '?', '?inline=1', '?dock=sidepanel', '?inline=1&dock=sidepanel',
      '?dock=sidepanel&inline=1&lv=lv1', '?inline=1&dock=sidepanel&stream=yt%3AjNQXAC9IVRw&site=youtube',
      '?inline=0&dock=sidepanel', '?inline=true&dock=sidepanel', '?inline=1&dock=Sidepanel',
      '?inline=1&dock=sidepanel%20', '?inline=1&dock=sidepanel&dock=status',
      '?inline=1&dock=status&dock=sidepanel', '?inline=0&inline=1&dock=sidepanel',
      '?inline=1&dock=status', '?inline=1&dock=liveview', '?toolbar=1', '?liveId=lv1',
      '?inline=1&nlpage=https%3A%2F%2Fwww.nicovideo.jp%2Fwatch%2Fsm9', 'inline=1&dock=sidepanel'
    ];
    for (const url of urls) {
      expect(!shouldUseCloak(url), url).toBe(readInlineModeFlags(url).sidePanel);
    }
    const entry = stripComments(read('src/extension/popup-entry.js'));
    expect(entry).toMatch(/const INLINE_SIDE_PANEL = _inlineFlags\.sidePanel;/);
    expect(entry).toMatch(/const _inlineFlags = readInlineModeFlags\(\s*typeof window !== 'undefined' \? window\.location\.search : ''/);
  });

  it('畳んだ読み込みの幕を見える状態で出し直す道はない', () => {
    /** @type {string[]} */
    const refs = [];
    /** @param {string} dir */
    const walk = (dir) => {
      for (const ent of readdirSync(join(root, dir), { withFileTypes: true })) {
        const rel = dir + '/' + ent.name;
        if (ent.isDirectory()) walk(rel);
        else if (/\.(js|mjs|ts)$/.test(ent.name) && !/\.test\./.test(ent.name)) {
          const src = stripComments(read(rel));
          if (/nlInitialLoadShade|['"]nl-init-shade|nl-init-shade--/.test(src)) refs.push(rel);
        }
      }
    };
    walk('src');
    expect(refs.sort()).toEqual([
      'src/extension/popup-entry.js',
      'src/extension/sidepanel-entry.js',
      'src/lib/initShadeFailsafe.js',
      'src/lib/panelWakeCurtainDom.js'
    ]);
    const entry = stripComments(read('src/extension/popup-entry.js'));
    expect(entry).not.toMatch(/nl-init-shade--rearm/);
    expect(entry).not.toMatch(/classList\.(?:remove|toggle)\(\s*['"]nl-init-shade--done/);
    expect(entry).not.toMatch(/classList\.remove\(\s*['"]nl-sidepanel-no-init-shade/);
    const wake = stripComments(read('src/lib/panelWakeCurtainDom.js'));
    expect(wake).toMatch(/shade\.removeAttribute\('hidden'\);\s*shade\.classList\.remove\(DONE_CLASS\);\s*shade\.classList\.add\(REARM_CLASS\);/);
    const css = stripComments(read('extension/popup.html'));
    expect(css).toMatch(/\.nl-init-shade\.nl-init-shade--rearm\s*\{\s*opacity:\s*0\s*!important;\s*visibility:\s*hidden\s*!important;\s*pointer-events:\s*none\s*!important;\s*\}/);
  });

  it('DOMContentLoaded では initPopup が先に操作を配線し、その後で覆いを外す', async () => {
    const entry = stripComments(read('src/extension/popup-entry.js'));
    const init = entry.indexOf("document.addEventListener('DOMContentLoaded', initPopup);");
    const reveal = entry.indexOf("document.addEventListener('DOMContentLoaded', revealSidePanelShadeAfterShellPaint");
    expect(init).toBeGreaterThan(-1);
    expect(reveal).toBeGreaterThan(init);
    const start = entry.indexOf('async function initPopup()');
    const body = entry.slice(start, entry.indexOf('\n}\n', start));
    // initPopup 自身は途中で await しない（コールバック内の await は別）。
    const ts = await import('typescript');
    const sf = ts.createSourceFile('popup-entry.js', body, ts.ScriptTarget.Latest, true, ts.ScriptKind.JS);
    let awaits = 0;
    /** @param {import('typescript').Node} n */
    const walk = (n) => {
      if ([ts.SyntaxKind.FunctionDeclaration, ts.SyntaxKind.FunctionExpression, ts.SyntaxKind.ArrowFunction, ts.SyntaxKind.MethodDeclaration].includes(n.kind) && n !== sf.statements[0]) return;
      if (ts.isAwaitExpression(n) || (ts.isForOfStatement(n) && n.awaitModifier)) awaits++;
      ts.forEachChild(n, walk);
    };
    walk(sf.statements[0]);
    expect(awaits).toBe(0);
    for (const call of ['hoistQuickToolbarToTop();', 'wireShareCard(document,', 'wirePopHelpers();', 'tickIndependentNorthStar();']) {
      expect(body).toContain(call);
    }
  });
});
