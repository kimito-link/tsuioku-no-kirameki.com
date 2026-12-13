import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { totalPeriodNote, totalPeriodStartMs, totalPageHeading } from './totalPeriodNote.js';

const jst = (y, m, d, h = 0, mi = 0) => Date.UTC(y, m - 1, d, h - 9, mi);

describe('totalPeriodNote: 数え始めが期間の途中なら、実際に数えた日から書く (#1232)', () => {
  it('今週の途中(12/13)から数え始めた配信者は「12/13から」と出る(12/7 からの合計に見せない)', () => {
    expect(totalPeriodNote('week', '2026-12-07', jst(2026, 12, 13, 20, 37))).toBe('12/13から');
  });
  it('日本時間の深夜0時台でも日本の日付で書く', () => {
    expect(totalPeriodNote('week', '2026-12-07', jst(2026, 12, 13, 0, 30))).toBe('12/13から');
  });
  it('週の始まりより前から数えていれば、今までどおり「12月7日(月)から」', () => {
    expect(totalPeriodNote('week', '2026-12-07', jst(2026, 11, 20))).toBe('12月7日(月)から');
    expect(totalPeriodNote('week', '2026-12-07', jst(2026, 12, 7))).toBe('12月7日(月)から');
  });
  it('今月も同じ: 途中から数えたら「12/13から」、前からなら「12月」', () => {
    expect(totalPeriodNote('month', '2026-12', jst(2026, 12, 13, 12))).toBe('12/13から');
    expect(totalPeriodNote('month', '2026-12', jst(2026, 11, 20))).toBe('12月');
  });
  it('全期間は数え始めた日から', () => {
    expect(totalPeriodNote('all', '', jst(2026, 12, 13, 12))).toBe('12/13から');
  });
  it('期間の始まりは日本時間の0時', () => {
    expect(totalPeriodStartMs('week', '2026-12-07')).toBe(jst(2026, 12, 7));
    expect(totalPeriodStartMs('month', '2026-12')).toBe(jst(2026, 12, 1));
  });
});

describe('totalPageHeading: 配信者を選んだら大見出しも誰の順位かにする', () => {
  it('名前があれば「〇〇の応援者ランキング」、無ければ「総合ランキング」', () => {
    expect(totalPageHeading('めめこ')).toBe('めめこの応援者ランキング');
    expect(totalPageHeading('')).toBe('総合ランキング');
  });
  it('総合ランキングのページがこの見出しを使う', () => {
    const src = readFileSync(new URL('../extension/live-total-entry.js', import.meta.url), 'utf8');
    expect(src).toContain('return totalPeriodNote(period, board && board.key, data.since);');
    expect(src).toContain('elHeadingText.nodeValue = totalPageHeading(who);');
    expect(src).not.toContain('function weekLabel(');
  });
});
