import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';

/*
 * 2026-12-05 りんく判断「100年後安心できる設計で CVR・LTV・CPA 最大化」:
 *   読み上げは【会場を開いたら】ON。配信ページを開いただけで ON を保存しない(初めての人が勝手に声で驚いて外す原因)。
 *   以前は会場ボタンを付けた時点で initialize({ forceOn: true }) が ON を保存していた。
 */
const src = readFileSync(new URL('./venueBar.js', import.meta.url), 'utf8');

describe('読み上げは会場を開いたら ON(ページを開いただけでは ON にしない)', () => {
  it('会場ボタンを付けた時点では保存してある ON/OFF を戻すだけ(forceOn を渡さない)', () => {
    expect(src).not.toMatch(/initialize\(\s*\{\s*forceOn\s*:\s*true/);
    expect(src).toContain('void voicePlayer.initialize();');
  });
  it('setOpen(true) の枝で、まだ ON でなければ読み上げを ON にする', () => {
    const at = src.indexOf('const setOpen = (nextOpen, persist) => {');
    expect(at).toBeGreaterThan(0);
    const body = src.slice(at, src.indexOf('} else {', src.indexOf('if (open) {', at)));
    expect(body).toMatch(/if \(!voicePlayer\.readingWanted\) void voicePlayer\.enable\(\)/);
  });
});
