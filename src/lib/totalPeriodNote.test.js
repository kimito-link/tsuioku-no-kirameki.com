import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { totalPeriodNote, totalPeriodStartMs, totalPageHeading, totalSinceDay, totalLastAggregated } from './totalPeriodNote.js';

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
  it('全期間: 最後の集計と同じ年なら月日だけ(今までどおり)', () => {
    expect(totalPeriodNote('all', '', jst(2026, 12, 13, 12), jst(2026, 12, 28, 21))).toBe('12/13から');
  });
  it('全期間: 年が明けたら、去年から数えていることが分かるように年を付ける', () => {
    expect(totalPeriodNote('all', '', jst(2026, 12, 13, 12), jst(2027, 1, 5, 21))).toBe('2026/12/13から');
  });
  it('全期間: 1年以上たつと、月日だけでは今年の 12/13 からの1週間に見えるので年を付ける', () => {
    expect(totalPeriodNote('all', '', jst(2026, 12, 13, 12), jst(2027, 12, 20, 21))).toBe('2026/12/13から');
  });
  it('年は日本時間で数える(日本の元日0時台の集計は新しい年)', () => {
    expect(totalPeriodNote('all', '', jst(2026, 12, 31, 23), jst(2027, 1, 1, 0, 5))).toBe('2026/12/31から');
    expect(totalPeriodNote('all', '', jst(2027, 1, 1, 0, 1), jst(2027, 1, 1, 0, 5))).toBe('1/1から');
  });
  it('期間の始まりは日本時間の0時', () => {
    expect(totalPeriodStartMs('week', '2026-12-07')).toBe(jst(2026, 12, 7));
    expect(totalPeriodStartMs('month', '2026-12')).toBe(jst(2026, 12, 1));
  });
});

describe('totalSinceDay: 「〇〇から数えています」の日付', () => {
  it('最後の集計と同じ年なら月日だけ、年が違えば年も付ける', () => {
    expect(totalSinceDay(jst(2026, 12, 13, 12), jst(2026, 12, 28, 21))).toBe('12/13');
    expect(totalSinceDay(jst(2026, 12, 13, 12), jst(2027, 1, 5, 21))).toBe('2026/12/13');
  });
  it('最後の集計の時刻が分からなければ、今までどおり月日だけ', () => {
    expect(totalSinceDay(jst(2026, 12, 13, 12), 0)).toBe('12/13');
  });
  it('最後の集計も見ている今も同じ年なら、今までどおり月日だけ', () => {
    expect(totalSinceDay(jst(2026, 12, 13, 12), jst(2026, 12, 28, 21), jst(2026, 12, 28, 21, 30))).toBe('12/13');
    expect(totalSinceDay(jst(2026, 12, 20, 21), jst(2026, 12, 25, 21), jst(2026, 12, 28, 21, 30))).toBe('12/20');
  });
  it('最後の集計が去年のままなら、見ている今(今年)と年が違うので数え始めにも年を付ける', () => {
    // 「12/20から数えています。最後の集計 2025/12/25 21:00」だと、12/20 が今年の日に読めた
    expect(totalSinceDay(jst(2025, 12, 20, 21), jst(2025, 12, 25, 21), jst(2026, 12, 28, 21, 30))).toBe('2025/12/20');
  });
  it('年は日本時間で数える(見ている今が日本の元日0時台なら新しい年)', () => {
    expect(totalSinceDay(jst(2026, 12, 20, 21), jst(2026, 12, 31, 23, 55), jst(2027, 1, 1, 0, 5))).toBe('2026/12/20');
    expect(totalSinceDay(jst(2026, 12, 20, 21), jst(2026, 12, 31, 23, 55), jst(2026, 12, 31, 23, 59))).toBe('12/20');
  });
  it('全期間の見出しも同じ: 最後の集計が去年なら年を付け、今年なら今までどおり', () => {
    expect(totalPeriodNote('all', '', jst(2025, 12, 20, 21), jst(2025, 12, 25, 21), jst(2026, 12, 28, 21, 30))).toBe('2025/12/20から');
    expect(totalPeriodNote('all', '', jst(2026, 12, 13, 12), jst(2026, 12, 28, 21), jst(2026, 12, 28, 21, 30))).toBe('12/13から');
  });
  it('総合ランキングのページは見ている今も渡す(「から数えています」と見出しの両方)', () => {
    const src = readFileSync(new URL('../extension/live-total-entry.js', import.meta.url), 'utf8');
    expect(src).toContain('esc(totalSinceDay(data.since, data.at, now))');
    expect(src).toContain('return totalPeriodNote(period, board && board.key, data.since, data.at, Date.now());');
  });
});

describe('totalPageHeading: 配信者を選んだら大見出しも誰の順位かにする', () => {
  it('名前があれば「〇〇の応援者ランキング」、無ければ「総合ランキング」', () => {
    expect(totalPageHeading('めめこ')).toBe('めめこの応援者ランキング');
    expect(totalPageHeading('')).toBe('総合ランキング');
  });
  it('総合ランキングのページがこの見出しを使う', () => {
    const src = readFileSync(new URL('../extension/live-total-entry.js', import.meta.url), 'utf8');
    expect(src).toContain('return totalPeriodNote(period, board && board.key, data.since, data.at, Date.now());');
    expect(src).toContain('esc(totalSinceDay(data.since, data.at, now))');
    expect(src).toContain('elHeadingText.nodeValue = totalPageHeading(who);');
    expect(src).not.toContain('function weekLabel(');
  });
});

describe('totalLastAggregated: 「最後の集計 〇〇」は今日でなければ月日も付ける', () => {
  const now = jst(2026, 12, 28, 21, 30);
  it('今日(日本時間)の集計は今までどおり時刻だけ', () => {
    expect(totalLastAggregated(jst(2026, 12, 28, 21, 0), now)).toBe('21:00');
    expect(totalLastAggregated(jst(2026, 12, 28, 0, 5), now)).toBe('00:05');
  });
  it('集計が止まって前の日のままなら、今日の時刻に読めないよう月日を付ける', () => {
    expect(totalLastAggregated(jst(2026, 12, 27, 23, 59), now)).toBe('12/27 23:59');
    expect(totalLastAggregated(jst(2026, 12, 20, 21, 0), now)).toBe('12/20 21:00');
  });
  it('年が違えば年も付ける', () => {
    expect(totalLastAggregated(jst(2026, 12, 31, 21, 0), jst(2027, 1, 1, 9))).toBe('2026/12/31 21:00');
  });
  it('ちょうどの分(秒もミリ秒も0)でも前の分にならない', () => {
    expect(totalLastAggregated(jst(2026, 12, 25, 21, 0) + 0, now)).toBe('12/25 21:00');
    expect(totalLastAggregated(jst(2026, 12, 28, 21, 0) + 999, now)).toBe('21:00');
  });
  it('総合ランキングのページは「最後の集計」をこれで書く(見ている今と比べる)', () => {
    const src = readFileSync(new URL('../extension/live-total-entry.js', import.meta.url), 'utf8');
    expect(src).toContain('const now = Date.now();');
    expect(src).toContain('最後の集計 ${esc(totalLastAggregated(data.at, now))}');
    expect(src).not.toContain('esc(jstTime(data.at))');
  });
});

describe('totalPeriodNote: 今週・今月の見出しも、去年の板なら年を付ける', () => {
  const now = jst(2026, 12, 28, 21, 30);
  it('最後の集計が去年の週なら「2025年12月22日(月)から」', () => {
    expect(totalPeriodNote('week', '2025-12-22', jst(2025, 11, 20), jst(2025, 12, 25, 21), now)).toBe('2025年12月22日(月)から');
  });
  it('最後の集計が去年の月なら「2025年12月」', () => {
    expect(totalPeriodNote('month', '2025-12', jst(2025, 11, 20), jst(2025, 12, 25, 21), now)).toBe('2025年12月');
  });
  it('年をまたぐ週(12/28 月曜から)を年明けに見たら年を付ける', () => {
    expect(totalPeriodNote('week', '2026-12-28', jst(2026, 11, 20), jst(2027, 1, 2, 21), jst(2027, 1, 2, 21, 30))).toBe('2026年12月28日(月)から');
  });
  it('今年の板は今までどおり(年を付けない)', () => {
    expect(totalPeriodNote('week', '2026-12-21', jst(2026, 11, 20), jst(2026, 12, 25, 21), now)).toBe('12月21日(月)から');
    expect(totalPeriodNote('month', '2026-12', jst(2026, 11, 20), jst(2026, 12, 25, 21), now)).toBe('12月');
    expect(totalPeriodNote('week', '2026-12-21', jst(2026, 11, 20))).toBe('12月21日(月)から');
    expect(totalPeriodNote('month', '2026-12', jst(2026, 11, 20))).toBe('12月');
  });
  it('年は日本時間で数える(見ている今が日本の元日0時台なら新しい年)', () => {
    expect(totalPeriodNote('month', '2026-12', jst(2026, 11, 20), jst(2026, 12, 31, 23, 55), jst(2027, 1, 1, 0, 5))).toBe('2026年12月');
    expect(totalPeriodNote('month', '2026-12', jst(2026, 11, 20), jst(2026, 12, 31, 23, 55), jst(2026, 12, 31, 23, 59))).toBe('12月');
  });
});
