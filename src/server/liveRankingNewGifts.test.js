import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler, { updateNewGifts } from '../../api/live-ranking.js';
import { clearReadCache } from './upstashReadCache.js';

let store; let known; let commands; let failSet;
const get = async () => {
  const res = { setHeader() {}, status(c) { this.code = c; return { json: (b) => { this.body = b; } }; } };
  await handler({ method: 'GET', headers: {}, query: { newgifts: '1' } }, res);
  return res;
};
const payload = { lives: [
  { liveId: 'lv123456789', title: '配信', giftTotal: 100, streamer: { id: '7', name: 'りんご' } },
  { liveId: 'lv223456789', title: 'ギフト無し', giftTotal: 0, streamer: { id: '8', name: 'x' } }
] };

describe('/api/live-ranking 新しく出たギフト', () => {
  beforeEach(() => {
    clearReadCache();
    store = {}; known = new Set(); commands = []; failSet = false;
    process.env.KV_REST_API_URL = 'https://kv.example';
    process.env.KV_REST_API_TOKEN = 't';
    const updatedAt = Math.floor(Date.now() / 1000) - 3600;
    vi.stubGlobal('fetch', vi.fn(async (url, init) => {
      if (String(url) !== 'https://kv.example') {
        commands.push(String(url));
        return { ok: true, json: async () => ({ data: { histories: [{ itemName: '手作り', point: 50, itemThumbnailUrl: `https://i.example/user7_1_cgs.png?updatedAt=${updatedAt}` }] } }) };
      }
      const [cmd, key, ...rest] = JSON.parse(init.body);
      commands.push(cmd);
      if (cmd === 'SET' && failSet) return { ok: false, status: 500, json: async () => ({}) };
      const result = {
        GET: () => store[key] ?? null,
        SET: () => { store[key] = rest[0]; return 'OK'; },
        SMISMEMBER: () => rest.map((k) => (known.has(k) ? 1 : 0)),
        SADD: () => { rest.forEach((k) => known.add(k)); return rest.length; }
      }[cmd]();
      return { ok: true, json: async () => ({ result }) };
    }));
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('集める前は404。集めると一覧に出て、ギフトの無い配信は見に行かない', async () => {
    expect((await get()).code).toBe(404);
    expect(await updateNewGifts(payload)).toEqual({ seen: 1, listed: 1 });
    expect(commands.filter((c) => c.startsWith('https'))).toHaveLength(1);
    clearReadCache();
    const res = await get();
    expect(res.code).toBe(200);
    expect(res.body.gifts[0]).toMatchObject({ name: '手作り', makerName: 'りんご', liveId: 'lv123456789' });
  });

  it('収集が止まっても、7日を過ぎたギフトは返さない', async () => {
    await updateNewGifts(payload);
    vi.useFakeTimers({ now: Date.now() + 7 * 86_400_000, toFake: ['Date'] });
    clearReadCache();
    const res = await get();
    vi.useRealTimers();
    expect(res.code).toBe(200);
    expect(res.body.gifts).toEqual([]);
  });

  it('一覧の保存に失敗したギフトは「見た」ことにせず、次の回で載る', async () => {
    failSet = true;
    await expect(updateNewGifts(payload)).rejects.toThrow();
    expect(known.size).toBe(0);
    failSet = false;
    expect((await updateNewGifts(payload)).listed).toBe(1);
  });
});
