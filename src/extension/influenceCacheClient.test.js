import { describe, expect, it, vi } from 'vitest';
import { INFLUENCE_CACHE_KEY } from '../lib/influentialViewer.js';
import { createInfluenceCacheOwner, INFLUENCE_CACHE_WRITE_MSG } from '../lib/influenceCacheOwner.js';
import { rememberInfluenceCounts, scheduleInfluenceRead, scheduleTtCommenterFollowers } from './influenceCacheClient.js';

function memoryStorage(initial) {
  const data = { ...initial };
  let writeCount = 0;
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
      writeCount += 1;
      Object.assign(data, obj);
    },
  };
  return { storage, data, get writeCount() { return writeCount; } };
}

/** 拡張と同じ形: storage と、書き手の裏方(service worker)へのメッセージ */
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
    globalThis.chrome = fakeChrome(mem);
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

  it('控えが新しくて読まなかった人も、開きっぱなしのページで24時間たったら読み直す', async () => {
    const prev = globalThis.chrome;
    const start = Date.now();
    const mem = memoryStorage({ [INFLUENCE_CACHE_KEY]: { 'nico:daily': { count: 12000, at: start } } });
    globalThis.chrome = fakeChrome(mem);
    // 手元の控えはページごとに1つ。開いた直後のページから始める
    vi.resetModules();
    const page = await import('./influenceCacheClient.js');
    const clock = vi.spyOn(Date, 'now');
    try {
      let fetched = 0;
      const read = async () => { fetched += 1; return 13000; };
      page.scheduleInfluenceRead('nico:daily', read);
      page.scheduleInfluenceRead('nico:first', async () => 100);
      await waitFor(() => mem.data[INFLUENCE_CACHE_KEY]?.['nico:first']?.count === 100);
      expect(fetched).toBe(0);
      clock.mockImplementation(() => start + 24 * 60 * 60 * 1000 + 1);
      page.scheduleInfluenceRead('nico:daily', read);
      await vi.waitFor(() => expect(mem.data[INFLUENCE_CACHE_KEY]['nico:daily'].count).toBe(13000), { timeout: 2000 });
      expect(fetched).toBe(1);
      page.scheduleInfluenceRead('nico:daily', read);
      await new Promise((r) => setTimeout(r, 50));
      expect(fetched).toBe(1);
    } finally {
      clock.mockRestore();
      if (prev === undefined) delete globalThis.chrome;
      else globalThis.chrome = prev;
    }
  });

  it('1つのページで4,000人を超えて読んだあとも、新しい人を読む', async () => {
    const prev = globalThis.chrome;
    const seen = {};
    globalThis.chrome = {
      storage: { local: { get: async () => ({}), set: async () => {} } },
      runtime: { sendMessage: async () => ({ ok: true }) },
    };
    vi.resetModules();
    const page = await import('./influenceCacheClient.js');
    try {
      for (let i = 0; i < 4100; i += 20) {
        for (let n = i; n < i + 20; n += 1) page.scheduleInfluenceRead(`tt:${n}`, async () => { seen[n] = (seen[n] || 0) + 1; return n; });
        await vi.waitFor(() => expect(seen[i + 19]).toBe(1), { interval: 1 });
      }
      page.scheduleInfluenceRead('tt:0', async () => { seen[0] += 1; return 0; });
      await new Promise((r) => setTimeout(r, 20));
      expect(seen[0]).toBe(1);
      expect(page.influenceReadStats().full).toBe(0);
    } finally {
      if (prev === undefined) delete globalThis.chrome;
      else globalThis.chrome = prev;
    }
  }, 30_000);

  it('後回しの人(公式の順位表だけに載った人)は、話している人を先に読み、話している人の席も取らない', async () => {
    const prev = globalThis.chrome;
    const mem = memoryStorage({});
    globalThis.chrome = fakeChrome(mem);
    try {
      /** @type {string[]} */
      const order = [];
      const load = (/** @type {string} */ k) => async () => { order.push(k); return 1; };
      for (let i = 0; i < 25; i += 1) scheduleInfluenceRead(`mx:later${i}`, load(`later${i}`), { later: true });
      // 後回しは20人まで。話している人は40人まで入る(後回しに席を取られない)
      for (let i = 0; i < 40; i += 1) scheduleInfluenceRead(`mx:talk${i}`, load(`talk${i}`));
      await waitFor(() => order.length >= 60);
      // 1人目は話している人が来る前に読み始めていることがある。2人目からは話している人が全員先
      expect(order.slice(0, 41).filter((k) => k.startsWith('talk')).length).toBe(40);
      // 待てる後回しは20人まで。読み手が空いていると1人目は待たずに読み始めるので、その1人が足されて21人になる
      const readFirst = order[0].startsWith('later') ? 1 : 0;
      await waitFor(() => order.length >= 60 + readFirst);
      // 後回しは並んだ順に読む。最後に並べた人が読まれたら、前の人は残っていない
      scheduleInfluenceRead('mx:end', load('end'), { later: true });
      await waitFor(() => order.includes('end'));
      expect(order.filter((k) => k.startsWith('later')).length).toBe(20 + readFirst);
      expect(order.filter((k) => k.startsWith('talk')).length).toBe(40);
    } finally {
      if (prev === undefined) delete globalThis.chrome;
      else globalThis.chrome = prev;
    }
  });

  it('TikTok は同じコメント投稿者の既知フォロワー数を一度だけ控える', async () => {
    const prev = globalThis.chrome;
    const mem = memoryStorage({});
    globalThis.chrome = fakeChrome(mem);
    const author = {
      channelId: 'tt:7000000000000000999',
      login: 'test_creator',
      followerCount: 12345,
    };
    try {
      scheduleTtCommenterFollowers([author]);
      await waitFor(() => {
        const bag = mem.data[INFLUENCE_CACHE_KEY];
        return bag?.['tt:7000000000000000999']?.count === 12345
          && bag?.['tt:@test_creator']?.count === 12345;
      });
      const writesAfterFirstRead = mem.writeCount;
      scheduleTtCommenterFollowers([author]);
      await new Promise((resolve) => setTimeout(resolve, 30));
      expect(mem.writeCount).toBe(writesAfterFirstRead);
    } finally {
      if (prev === undefined) delete globalThis.chrome;
      else globalThis.chrome = prev;
    }
  });

  it('別のタブが同時に人数を書いても、先に書いた人が消えない(2026-12-23 TikTok で 117・40 が消えた)', async () => {
    const prev = globalThis.chrome;
    const mem = memoryStorage({});
    globalThis.chrome = fakeChrome(mem);
    try {
      vi.resetModules();
      const tabA = await import('./influenceCacheClient.js');
      vi.resetModules();
      const tabB = await import('./influenceCacheClient.js');
      await Promise.all([
        tabA.rememberInfluenceCounts([{ key: 'tt:111', count: 117 }]),
        tabB.rememberInfluenceCounts([{ key: 'tt:222', count: 40 }]),
        tabA.rememberInfluenceCounts([{ key: 'yt:UCaaaaaaaaaaaaaaaaaaaaaa', count: 5000 }]),
      ]);
      const bag = mem.data[INFLUENCE_CACHE_KEY];
      expect(bag['tt:111'].count).toBe(117);
      expect(bag['tt:222'].count).toBe(40);
      expect(bag['yt:UCaaaaaaaaaaaaaaaaaaaaaa'].count).toBe(5000);
    } finally {
      if (prev === undefined) delete globalThis.chrome;
      else globalThis.chrome = prev;
    }
  });
  it('裏方へ送れなかった人は試した印を外し、次に見かけたときに読み直す', async () => {
    const prev = globalThis.chrome;
    const mem = memoryStorage({});
    let alive = false;
    const real = fakeChrome(mem);
    globalThis.chrome = {
      storage: real.storage,
      runtime: { async sendMessage(msg) { if (!alive) throw new Error('no sw'); return real.runtime.sendMessage(msg); } },
    };
    try {
      vi.resetModules();
      const tab = await import('./influenceCacheClient.js');
      let loads = 0;
      tab.scheduleInfluenceRead('tw:@lost', async () => { loads += 1; return 321; });
      await waitFor(() => loads === 1);
      await new Promise((resolve) => setTimeout(resolve, 1500));
      alive = true;
      tab.scheduleInfluenceRead('tw:@lost', async () => { loads += 1; return 321; });
      await waitFor(() => mem.data[INFLUENCE_CACHE_KEY]?.['tw:@lost']?.count === 321);
      expect(loads).toBe(2);
    } finally {
      if (prev === undefined) delete globalThis.chrome;
      else globalThis.chrome = prev;
    }
  });

  it('計器: 頼んでから人数が分かるまでの時間・失敗・満杯で断った数を数える', async () => {
    const prev = globalThis.chrome;
    const mem = memoryStorage({});
    globalThis.chrome = fakeChrome(mem);
    try {
      vi.resetModules();
      const tab = await import('./influenceCacheClient.js');
      tab.scheduleInfluenceRead('tw:@ok', async () => { await new Promise((r) => setTimeout(r, 30)); return 5; });
      tab.scheduleInfluenceRead('tw:@ng', async () => { throw new Error('yt_browse'); });
      await waitFor(() => tab.influenceReadStats().queued === 0 && tab.influenceReadStats().read + tab.influenceReadStats().failed === 2);
      const st = tab.influenceReadStats();
      expect(st).toMatchObject({ asked: 2, read: 1, failed: 1, full: 0, failures: ['tw yt_browse'] });
      expect(st.waitMaxMs).toBeGreaterThanOrEqual(25);
      expect(globalThis.__nlsInfluenceReadStats).toBe(tab.influenceReadStats);
    } finally {
      if (prev === undefined) delete globalThis.chrome;
      else globalThis.chrome = prev;
    }
  });

  it('200人を超える書き込みも分けて送り、全員残る', async () => {
    const prev = globalThis.chrome;
    const mem = memoryStorage({});
    globalThis.chrome = fakeChrome(mem);
    try {
      vi.resetModules();
      const tab = await import('./influenceCacheClient.js');
      const pairs = Array.from({ length: 450 }, (_, n) => ({ key: `tw:${n + 1}`, count: n }));
      expect(await tab.rememberInfluenceCounts(pairs)).toBe(true);
      expect(Object.keys(mem.data[INFLUENCE_CACHE_KEY])).toHaveLength(450);
    } finally {
      if (prev === undefined) delete globalThis.chrome;
      else globalThis.chrome = prev;
    }
  });
});
