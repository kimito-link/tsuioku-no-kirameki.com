import { describe, it, expect } from 'vitest';
import { buildVenueEventBoardView, eventBoardsFromNicoStore, eventBoardsFromStandings } from './venueEventBoardView.js';
import { parseMxEventRanking, parseSrEventRankingPage, parseSrStanding, parseWwRanking } from './platform/eventStandingParsers.js';

const AT = Date.UTC(2026, 11, 27, 9, 0); // JST 18:00
const face = (/** @type {number} */ n) => `https://example.com/${n}.jpg`;

describe('会場のイベント順位の材料', () => {
  it('ふわっち: 部門の上位3人と、次の順位まで', () => {
    const r = parseWwRanking([{
      title: 'リアルタイム更新中',
      publisher_ranking: { rank: 12, point: 22940, next_rank: 11, ranking_up_point: 11 },
      rankings: [1, 2, 3, 4].map((n) => ({ rank: n, point: 90000 - n, user: { id: n, name: `配信者${n}`, icon_url: face(n) } })),
    }], { eventName: 'テスト', group: '新人部門' });
    const [b] = eventBoardsFromStandings([{ ...r, fetchedAt: AT }], '77');
    const v = buildVenueEventBoardView(b, AT);
    expect(v?.heading).toBe('イベント順位・新人部門・テスト');
    expect(v?.self).toEqual({ rank: '12位', point: '22,940pt', next: '次まであと 11pt' });
    expect(v?.rows.map((x) => [x.rank, x.name, x.value, x.thumbnailUrl])).toEqual([1, 2, 3].map((n) => [n, `配信者${n}`, `${(90000 - n).toLocaleString('ja-JP')}pt`, face(n)]));
    expect(v?.title).toContain('ふわっち公式の値');
  });

  it('SHOWROOM: 公式が隠している一覧の pt は出さない', () => {
    const s = parseSrStanding({ event: { event_id: 5, event_name: 'テスト Aブロック', event_url: 'https://www.showroom-live.com/event/test?block_id=9', ranking: { rank: 2, point: 100, gap: 30, next_rank: 1 } } });
    const page = parseSrEventRankingPage({ is_point_visible_period: false, ranking: [{ rank: 1, room_id: 1, room_name: '部屋1', point: 0, room_image: face(1) }, { rank: 2, room_id: 2, room_name: '部屋2', point: 0 }] });
    const v = buildVenueEventBoardView(eventBoardsFromStandings([{ ...s, rows: page?.rows, fetchedAt: AT }], '2')[0], AT);
    expect(v?.heading).toBe('イベント順位・Aブロック・テスト');
    expect(v?.self?.next).toBe('1つ上と差 30pt');
    expect(v?.rows.map((x) => [x.value, x.isSelf])).toEqual([['', false], ['', true]]);
    expect(v?.rows[1].thumbnailUrl).toMatch(/^data:image/); // 顔が無い人も空白にしない
  });

  it('ミクチャ: 1位なら次の順位は出さない・古い値には時刻が付く', () => {
    const r = parseMxEventRanking({ ranking: [{ id: 1, name: 'A', score: 500, profile_image_url: face(1) }, { id: 2, name: 'B', score: 300 }] }, '1', { eventName: 'テスト' });
    const [b] = eventBoardsFromStandings([{ ...r, fetchedAt: AT }], '1');
    expect(buildVenueEventBoardView(b, AT)?.self).toEqual({ rank: '1位', point: '500pt', next: '' });
    expect(buildVenueEventBoardView(b, AT + 11 * 60_000)?.heading).toBe('イベント順位（18:00 の値）・テスト');
  });

  it('ニコ生: 参加している全イベント。年間の合計で並んだ表は「年間」と書く', () => {
    const lv = 'lv123';
    const data = {
      liveId: lv,
      capturedAt: AT,
      events: ['a', 'b'].map((key) => ({ key, title: `イベント${key}`, gotAt: AT, self: { id: '20', name: 'x', rank: 2, score: 900 }, rows: [{ id: '10', name: '上', rank: 1, score: 1000 }, { id: '20', name: 'x', rank: 2, score: 900 }] })),
    };
    const boards = eventBoardsFromNicoStore(data, lv, (k) => (k === 'b' ? /** @type {any} */ ({ ok: true, separateEventRanking: true }) : null));
    expect(boards.map((b) => buildVenueEventBoardView(b, AT)?.heading)).toEqual(['イベント順位・イベントa', 'イベント順位・年間・イベントb']);
    expect(buildVenueEventBoardView(boards[0], AT)?.self).toEqual({ rank: '2位', point: '💎900', next: '1つ上と差 💎100' });
    expect(eventBoardsFromNicoStore(data, 'lv999')).toEqual([]);
  });

  it('順位が1つも無ければ出さない(数を作らない)', () => {
    expect(buildVenueEventBoardView(null, AT)).toBeNull();
    for (const bad of [null, {}, { events: [null] }, { rows: [] }]) {
      expect(eventBoardsFromNicoStore(bad, 'lv1').map((b) => buildVenueEventBoardView(b, AT)).filter(Boolean)).toEqual([]);
    }
  });
});
