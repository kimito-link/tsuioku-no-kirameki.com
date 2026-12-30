import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import deviceHandler from '../../api/device.js';
import postHandler from '../../api/post.js';
import { phonePostKeys } from '../lib/phonePost.js';

/** Upstash REST を Map で模す(このテストで使う命令だけ)。 */
function mockUpstash(store) {
  return vi.fn(async (_url, init) => {
    const [op, key, ...rest] = JSON.parse(init.body);
    let result = 'OK';
    if (store.failOn === op) return { ok: false, status: 500, json: async () => ({}) };
    if (op === 'SET') {
      // SET key value [NX] [EX sec] — NX で既にあれば null(Upstash/Redis と同じ)。
      if (rest.includes('NX') && store.has(key)) result = null;
      else store.set(key, rest[0]);
    } else if (op === 'GET') result = store.get(key) ?? null;
    else if (op === 'DEL') {
      result = 0;
      for (const k of [key, ...rest]) if (store.delete(k)) result++;
    } else if (op === 'INCR') {
      result = Number(store.get(key) || 0) + 1;
      store.set(key, String(result));
    } else if (op === 'DECR') {
      result = Number(store.get(key) || 0) - 1;
      store.set(key, String(result));
    } else if (op === 'EXISTS') result = store.has(key) ? 1 : 0;
    else if (op === 'RPUSH') {
      const list = store.get(key) || [];
      list.push(...rest);
      store.set(key, list);
      result = list.length;
    } else if (op === 'LPOP') {
      const list = store.get(key) || [];
      const n = Number(rest[0] || 1);
      result = list.length ? list.splice(0, n) : null;
    } else if (op === 'HSET') {
      const h = store.get(key) || {};
      h[rest[0]] = rest[1];
      store.set(key, h);
    } else if (op === 'HGET') {
      result = (store.get(key) || {})[rest[0]] ?? null;
    } else if (op === 'HMGET') {
      const h = store.get(key) || {};
      result = rest.map((f) => h[f] ?? null);
    }
    return { ok: true, json: async () => ({ result }) };
  });
}
const mkRes = () => {
  const r = { code: 0, body: undefined, headers: {} };
  r.setHeader = (k, v) => { r.headers[k] = v; };
  r.status = (c) => { r.code = c; return { json: (b) => { r.body = b; }, end: () => {} }; };
  return r;
};
const call = async (h, req) => { const res = mkRes(); await h({ headers: {}, query: {}, ...req }, res); return res; };
const register = () => call(deviceHandler, { method: 'POST', headers: { 'x-forwarded-for': '1.2.3.4' } });
const owner = (c) => ({ 'x-device-id': c.deviceId, 'x-write-key': c.writeKey });
const ownerAct = (c, action, body) => call(postHandler, { method: 'POST', query: { action }, headers: owner(c), body });
const phonePost = (pk, body) => call(postHandler, { method: 'POST', headers: { 'x-post-key': pk }, body });
const phoneGet = (pk, query = {}) => call(postHandler, { method: 'GET', headers: { 'x-post-key': pk }, query });

describe('api/post: スマホからのコメントの受け渡し(v0.1.1734)', () => {
  let store; let logSpy;
  beforeEach(() => {
    store = new Map();
    vi.stubGlobal('fetch', mockUpstash(store));
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    process.env.KV_REST_API_URL = 'https://kv.example';
    process.env.KV_REST_API_TOKEN = 't';
  });
  afterEach(() => {
    vi.unstubAllGlobals(); logSpy.mockRestore(); vi.useRealTimers();
    delete process.env.KV_REST_API_URL; delete process.env.KV_REST_API_TOKEN; delete process.env.STATUS_INGEST_KEY;
  });

  it('★スマホが預けた1件を PC が取り出し、結果を返すとスマホに「PCが投稿した」が見える', async () => {
    const c = (await register()).body;
    const pk = (await ownerAct(c, 'enable')).body.postKey;
    expect(pk).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect((await phonePost(pk, { id: 'phone0001', text: ' わこつ ', lv: 'LV123' })).code).toBe(200);
    expect((await phoneGet(pk, { ids: 'phone0001' })).body.states).toEqual({ phone0001: 'queued' });

    const pulled = await ownerAct(c, 'pull');
    expect(pulled.body.items).toEqual([{ id: 'phone0001', text: 'わこつ', lv: 'lv123', at: expect.any(Number) }]);
    expect(pulled.body.active).toBe(true);
    expect((await ownerAct(c, 'pull')).body.items).toEqual([]); // 二度は出ない=二重投稿しない

    await ownerAct(c, 'ack', { id: 'phone0001', state: 'sent' });
    const g = await phoneGet(pk, { ids: 'phone0001' });
    expect(g.body.states).toEqual({ phone0001: 'sent' });
    expect(g.body.pcSeenAt).toBeGreaterThan(0);
  });

  it('★投稿用の鍵はハッシュだけ保存する・閲覧URLを知っているだけでは送れない', async () => {
    const c = (await register()).body;
    const pk = (await ownerAct(c, 'enable')).body.postKey;
    expect([...store.values()].some((v) => String(v).includes(pk))).toBe(false);
    expect((await phonePost(c.viewToken + 'xxxxxxxxxxxxxxxxxxxx', { id: 'phone0001', text: 'a', lv: 'lv1' })).code).toBe(401);
    expect((await phonePost('', { id: 'phone0001', text: 'a', lv: 'lv1' })).code).toBe(401);
  });

  it('★作り直すと古い鍵は使えない・OFF にすると送れない', async () => {
    const c = (await register()).body;
    const pk1 = (await ownerAct(c, 'enable')).body.postKey;
    const pk2 = (await ownerAct(c, 'enable')).body.postKey;
    expect((await phonePost(pk1, { id: 'phone0001', text: 'a', lv: 'lv1' })).code).toBe(401);
    expect((await phonePost(pk2, { id: 'phone0002', text: 'a', lv: 'lv1' })).code).toBe(200);
    await ownerAct(c, 'disable');
    expect((await phonePost(pk2, { id: 'phone0003', text: 'a', lv: 'lv1' })).code).toBe(401);
  });

  it('★閲覧URLを作り直す・同意 OFF(削除)でも、コメントの鍵は無効になる', async () => {
    const c = (await register()).body;
    const pk = (await ownerAct(c, 'enable')).body.postKey;
    await call(deviceHandler, { method: 'POST', query: { action: 'rotate' }, headers: owner(c) });
    expect((await phonePost(pk, { id: 'phone0001', text: 'a', lv: 'lv1' })).code).toBe(401);
    const pk2 = (await ownerAct(c, 'enable')).body.postKey;
    await call(deviceHandler, { method: 'DELETE', headers: owner(c) });
    expect((await phonePost(pk2, { id: 'phone0002', text: 'a', lv: 'lv1' })).code).toBe(401);
  });

  it('★20秒に9件目からは 429(連打で放送を荒らさない)', async () => {
    const c = (await register()).body;
    const pk = (await ownerAct(c, 'enable')).body.postKey;
    for (let i = 0; i < 8; i++) {
      expect((await phonePost(pk, { id: `phone000${i}`, text: `${i}`, lv: 'lv1' })).code).toBe(200);
    }
    const r = await phonePost(pk, { id: 'phone0009', text: '9', lv: 'lv1' });
    expect(r.code).toBe(429);
    expect(r.body.error).toBe('too_fast');
  });

  it('★空・長すぎ・lv 不正は預からない', async () => {
    const c = (await register()).body;
    const pk = (await ownerAct(c, 'enable')).body.postKey;
    expect((await phonePost(pk, { id: 'phone0001', text: '   ', lv: 'lv1' })).code).toBe(400);
    expect((await phonePost(pk, { id: 'phone0001', text: 'あ'.repeat(251), lv: 'lv1' })).code).toBe(400);
    expect((await phonePost(pk, { id: 'phone0001', text: 'a', lv: 'sm9' })).code).toBe(400);
  });

  it('★1分以上 PC が取りに来なかったものは投稿せず「時間切れ」にする', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-10-22T00:00:00Z'));
    const c = (await register()).body;
    const pk = (await ownerAct(c, 'enable')).body.postKey;
    await phonePost(pk, { id: 'phone0001', text: 'おそい', lv: 'lv1' });
    vi.setSystemTime(new Date('2026-10-22T00:01:30Z'));
    expect((await ownerAct(c, 'pull')).body.items).toEqual([]);
    expect((await phoneGet(pk, { ids: 'phone0001' })).body.states).toEqual({ phone0001: 'failed:stale' });
  });

  it('PC の照合: 鍵が違えば 401・共有キーなら x-view-token の送り先で動く', async () => {
    expect((await call(postHandler, { method: 'POST', query: { action: 'pull' }, headers: { 'x-device-id': 'x'.repeat(22), 'x-write-key': 'y'.repeat(43) } })).code).toBe(401);
    process.env.STATUS_INGEST_KEY = 'devkey';
    const shared = { 'x-share-key': 'devkey', 'x-view-token': 'mytoken123' };
    const en = await call(postHandler, { method: 'POST', query: { action: 'enable' }, headers: shared });
    expect(en.code).toBe(200);
    await phonePost(en.body.postKey, { id: 'phone0001', text: 'hi', lv: 'lv1' });
    const pulled = await call(postHandler, { method: 'POST', query: { action: 'pull' }, headers: shared });
    expect(pulled.body.items.map((i) => i.id)).toEqual(['phone0001']);
    expect((await call(postHandler, { method: 'POST', query: { action: 'pull' }, headers: { ...shared, 'x-share-key': 'bad' } })).code).toBe(401);
  });

  it('★記録に本文・鍵を書かない', async () => {
    const c = (await register()).body;
    const pk = (await ownerAct(c, 'enable')).body.postKey;
    await phonePost(pk, { id: 'phone0001', text: 'ひみつの本文', lv: 'lv1' });
    await ownerAct(c, 'pull');
    const logged = logSpy.mock.calls.map((a) => String(a[0])).join('\n');
    expect(logged).not.toContain('ひみつの本文');
    expect(logged).not.toContain(pk);
  });
});

describe('api/post: 失敗した投稿は1日の上限に数えない・同じ番号の二度送りは1回だけ預ける', () => {
  let store; let logSpy;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T12:00:00Z'));
    store = new Map();
    vi.stubGlobal('fetch', mockUpstash(store));
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    process.env.KV_REST_API_URL = 'https://kv.example';
    process.env.KV_REST_API_TOKEN = 't';
  });
  afterEach(() => {
    vi.unstubAllGlobals(); vi.restoreAllMocks(); logSpy.mockRestore(); vi.useRealTimers();
    delete process.env.KV_REST_API_URL; delete process.env.KV_REST_API_TOKEN;
  });

  const daily = (c) => Number(store.get(phonePostKeys.daily(c.viewToken, Date.now())) || 0);
  const queued = (c) => (store.get(phonePostKeys.queue(c.viewToken)) || []).length;
  const setup = async () => {
    const c = (await register()).body;
    const pk = (await ownerAct(c, 'enable')).body.postKey;
    return { c, pk };
  };

  it('★待ち行列に置けなかった(保存先の失敗)ら 500・1日の上限も20秒の枠も減らない・同じ番号で送り直せる', async () => {
    const { c, pk } = await setup();
    store.failOn = 'RPUSH';
    expect((await phonePost(pk, { id: 'phone0001', text: 'わこつ', lv: 'lv1' })).code).toBe(500);
    store.failOn = null;
    expect(daily(c)).toBe(0);
    expect(Number(store.get(phonePostKeys.rate(c.viewToken, Date.now())) || 0)).toBe(0);
    const again = await phonePost(pk, { id: 'phone0001', text: 'わこつ', lv: 'lv1' });
    expect(again.code).toBe(200);
    expect(queued(c)).toBe(1);
    expect(daily(c)).toBe(1);
  });

  it('★待ち行列に入った後の記録だけ失敗したら「預かった」と答える(500 で送り直させて二重にしない)', async () => {
    const { c, pk } = await setup();
    store.failOn = 'HSET';
    const r = await phonePost(pk, { id: 'phone0001', text: 'わこつ', lv: 'lv1' });
    store.failOn = null;
    expect(r.code).toBe(200);
    expect((await phonePost(pk, { id: 'phone0001', text: 'わこつ', lv: 'lv1' })).code).toBe(200);
    expect(queued(c)).toBe(1);
    expect(daily(c)).toBe(1);
  });

  it('★送りすぎ(429 too_fast)で断った分は1日の上限に数えない', async () => {
    const { c, pk } = await setup();
    for (let i = 0; i < 8; i++) await phonePost(pk, { id: `phone000${i}`, text: `${i}`, lv: 'lv1' });
    expect(daily(c)).toBe(8);
    for (let i = 0; i < 5; i++) {
      expect((await phonePost(pk, { id: `phonex00${i}`, text: 'x', lv: 'lv1' })).code).toBe(429);
    }
    expect(daily(c)).toBe(8);
    // 断った番号は「預かった」扱いにしない=次の枠で同じ番号を送れば預かる。
    vi.setSystemTime(new Date('2026-12-28T12:00:30Z'));
    expect((await phonePost(pk, { id: 'phonex000', text: 'x', lv: 'lv1' })).code).toBe(200);
    expect(daily(c)).toBe(9);
  });

  it('★PC が投稿できなかった(ack failed)ものは1日の上限から戻す・二度 ack しても1回だけ・sent は戻さない', async () => {
    const { c, pk } = await setup();
    await phonePost(pk, { id: 'phone0001', text: 'a', lv: 'lv1' });
    await phonePost(pk, { id: 'phone0002', text: 'b', lv: 'lv1' });
    expect(daily(c)).toBe(2);
    await ownerAct(c, 'pull');
    await ownerAct(c, 'ack', { id: 'phone0001', state: 'failed', reason: 'no_tab' });
    expect(daily(c)).toBe(1);
    await ownerAct(c, 'ack', { id: 'phone0001', state: 'failed', reason: 'no_tab' });
    expect(daily(c)).toBe(1);
    await ownerAct(c, 'ack', { id: 'phone0002', state: 'sent' });
    expect(daily(c)).toBe(1);
    // 預かっていない番号の ack では減らない(数を勝手に戻せない)。
    await ownerAct(c, 'ack', { id: 'phone9999', state: 'failed', reason: 'no_tab' });
    expect(daily(c)).toBe(1);
  });

  it('★時間切れで投稿しなかったものも1日の上限から戻す', async () => {
    const { c, pk } = await setup();
    await phonePost(pk, { id: 'phone0001', text: 'おそい', lv: 'lv1' });
    expect(daily(c)).toBe(1);
    vi.setSystemTime(new Date('2026-12-28T12:01:30Z'));
    expect((await ownerAct(c, 'pull')).body.items).toEqual([]);
    expect(daily(c)).toBe(0);
  });

  it('★同じ番号を2回送っても(通信が切れて送り直し)1回だけ預け、同じ答えを返す・上限は1回分', async () => {
    const { c, pk } = await setup();
    const first = await phonePost(pk, { id: 'phone0001', text: 'わこつ', lv: 'lv1' });
    vi.setSystemTime(new Date('2026-12-28T12:00:05Z'));
    const second = await phonePost(pk, { id: 'phone0001', text: 'わこつ', lv: 'lv1' });
    expect(first.code).toBe(200);
    expect(second.code).toBe(200);
    expect(second.body).toEqual(first.body);
    expect(queued(c)).toBe(1);
    expect(daily(c)).toBe(1);
    const pulled = await ownerAct(c, 'pull');
    expect(pulled.body.items.map((i) => i.id)).toEqual(['phone0001']);
    // PC が取り出した後に届いた送り直しも、もう一度は預けない(二重投稿しない)。
    expect((await phonePost(pk, { id: 'phone0001', text: 'わこつ', lv: 'lv1' })).code).toBe(200);
    expect((await ownerAct(c, 'pull')).body.items).toEqual([]);
    expect((await phoneGet(pk, { ids: 'phone0001' })).body.states).toEqual({ phone0001: 'taken' });
  });

  it('★429 になる1本目の処理中に同じ番号の送り直しが来ても、送り直しは成功扱いにならず、1本目と同じ 429 を受け取る', async () => {
    const { pk } = await setup();
    for (let i = 0; i < 8; i++) await phonePost(pk, { id: `phone000${i}`, text: `${i}`, lv: 'lv1' });
    const base = globalThis.fetch;
    let release;
    const gate = new Promise((r) => { release = r; });
    let held = false;
    vi.stubGlobal('fetch', async (url, init) => {
      const cmd = JSON.parse(init.body);
      if (!held && cmd[0] === 'INCR' && String(cmd[1]).startsWith('post:rl:')) {
        held = true;
        await gate;
      }
      return base(url, init);
    });
    const first = phonePost(pk, { id: 'phoneRETRY', text: 'もう一回', lv: 'lv1' });
    for (let i = 0; i < 200 && !held; i++) await Promise.resolve();
    const retryP = phonePost(pk, { id: 'phoneRETRY', text: 'もう一回', lv: 'lv1' });
    for (let i = 0; i < 50; i++) await Promise.resolve();
    release();
    await vi.advanceTimersByTimeAsync(200);
    const [f, retry] = await Promise.all([first, retryP]);
    expect(held).toBe(true);
    expect(f.code).toBe(429);
    expect(retry.code).toBe(429);
  });

  it('★同じ番号が同時に2本届いても1回だけ預ける', async () => {
    const { c, pk } = await setup();
    const both = Promise.all([
      phonePost(pk, { id: 'phone0001', text: 'わこつ', lv: 'lv1' }),
      phonePost(pk, { id: 'phone0001', text: 'わこつ', lv: 'lv1' })
    ]);
    await vi.advanceTimersByTimeAsync(500);
    const [a, b] = await both;
    expect([a.code, b.code]).toEqual([200, 200]);
    expect(queued(c)).toBe(1);
    expect(daily(c)).toBe(1);
  });

  it('★0.1.2631 と同じ形(本文が JSON 文字列・番号は毎回別)は今までどおり1件ずつ預かる', async () => {
    const { c, pk } = await setup();
    for (const id of ['a1b2c3d4e5f6a1b2c3d4e5f6', 'f6e5d4c3b2a1f6e5d4c3b2a1']) {
      const r = await call(postHandler, {
        method: 'POST',
        headers: { 'x-post-key': pk, 'content-type': 'application/json' },
        body: JSON.stringify({ id, text: '888', lv: 'lv349999999' })
      });
      expect(r.code).toBe(200);
      expect(r.body).toEqual({ ok: true, at: expect.any(Number) });
    }
    expect(queued(c)).toBe(2);
    expect(daily(c)).toBe(2);
    const pulled = await ownerAct(c, 'pull');
    expect(pulled.body.items).toHaveLength(2);
    // 0.1.2631 の PC の ack(本文は JSON 文字列)もそのまま通る。
    const ack = await call(postHandler, {
      method: 'POST', query: { action: 'ack' }, headers: owner(c),
      body: JSON.stringify({ id: 'a1b2c3d4e5f6a1b2c3d4e5f6', state: 'sent' })
    });
    expect(ack.code).toBe(200);
    expect(ack.body).toEqual({ ok: true });
  });
});

describe('api/post: 処理中の同じ番号は、実時間で待ち、放置された印は二重にせず回復する', () => {
  let store; let logSpy;
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T12:00:00Z'));
    store = new Map();
    vi.stubGlobal('fetch', mockUpstash(store));
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
    process.env.KV_REST_API_URL = 'https://kv.example';
    process.env.KV_REST_API_TOKEN = 't';
  });
  afterEach(() => {
    vi.unstubAllGlobals(); vi.restoreAllMocks(); logSpy.mockRestore(); vi.useRealTimers();
    delete process.env.KV_REST_API_URL; delete process.env.KV_REST_API_TOKEN;
  });
  const daily = (c) => Number(store.get(phonePostKeys.daily(c.viewToken, Date.now())) || 0);
  const queued = (c) => (store.get(phonePostKeys.queue(c.viewToken)) || []).length;
  const setup = async () => {
    const c = (await register()).body;
    const pk = (await ownerAct(c, 'enable')).body.postKey;
    return { c, pk };
  };

  it('1本目が成功するまで待つ送り直しは、保存先を連打せず、同じ at で 200 を返し、1回だけ預ける', async () => {
    const { c, pk } = await setup();
    const base = globalThis.fetch;
    let release;
    const gate = new Promise((r) => { release = r; });
    let held = false;
    let dupGets = 0;
    vi.stubGlobal('fetch', async (url, init) => {
      const cmd = JSON.parse(init.body);
      if (cmd[0] === 'GET' && String(cmd[1]).startsWith('post:dup:')) dupGets += 1;
      if (!held && cmd[0] === 'INCR' && String(cmd[1]).startsWith('post:rl:')) {
        held = true;
        await gate;
      }
      return base(url, init);
    });
    const first = phonePost(pk, { id: 'phoneOK001', text: '成功', lv: 'lv1' });
    for (let i = 0; i < 200 && !held; i++) await Promise.resolve();
    const retryP = phonePost(pk, { id: 'phoneOK001', text: '成功', lv: 'lv1' });
    await vi.advanceTimersByTimeAsync(300);
    const getsWhileWaiting = dupGets;
    release();
    await vi.advanceTimersByTimeAsync(300);
    const [f, retry] = await Promise.all([first, retryP]);
    expect(held).toBe(true);
    expect(f.code).toBe(200);
    expect(retry.code).toBe(200);
    expect(retry.body.at).toBe(f.body.at);
    expect(queued(c)).toBe(1);
    expect(daily(c)).toBe(1);
    expect(getsWhileWaiting).toBeLessThanOrEqual(8);
  });

  it('1本目が待ちの上限まで終わらなければ、送り直しは 503 で、あとから預け直さない', async () => {
    const { c, pk } = await setup();
    const base = globalThis.fetch;
    let release;
    const gate = new Promise((r) => { release = r; });
    let held = false;
    vi.stubGlobal('fetch', async (url, init) => {
      const cmd = JSON.parse(init.body);
      if (!held && cmd[0] === 'INCR' && String(cmd[1]).startsWith('post:rl:')) {
        held = true;
        await gate;
      }
      return base(url, init);
    });
    const first = phonePost(pk, { id: 'phoneWAIT1', text: '待つ', lv: 'lv1' });
    for (let i = 0; i < 200 && !held; i++) await Promise.resolve();
    const retryP = phonePost(pk, { id: 'phoneWAIT1', text: '待つ', lv: 'lv1' });
    await vi.advanceTimersByTimeAsync(6_000);
    const retry = await retryP;
    expect(retry.code).toBe(503);
    release();
    await vi.advanceTimersByTimeAsync(100);
    const f = await first;
    expect(f.code).toBe(200);
    expect(queued(c)).toBe(1);
    expect(daily(c)).toBe(1);
  });

  it('処理中の印のまま放置された番号は、状態が無ければあとから1回だけ預かれる', async () => {
    const { c, pk } = await setup();
    store.set(phonePostKeys.dup(c.viewToken, 'phoneDEAD1'), `pending:${Date.now() - 60_000}`);
    const retry = await phonePost(pk, { id: 'phoneDEAD1', text: '放置', lv: 'lv1' });
    expect(retry.code).toBe(200);
    expect(queued(c)).toBe(1);
    expect(daily(c)).toBe(1);
  });

  it('預かったあとの時刻の書き込みが失敗しても、送り直しは成功の答えを返し、二重に預けない', async () => {
    const { c, pk } = await setup();
    const base = globalThis.fetch;
    vi.stubGlobal('fetch', async (url, init) => {
      const cmd = JSON.parse(init.body);
      if (cmd[0] === 'SET' && String(cmd[1]).startsWith('post:dup:') && /^[0-9]+$/.test(String(cmd[2]))) {
        return { ok: false, status: 500, json: async () => ({}) };
      }
      return base(url, init);
    });
    const first = await phonePost(pk, { id: 'phoneMARK1', text: '印', lv: 'lv1' });
    expect(first.code).toBe(200);
    expect(queued(c)).toBe(1);
    const retry = await phonePost(pk, { id: 'phoneMARK1', text: '印', lv: 'lv1' });
    expect(retry.code).toBe(200);
    expect(queued(c)).toBe(1);
    expect(daily(c)).toBe(1);
  });
});
