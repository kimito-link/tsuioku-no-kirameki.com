import { describe, expect, it } from 'vitest';
import { INFLUENCE_CACHE_KEY } from './influentialViewer.js';
import {
  INFLUENCE_WRITE_FREE_PEOPLE,
  INFLUENCE_WRITE_GAP_MS,
  applyInfluencePairs,
  createInfluenceCacheOwner,
  sendInfluencePairs,
} from './influenceCacheOwner.js';
import { OWNER_TIMEOUT_MS } from './ownerMessage.js';

describe('影響力の控えの書き手(裏方1人)', () => {
  it('24時間以内の人数は「無い」で上書きしない', () => {
    const now = 1_000_000_000;
    const map = { 'tt:1': { count: 117, at: now - 60_000 } };
    expect(applyInfluencePairs(map, [{ key: 'tt:1', count: null }], now)).toBeNull();
    const next = applyInfluencePairs(map, [{ key: 'tt:1', count: 120 }, { key: 'tt:2', count: null }], now);
    expect(next['tt:1'].count).toBe(120);
    expect(next['tt:2'].count).toBeNull();
  });

  it('24時間より古い人数は「無い」に置き換わる', () => {
    const now = 1_000_000_000_000;
    const map = { 'tt:1': { count: 117, at: now - 25 * 60 * 60 * 1000 } };
    expect(applyInfluencePairs(map, [{ key: 'tt:1', count: null }], now)['tt:1'].count).toBeNull();
  });

  it('同時に来た書き込みは1本の列で全部残る', async () => {
    const data = {};
    const owner = createInfluenceCacheOwner({
      get: async (k) => { await new Promise((r) => setTimeout(r, 5)); return { [k]: data[k] }; },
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
      get: async (k) => ({ [k]: data[k] }),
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
    for (let n = 0; n <= 6; n += 1) expect(data[INFLUENCE_CACHE_KEY][`kk:${n}`]).toBeTruthy();
    expect(INFLUENCE_WRITE_GAP_MS * 2).toBeLessThan(OWNER_TIMEOUT_MS);
  });

  it('同意がまだなら書かない', async () => {
    const data = {};
    const owner = createInfluenceCacheOwner({
      get: async (k) => ({ [k]: data[k] }),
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
