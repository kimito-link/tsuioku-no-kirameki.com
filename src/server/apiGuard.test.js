import { describe, expect, it, vi } from 'vitest';
import { SERVER_ERROR_BODY, clientHash, clientRateLimit, isSharedKey, sendServerError } from './apiGuard.js';

const memUpstash = () => {
  const store = new Map();
  const fn = vi.fn(async ([op, key]) => {
    if (op === 'INCR') { const n = Number(store.get(key) || 0) + 1; store.set(key, n); return n; }
    return 'OK';
  });
  return { store, fn };
};

describe('apiGuard: 受け口の共通の守り(2026-12-05 API 安全点検)', () => {
  it('共有キーは一致したときだけ true・サーバーに鍵が無い/空/長さ違い/配列は false', () => {
    const env = { STATUS_INGEST_KEY: 'k-secret-123' };
    expect(isSharedKey({ 'x-share-key': 'k-secret-123' }, env)).toBe(true);
    expect(isSharedKey({ 'x-share-key': 'k-secret-12' }, env)).toBe(false);
    expect(isSharedKey({ 'x-share-key': 'k-secret-1234' }, env)).toBe(false);
    expect(isSharedKey({ 'x-share-key': '' }, env)).toBe(false);
    expect(isSharedKey({ 'x-share-key': ['k-secret-123'] }, env)).toBe(false);
    expect(isSharedKey({}, env)).toBe(false);
    expect(isSharedKey(undefined, env)).toBe(false);
    expect(isSharedKey({ 'x-share-key': '' }, {})).toBe(false);
    expect(isSharedKey({ 'x-share-key': 'anything' }, { STATUS_INGEST_KEY: '' })).toBe(false);
  });

  it('送信元ごとに数え、上限を超えたら止める(Retry-After つき)・別の送信元は別に数える', async () => {
    const u = memUpstash();
    const req = { headers: { 'x-forwarded-for': '1.1.1.1, 10.0.0.1' } };
    const nowMs = 3_600_000 * 10 + 1_000;
    for (let i = 0; i < 3; i++) {
      expect((await clientRateLimit({ req, bucket: 't', limit: 3, windowSec: 3600, upstash: u.fn, nowMs })).allow).toBe(true);
    }
    const ng = await clientRateLimit({ req, bucket: 't', limit: 3, windowSec: 3600, upstash: u.fn, nowMs });
    expect(ng.allow).toBe(false);
    expect(ng.retryAfterSec).toBe(3599);
    const other = { headers: { 'x-forwarded-for': '2.2.2.2' } };
    expect((await clientRateLimit({ req: other, bucket: 't', limit: 3, windowSec: 3600, upstash: u.fn, nowMs })).allow).toBe(true);
    // 次の窓では数え直し
    expect((await clientRateLimit({ req, bucket: 't', limit: 3, windowSec: 3600, upstash: u.fn, nowMs: nowMs + 3600_000 })).allow).toBe(true);
    // 初回だけ期限を付ける
    expect(u.fn.mock.calls.filter(([c]) => c[0] === 'EXPIRE').length).toBe(3);
    // IP はそのまま残さない
    expect([...u.store.keys()].some((k) => k.includes('1.1.1.1'))).toBe(false);
    expect(clientHash(req)).toMatch(/^[0-9a-f]{24}$/);
  });

  it('★Redis が読めないときは通す(守りの失敗で本物の利用者を止めない)', async () => {
    const r = await clientRateLimit({ req: { headers: {} }, bucket: 't', limit: 0, windowSec: 60, upstash: async () => { throw new Error('upstash 500'); } });
    expect(r.allow).toBe(true);
  });

  it('500 の本文には例外の文言を出さない', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    const res = { code: 0, body: undefined, status(c) { this.code = c; return { json: (b) => { res.body = b; } }; } };
    sendServerError(res, 'x', new Error('KV env missing'));
    log.mockRestore();
    expect(res.code).toBe(500);
    expect(res.body).toEqual(SERVER_ERROR_BODY);
    expect(JSON.stringify(res.body)).not.toContain('KV');
  });
});
