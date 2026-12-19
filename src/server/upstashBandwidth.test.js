import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cachedRead, clearReadCache } from './upstashReadCache.js';
import liveRanking, { STORE_KEY } from '../../api/live-ranking.js';
import liveOgImage from '../../api/live-og-image.js';

describe('cachedRead: メモリキャッシュと置き場障害時の前回値', () => {
  beforeEach(() => clearReadCache());

  it('ttl 内は置き場を読まない', async () => {
    let t = 0;
    const loader = vi.fn(async () => 'v1');
    const o = { ttlMs: 1000, now: () => t };
    expect((await cachedRead('k', loader, o)).value).toBe('v1');
    t = 500;
    const r = await cachedRead('k', loader, o);
    expect(r.cached).toBe(true);
    expect(loader).toHaveBeenCalledTimes(1);
    t = 1500;
    await cachedRead('k', loader, o);
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it('同時の読み取りは 1 本にまとめる', async () => {
    const loader = vi.fn(() => new Promise((ok) => setTimeout(() => ok('x'), 10)));
    const [a, b] = await Promise.all([cachedRead('k', loader), cachedRead('k', loader)]);
    expect(a.value).toBe('x');
    expect(b.value).toBe('x');
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it('置き場が 403 でも staleMs 内の前回値を返す。前回値が無ければ投げる', async () => {
    let t = 0;
    const o = { ttlMs: 100, staleMs: 10_000, now: () => t };
    await cachedRead('k', async () => 'old', o);
    t = 1000;
    const r = await cachedRead('k', async () => { throw new Error('upstash 403'); }, o);
    expect(r).toEqual({ value: 'old', cached: true, stale: true });
    await expect(cachedRead('none', async () => { throw new Error('upstash 403'); }, o)).rejects.toThrow('403');
    t = 20_000;
    await expect(cachedRead('k', async () => { throw new Error('upstash 403'); }, o)).rejects.toThrow('403');
  });
});

/** Upstash REST を模す。bytes は Upstash へ送った/返った本文の大きさの目安。 */
function mockKv(db, log) {
  return vi.fn(async (url, init) => {
    const cmd = JSON.parse(init.body);
    const [op, key, ...rest] = cmd;
    log.push({ op, key, sent: init.body.length });
    let result = 'OK';
    const h = (k) => { if (!(db.get(k) instanceof Map)) db.set(k, new Map()); return db.get(k); };
    if (op === 'GET') result = db.get(key) ?? null;
    else if (op === 'SET') db.set(key, rest[0]);
    else if (op === 'HSET') { const m = h(key); for (let i = 0; i + 1 < rest.length; i += 2) m.set(rest[i], rest[i + 1]); result = 1; }
    else if (op === 'HGET') result = db.get(key) instanceof Map ? (db.get(key).get(rest[0]) ?? null) : null;
    else if (op === 'HGETALL') { const m = db.get(key); result = m instanceof Map ? [...m.entries()].flat() : []; }
    else if (op === 'HKEYS') { const m = db.get(key); result = m instanceof Map ? [...m.keys()] : []; }
    else if (op === 'HDEL') { const m = db.get(key); let n = 0; if (m instanceof Map) for (const f of rest) if (m.delete(f)) n++; result = n; }
    else if (op === 'EXPIRE' || op === 'DEL') result = 1;
    else if (op === 'RENAME') { db.set(rest[0], db.get(key)); db.delete(key); }
    const out = JSON.stringify({ result });
    log[log.length - 1].got = out.length;
    return { ok: true, json: async () => ({ result }) };
  });
}
const mkRes = () => {
  const r = { code: 0, body: undefined, headers: {}, ended: undefined };
  r.setHeader = (k, v) => { r.headers[k] = v; };
  r.status = (c) => { r.code = c; return { json: (b) => { r.body = b; }, end: (b) => { r.ended = b; } }; };
  r.redirect = (c, u) => { r.code = c; r.location = u; };
  return r;
};

describe('/api/live-ranking 閲覧者向け: CDN とメモリで Upstash を減らす', () => {
  let db; let log;
  beforeEach(() => {
    clearReadCache();
    db = new Map(); log = [];
    db.set(STORE_KEY, JSON.stringify({ ok: true, capturedAt: Date.now(), lives: [{ liveId: 'lv349123456' }] }));
    vi.stubGlobal('fetch', mockKv(db, log));
    process.env.KV_REST_API_URL = 'https://kv.example';
    process.env.KV_REST_API_TOKEN = 't';
    process.env.STATUS_INGEST_KEY = 'secret';
  });

  it('2 回目は Upstash を読まず、CDN に持たせる Cache-Control を返す', async () => {
    const r1 = mkRes();
    await liveRanking({ method: 'GET', headers: {}, query: {} }, r1);
    expect(r1.code).toBe(200);
    expect(r1.headers['Cache-Control']).toContain('s-maxage=30');
    const n = log.length;
    expect(n).toBeGreaterThan(0);
    const r2 = mkRes();
    await liveRanking({ method: 'GET', headers: {}, query: {} }, r2);
    expect(r2.code).toBe(200);
    expect(log.length).toBe(n);
    expect(r2.body.lives[0].liveId).toBe('lv349123456');
  });

  it('Upstash が 403 でも前回値があれば 200 で返す', async () => {
    const r1 = mkRes();
    await liveRanking({ method: 'GET', headers: {}, query: {} }, r1);
    expect(r1.code).toBe(200);
    clearReadCacheKeepForStale();
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 403, json: async () => ({}) })));
    const r2 = mkRes();
    await liveRanking({ method: 'GET', headers: {}, query: {} }, r2);
    expect(r2.code).toBe(200);
    expect(r2.body.lives[0].liveId).toBe('lv349123456');
  });
});

/** ttl を過ぎた状態を作る代わりに、時刻を進める。 */
function clearReadCacheKeepForStale() {
  vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000);
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('/api/live-og-image: 画像は R2 の置き場へ渡し、Upstash を読まない', () => {
  it('正しい lv は og ドメインの画像へ 302。fetch は一度も呼ばない', async () => {
    const f = vi.fn();
    vi.stubGlobal('fetch', f);
    const r = mkRes();
    await liveOgImage({ method: 'GET', headers: {}, query: { lv: 'LV349000001' } }, r);
    expect(r.code).toBe(302);
    expect(r.location).toBe('https://og.tsuioku-no-kirameki.com/og/lv349000001.jpg');
    expect(r.headers['Cache-Control']).toContain('s-maxage=300');
    expect(f).not.toHaveBeenCalled();
  });

  it('不正な lv は汎用カードへ 302', async () => {
    const r = mkRes();
    await liveOgImage({ method: 'GET', headers: {}, query: { lv: 'x' } }, r);
    expect(r.code).toBe(302);
    expect(r.location).toBe('/images/og-live-ranking.png');
  });
});
