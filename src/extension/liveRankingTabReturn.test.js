import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('./live-ranking-entry.js', import.meta.url), 'utf8');
const line = src.split('\n').find((l) => l.startsWith("document.addEventListener('visibilitychange'")) || '';

/** その1行を、数えるだけの load / loadPlatforms と一緒に動かす。 */
function wire(state) {
  const calls = { load: 0, platforms: 0 };
  const doc = { hidden: false, handler: null, addEventListener(_t, h) { this.handler = h; } };
  const fn = new Function('document', 'load', 'loadPlatforms', 'state', `let _nextAutoAt = state.nextAutoAt; let _nextPlatformsAt = state.nextPlatformsAt; ${line}`);
  fn(doc, () => { calls.load += 1; }, () => { calls.platforms += 1; }, state);
  return { doc, calls };
}

describe('応援ランキング: 裏タブから戻るたびにサーバーで集め直さない', () => {
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(1_000_000); });
  afterEach(() => { vi.useRealTimers(); });

  it('数秒で戻ったとき(次の自動更新の前)は、取り直さない', () => {
    const { doc, calls } = wire({ nextAutoAt: 1_000_000 + 50_000, nextPlatformsAt: 1_000_000 + 50_000 });
    doc.handler();
    expect(calls).toEqual({ load: 0, platforms: 0 });
  });

  it('次の自動更新の時刻を過ぎて戻ったら、すぐ取り直す', () => {
    const { doc, calls } = wire({ nextAutoAt: 1_000_000 - 1, nextPlatformsAt: 1_000_000 - 1 });
    doc.handler();
    expect(calls).toEqual({ load: 1, platforms: 1 });
  });

  it('裏へ回ったときは何もしない', () => {
    const { doc, calls } = wire({ nextAutoAt: 0, nextPlatformsAt: 0 });
    doc.hidden = true;
    doc.handler();
    expect(calls).toEqual({ load: 0, platforms: 0 });
  });
});
