import { afterEach, describe, expect, it, vi } from 'vitest';
import { INFLUENCE_CACHE_KEY } from '../lib/influentialViewer.js';
import { createInfluenceCacheOwner, INFLUENCE_CACHE_WRITE_MSG } from '../lib/influenceCacheOwner.js';
import { scheduleMxMovieCommenterFollowers, scheduleTtCommenterFollowers } from './influenceCacheClient.js';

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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

describe('Muse の指摘: 数字だけの TikTok ユーザー名を別人の uid の鍵に書かない', () => {
  it('uid の無い数字だけのユーザー名は tt:@<ユーザー名> だけに控え、tt:<数字> には書かない', async () => {
    const prev = globalThis.chrome;
    const mem = memoryStorage({});
    globalThis.chrome = fakeChrome(mem);
    try {
      scheduleTtCommenterFollowers([{ id: 'tt:12345', login: '12345', followerCount: 777 }]);
      const started = Date.now();
      while (mem.data[INFLUENCE_CACHE_KEY]?.['tt:@12345']?.count !== 777 && Date.now() - started < 4000) await sleep(20);
      await sleep(80);
      expect(mem.data[INFLUENCE_CACHE_KEY]?.['tt:@12345']?.count).toBe(777);
      expect(mem.data[INFLUENCE_CACHE_KEY]?.['tt:12345']).toBeUndefined();
    } finally {
      if (prev === undefined) delete globalThis.chrome;
      else globalThis.chrome = prev;
    }
  });

  it('uid が分かっている人は、今までどおり tt:<uid> にも控える', async () => {
    const prev = globalThis.chrome;
    const mem = memoryStorage({});
    globalThis.chrome = fakeChrome(mem);
    try {
      scheduleTtCommenterFollowers([{ id: 'tt:24680', userId: '24680', login: '24680', followerCount: 55 }]);
      const started = Date.now();
      while (mem.data[INFLUENCE_CACHE_KEY]?.['tt:24680']?.count !== 55 && Date.now() - started < 4000) await sleep(20);
      expect(mem.data[INFLUENCE_CACHE_KEY]?.['tt:24680']?.count).toBe(55);
      expect(mem.data[INFLUENCE_CACHE_KEY]?.['tt:@24680']?.count).toBe(55);
    } finally {
      if (prev === undefined) delete globalThis.chrome;
      else globalThis.chrome = prev;
    }
  });
});

describe('Muse の指摘: ミクチャの本人照合と一時的な失敗', () => {
  const prevChrome = () => globalThis.chrome;
  afterEach(() => { vi.useRealTimers(); });

  it('応答の id が違う人・id が無い応答では、ファン数を控えない', async () => {
    const prev = prevChrome();
    const prevFetch = globalThis.fetch;
    const mem = memoryStorage({});
    globalThis.chrome = fakeChrome(mem);
    globalThis.fetch = vi.fn(async (url) => {
      const id = String(url).split('/').pop();
      if (id === '4242') return { ok: true, status: 200, json: async () => ({ id: 9999, fan: 321 }) };
      return { ok: true, status: 200, json: async () => ({ fan: 654 }) };
    });
    try {
      scheduleMxMovieCommenterFollowers([{ id: 'mx:4242' }, { id: 'mx:4343' }]);
      await sleep(600);
      expect(mem.data[INFLUENCE_CACHE_KEY]?.['mx:4242']?.count).not.toBe(321);
      expect(mem.data[INFLUENCE_CACHE_KEY]?.['mx:4343']?.count).not.toBe(654);
    } finally {
      globalThis.fetch = prevFetch;
      if (prev === undefined) delete globalThis.chrome;
      else globalThis.chrome = prev;
    }
  });

  it('id が文字列で返っても、同じ人ならファン数を控える', async () => {
    const prev = prevChrome();
    const prevFetch = globalThis.fetch;
    const mem = memoryStorage({});
    globalThis.chrome = fakeChrome(mem);
    globalThis.fetch = vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ id: '5252', fan: 88 }) }));
    try {
      scheduleMxMovieCommenterFollowers([{ id: 'mx:5252' }]);
      const started = Date.now();
      while (mem.data[INFLUENCE_CACHE_KEY]?.['mx:5252']?.count !== 88 && Date.now() - started < 4000) await sleep(20);
      expect(mem.data[INFLUENCE_CACHE_KEY]?.['mx:5252']?.count).toBe(88);
    } finally {
      globalThis.fetch = prevFetch;
      if (prev === undefined) delete globalThis.chrome;
      else globalThis.chrome = prev;
    }
  });

  it('429 のときは次の人へ続けて聞きに行かず、休みのあとで同じ人を読み直す', async () => {
    const prev = prevChrome();
    const prevFetch = globalThis.fetch;
    const mem = memoryStorage({});
    globalThis.chrome = fakeChrome(mem);
    const asked = [];
    let limited = true;
    globalThis.fetch = vi.fn(async (url) => {
      const id = String(url).split('/').pop();
      asked.push(id);
      if (limited) return { ok: false, status: 429, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => ({ id: Number(id), fan: 12 }) };
    });
    try {
      scheduleMxMovieCommenterFollowers([{ id: 'mx:6101' }, { id: 'mx:6102' }]);
      await sleep(500);
      expect(asked).toEqual(['6101']);
      limited = false;
      await sleep(200);
      scheduleMxMovieCommenterFollowers([{ id: 'mx:6101' }, { id: 'mx:6102' }]);
      await sleep(200);
      expect(asked).toEqual(['6101']);
      await sleep(31_000);
      scheduleMxMovieCommenterFollowers([{ id: 'mx:6101' }, { id: 'mx:6102' }]);
      const started = Date.now();
      while (mem.data[INFLUENCE_CACHE_KEY]?.['mx:6102']?.count !== 12 && Date.now() - started < 5000) await sleep(30);
      expect(mem.data[INFLUENCE_CACHE_KEY]?.['mx:6101']?.count).toBe(12);
      expect(mem.data[INFLUENCE_CACHE_KEY]?.['mx:6102']?.count).toBe(12);
    } finally {
      globalThis.fetch = prevFetch;
      if (prev === undefined) delete globalThis.chrome;
      else globalThis.chrome = prev;
    }
  }, 45_000);
});
