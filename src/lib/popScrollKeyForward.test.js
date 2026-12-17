/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { POP_KEY_SCROLL_MESSAGE, shouldForwardPopScrollKey, popScrollKeyTargetIsEditor } from './popScrollKeyForward.js';

describe('横の欄の外で押されたスクロールキーの転送', () => {
  it('上下のキーだけを転送する', () => {
    for (const key of ['PageDown', 'PageUp', 'Home', 'End', 'ArrowDown', 'ArrowUp']) {
      expect(shouldForwardPopScrollKey({ key })).toBe(true);
    }
    for (const key of [' ', 'a', 'Tab', 'Enter', 'ArrowLeft', 'ArrowRight']) {
      expect(shouldForwardPopScrollKey({ key })).toBe(false);
    }
  });
  it('修飾キー付き・変換中・すでに使われたキーは転送しない', () => {
    expect(shouldForwardPopScrollKey({ key: 'Home', ctrlKey: true })).toBe(false);
    expect(shouldForwardPopScrollKey({ key: 'End', metaKey: true })).toBe(false);
    expect(shouldForwardPopScrollKey({ key: 'PageDown', altKey: true })).toBe(false);
    expect(shouldForwardPopScrollKey({ key: 'PageDown', isComposing: true })).toBe(false);
    expect(shouldForwardPopScrollKey({ key: 'PageDown', defaultPrevented: true })).toBe(false);
    expect(shouldForwardPopScrollKey(null)).toBe(false);
  });
  it('入力欄・選択欄の上では転送しない', () => {
    document.body.innerHTML = '<textarea id="t"></textarea><input id="i"><div id="d"><span id="s"></span></div>';
    expect(popScrollKeyTargetIsEditor(document.getElementById('t'))).toBe(true);
    expect(popScrollKeyTargetIsEditor(document.getElementById('i'))).toBe(true);
    expect(popScrollKeyTargetIsEditor(document.getElementById('s'))).toBe(false);
    expect(popScrollKeyTargetIsEditor(null)).toBe(false);
  });
  it('合図の名前は中の popup と共通', () => {
    expect(POP_KEY_SCROLL_MESSAGE).toBe('NLS_POP_KEY_SCROLL');
    const inner = readFileSync('src/extension/popup/wirePopKeyboardScroll.js', 'utf8');
    expect(inner).toContain('POP_KEY_SCROLL_MESSAGE');
    expect(inner).toContain('e.source !== win.parent');
  });
  it('サイドパネルの外側と視聴ページの両方から同じ転送を入れる', () => {
    const boot = readFileSync('src/extension/sidepanel-iframe-boot-entry.js', 'utf8');
    const venue = readFileSync('src/extension/venueBar.js', 'utf8');
    expect(boot).toContain('installSidepanelOuterKeyForward()');
    expect(venue).toContain('installInlinePanelKeyForward()');
  });
});
