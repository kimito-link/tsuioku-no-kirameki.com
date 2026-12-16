import { describe, expect, it } from 'vitest';
import { INFLUENCE_CACHE_KEY } from '../lib/influentialViewer.js';
import { rememberInfluenceCounts, scheduleInfluenceRead } from './influenceCacheClient.js';

function memoryStorage(initial) {
  const data = { ...initial };
  const storage = {
    async get(key) {
      await new Promise((resolve) => setTimeout(resolve, 5));
      if (typeof key === 'string') return { [key]: data[key] };
      /** @type {Record<string, unknown>} */
      const out = {};
      for (const k of key) out[k] = data[k];
      return out;
    },
    async set(obj) {
      await new Promise((resolve) => setTimeout(resolve, 5));
      Object.assign(data, obj);
    },
  };
  return { storage, data };
}

function waitFor(pred) {
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const tick = () => {
      if (pred()) resolve(undefined);
      else if (Date.now() - start > 2000) reject(new Error('timeout'));
      else setTimeout(tick, 10);
    };
    tick();
  });
}

describe('影響力の控え', () => {
  it('24時間以内の人は取りに行かず、同時の書き込みはどちらも残る', async () => {
    const prev = globalThis.chrome;
    const now = Date.now();
    const seeded = {
      [INFLUENCE_CACHE_KEY]: {
        'nico:cached': { count: 12000, at: now },
        'nico:none': { count: null, at: now },
      },
    };
    const mem = memoryStorage(seeded);
    globalThis.chrome = { storage: { local: mem.storage } };
    try {
      let fetched = 0;
      scheduleInfluenceRead('nico:cached', async () => { fetched += 1; return 1; });
      scheduleInfluenceRead('nico:none', async () => { fetched += 1; return 1; });
      scheduleInfluenceRead('nico:fresh', async () => 8000);
      await waitFor(() => mem.data[INFLUENCE_CACHE_KEY]?.['nico:fresh']?.count === 8000);
      expect(fetched).toBe(0);
      expect(mem.data[INFLUENCE_CACHE_KEY]['nico:none'].count).toBeNull();

      await Promise.all([
        rememberInfluenceCounts([{ key: 'nico:a', count: 10 }]),
        rememberInfluenceCounts([{ key: 'nico:b', count: 20 }]),
      ]);
      const bag = mem.data[INFLUENCE_CACHE_KEY];
      expect(bag['nico:a'].count).toBe(10);
      expect(bag['nico:b'].count).toBe(20);
      expect(bag['nico:fresh'].count).toBe(8000);
    } finally {
      if (prev === undefined) delete globalThis.chrome;
      else globalThis.chrome = prev;
    }
  });
});
