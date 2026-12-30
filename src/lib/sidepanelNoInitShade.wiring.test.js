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
  });

  it('別窓 popup の読み込みの幕と CSS の保険は残す', () => {
    const html = read('extension/popup.html');
    expect(html).toContain('id="nlInitialLoadShade"');
    expect(html).toMatch(/@keyframes nl-init-shade-css-failsafe/);
  });
});
