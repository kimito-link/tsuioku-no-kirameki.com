import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { normalizeSupportVisualExpanded, trackSummaryUserToggle, SUPPORT_VISUAL_USER_TOGGLE_MS } from './supportVisualExpanded.js';

describe('normalizeSupportVisualExpanded', () => {
  it('popup 既定: 未設定は false', () => {
    expect(normalizeSupportVisualExpanded(undefined, { inlineMode: false })).toBe(
      false
    );
    expect(normalizeSupportVisualExpanded(null, { inlineMode: false })).toBe(false);
  });

  it('インライン既定: 未設定は true', () => {
    expect(normalizeSupportVisualExpanded(undefined, { inlineMode: true })).toBe(
      true
    );
    expect(normalizeSupportVisualExpanded(null, { inlineMode: true })).toBe(true);
  });

  it('inlineMode 省略時は popup 扱い（false）', () => {
    expect(normalizeSupportVisualExpanded(undefined)).toBe(false);
    expect(normalizeSupportVisualExpanded(undefined, {})).toBe(false);
  });

  it('明示 true は常に true', () => {
    expect(normalizeSupportVisualExpanded(true, { inlineMode: false })).toBe(true);
    expect(normalizeSupportVisualExpanded(true, { inlineMode: true })).toBe(true);
  });

  it('明示 false は常に false', () => {
    expect(normalizeSupportVisualExpanded(false, { inlineMode: false })).toBe(
      false
    );
    expect(normalizeSupportVisualExpanded(false, { inlineMode: true })).toBe(
      false
    );
  });

  it('文字列や数値などは未設定と同じ既定', () => {
    expect(normalizeSupportVisualExpanded('true', { inlineMode: false })).toBe(
      false
    );
    expect(normalizeSupportVisualExpanded('false', { inlineMode: true })).toBe(
      true
    );
    expect(normalizeSupportVisualExpanded(1, { inlineMode: false })).toBe(false);
  });
});

// v0.1.2317: 横の欄が 2,000〜4,800px 下で開いた(保存してあった「開く」を戻した toggle で下へスクロールしていた)
describe('trackSummaryUserToggle', () => {
  const fake = () => {
    /** @type {Record<string, Function>} */
    const on = {};
    const summary = { addEventListener: (/** @type {string} */ t, /** @type {Function} */ fn) => { on[t] = fn; } };
    return { details: { querySelector: (/** @type {string} */ sel) => (sel === ':scope > summary' ? summary : null) }, on };
  };
  it('押していない(プログラムの open=true)toggle は false', () => {
    const { details } = fake();
    let t = 10_000;
    const byUser = trackSummaryUserToggle(details, () => t);
    expect(byUser()).toBe(false);
    t += 5;
    expect(byUser()).toBe(false);
  });
  it('<summary> を押した直後の toggle は true、時間が経てば false', () => {
    const { details, on } = fake();
    let t = 10_000;
    const byUser = trackSummaryUserToggle(details, () => t);
    on.click();
    t += 30;
    expect(byUser()).toBe(true);
    t += SUPPORT_VISUAL_USER_TOGGLE_MS;
    expect(byUser()).toBe(false);
  });
  it('summary が無くても投げない', () => {
    expect(trackSummaryUserToggle(null)()).toBe(false);
  });
  it('popup-entry: 横の欄(INLINE_MODE)は押したときだけ開いた欄へスクロールする', () => {
    const src = readFileSync(`${process.cwd()}/src/extension/popup-entry.js`, 'utf8');
    expect(src).toContain('const byUser = trackSummaryUserToggle(supportVisualDetails);');
    expect(src).toContain('if (!INLINE_MODE || byUser()) scheduleScrollOpenSupportVisualDetails(supportVisualDetails);');
  });
});
