import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { isPageScrollKeyEvent } from './domHarvestScrollDefer.js';

// コメント欄で打つスペース(日本語入力の変換)や ↑↓(候補選び)をスクロールと数えると、
// 打っている間ずっと取りこぼし回収と保存が後ろ倒しになる。
describe('入力中のキーはスクロールと数えない', () => {
  it('ページ上の PageDown / スペース / ↓ はスクロール', () => {
    expect(isPageScrollKeyEvent({ key: 'PageDown', target: { tagName: 'DIV' } })).toBe(true);
    expect(isPageScrollKeyEvent({ key: ' ', target: { tagName: 'BODY' } })).toBe(true);
    expect(isPageScrollKeyEvent({ key: 'ArrowDown', target: null })).toBe(true);
  });
  it('コメント入力欄(textarea / input / contenteditable)のキーは数えない', () => {
    expect(isPageScrollKeyEvent({ key: ' ', target: { tagName: 'TEXTAREA' } })).toBe(false);
    expect(isPageScrollKeyEvent({ key: 'ArrowUp', target: { tagName: 'INPUT', type: 'text' } })).toBe(false);
    expect(isPageScrollKeyEvent({ key: 'End', target: { tagName: 'DIV', isContentEditable: true } })).toBe(false);
  });
  it('変換中のキーは数えない', () => {
    expect(isPageScrollKeyEvent({ key: ' ', isComposing: true, target: { tagName: 'DIV' } })).toBe(false);
    expect(isPageScrollKeyEvent({ key: 'ArrowDown', keyCode: 229, target: { tagName: 'DIV' } })).toBe(false);
  });
  it('文字キーやチェックボックス上以外のキーはスクロールではない', () => {
    expect(isPageScrollKeyEvent({ key: 'a', target: { tagName: 'DIV' } })).toBe(false);
    expect(isPageScrollKeyEvent({ key: ' ', target: { tagName: 'INPUT', type: 'checkbox' } })).toBe(true);
    expect(isPageScrollKeyEvent(null)).toBe(false);
  });
  it('content-entry のキー監視がこの判定を通している', () => {
    const here = path.dirname(fileURLToPath(import.meta.url));
    const src = readFileSync(path.join(here, '../extension/content-entry.js'), 'utf8');
    expect(src).toMatch(/addEventListener\('keydown', \(ev\) => \{ if \(isPageScrollKeyEvent\(ev\)\) noteUserInitiatedScroll\(\); \}/);
  });
});
