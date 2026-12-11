import { describe, it, expect } from 'vitest';
import { applyTotals, pickTotalsInput } from './supporterTotals.js';
import {
  mergeLvMap, streamerMetaFromLives, deltasByStreamer, applyStreamerRecord, nextStreamerIndex,
  publicStreamerBoards, publicStreamerList, STREAMER_ROW_CAP, STREAMER_KEEP
} from './streamerTotals.js';

// 2026-12-10(水) 12:00 JST
const NOW = Date.UTC(2026, 11, 10, 3, 0, 0);
const DAY = 24 * 60 * 60 * 1000;

function live(lv, sid, gift = [], name = '配信者') {
  return {
    liveId: lv,
    streamer: { id: sid, name, icon150: 'https://example.test/i.jpg' },
    gift: { rankers: gift.map(([id, nm, pt], i) => ({ rank: i + 1, supporterId: id, supporterName: nm, contribution: pt })) },
    ad: { ranking: [] }
  };
}

/** 総合と同じ増分を作り、配信者ごとに足すまでを1回ぶん流す。 */
function run(state, lives, nowMs) {
  const next = applyTotals({ seen: state.seen, boards: state.boards }, pickTotalsInput(lives, null, null), nowMs);
  const lvMap = mergeLvMap(state.lvMap, lives, nowMs);
  const meta = streamerMetaFromLives(lives);
  const bySid = deltasByStreamer(next.deltas, lvMap);
  const records = { ...state.records };
  for (const [id, add] of Object.entries(bySid)) records[id] = applyStreamerRecord(records[id], add, meta[id], nowMs);
  return { seen: next.seen, boards: next.boards, lvMap, records };
}

describe('配信者ごとの表', () => {
  it('同じ配信を何度見ても増えた分だけ、その配信者の表に足す', () => {
    let st = { records: {} };
    st = run(st, [live('lv1000001', '500', [['11', 'A', 100]])], NOW);
    st = run(st, [live('lv1000001', '500', [['11', 'A', 150]])], NOW + 300000);
    st = run(st, [live('lv1000001', '500', [['11', 'A', 150]])], NOW + 600000);
    const b = publicStreamerBoards(st.records['500'], NOW + 600000);
    expect(b.gift.week.rows).toEqual([{ rank: 1, uid: '11', name: 'A', value: 150 }]);
    expect(b.gift.all.people).toBe(1);
  });

  it('同じ人でも配信者が違えば別の表に入る(総合は合わさる)', () => {
    let st = { records: {} };
    st = run(st, [live('lv1000001', '500', [['11', 'A', 100]]), live('lv1000002', '600', [['11', 'A', 30]])], NOW);
    expect(publicStreamerBoards(st.records['500'], NOW).gift.all.rows[0].value).toBe(100);
    expect(publicStreamerBoards(st.records['600'], NOW).gift.all.rows[0].value).toBe(30);
    expect(st.boards.gift.all.rows['11'][0]).toBe(130);
  });

  it('同じ配信者の別の配信は足される', () => {
    let st = { records: {} };
    st = run(st, [live('lv1000001', '500', [['11', 'A', 100]])], NOW);
    st = run(st, [live('lv1000002', '500', [['11', 'A', 40], ['12', 'B', 90]])], NOW + DAY);
    const rows = publicStreamerBoards(st.records['500'], NOW + DAY).gift.all.rows;
    expect(rows.map((r) => [r.uid, r.value])).toEqual([['11', 140], ['12', 90]]);
  });

  it('配信者本人は自分の応援者に入れない', () => {
    let st = { records: {} };
    st = run(st, [live('lv1000001', '500', [['500', '本人', 100], ['11', 'A', 10]])], NOW);
    expect(publicStreamerBoards(st.records['500'], NOW).gift.all.rows.map((r) => r.uid)).toEqual(['11']);
  });

  it('一覧から外れた配信でも、控えがあればコメントの増分はその配信者へ', () => {
    const lvMap = mergeLvMap(null, [live('lv1000001', '500')], NOW);
    const deltas = { gift: {}, ad: {}, comment: { lv1000001: { 11: [5, 'A'] }, lv9999999: { 12: [3, 'B'] } } };
    const by = deltasByStreamer(deltas, mergeLvMap(lvMap, [], NOW + 600000));
    expect(by).toEqual({ 500: { comment: { 11: [5, 'A'] } } });
  });

  it('配信者IDが数字でない配信は控えない・古い控えは捨てる', () => {
    const m = mergeLvMap({ lv1000009: ['700', NOW - 4 * DAY] }, [live('lv1000001', 'co123'), live('lv1000002', '500')], NOW);
    expect(m).toEqual({ lv1000002: ['500', NOW] });
  });

  it('週が変わると今週だけ空から、今月と全期間は続く', () => {
    let st = { records: {} };
    st = run(st, [live('lv1000001', '500', [['11', 'A', 100]])], NOW);
    const later = NOW + 6 * DAY; // 翌週の火曜
    st = run(st, [live('lv1000002', '500', [['12', 'B', 20]])], later);
    const b = publicStreamerBoards(st.records['500'], later);
    expect(b.gift.week.rows.map((r) => r.uid)).toEqual(['12']);
    expect(b.gift.month.rows.map((r) => r.uid)).toEqual(['11', '12']);
    expect(b.gift.all.people).toBe(2);
  });

  it('1つの表の人数が上限を超えたら少ない人から落とし、使わない名前も捨てる', () => {
    const add = { gift: {} };
    for (let i = 1; i <= STREAMER_ROW_CAP + 5; i++) add.gift[String(1000 + i)] = [i, `N${i}`];
    const rec = applyStreamerRecord(null, add, { name: 'S', icon: '' }, NOW);
    expect(Object.keys(rec.b.gift.all.r)).toHaveLength(STREAMER_ROW_CAP);
    expect(rec.b.gift.all.r['1001']).toBeUndefined();
    expect(rec.names['1001']).toBeUndefined();
    expect(rec.names[String(1000 + STREAMER_ROW_CAP + 5)]).toBe(`N${STREAMER_ROW_CAP + 5}`);
  });

  it('期間が変わった表は空で返す', () => {
    const rec = applyStreamerRecord(null, { gift: { 11: [100, 'A'] } }, undefined, NOW);
    const b = publicStreamerBoards(rec, NOW + 40 * DAY);
    expect(b.gift.week.rows).toEqual([]);
    expect(b.gift.month.rows).toEqual([]);
    expect(b.gift.all.rows).toHaveLength(1);
  });

  it('http のアイコンや変な値は持たない', () => {
    const rec = applyStreamerRecord(null, {}, { name: '  S  ', icon: 'http://x.test/a.jpg' }, NOW);
    expect(rec.icon).toBe('');
    expect(rec.name).toBe('S');
  });
});

describe('配信者の一覧', () => {
  it('最近見た順・上限を超えたら古い人から落とす', () => {
    const prev = {};
    for (let i = 0; i < STREAMER_KEEP; i++) prev[String(1000 + i)] = [`S${i}`, NOW - DAY + i, ''];
    const { index, evicted } = nextStreamerIndex(prev, { 9999: { name: '新人', icon: '' } }, NOW);
    expect(Object.keys(index)).toHaveLength(STREAMER_KEEP);
    expect(evicted).toEqual(['1000']);
    const list = publicStreamerList(index, 2);
    expect(list.map((s) => s.id)).toEqual(['9999', String(1000 + STREAMER_KEEP - 1)]);
  });

  it('名前が取れなかった回は前の名前を残す', () => {
    const { index } = nextStreamerIndex({ 500: ['前の名前', NOW - DAY, ''] }, { 500: { name: '', icon: '' } }, NOW);
    expect(index['500']).toEqual(['前の名前', NOW, '']);
  });
});
