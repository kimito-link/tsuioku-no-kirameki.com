import { describe, it, expect } from 'vitest';
import {
  pickTotalsInput, applyTotals, publicBoards, jstWeekKey, jstMonthKey, BOARD_CAP
} from './supporterTotals.js';

// 2026-12-10(水) 12:00 JST
const NOW = Date.UTC(2026, 11, 10, 3, 0, 0);

function live(lv, gift = [], ad = []) {
  return {
    liveId: lv,
    gift: { rankers: gift.map(([id, name, pt], i) => ({ rank: i + 1, supporterId: id, supporterName: name, contribution: pt })) },
    ad: { ranking: ad.map(([id, name, pt], i) => ({ rank: i + 1, userId: id, advertiserName: name, totalContribution: pt })) }
  };
}

describe('期間のキー(日本時間)', () => {
  it('週は月曜はじまり・月は YYYY-MM', () => {
    expect(jstWeekKey(NOW)).toBe('2026-12-07');
    expect(jstMonthKey(NOW)).toBe('2026-12');
    // 日曜 23:59 JST はまだ前の週、月曜 0:00 JST から次の週
    expect(jstWeekKey(Date.UTC(2026, 11, 13, 14, 59))).toBe('2026-12-07');
    expect(jstWeekKey(Date.UTC(2026, 11, 13, 15, 0))).toBe('2026-12-14');
    // UTC では 11/30 でも JST では 12/1
    expect(jstMonthKey(Date.UTC(2026, 10, 30, 15, 0))).toBe('2026-12');
  });
});

describe('pickTotalsInput', () => {
  it('数値 ID の人だけ拾い、匿名・名無しは入れない', () => {
    const input = pickTotalsInput([
      live('lv100000001', [['111', 'あお', 500], ['', '名無し', 900]], [['222', 'みどり', 300], [0, '名無し', 50]])
    ], null, null);
    expect(input.gift).toEqual({ lv100000001: { 111: { v: 500, name: 'あお' } } });
    expect(input.ad).toEqual({ lv100000001: { 222: { v: 300, name: 'みどり' } } });
  });

  it('コメントは全員の名簿を使い、匿名(a:)は除く。名簿の無い配信は上位10人で補う', () => {
    const state = { byLive: { lv100000001: { uids: { 111: { name: 'あお', count: 7, anon: false }, 'a:xyz': { name: '', count: 30, anon: true } } } } };
    const shown = { byLive: { lv100000002: { rankers: [{ rank: 1, uid: '333', name: 'しろ', count: 4, anon: false }] } } };
    const input = pickTotalsInput([], shown, state);
    expect(input.comment).toEqual({
      lv100000001: { 111: { v: 7, name: 'あお' } },
      lv100000002: { 333: { v: 4, name: 'しろ' } }
    });
  });
});

describe('applyTotals', () => {
  it('同じ配信を何度見ても増えた分だけ足す(2回数えない)', () => {
    let st = applyTotals({}, pickTotalsInput([live('lv100000001', [['111', 'あお', 500]])], null, null), NOW);
    expect(st.added.gift).toBe(500);
    st = applyTotals(st, pickTotalsInput([live('lv100000001', [['111', 'あお', 500]])], null, null), NOW + 300000);
    expect(st.added.gift).toBe(0);
    st = applyTotals(st, pickTotalsInput([live('lv100000001', [['111', 'あお', 800]])], null, null), NOW + 600000);
    expect(st.added.gift).toBe(300);
    expect(st.boards.gift.all.rows['111']).toEqual([800, 'あお']);
  });

  it('別の配信の分は同じ人に足される', () => {
    let st = applyTotals({}, pickTotalsInput([live('lv100000001', [['111', 'あお', 500]])], null, null), NOW);
    st = applyTotals(st, pickTotalsInput([live('lv100000002', [['111', 'あお', 200]])], null, null), NOW + 300000);
    expect(st.boards.gift.week.rows['111'][0]).toBe(700);
    expect(st.boards.gift.month.rows['111'][0]).toBe(700);
  });

  it('値が減って見えても引かない', () => {
    let st = applyTotals({}, pickTotalsInput([live('lv100000001', [], [['222', 'みどり', 300]])], null, null), NOW);
    st = applyTotals(st, pickTotalsInput([live('lv100000001', [], [['222', 'みどり', 100]])], null, null), NOW + 300000);
    expect(st.boards.ad.all.rows['222'][0]).toBe(300);
  });

  it('週が変わると今週だけ空から、今月と全期間は続く', () => {
    let st = applyTotals({}, pickTotalsInput([live('lv100000001', [['111', 'あお', 500]])], null, null), NOW);
    const nextWeek = Date.UTC(2026, 11, 14, 3, 0);
    st = applyTotals(st, pickTotalsInput([live('lv100000009', [['111', 'あお', 100]])], null, null), nextWeek);
    expect(st.boards.gift.week).toEqual({ key: '2026-12-14', rows: { 111: [100, 'あお'] } });
    expect(st.boards.gift.month.rows['111'][0]).toBe(600);
    expect(st.boards.gift.all.rows['111'][0]).toBe(600);
  });

  it('長く見ていない配信の控えは捨てる', () => {
    let st = applyTotals({}, pickTotalsInput([live('lv100000001', [['111', 'あお', 500]])], null, null), NOW);
    st = applyTotals(st, pickTotalsInput([], null, null), NOW + 4 * 86400000);
    expect(st.seen.gift).toEqual({});
  });

  it('人数が上限を超えたら少ない人から落とす', () => {
    const uids = {};
    for (let i = 1; i <= BOARD_CAP + 5; i += 1) uids[String(1000 + i)] = { name: '', count: i, anon: false };
    const st = applyTotals({}, pickTotalsInput([], null, { byLive: { lv100000001: { uids } } }), NOW);
    const rows = st.boards.comment.all.rows;
    expect(Object.keys(rows)).toHaveLength(BOARD_CAP);
    expect(rows['1001']).toBeUndefined();
    expect(rows[String(1000 + BOARD_CAP + 5)][0]).toBe(BOARD_CAP + 5);
  });
});

describe('publicBoards', () => {
  it('多い順・同じ値は同じ順位・上位 N 人', () => {
    const board = { week: { key: '2026-12-07', rows: { 1: [10, 'a'], 2: [30, 'b'], 3: [30, 'c'], 4: [5, 'd'] } } };
    const out = publicBoards(board, NOW, 3);
    expect(out.week.people).toBe(4);
    expect(out.week.rows.map((r) => [r.rank, r.uid, r.value])).toEqual([[1, '2', 30], [1, '3', 30], [3, '1', 10]]);
  });

  it('期間が変わった表は空で返す(先週の数字を今週として出さない)', () => {
    const board = { week: { key: '2026-11-30', rows: { 1: [10, 'a'] } } };
    expect(publicBoards(board, NOW).week).toEqual({ key: '2026-12-07', people: 0, rows: [] });
  });
});
