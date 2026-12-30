import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createVenueSpokenHold, VENUE_SPOKEN_HOLD_MS } from './venueSpokenHold.js';
import { buildVenueSeating } from './venueSeats.js';

const none = () => false;
const ids = (rows) => rows.map((r) => r.userId);

describe('話したばかりの人の席', () => {
  it('集計にまだ居ない人は、作り直した行の後ろに残る', () => {
    const hold = createVenueSpokenHold();
    hold.note([{ userId: 'b', name: 'B' }, { userId: '', name: '名無し' }], 1000);
    expect(ids(hold.appendTo([{ userId: 'a' }], new Set(['a']), 1300, none))).toEqual(['a', 'b']);
  });

  it('鏡に居る人は二重に足さず、鏡から外れても集計に入るまでは残る', () => {
    const hold = createVenueSpokenHold();
    hold.note([{ userId: 'b', name: 'B' }], 1000);
    expect(ids(hold.appendTo([{ userId: 'b' }], new Set(), 1300, none))).toEqual(['b']);
    expect(ids(hold.appendTo([], new Set(), 1600, none))).toEqual(['b']);
  });

  it('集計に入った人・配信者・消された人・話してから長い人は手放す', () => {
    const hold = createVenueSpokenHold();
    hold.note([{ userId: 'in' }, { userId: 'caster' }, { userId: 'x' }], 1);
    expect(ids(hold.appendTo([], new Set(['in']), 10, (id) => id === 'caster'))).toEqual(['x']);
    expect(hold.appendTo([], new Set(), VENUE_SPOKEN_HOLD_MS + 2, none)).toEqual([]);
  });

  it('集計が追いつくまで席の番号が変わらない', () => {
    const hold = createVenueSpokenHold();
    const row = (userId) => ({ userId, name: userId, avatar: '', text: '', capturedAt: 1, preCount: 1 });
    hold.note(['p1', 'p2', 'p3'].map((userId) => ({ userId, name: userId })), 1000);
    const first = buildVenueSeating(hold.appendTo([], new Set(), 1000, none), {});
    // 集計に p3 だけが先に入った
    const second = buildVenueSeating(hold.appendTo([row('p3')], new Set(['p3']), 1300, none), { prevSeatByKey: first.seatByKey });
    const third = buildVenueSeating(hold.appendTo(['p3', 'p1', 'p2', 'p4'].map(row), new Set(['p1', 'p2', 'p3', 'p4']), 31000, none), { prevSeatByKey: second.seatByKey });
    const seatOf = (s, key) => s.seats.find((e) => e.participant.userId === key)?.seatIndex;
    for (const id of ['p1', 'p2', 'p3']) {
      expect(seatOf(first, id)).toBeTypeOf('number');
      expect(seatOf(second, id)).toBe(seatOf(first, id));
      expect(seatOf(third, id)).toBe(seatOf(first, id));
    }
  });

  it('会場は、話した人を控えに入れ、席の行を作り直すたびに控えを通す', () => {
    const bar = readFileSync(new URL('../extension/venueBar.js', import.meta.url), 'utf8');
    expect(bar).toMatch(/spokenHold\.note\(allSpeeches, nowMs\);\s+baseRows = mergeSpeakersIntoVenueRows\(/);
    expect(bar.match(/composeRecordedVenueRows\(/g), '控えを通さずに席の行を作らない').toHaveLength(1);
    expect(bar).toContain('spokenHold.appendTo(composeRecordedVenueRows(candidates, fallbackRows)');
  });
});
