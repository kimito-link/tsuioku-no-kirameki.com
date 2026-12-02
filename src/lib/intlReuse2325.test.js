import { afterEach, describe, expect, it, vi } from 'vitest';
import { reusedDateTimeFormat, reusedSegmenter, reusedRuntimeUrl, resetIntlReuseForTest, RUNTIME_URL_MAX_KEYS } from './intlReuse.js';
import { formatViewerBehaviorSeenAt } from './viewerBehavior.js';

afterEach(() => {
  resetIntlReuseForTest();
  vi.unstubAllGlobals();
});

describe('intlReuse (0.1.2325)', () => {
  it('同じ設定の日時整形器は1つだけ作る', () => {
    const o = { timeZone: 'Asia/Tokyo', year: 'numeric', month: 'numeric', day: 'numeric' };
    const a = reusedDateTimeFormat('en-US', /** @type {any} */ (o));
    const b = reusedDateTimeFormat('en-US', /** @type {any} */ ({ ...o }));
    expect(a).toBe(b);
    const c = reusedDateTimeFormat('en-US', /** @type {any} */ ({ ...o, timeZone: 'UTC' }));
    expect(c).not.toBe(a);
  });

  it('使い回しても formatViewerBehaviorSeenAt の結果は作り直しと同じ', () => {
    const now = Date.UTC(2026, 11, 2, 3, 0, 0);
    const sameDay = Date.UTC(2026, 11, 2, 1, 5, 0);
    const older = Date.UTC(2025, 5, 1, 1, 5, 0);
    for (let i = 0; i < 3; i += 1) {
      expect(formatViewerBehaviorSeenAt(sameDay, now)).toBe('12/2 10:05');
      expect(formatViewerBehaviorSeenAt(older, now)).toBe('2025/6/1');
      expect(formatViewerBehaviorSeenAt(sameDay, now, 'UTC')).toBe('12/2 01:05');
    }
  });

  it('分かち書きは同じ言語・粒度なら同じものを返す', () => {
    const a = reusedSegmenter('ja', 'word');
    const b = reusedSegmenter('ja', 'word');
    expect(a).toBe(b);
    if (a) expect([...a.segment('今日は晴れ')].length).toBeGreaterThan(0);
    expect(reusedSegmenter('ja', 'grapheme')).not.toBe(a);
  });

  it('拡張の URL は相対パスごとに1回だけ聞く', () => {
    const getURL = vi.fn((/** @type {string} */ p) => `chrome-extension://abc/${p}`);
    vi.stubGlobal('chrome', { runtime: { getURL } });
    expect(reusedRuntimeUrl('images/a.png')).toBe('chrome-extension://abc/images/a.png');
    expect(reusedRuntimeUrl('images/a.png')).toBe('chrome-extension://abc/images/a.png');
    expect(getURL).toHaveBeenCalledTimes(1);
    expect(reusedRuntimeUrl('images/b.png')).toBe('chrome-extension://abc/images/b.png');
    expect(getURL).toHaveBeenCalledTimes(2);
  });

  it('拡張の外や失敗時は相対パスのまま返し、覚えない', () => {
    expect(reusedRuntimeUrl('images/a.png')).toBe('images/a.png');
    const getURL = vi.fn(() => { throw new Error('Extension context invalidated'); });
    vi.stubGlobal('chrome', { runtime: { getURL } });
    expect(reusedRuntimeUrl('images/a.png')).toBe('images/a.png');
    expect(reusedRuntimeUrl('images/a.png')).toBe('images/a.png');
    expect(getURL).toHaveBeenCalledTimes(2);
  });

  it('覚える数に上限がある', () => {
    const getURL = vi.fn((/** @type {string} */ p) => `x/${p}`);
    vi.stubGlobal('chrome', { runtime: { getURL } });
    for (let i = 0; i < RUNTIME_URL_MAX_KEYS + 5; i += 1) reusedRuntimeUrl(`p${i}`);
    expect(reusedRuntimeUrl('p0')).toBe('x/p0');
  });
});
