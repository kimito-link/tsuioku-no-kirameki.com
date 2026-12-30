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

describe('横の欄では読み込みの幕を最初から出さない', () => {
  it('popup.js より前に読む cloak-failsafe が、横の欄のときだけ印を付ける', () => {
    const src = read('src/extension/cloak-failsafe-entry.js');
    const block = src.match(/if\s*\(!shouldUseCloak\([\s\S]{0,900}?\n\}/);
    expect(block).not.toBeNull();
    expect(block?.[0]).toContain("classList.add('nl-sidepanel-no-init-shade')");
    const html = read('extension/popup.html');
    expect(html.indexOf('dist/cloak-failsafe.js')).toBeLessThan(html.indexOf('dist/popup.js'));
  });

  it('印があるとき読み込みの幕を表示しない', () => {
    const html = read('extension/popup.html');
    expect(html).toMatch(/html\.nl-sidepanel-no-init-shade\s+\.nl-init-shade\s*\{\s*display:\s*none;/);
  });

  it('横の欄では幕を畳むときの 800ms 待ちをしない', () => {
    const entry = read('src/extension/popup-entry.js');
    expect(entry).toMatch(/const wait = INLINE_SIDE_PANEL \? 0 :/);
    expect(entry).toMatch(/if \(wait === 0\) finishShadeDismiss\(\);/);
  });

  it('別窓 popup の読み込みの幕と CSS の保険は残す', () => {
    const html = read('extension/popup.html');
    expect(html).toContain('id="nlInitialLoadShade"');
    expect(html).toMatch(/@keyframes nl-init-shade-css-failsafe/);
  });
});
