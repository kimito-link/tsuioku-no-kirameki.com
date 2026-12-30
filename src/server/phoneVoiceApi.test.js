import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import deviceHandler from '../../api/device.js';
import statusHandler from '../../api/status.js';

/** Upstash REST を Map で模す(文字列・リスト・期限)。 */
function mockUpstash(store, ttl) {
  return vi.fn(async (_url, init) => {
    const [op, key, ...rest] = JSON.parse(init.body);
    let result = 'OK';
    if (op === 'SET') {
      store.set(key, rest[0]);
      if (rest[1] === 'EX') ttl.set(key, Number(rest[2]));
    } else if (op === 'GET') result = store.get(key) ?? null;
    else if (op === 'EXISTS') result = [key, ...rest].filter((k) => store.has(k)).length;
    else if (op === 'INCR') {
      result = Number(store.get(key) || 0) + 1;
      store.set(key, String(result));
    } else if (op === 'EXPIRE') ttl.set(key, Number(rest[0]));
    else if (op === 'LPUSH') {
      const l = store.get(key) || [];
      l.unshift(rest[0]);
      store.set(key, l);
      result = l.length;
    } else if (op === 'LTRIM') store.set(key, (store.get(key) || []).slice(Number(rest[0]), Number(rest[1]) + 1));
    else if (op === 'LRANGE') result = (store.get(key) || []).slice(Number(rest[0]), Number(rest[1]) + 1);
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
const auth = (c) => ({ 'x-device-id': c.deviceId, 'x-write-key': c.writeKey });
const sendVoice = (headers, body) => call(statusHandler, { method: 'POST', query: { action: 'voice' }, headers, body });
const getVoice = (v, after = '', extra = {}) => call(statusHandler, { method: 'GET', query: { v, action: 'voice', after, ...extra } });

describe('api/status ?action=voice: スマホの読み上げ(v0.1.1740)', () => {
  let store; let ttl; let logSpy; let c;
  beforeEach(async () => {
    store = new Map(); ttl = new Map();
    vi.stubGlobal('fetch', mockUpstash(store, ttl));
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    process.env.KV_REST_API_URL = 'https://kv.example';
    process.env.KV_REST_API_TOKEN = 't';
    c = (await call(deviceHandler, { method: 'POST', headers: { 'x-forwarded-for': '1.2.3.4' } })).body;
  });
  afterEach(() => {
    vi.unstubAllGlobals(); logSpy.mockRestore();
    delete process.env.KV_REST_API_URL; delete process.env.KV_REST_API_TOKEN;
    delete process.env.STATUS_INGEST_KEY; delete process.env.PHONE_VOICE_DAILY_LIMIT;
  });

  it('★2026-12-05: 中身の無いトークンでは「声がほしい」「見ている」の目印を書かない(鍵なしで Redis に書かせない)', async () => {
    const bogus = 'z'.repeat(32);
    await getVoice(bogus);
    expect(store.has(`voice:want:${bogus}`)).toBe(false);
    expect((await call(statusHandler, { method: 'GET', query: { v: bogus } })).code).toBe(404);
    expect(store.has(`status:viewing:${bogus}`)).toBe(false);
  });

  it('★スマホが声を取りに来ると、PC への返事が voiceWanted:true になる(目印は30秒)・ふつうの取得では立たない', async () => {
    expect((await call(statusHandler, { method: 'POST', headers: auth(c), body: { a: 1 } })).body.voiceWanted).toBe(false);
    await call(statusHandler, { method: 'GET', query: { v: c.viewToken } });
    expect(store.has(`voice:want:${c.viewToken}`)).toBe(false);
    await getVoice(c.viewToken);
    expect(ttl.get(`voice:want:${c.viewToken}`)).toBe(30);
    expect((await call(statusHandler, { method: 'POST', headers: auth(c), body: { a: 1 } })).body.voiceWanted).toBe(true);
  });

  it('★利用者の鍵で送った声は、自分の閲覧トークンにだけ入り、2分で消える・20件で切る', async () => {
    for (let i = 1; i <= 22; i++) expect((await sendVoice(auth(c), { no: i, ogg: 'T2dnUw==', v: 'othertoken123' })).code).toBe(200);
    expect(store.has('voice:list:othertoken123')).toBe(false);
    expect(ttl.get(`voice:list:${c.viewToken}`)).toBe(120);
    const g = await getVoice(c.viewToken, '19');
    expect(g.body.clips.map((x) => x.no)).toEqual(['20', '21', '22']);
    expect((await getVoice(c.viewToken)).body.clips).toHaveLength(20);
  });

  it('★鍵が違う・形が違う声は受けない', async () => {
    expect((await sendVoice({ ...auth(c), 'x-write-key': 'x'.repeat(43) }, { no: 1, ogg: 'AA==' })).code).toBe(401);
    expect((await sendVoice({}, { no: 1, ogg: 'AA==' })).code).toBe(401);
    expect((await sendVoice(auth(c), { no: 1, ogg: '<script>' })).code).toBe(400);
    expect((await sendVoice({ ...auth(c), 'content-length': '200000' }, { no: 1, ogg: 'AA==' })).code).toBe(413);
  });

  it('共有キーでも送れる(書き込み先は body.v)', async () => {
    process.env.STATUS_INGEST_KEY = 'k';
    expect((await sendVoice({ 'x-share-key': 'k' }, { no: 3, ogg: 'AA==', v: 'tokentoken123' })).code).toBe(200);
    expect((await getVoice('tokentoken123')).body.clips).toEqual([{ no: '3', ogg: 'AA==' }]);
  });

  it('1日の上限を超えたら 429', async () => {
    process.env.PHONE_VOICE_DAILY_LIMIT = '2';
    await sendVoice(auth(c), { no: 1, ogg: 'AA==' });
    await sendVoice(auth(c), { no: 2, ogg: 'AA==' });
    expect((await sendVoice(auth(c), { no: 3, ogg: 'AA==' })).code).toBe(429);
  });
  // 2026-12-28: 声の列はトークンごとに1本で番組の区別が無く、PC が次の番組へ移っても前の番組の声が混ざって返っていた。
  //   新しい拡張は声に番組(lv)を付けて送る(無くてもよい)。返すときは、いちばん新しい声の番組だけにそろえる。
  describe('番組ごとに分ける(2026-12-28)', () => {
    const A = 'lv350000001';
    const B = 'lv350000002';
    const nos = (r) => r.body.clips.map((x) => x.no);

    it('★番組 A の声のあとに番組 B の声が来たら、B を読むスマホ(番組を言わない今のスマホも)には A の声を返さない', async () => {
      for (const no of [500, 501, 502]) expect((await sendVoice(auth(c), { no, ogg: 'T2dnUw==', lv: A })).code).toBe(200);
      for (const no of [1, 2]) expect((await sendVoice(auth(c), { no, ogg: 'T2dnUw==', lv: B })).code).toBe(200);
      expect(nos(await getVoice(c.viewToken))).toEqual(['1', '2']);
      expect(nos(await getVoice(c.viewToken, '1'))).toEqual(['2']);
      expect(nos(await getVoice(c.viewToken, '', { lv: B }))).toEqual(['1', '2']);
      expect(nos(await getVoice(c.viewToken, '', { lv: B.toUpperCase() }))).toEqual(['1', '2']);
      // 返す形は今までどおり { no, ogg } だけ。
      expect((await getVoice(c.viewToken)).body.clips[0]).toEqual({ no: '1', ogg: 'T2dnUw==' });
    });

    it('B の声がまだ1件も無い間は、A の声を今までどおり返す(切り替えの判断はスマホの今の仕組みのまま)', async () => {
      for (const no of [500, 501]) await sendVoice(auth(c), { no, ogg: 'T2dnUw==', lv: A });
      expect(nos(await getVoice(c.viewToken))).toEqual(['500', '501']);
    });

    it('A と B で同じ番号があっても、B の声だけを返す(前の番組の番号に邪魔されない)', async () => {
      for (const no of [41, 42, 43]) await sendVoice(auth(c), { no, ogg: 'QUFB', lv: A });
      for (const no of [41, 42]) await sendVoice(auth(c), { no, ogg: 'QkJC', lv: B });
      expect((await getVoice(c.viewToken)).body.clips).toEqual([{ no: '41', ogg: 'QkJC' }, { no: '42', ogg: 'QkJC' }]);
    });

    it('★0.1.2631 の形({no, ogg}・番組なし)の声は今までと同じに預かって返す(番組を言うスマホにも)', async () => {
      for (const no of [500, 501, 1, 2]) expect((await sendVoice(auth(c), { no, ogg: 'T2dnUw==' })).code).toBe(200);
      expect(store.get(`voice:list:${c.viewToken}`)[0]).toBe('{"no":"2","ogg":"T2dnUw=="}');
      expect(nos(await getVoice(c.viewToken))).toEqual(['1', '2', '500', '501']);
      expect(nos(await getVoice(c.viewToken, '', { lv: B }))).toEqual(['1', '2', '500', '501']);
      expect(nos(await getVoice(c.viewToken, '2'))).toEqual(['500', '501']);
    });

    it('番組の印がおかしくても声は受ける(印だけ捨てる)・共有キーでも番組を付けられる', async () => {
      expect((await sendVoice(auth(c), { no: 1, ogg: 'AA==', lv: '<script>' })).code).toBe(200);
      expect((await sendVoice(auth(c), { no: 2, ogg: 'AA==', lv: 'l'.repeat(200) })).code).toBe(200);
      expect((await sendVoice(auth(c), { no: 3, ogg: 'AA==', lv: 12345 })).code).toBe(200);
      expect(store.get(`voice:list:${c.viewToken}`)).toEqual(['{"no":"3","ogg":"AA=="}', '{"no":"2","ogg":"AA=="}', '{"no":"1","ogg":"AA=="}']);
      process.env.STATUS_INGEST_KEY = 'k';
      await sendVoice({ 'x-share-key': 'k' }, { no: 9, ogg: 'AA==', v: 'tokentoken123', lv: A });
      await sendVoice({ 'x-share-key': 'k' }, { no: 1, ogg: 'AA==', v: 'tokentoken123', lv: B });
      expect(nos(await getVoice('tokentoken123'))).toEqual(['1']);
    });

    it('番組を言うスマホは、その番組の声だけを受け取る', async () => {
      await sendVoice(auth(c), { no: 7, ogg: 'AA==', lv: A });
      await sendVoice(auth(c), { no: 1, ogg: 'AA==', lv: B });
      expect(nos(await getVoice(c.viewToken, '', { lv: A }))).toEqual(['7']);
    });
  });
});
