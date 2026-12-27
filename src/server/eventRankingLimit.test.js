import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import handler from '../../api/event-ranking.js';

/** @type {Map<string, string>} */
let store;
let nicoCalls = 0;

const mkRes = () => {
  /** @type {any} */
  const r = { code: 0, body: undefined, headers: {} };
  r.setHeader = (/** @type {string} */ k, /** @type {string} */ v) => { r.headers[k] = v; };
  r.status = (/** @type {number} */ c) => { r.code = c; return { json: (/** @type {any} */ b) => { r.body = b; } }; };
  return r;
};
const get = async (/** @type {string} */ key, ip = '203.0.113.1') => {
  const res = mkRes();
  await handler({ method: 'GET', headers: { 'x-forwarded-for': ip }, query: { key } }, res);
  return res;
};

describe('/api/event-ranking?key= 控えていないイベントの回数制限', () => {
  beforeEach(() => {
    store = new Map();
    nicoCalls = 0;
    process.env.KV_REST_API_URL = 'https://kv.example';
    process.env.KV_REST_API_TOKEN = 't';
    vi.stubGlobal('fetch', vi.fn(async (/** @type {any} */ url, /** @type {any} */ init) => {
      if (String(url) !== 'https://kv.example') {
        nicoCalls += 1;
        return { ok: false };
      }
      const [op, key, value] = JSON.parse(init.body);
      /** @type {any} */
      let result = 'OK';
      if (op === 'GET') result = store.get(key) ?? null;
      else if (op === 'SET') store.set(key, value);
      else if (op === 'INCR') store.set(key, String((result = Number(store.get(key) || 0) + 1)));
      return { ok: true, json: async () => ({ result }) };
    }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
  });

  it('違うイベントを並べて叩かれても、送り元ごとに60回でニコニコへの問い合わせを止める', async () => {
    for (let i = 0; i < 60; i += 1) expect((await get(`fake-event-${i}`)).code).toBe(200);
    const over = await get('fake-event-60');
    expect(over.code).toBe(429);
    expect(Number(over.headers['Retry-After'])).toBeGreaterThan(0);
    expect(over.headers['Cache-Control']).toBe('no-store');
    expect(nicoCalls).toBe(60);
    expect((await get('fake-event-61', '203.0.113.2')).code).toBe(200); // ほかの人は止めない
  });

  it('控えているイベントは、上限を超えた送り元からも読める', async () => {
    store.set('evr:keys', JSON.stringify({ 'real-event': { lastReqAt: Date.now() } }));
    for (let i = 0; i < 61; i += 1) await get(`fake-event-${i}`);
    const r = await get('real-event');
    expect(r.code).toBe(200);
    expect(r.body.watched).toBe(true);
  });

  it('constructor のような名前を、控えているイベントと取り違えない', async () => {
    expect((await get('constructor')).body.watched).toBe(false);
  });
});
