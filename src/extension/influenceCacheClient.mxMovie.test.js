import { describe, expect, it, vi } from 'vitest';
import { INFLUENCE_CACHE_KEY } from '../lib/influentialViewer.js';
import { createInfluenceCacheOwner, INFLUENCE_CACHE_WRITE_MSG } from '../lib/influenceCacheOwner.js';
import { scheduleMxMovieCommenterFollowers } from './influenceCacheClient.js';

function memoryStorage(initial) {
  const data = { ...initial };
  const storage = {
    async get(key) {
      if (typeof key === 'string') return { [key]: data[key] };
      const out = {};
      for (const k of key) out[k] = data[k];
      return out;
    },
    async set(obj) { Object.assign(data, obj); },
  };
  return { storage, data };
}
function fakeChrome(mem) {
  const owner = createInfluenceCacheOwner({ get: (k) => mem.storage.get(k), set: (o) => mem.storage.set(JSON.parse(JSON.stringify(o))) });
  return {
    storage: { local: mem.storage },
    runtime: {
      async sendMessage(msg) {
        if (msg?.type !== INFLUENCE_CACHE_WRITE_MSG) return undefined;
        return { ok: true, wrote: await owner.apply(msg.pairs) };
      },
    },
  };
}

describe('ミクチャの投稿動画のコメントした人のファン数', () => {
  it('mx:<ID> の人の公開プロフィールからファン数を控える。ID の無い人は聞かない', async () => {
    const prev = globalThis.chrome;
    const prevFetch = globalThis.fetch;
    const mem = memoryStorage({});
    globalThis.chrome = fakeChrome(mem);
    const asked = [];
    globalThis.fetch = vi.fn(async (url) => {
      asked.push(String(url));
      return { ok: true, status: 200, json: async () => ({ id: 4242, fan: 321 }) };
    });
    try {
      scheduleMxMovieCommenterFollowers([{ id: 'mx:4242' }, { id: 'mx:n:だれか' }, { id: 'tw:abc' }]);
      const started = Date.now();
      while (mem.data[INFLUENCE_CACHE_KEY]?.['mx:4242']?.count !== 321 && Date.now() - started < 5000) {
        await new Promise((r) => setTimeout(r, 20));
      }
      expect(mem.data[INFLUENCE_CACHE_KEY]?.['mx:4242']?.count).toBe(321);
      expect(asked).toEqual(['https://mixch.tv/api-web/users/4242']);
    } finally {
      globalThis.fetch = prevFetch;
      if (prev === undefined) delete globalThis.chrome;
      else globalThis.chrome = prev;
    }
  });
});
