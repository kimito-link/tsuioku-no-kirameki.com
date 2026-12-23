import { describe, expect, it } from 'vitest';
import { INFLUENCE_CACHE_KEY } from './influentialViewer.js';
import { applyInfluencePairs, createInfluenceCacheOwner, sendInfluencePairs } from './influenceCacheOwner.js';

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
