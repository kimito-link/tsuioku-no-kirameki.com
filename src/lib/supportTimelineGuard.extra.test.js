import { describe, expect, it } from 'vitest';
import { shouldRefreshSupportTimeline } from './supportTimelineGuard.js';

describe('shouldRefreshSupportTimeline (extra) — 引数なし / 空 / 未指定', () => {
  it('引数なしは false', () => {
    expect(shouldRefreshSupportTimeline()).toBe(false);
  });

  it('undefined は既定の {} 扱いで false', () => {
    expect(shouldRefreshSupportTimeline(undefined)).toBe(false);
  });

  it('空オブジェクトは false', () => {
    expect(shouldRefreshSupportTimeline({})).toBe(false);
  });

  it('detailsOpen 未指定 + isStandaloneWindow 未指定は false', () => {
    expect(shouldRefreshSupportTimeline({ detailsOpen: undefined, isStandaloneWindow: undefined })).toBe(false);
  });

  it('detailsOpen 未指定 + isStandaloneWindow: false は false', () => {
    expect(shouldRefreshSupportTimeline({ isStandaloneWindow: false })).toBe(false);
    expect(shouldRefreshSupportTimeline({ detailsOpen: undefined, isStandaloneWindow: false })).toBe(false);
  });

  it('関係ないプロパティだけでは true にならない', () => {
    expect(shouldRefreshSupportTimeline({ open: true, standalone: true })).toBe(false);
    expect(shouldRefreshSupportTimeline({ detailsOpen: undefined, isStandaloneWindow: undefined, extra: '🎉' })).toBe(false);
  });
});

describe('shouldRefreshSupportTimeline (extra) — 明示的な true / false の優先', () => {
  it('detailsOpen: true + isStandaloneWindow: true は true', () => {
    expect(shouldRefreshSupportTimeline({ detailsOpen: true, isStandaloneWindow: true })).toBe(true);
  });

  it('detailsOpen: true + isStandaloneWindow 未指定は true', () => {
    expect(shouldRefreshSupportTimeline({ detailsOpen: true })).toBe(true);
  });

  it('detailsOpen: false + isStandaloneWindow 未指定は false', () => {
    expect(shouldRefreshSupportTimeline({ detailsOpen: false })).toBe(false);
  });

  it('detailsOpen: false は isStandaloneWindow の値によらず false', () => {
    expect(shouldRefreshSupportTimeline({ detailsOpen: false, isStandaloneWindow: undefined })).toBe(false);
    expect(shouldRefreshSupportTimeline({ detailsOpen: false, isStandaloneWindow: null })).toBe(false);
    expect(shouldRefreshSupportTimeline({ detailsOpen: false, isStandaloneWindow: 1 })).toBe(false);
    expect(shouldRefreshSupportTimeline({ detailsOpen: false, isStandaloneWindow: 'true' })).toBe(false);
  });

  it('detailsOpen: true は isStandaloneWindow の値によらず true', () => {
    expect(shouldRefreshSupportTimeline({ detailsOpen: true, isStandaloneWindow: undefined })).toBe(true);
    expect(shouldRefreshSupportTimeline({ detailsOpen: true, isStandaloneWindow: null })).toBe(true);
    expect(shouldRefreshSupportTimeline({ detailsOpen: true, isStandaloneWindow: 0 })).toBe(true);
    expect(shouldRefreshSupportTimeline({ detailsOpen: true, isStandaloneWindow: 'false' })).toBe(true);
  });
});

describe('shouldRefreshSupportTimeline (extra) — detailsOpen が boolean 以外は未指定扱い', () => {
  it('detailsOpen: 0 / "" / null / NaN は false でも true でもなく standalone 判定に落ちる', () => {
    expect(shouldRefreshSupportTimeline({ detailsOpen: 0, isStandaloneWindow: true })).toBe(true);
    expect(shouldRefreshSupportTimeline({ detailsOpen: 0, isStandaloneWindow: false })).toBe(false);
    expect(shouldRefreshSupportTimeline({ detailsOpen: '', isStandaloneWindow: true })).toBe(true);
    expect(shouldRefreshSupportTimeline({ detailsOpen: '', isStandaloneWindow: false })).toBe(false);
    expect(shouldRefreshSupportTimeline({ detailsOpen: null, isStandaloneWindow: true })).toBe(true);
    expect(shouldRefreshSupportTimeline({ detailsOpen: null, isStandaloneWindow: false })).toBe(false);
    expect(shouldRefreshSupportTimeline({ detailsOpen: NaN, isStandaloneWindow: true })).toBe(true);
    expect(shouldRefreshSupportTimeline({ detailsOpen: NaN, isStandaloneWindow: false })).toBe(false);
  });

  it('detailsOpen: 1 / -1 / Infinity は true 扱いにならない', () => {
    expect(shouldRefreshSupportTimeline({ detailsOpen: 1, isStandaloneWindow: false })).toBe(false);
    expect(shouldRefreshSupportTimeline({ detailsOpen: 1, isStandaloneWindow: true })).toBe(true);
    expect(shouldRefreshSupportTimeline({ detailsOpen: -1, isStandaloneWindow: false })).toBe(false);
    expect(shouldRefreshSupportTimeline({ detailsOpen: Infinity, isStandaloneWindow: false })).toBe(false);
    expect(shouldRefreshSupportTimeline({ detailsOpen: 999999999999, isStandaloneWindow: false })).toBe(false);
  });

  it('detailsOpen の文字列 "true" / "false" / 全角 / 絵文字は boolean 扱いにならない', () => {
    expect(shouldRefreshSupportTimeline({ detailsOpen: 'true', isStandaloneWindow: false })).toBe(false);
    expect(shouldRefreshSupportTimeline({ detailsOpen: 'true', isStandaloneWindow: true })).toBe(true);
    expect(shouldRefreshSupportTimeline({ detailsOpen: 'false', isStandaloneWindow: true })).toBe(true);
    expect(shouldRefreshSupportTimeline({ detailsOpen: 'false', isStandaloneWindow: false })).toBe(false);
    expect(shouldRefreshSupportTimeline({ detailsOpen: 'ｔｒｕｅ', isStandaloneWindow: false })).toBe(false);
    expect(shouldRefreshSupportTimeline({ detailsOpen: 'ＴＲＵＥ', isStandaloneWindow: false })).toBe(false);
    expect(shouldRefreshSupportTimeline({ detailsOpen: '🎉', isStandaloneWindow: true })).toBe(true);
    expect(shouldRefreshSupportTimeline({ detailsOpen: '🎉', isStandaloneWindow: false })).toBe(false);
    expect(shouldRefreshSupportTimeline({ detailsOpen: '開', isStandaloneWindow: false })).toBe(false);
  });

  it('detailsOpen がオブジェクト / 配列でも boolean 扱いにならない', () => {
    expect(shouldRefreshSupportTimeline({ detailsOpen: {}, isStandaloneWindow: false })).toBe(false);
    expect(shouldRefreshSupportTimeline({ detailsOpen: {}, isStandaloneWindow: true })).toBe(true);
    expect(shouldRefreshSupportTimeline({ detailsOpen: [], isStandaloneWindow: false })).toBe(false);
    expect(shouldRefreshSupportTimeline({ detailsOpen: [true], isStandaloneWindow: false })).toBe(false);
  });
});

describe('shouldRefreshSupportTimeline (extra) — isStandaloneWindow は厳密な true のみ', () => {
  it('truthy でも true 以外は false', () => {
    expect(shouldRefreshSupportTimeline({ isStandaloneWindow: 1 })).toBe(false);
    expect(shouldRefreshSupportTimeline({ isStandaloneWindow: -1 })).toBe(false);
    expect(shouldRefreshSupportTimeline({ isStandaloneWindow: Infinity })).toBe(false);
    expect(shouldRefreshSupportTimeline({ isStandaloneWindow: 'true' })).toBe(false);
    expect(shouldRefreshSupportTimeline({ isStandaloneWindow: 'TRUE' })).toBe(false);
    expect(shouldRefreshSupportTimeline({ isStandaloneWindow: 'ｔｒｕｅ' })).toBe(false);
    expect(shouldRefreshSupportTimeline({ isStandaloneWindow: '🎉' })).toBe(false);
    expect(shouldRefreshSupportTimeline({ isStandaloneWindow: {} })).toBe(false);
    expect(shouldRefreshSupportTimeline({ isStandaloneWindow: [] })).toBe(false);
  });

  it('falsy な値はすべて false', () => {
    expect(shouldRefreshSupportTimeline({ isStandaloneWindow: 0 })).toBe(false);
    expect(shouldRefreshSupportTimeline({ isStandaloneWindow: '' })).toBe(false);
    expect(shouldRefreshSupportTimeline({ isStandaloneWindow: null })).toBe(false);
    expect(shouldRefreshSupportTimeline({ isStandaloneWindow: NaN })).toBe(false);
    expect(shouldRefreshSupportTimeline({ isStandaloneWindow: false })).toBe(false);
  });
});

describe('shouldRefreshSupportTimeline (extra) — 異常な入力の型', () => {
  it('null は既定値が効かず TypeError になる', () => {
    expect(() => shouldRefreshSupportTimeline(null)).toThrow(TypeError);
  });

  it('文字列 / 数値 / boolean を渡してもプロパティがないため false', () => {
    expect(shouldRefreshSupportTimeline('true')).toBe(false);
    expect(shouldRefreshSupportTimeline('')).toBe(false);
    expect(shouldRefreshSupportTimeline('🎉')).toBe(false);
    expect(shouldRefreshSupportTimeline(0)).toBe(false);
    expect(shouldRefreshSupportTimeline(1)).toBe(false);
    expect(shouldRefreshSupportTimeline(true)).toBe(false);
    expect(shouldRefreshSupportTimeline(false)).toBe(false);
  });

  it('空配列は false、プロパティを付けた配列はその値で判定される', () => {
    expect(shouldRefreshSupportTimeline([])).toBe(false);
    expect(shouldRefreshSupportTimeline(Object.assign([], { detailsOpen: true }))).toBe(true);
    expect(shouldRefreshSupportTimeline(Object.assign([], { detailsOpen: false, isStandaloneWindow: true }))).toBe(false);
    expect(shouldRefreshSupportTimeline(Object.assign([], { isStandaloneWindow: true }))).toBe(true);
  });

  it('余分なプロパティは無視される', () => {
    expect(
      shouldRefreshSupportTimeline({ detailsOpen: true, isStandaloneWindow: false, extra: 123, label: 'テスト🎉', '全角キー': true })
    ).toBe(true);
    expect(
      shouldRefreshSupportTimeline({ detailsOpen: false, isStandaloneWindow: true, extra: '開いている' })
    ).toBe(false);
    expect(
      shouldRefreshSupportTimeline({ isStandaloneWindow: true, extra: false, another: null })
    ).toBe(true);
  });
});
