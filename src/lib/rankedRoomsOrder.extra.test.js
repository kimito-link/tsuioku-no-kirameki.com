import { describe, it, expect } from 'vitest';
import { orderRankedRooms, RANK_ORDER_KEEP_MAX } from './rankedRoomsOrder.js';

describe('orderRankedRooms: basic ordering by count', () => {
  it('sorts by count descending', () => {
    const rooms = [
      { userKey: 'u2', count: 1 },
      { userKey: 'u1', count: 10 },
      { userKey: 'u3', count: 5 },
    ];
    const { ordered, keys } = orderRankedRooms(rooms, []);
    expect(ordered.map((r) => r.userKey)).toEqual(['u1', 'u3', 'u2']);
    expect(keys).toEqual(['u1', 'u3', 'u2']);
  });

  it('returns keys corresponding exactly to ordered (up to KEEP_MAX)', () => {
    const rooms = [
      { userKey: 'u3', count: 3 },
      { userKey: 'u1', count: 9 },
      { userKey: 'u2', count: 9 },
    ];
    const { ordered, keys } = orderRankedRooms(rooms, ['u2', 'u1', 'u3']);
    expect(keys).toEqual(ordered.map((r) => r.userKey));
    expect(keys).toEqual(['u2', 'u1', 'u3']);
  });

  it('preserves extra fields on room objects (same object references)', () => {
    const a = { userKey: 'u1', count: 2, label: 'dummy-a' };
    const b = { userKey: 'u2', count: 5, label: 'dummy-b' };
    const { ordered } = orderRankedRooms([a, b], []);
    expect(ordered[0]).toBe(b);
    expect(ordered[1]).toBe(a);
  });

  it('handles count 0 and negative counts in descending order', () => {
    const rooms = [
      { userKey: 'u1', count: -5 },
      { userKey: 'u2', count: 0 },
      { userKey: 'u3', count: -1 },
      { userKey: 'u4', count: 3 },
    ];
    const { keys } = orderRankedRooms(rooms, []);
    expect(keys).toEqual(['u4', 'u2', 'u3', 'u1']);
  });

  it('handles a single room', () => {
    const { ordered, keys } = orderRankedRooms([{ userKey: 'u1', count: 42 }], []);
    expect(ordered).toHaveLength(1);
    expect(keys).toEqual(['u1']);
  });
});

describe('orderRankedRooms: tie-breaking by prevKeys', () => {
  it('keeps previous order when counts are equal', () => {
    const rooms = [
      { userKey: 'u1', count: 5 },
      { userKey: 'u2', count: 5 },
      { userKey: 'u3', count: 5 },
    ];
    const { keys } = orderRankedRooms(rooms, ['u3', 'u1', 'u2']);
    expect(keys).toEqual(['u3', 'u1', 'u2']);
  });

  it('does not overtake on tie, overtakes only on strictly greater count', () => {
    const prev = ['u1', 'u2'];
    const tied = orderRankedRooms(
      [
        { userKey: 'u2', count: 7 },
        { userKey: 'u1', count: 7 },
      ],
      prev,
    );
    expect(tied.keys).toEqual(['u1', 'u2']);

    const overtaken = orderRankedRooms(
      [
        { userKey: 'u1', count: 7 },
        { userKey: 'u2', count: 8 },
      ],
      prev,
    );
    expect(overtaken.keys).toEqual(['u2', 'u1']);
  });

  it('prevKeys order applies only within the same count group', () => {
    const rooms = [
      { userKey: 'u1', count: 1 },
      { userKey: 'u2', count: 10 },
      { userKey: 'u3', count: 10 },
    ];
    // prev puts u1 first overall, but count dominates
    const { keys } = orderRankedRooms(rooms, ['u1', 'u3', 'u2']);
    expect(keys).toEqual(['u3', 'u2', 'u1']);
  });

  it('newcomers go after existing members with the same count, sorted by userKey ascending', () => {
    const rooms = [
      { userKey: 'u9', count: 5 },
      { userKey: 'u2', count: 5 },
      { userKey: 'u1', count: 5 },
      { userKey: 'u5', count: 5 },
    ];
    // u2 is the only previous member
    const { keys } = orderRankedRooms(rooms, ['u2']);
    expect(keys).toEqual(['u2', 'u1', 'u5', 'u9']);
  });

  it('newcomers among themselves are sorted by userKey ascending regardless of input order', () => {
    const rooms = [
      { userKey: 'u30', count: 4 },
      { userKey: 'u10', count: 4 },
      { userKey: 'u20', count: 4 },
    ];
    expect(orderRankedRooms(rooms, []).keys).toEqual(['u10', 'u20', 'u30']);
    expect(orderRankedRooms([...rooms].reverse(), []).keys).toEqual(['u10', 'u20', 'u30']);
  });

  it('userKey ordering for ties is lexicographic, not numeric', () => {
    const rooms = [
      { userKey: 'u2', count: 1 },
      { userKey: 'u10', count: 1 },
      { userKey: 'u1', count: 1 },
    ];
    // 'u1' < 'u10' < 'u2' by string comparison
    expect(orderRankedRooms(rooms, []).keys).toEqual(['u1', 'u10', 'u2']);
  });

  it('ignores prevKeys entries that are not in rooms', () => {
    const rooms = [
      { userKey: 'u2', count: 5 },
      { userKey: 'u1', count: 5 },
    ];
    const { keys } = orderRankedRooms(rooms, ['u999', 'u2', 'u1', 'u888']);
    expect(keys).toEqual(['u2', 'u1']);
  });

  it('uses the first position when prevKeys contains duplicates', () => {
    const rooms = [
      { userKey: 'u1', count: 5 },
      { userKey: 'u2', count: 5 },
      { userKey: 'u3', count: 5 },
    ];
    // u2 first occurs at index 0, u1 first at index 1 (its later duplicate is ignored)
    const { keys } = orderRankedRooms(rooms, ['u2', 'u1', 'u2', 'u3', 'u1']);
    expect(keys).toEqual(['u2', 'u1', 'u3']);
  });

  it('duplicate prevKeys: first position wins even when duplicate would reverse order', () => {
    const rooms = [
      { userKey: 'u1', count: 3 },
      { userKey: 'u2', count: 3 },
    ];
    // If last position were used, u1 (last idx 2) would be after u2 (idx 1)
    const { keys } = orderRankedRooms(rooms, ['u1', 'u2', 'u1']);
    expect(keys).toEqual(['u1', 'u2']);
  });
});

describe('orderRankedRooms: null / undefined / non-array inputs', () => {
  it('returns empty result for rooms = null', () => {
    expect(orderRankedRooms(null, [])).toEqual({ ordered: [], keys: [] });
  });

  it('returns empty result for rooms = undefined', () => {
    expect(orderRankedRooms(undefined, [])).toEqual({ ordered: [], keys: [] });
  });

  it('returns empty result for rooms omitted', () => {
    expect(orderRankedRooms()).toEqual({ ordered: [], keys: [] });
  });

  it.each([0, 1, '', 'u1', true, false, {}, { userKey: 'u1', count: 1 }, NaN])(
    'returns empty result for non-array rooms = %s',
    (bad) => {
      expect(orderRankedRooms(bad, [])).toEqual({ ordered: [], keys: [] });
    },
  );

  it('treats prevKeys = null as empty (ties fall back to userKey ascending)', () => {
    const rooms = [
      { userKey: 'u2', count: 5 },
      { userKey: 'u1', count: 5 },
    ];
    expect(orderRankedRooms(rooms, null).keys).toEqual(['u1', 'u2']);
  });

  it('treats prevKeys = undefined as empty', () => {
    const rooms = [
      { userKey: 'u2', count: 5 },
      { userKey: 'u1', count: 5 },
    ];
    expect(orderRankedRooms(rooms, undefined).keys).toEqual(['u1', 'u2']);
  });

  it.each([0, '', 'u1', true, {}, NaN])(
    'treats non-array prevKeys = %s as empty',
    (bad) => {
      const rooms = [
        { userKey: 'u2', count: 5 },
        { userKey: 'u1', count: 5 },
      ];
      expect(orderRankedRooms(rooms, bad).keys).toEqual(['u1', 'u2']);
    },
  );

  it('handles both arguments null / undefined', () => {
    expect(orderRankedRooms(null, null)).toEqual({ ordered: [], keys: [] });
    expect(orderRankedRooms(undefined, undefined)).toEqual({ ordered: [], keys: [] });
    expect(orderRankedRooms(null, undefined)).toEqual({ ordered: [], keys: [] });
  });

  it('handles empty arrays', () => {
    expect(orderRankedRooms([], [])).toEqual({ ordered: [], keys: [] });
    expect(orderRankedRooms([], ['u1', 'u2'])).toEqual({ ordered: [], keys: [] });
  });
});

describe('orderRankedRooms: does not mutate inputs', () => {
  it('does not mutate the rooms array order or prevKeys array', () => {
    const rooms = [
      { userKey: 'u2', count: 1 },
      { userKey: 'u1', count: 10 },
      { userKey: 'u3', count: 5 },
    ];
    const prevKeys = ['u2', 'u3', 'u1'];
    const roomsSnapshot = [...rooms];
    const prevSnapshot = [...prevKeys];
    const { ordered } = orderRankedRooms(rooms, prevKeys);
    expect(rooms).toEqual(roomsSnapshot);
    expect(rooms.map((r) => r.userKey)).toEqual(['u2', 'u1', 'u3']);
    expect(prevKeys).toEqual(prevSnapshot);
    expect(ordered).not.toBe(rooms);
  });

  it('does not mutate a frozen input array', () => {
    const rooms = Object.freeze([
      { userKey: 'u2', count: 1 },
      { userKey: 'u1', count: 2 },
    ]);
    const prevKeys = Object.freeze(['u2', 'u1']);
    expect(() => orderRankedRooms(rooms, prevKeys)).not.toThrow();
    expect(orderRankedRooms(rooms, prevKeys).keys).toEqual(['u1', 'u2']);
  });
});

describe('orderRankedRooms: RANK_ORDER_KEEP_MAX truncation of keys', () => {
  it('exports RANK_ORDER_KEEP_MAX as 300', () => {
    expect(RANK_ORDER_KEEP_MAX).toBe(300);
  });

  it('keys is not truncated at exactly 300 rooms, ordered keeps all', () => {
    const rooms = Array.from({ length: 300 }, (_, i) => ({
      userKey: `u${String(i).padStart(4, '0')}`,
      count: 300 - i,
    }));
    const { ordered, keys } = orderRankedRooms(rooms, []);
    expect(ordered).toHaveLength(300);
    expect(keys).toHaveLength(300);
    expect(keys[0]).toBe('u0000');
    expect(keys[299]).toBe('u0299');
  });

  it('keys is truncated to 300 at 301 rooms while ordered keeps all 301', () => {
    const rooms = Array.from({ length: 301 }, (_, i) => ({
      userKey: `u${String(i).padStart(4, '0')}`,
      count: 10000 - i,
    }));
    const { ordered, keys } = orderRankedRooms(rooms, []);
    expect(ordered).toHaveLength(301);
    expect(keys).toHaveLength(RANK_ORDER_KEEP_MAX);
    expect(keys).toEqual(ordered.slice(0, 300).map((r) => r.userKey));
    expect(keys[299]).toBe('u0299');
    expect(keys).not.toContain('u0300');
    expect(ordered[300].userKey).toBe('u0300');
  });

  it('keys is truncated to 300 for a large input (1000 rooms)', () => {
    const rooms = Array.from({ length: 1000 }, (_, i) => ({
      userKey: `u${String(i).padStart(4, '0')}`,
      count: i,
    }));
    const { ordered, keys } = orderRankedRooms(rooms, []);
    expect(ordered).toHaveLength(1000);
    expect(ordered[0].userKey).toBe('u0999');
    expect(keys).toHaveLength(300);
    expect(keys[0]).toBe('u0999');
    expect(keys).toEqual(ordered.slice(0, 300).map((r) => r.userKey));
  });
});

describe('orderRankedRooms: determinism', () => {
  it('gives the same result regardless of input order when there are no prevKeys', () => {
    const base = [
      { userKey: 'u1', count: 5 },
      { userKey: 'u2', count: 5 },
      { userKey: 'u3', count: 9 },
      { userKey: 'u4', count: 1 },
      { userKey: 'u5', count: 5 },
    ];
    const expected = orderRankedRooms(base, []).keys;
    expect(expected).toEqual(['u3', 'u1', 'u2', 'u5', 'u4']);
    expect(orderRankedRooms([...base].reverse(), []).keys).toEqual(expected);
    expect(
      orderRankedRooms([base[2], base[4], base[0], base[3], base[1]], []).keys,
    ).toEqual(expected);
  });

  it('gives the same result regardless of input order when prevKeys exist', () => {
    const prev = ['u5', 'u2', 'u1'];
    const base = [
      { userKey: 'u1', count: 5 },
      { userKey: 'u2', count: 5 },
      { userKey: 'u3', count: 5 },
      { userKey: 'u5', count: 5 },
    ];
    const expected = orderRankedRooms(base, prev).keys;
    // prev members first in prev order, then newcomer u3
    expect(expected).toEqual(['u5', 'u2', 'u1', 'u3']);
    expect(orderRankedRooms([...base].reverse(), prev).keys).toEqual(expected);
    expect(
      orderRankedRooms([base[3], base[1], base[2], base[0]], prev).keys,
    ).toEqual(expected);
  });

  it('repeated calls with the same inputs give identical results', () => {
    const rooms = [
      { userKey: 'u2', count: 2 },
      { userKey: 'u1', count: 2 },
    ];
    const first = orderRankedRooms(rooms, ['u2']);
    const second = orderRankedRooms(rooms, ['u2']);
    expect(second).toEqual(first);
    expect(second.ordered).not.toBe(first.ordered);
  });
});

describe('orderRankedRooms: unusual userKey strings', () => {
  it('empty-string userKey sorts before others on tie and can be in prevKeys', () => {
    const rooms = [
      { userKey: 'u1', count: 5 },
      { userKey: '', count: 5 },
    ];
    expect(orderRankedRooms(rooms, []).keys).toEqual(['', 'u1']);
    // '' as a previous member still wins by prev order over a newcomer check:
    const rooms2 = [
      { userKey: '', count: 5 },
      { userKey: 'u1', count: 5 },
    ];
    expect(orderRankedRooms(rooms2, ['u1', '']).keys).toEqual(['u1', '']);
  });

  it('empty-string userKey with a larger count comes first by count', () => {
    const rooms = [
      { userKey: 'u1', count: 1 },
      { userKey: '', count: 100 },
    ];
    expect(orderRankedRooms(rooms, []).keys).toEqual(['', 'u1']);
  });

  it('full-width characters are compared as strings (after ASCII on tie)', () => {
    const rooms = [
      { userKey: 'ｕ１', count: 5 },
      { userKey: 'u1', count: 5 },
      { userKey: 'あ', count: 5 },
    ];
    // Code units: 'u' (0x75) < 'あ' (0x3042) < 'ｕ' (0xFF55)
    expect(orderRankedRooms(rooms, []).keys).toEqual(['u1', 'あ', 'ｕ１']);
  });

  it('full-width digits do not equal ASCII digits', () => {
    const rooms = [
      { userKey: 'u１', count: 5 },
      { userKey: 'u1', count: 5 },
    ];
    // '1' (0x31) < '１' (0xFF11)
    expect(orderRankedRooms(rooms, []).keys).toEqual(['u1', 'u１']);
  });

  it('emoji userKeys are compared by UTF-16 code units on tie', () => {
    const rooms = [
      { userKey: '😁', count: 5 },
      { userKey: 'u1', count: 5 },
      { userKey: '😀', count: 5 },
    ];
    // 'u' (0x75) < surrogate lead 0xD83D; '😀' (…DE00) < '😁' (…DE01)
    expect(orderRankedRooms(rooms, []).keys).toEqual(['u1', '😀', '😁']);
  });

  it('emoji userKey in prevKeys is honoured on tie', () => {
    const rooms = [
      { userKey: '😀', count: 5 },
      { userKey: 'u1', count: 5 },
    ];
    expect(orderRankedRooms(rooms, ['😀', 'u1']).keys).toEqual(['😀', 'u1']);
  });

  it('whitespace-only and space-containing keys are distinct literal keys', () => {
    const rooms = [
      { userKey: 'u 1', count: 5 },
      { userKey: ' ', count: 5 },
      { userKey: 'u1', count: 5 },
    ];
    // ' ' (0x20) < 'u 1' vs 'u1': second char ' ' (0x20) < '1' (0x31)
    expect(orderRankedRooms(rooms, []).keys).toEqual([' ', 'u 1', 'u1']);
  });

  it('very long userKey is handled and compared literally', () => {
    const longA = `u${'a'.repeat(10000)}`;
    const longB = `u${'a'.repeat(9999)}b`;
    const rooms = [
      { userKey: longB, count: 1 },
      { userKey: longA, count: 1 },
    ];
    // longA and longB share prefix of 10000 chars? longA[10000]='a', longB[10000]='b' in effect via length diff:
    // longA = 'u' + 10000*'a', longB = 'u' + 9999*'a' + 'b' -> at index 10000, 'a' < 'b'
    expect(orderRankedRooms(rooms, []).keys).toEqual([longA, longB]);
  });
});

describe('orderRankedRooms: unusual counts', () => {
  it('handles very large counts', () => {
    const rooms = [
      { userKey: 'u1', count: Number.MAX_SAFE_INTEGER - 1 },
      { userKey: 'u2', count: Number.MAX_SAFE_INTEGER },
      { userKey: 'u3', count: 1e15 },
    ];
    expect(orderRankedRooms(rooms, []).keys).toEqual(['u2', 'u1', 'u3']);
  });

  it('handles fractional counts', () => {
    const rooms = [
      { userKey: 'u1', count: 1.5 },
      { userKey: 'u2', count: 1.25 },
      { userKey: 'u3', count: 2.75 },
    ];
    expect(orderRankedRooms(rooms, []).keys).toEqual(['u3', 'u1', 'u2']);
  });

  it('handles duplicate rooms with the same userKey and count deterministically by count/prev only', () => {
    const a = { userKey: 'u1', count: 5, label: 'dummy-first' };
    const b = { userKey: 'u1', count: 5, label: 'dummy-second' };
    const { ordered, keys } = orderRankedRooms([a, b], []);
    expect(keys).toEqual(['u1', 'u1']);
    expect(ordered).toHaveLength(2);
    // Comparator returns 0 for identical userKey+count; V8 sort is stable, input order is kept
    expect(ordered[0]).toBe(a);
    expect(ordered[1]).toBe(b);
    expect(orderRankedRooms([b, a], []).ordered[0]).toBe(b);
  });

  it('same userKey with different counts is ordered by count', () => {
    const rooms = [
      { userKey: 'u1', count: 1 },
      { userKey: 'u1', count: 9 },
    ];
    const { ordered } = orderRankedRooms(rooms, []);
    expect(ordered.map((r) => r.count)).toEqual([9, 1]);
  });
});