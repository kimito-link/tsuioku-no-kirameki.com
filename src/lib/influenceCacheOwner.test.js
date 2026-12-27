import { describe, expect, it } from 'vitest';
import { INFLUENCE_CACHE_KEY, INFLUENCE_NEW_KEY, influenceMapAfterChanges, influenceMapFromBag, influenceReadDue, readInfluenceCount } from './influentialViewer.js';
import {
  INFLUENCE_NEW_MAX,
  INFLUENCE_NEW_MAX_MS,
  INFLUENCE_WRITE_FREE_PEOPLE,
  INFLUENCE_WRITE_GAP_MS,
  applyInfluencePairs,
  createInfluenceCacheOwner,
  planInfluenceWrite,
  sendInfluencePairs,
} from './influenceCacheOwner.js';
import { OWNER_TIMEOUT_MS } from './ownerMessage.js';

/** @param {Record<string, unknown>} data @param {string[]} keys */
const pick = (data, keys) => Object.fromEntries(keys.map((k) => [k, data[k]]));

describe('大きい控えは、足した人だけを小さい鍵へ書く', () => {
  const T0 = 1_000_000_000;
  const crowd = (/** @type {number} */ n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`tw:${i}`, { count: i, at: T0 }]));

  it('4000人の控えに1人ずつ足しても、書く量は控えの大きさに比例しない。読む側には全員が見える', async () => {
    const data = { [INFLUENCE_CACHE_KEY]: crowd(3900) };
    let clock = T0;
    let seen = influenceMapFromBag(data);
    let chars = 0;
    const owner = createInfluenceCacheOwner({
      get: async (k) => pick(data, k),
      set: async (o) => {
        const changes = Object.fromEntries(Object.entries(o).map(([k, v]) => [k, { oldValue: data[k], newValue: v }]));
        chars += JSON.stringify(changes).length;
        Object.assign(data, JSON.parse(JSON.stringify(o)));
        seen = influenceMapAfterChanges(seen, changes) || seen;
      },
      now: () => clock,
      wait: async (ms) => { clock += ms; },
    });
    for (let n = 0; n < 60; n += 1) {
      await owner.apply([{ key: `kk:${n}`, count: n }]);
      clock += 500;
    }
    const map = influenceMapFromBag(data);
    for (let n = 0; n < 60; n += 1) expect(map[`kk:${n}`].count).toBe(n);
    expect(map['tw:0'].count).toBe(0);
    expect(seen).toEqual(map);
    // 全員ぶんを毎回書くと 60回 × 新旧2つ。その1割より少ない
    expect(chars).toBeLessThan(JSON.stringify(crowd(3900)).length * 2 * 60 * 0.1);
  });

  it('人数か時間を超えたら大きい控えへ移し、小さい鍵を空にする(1回の書き込みで)', () => {
    const before = crowd(1000);
    const after = { ...before, 'kk:1': { count: 5, at: T0 } };
    const old = { 'kk:0': { count: 1, at: T0 - INFLUENCE_NEW_MAX_MS - 1 } };
    expect(planInfluenceWrite(before, after, undefined, T0)).toEqual({ [INFLUENCE_NEW_KEY]: { 'kk:1': { count: 5, at: T0 } } });
    expect(planInfluenceWrite({ ...before, ...old }, { ...after, ...old }, old, T0)).toEqual({ [INFLUENCE_CACHE_KEY]: { ...after, ...old }, [INFLUENCE_NEW_KEY]: {} });
    const many = Object.fromEntries(Array.from({ length: INFLUENCE_NEW_MAX }, (_, i) => [`ww:${i}`, { count: 1, at: T0 }]));
    expect(Object.keys(planInfluenceWrite({ ...before, ...many }, { ...after, ...many }, many, T0))).toEqual([INFLUENCE_CACHE_KEY, INFLUENCE_NEW_KEY]);
  });

  it('大きい控えへ移した知らせを受けても、手元の人は減らない', () => {
    const map = { ...crowd(3), 'kk:1': { count: 5, at: T0 } };
    expect(influenceMapAfterChanges(map, { [INFLUENCE_CACHE_KEY]: { newValue: map }, [INFLUENCE_NEW_KEY]: { newValue: {} } })).toEqual(map);
    expect(influenceMapAfterChanges(map, { [INFLUENCE_NEW_KEY]: { newValue: { 'kk:2': { count: 6, at: T0 } } } })['kk:1'].count).toBe(5);
    expect(influenceMapAfterChanges(map, { other: { newValue: 1 } })).toBeNull();
  });
});

describe('影響力の控えの書き手(裏方1人)', () => {
  it('24時間以内の人数は「無い」で上書きしない', () => {
    const now = 1_000_000_000;
    const map = { 'tt:1': { count: 117, at: now - 60_000 } };
    expect(applyInfluencePairs(map, [{ key: 'tt:1', count: null }], now)).toBeNull();
    const next = applyInfluencePairs(map, [{ key: 'tt:1', count: 120 }, { key: 'tt:2', count: null }], now);
    expect(next['tt:1'].count).toBe(120);
    expect(next['tt:2'].count).toBeNull();
  });

  it('24時間たって読み直し、人数が取れなくても、前の人数を出し続ける。次に聞くのは24時間後', () => {
    const DAY = 24 * 60 * 60 * 1000;
    const now = 1_000_000_000_000;
    const at = now - DAY - 1;
    const tried = applyInfluencePairs({ 'tt:1': { count: 117, at } }, [{ key: 'tt:1', count: null }], now);
    expect(tried['tt:1']).toEqual({ count: 117, at, triedAt: now });
    expect(influenceReadDue(tried, 'tt:1', now + DAY - 1)).toBe(false);
    expect(influenceReadDue(tried, 'tt:1', now + DAY)).toBe(true);
    expect(applyInfluencePairs(tried, [{ key: 'tt:1', count: null }], now + 1000)).toBeNull();
    // 読めたら新しい人数に替わり、試した印は消える
    expect(applyInfluencePairs(tried, [{ key: 'tt:1', count: 130 }], now + 1000)['tt:1']).toEqual({ count: 130, at: now + 1000 });
  });

  it('30日より古い人数は「無い」に置き換わる(読めないまま、いつまでも出し続けない)', () => {
    const now = 1_000_000_000_000;
    const map = { 'tt:1': { count: 117, at: now - 31 * 24 * 60 * 60 * 1000, triedAt: now - 25 * 60 * 60 * 1000 } };
    expect(readInfluenceCount(map, 'tt:1', now)).toBeUndefined();
    expect(applyInfluencePairs(map, [{ key: 'tt:1', count: null }], now)['tt:1']).toEqual({ count: null, at: now });
  });

  it('大きい控えでも、試した時刻は小さい鍵へ書かれ、読み戻しても残る', () => {
    const now = 1_000_000_000_000;
    const before = { ...Object.fromEntries(Array.from({ length: INFLUENCE_WRITE_FREE_PEOPLE + 1 }, (_, i) => [`tw:${i}`, { count: i, at: now }])), 'kk:9': { count: 50, at: now - 2 * 24 * 60 * 60 * 1000 } };
    const after = applyInfluencePairs(before, [{ key: 'kk:9', count: null }], now);
    const wrote = planInfluenceWrite(before, after, {}, now);
    expect(Object.keys(wrote)).toEqual([INFLUENCE_NEW_KEY]);
    expect(influenceMapFromBag({ [INFLUENCE_CACHE_KEY]: before, ...wrote })['kk:9']).toEqual({ ...before['kk:9'], triedAt: now });
  });

  it('同時に来た書き込みは1本の列で全部残る', async () => {
    const data = {};
    const owner = createInfluenceCacheOwner({
      get: async (k) => { await new Promise((r) => setTimeout(r, 5)); return pick(data, k); },
      set: async (o) => { await new Promise((r) => setTimeout(r, 5)); Object.assign(data, JSON.parse(JSON.stringify(o))); },
    });
    await Promise.all([1, 2, 3, 4, 5].map((n) => owner.apply([{ key: `kk:${n}`, count: n * 10 }])));
    expect(Object.keys(data[INFLUENCE_CACHE_KEY]).sort()).toEqual(['kk:1', 'kk:2', 'kk:3', 'kk:4', 'kk:5']);
  });

  it('控えが大きいときは2秒に1回にまとめ、間に届いた人も全部残る。小さいうちは待たない', async () => {
    let clock = 1_000_000;
    const big = Object.fromEntries(Array.from({ length: INFLUENCE_WRITE_FREE_PEOPLE }, (_, i) => [`tw:${i}`, { count: i, at: clock }]));
    const data = { [INFLUENCE_CACHE_KEY]: big };
    let writes = 0;
    const waits = [];
    const owner = createInfluenceCacheOwner({
      get: async (k) => pick(data, k),
      set: async (o) => { writes += 1; Object.assign(data, o); },
      now: () => clock,
      wait: async (ms) => { waits.push(ms); await new Promise((r) => setTimeout(r, 5)); clock += ms; },
    });
    expect(await owner.apply([{ key: 'kk:0', count: 1 }])).toBe(true);
    expect(waits).toEqual([]);
    const later = [];
    for (let n = 1; n <= 6; n += 1) {
      later.push(owner.apply([{ key: `kk:${n}`, count: n }]));
      await Promise.resolve();
    }
    expect(await Promise.all(later)).toEqual(Array(6).fill(true));
    expect(waits).toEqual([INFLUENCE_WRITE_GAP_MS]);
    expect(writes).toBe(2);
    for (let n = 0; n <= 6; n += 1) expect(influenceMapFromBag(data)[`kk:${n}`]).toBeTruthy();
    expect(INFLUENCE_WRITE_GAP_MS * 2).toBeLessThan(OWNER_TIMEOUT_MS);
  });

  it('同意がまだなら書かない', async () => {
    const data = {};
    const owner = createInfluenceCacheOwner({
      get: async (k) => pick(data, k),
      set: async (o) => { Object.assign(data, o); },
      consentPending: async () => true,
    });
    expect(await owner.apply([{ key: 'tt:1', count: 1 }])).toBeNull();
    expect(data[INFLUENCE_CACHE_KEY]).toBeUndefined();
  });

  it('裏方が受け取れなかったら送り直し、それでもだめなら諦める', async () => {
    let calls = 0;
    const ok = await sendInfluencePairs(async () => { calls += 1; if (calls < 2) throw new Error('no sw'); return { ok: true }; }, [{ key: 'tt:1', count: 1 }], [1, 1]);
    expect(ok).toBe(true);
    expect(calls).toBe(2);
    expect(await sendInfluencePairs(async () => undefined, [{ key: 'tt:1', count: 1 }], [1])).toBe(false);
  });
  it('-1・小数・NaN・上限超えは人数として扱わず、24時間以内の人数を消さない', () => {
    const now = 1_000_000_000_000;
    const map = { 'tt:1': { count: 117, at: now - 60 * 60 * 1000 } };
    for (const bad of [-1, 1.5, Number.NaN, 3_000_000_000]) {
      expect(applyInfluencePairs(map, [{ key: 'tt:1', count: bad }], now)).toBeNull();
    }
  });

  it('裏方が返事をしないときは時間切れであきらめる', async () => {
    const ok = await sendInfluencePairs(() => new Promise(() => {}), [{ key: 'tt:1', count: 1 }], [], 20);
    expect(ok).toBe(false);
  });

  it('同意前で裏方が受け取らなかったら、送り直さずに false', async () => {
    let calls = 0;
    const ok = await sendInfluencePairs(async () => { calls += 1; return { ok: false, pending: true }; }, [{ key: 'tt:1', count: 1 }], [1, 1]);
    expect(ok).toBe(false);
    expect(calls).toBe(1);
  });
});
