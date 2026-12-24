import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler from '../../api/live-ranking.js';
import { clearReadCache } from './upstashReadCache.js';

let koken; let calls;
const mkRes = () => {
  const r = { code: 0, body: undefined, headers: {} };
  r.setHeader = (k, v) => { r.headers[k] = v; };
  r.status = (c) => { r.code = c; return { json: (b) => { r.body = b; } }; };
  return r;
};
const get = async (gifts) => { const res = mkRes(); await handler({ method: 'GET', headers: {}, query: { gifts } }, res); return res; };

describe('/api/live-ranking?gifts= (届いたギフトの内訳)', () => {
  beforeEach(() => {
    clearReadCache();
    calls = [];
    koken = { meta: { status: 200 }, data: { totalPoint: 300, nextCount: 0, histories: [
      { id: 1, supporterId: 1, supporterName: 'a', itemName: '花束', itemThumbnailUrl: 'https://i.example/1.png', point: 300, contribution: 3000, publishedAt: 1700000000 }
    ] } };
    vi.stubGlobal('fetch', vi.fn(async (url) => {
      if (String(url) === 'https://kv.example') return { ok: true, json: async () => ({ result: 1 }) };
      calls.push(String(url));
      return koken ? { ok: true, json: async () => koken } : { ok: false };
    }));
    process.env.KV_REST_API_URL = 'https://kv.example';
    process.env.KV_REST_API_TOKEN = 't';
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('種類ごとの内訳を返し、続けて押されても公式へは1回だけ', async () => {
    const res = await get('lv123456789');
    expect(res.code).toBe(200);
    expect(res.body.breakdown).toMatchObject({ officialPoints: 300, items: [{ name: '花束', count: 1, points: 300 }] });
    expect(res.headers['Cache-Control']).toContain('s-maxage=60');
    await get('lv123456789');
    expect(calls).toEqual(['https://api.koken.nicovideo.jp/v1/userperspective/contents/gift/live/lv123456789/histories?limit=100']);
  });

  it('ギフトの無い配信は null、取れなかったときは 502(無いとは言わない)', async () => {
    koken.data.histories = [];
    expect((await get('lv123456789')).body.breakdown).toBeNull();
    koken = null;
    expect((await get('lv223456789')).code).toBe(502);
  });

  it('取れなかった直後に押し直すと、すぐ取り直す', async () => {
    const ok = koken;
    koken = null;
    expect((await get('lv123456789')).code).toBe(502);
    koken = ok;
    expect((await get('lv123456789')).code).toBe(200);
  });

  it('放送の番号以外は取りに行かない', async () => {
    expect((await get('https://x.example')).code).toBe(400);
    expect(calls).toEqual([]);
  });
});
