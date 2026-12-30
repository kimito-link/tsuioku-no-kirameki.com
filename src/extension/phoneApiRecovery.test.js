import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import post from '../../api/post.js';
import status from '../../api/status.js';
import ranking, { collectSingle } from '../../api/live-ranking.js';
import recent from '../../api/live-recent-comments.js';
import { clearReadCache } from '../server/upstashReadCache.js';
import { phonePostKeys } from '../lib/phonePost.js';
import { deviceKeys } from '../lib/deviceAuth.js';

const token = 'phone-test';
const lv = 'lv123456';
const headers = { 'x-share-key': 'test', 'x-view-token': token };
const comments = 'live:comments:latest';
const db = new Map();
let fail;
let html;

async function call(handler, req) {
  const res = {
    headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.code = code; return this; },
    json(body) { this.body = body; },
    end() {}
  };
  await handler({ method: 'POST', headers, query: {}, ...req }, res);
  return res;
}

beforeEach(() => {
  clearReadCache();
  db.clear();
  fail = () => false;
  vi.stubEnv('KV_REST_API_URL', 'https://kv.example');
  vi.stubEnv('KV_REST_API_TOKEN', 'test');
  vi.stubEnv('STATUS_INGEST_KEY', 'test');
  vi.stubGlobal('WebSocket', class {});
  vi.spyOn(console, 'log').mockImplementation(() => {});
  vi.stubGlobal('fetch', vi.fn(async (url, init) => {
    if (url.startsWith('https://live.nicovideo.jp/watch/')) return { ok: true, text: async () => html };
    if (url !== 'https://kv.example') return { ok: false };
    const [op, key, value] = JSON.parse(init.body);
    if (fail(op, key)) return { ok: false, status: 503 };
    let result = 'OK';
    if (op === 'SET') db.set(key, value);
    if (op === 'GET') result = db.get(key) ?? null;
    if (op === 'DEL') result = Number(db.delete(key));
    if (op === 'EXISTS') result = Number(db.has(key));
    if (op === 'LPOP') result = db.get(key)?.splice(0, Number(value)) || null;
    return { ok: true, json: async () => ({ result }) };
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('スマホの投稿と画面の再取得', () => {
  it.each(['HSET', 'EXPIRE', 'EXISTS'])('取り出し後に %s が失敗しても期限内の投稿を一度だけ渡す', async (op) => {
    const item = { id: 'phone0001', lv, text: 'こんにちは', at: Date.now() };
    const expired = { ...item, id: 'phone0002', at: item.at - 90_000 };
    db.set(phonePostKeys.queue(token), [expired, item].map((r) => JSON.stringify(r)));
    fail = (cmd) => cmd === op;
    const pull = () => call(post, { query: { action: 'pull' } });
    expect(await pull()).toMatchObject({ code: 200, body: { items: [item], active: false } });
    fail = () => false;
    expect((await pull()).body.items).toEqual([]);
  });

  it('新版の ETag だけ保存できなかったときも旧版への問い合わせに新しい配信を返す', async () => {
    const send = (liveId) => call(status, { body: { laneMirror: { liveId } } });
    const read = (etag) => call(status, { method: 'GET', query: { v: token }, headers: { 'if-none-match': etag } });
    await send(lv);
    const first = await read('');
    expect((await read(first.headers.ETag)).code).toBe(304);
    fail = (op, key) => op === 'SET' && key === deviceKeys.etag(token);
    expect((await send('lv987654')).code).toBe(200);
    expect(await read(first.headers.ETag)).toMatchObject({ code: 200, body: { data: { laneMirror: { liveId: 'lv987654' } } } });
  });
});

describe('公開ランキングの集計と終了判定', () => {
  const ingest = (body) => call(ranking, { query: { ingest: 'comments' }, body });
  const valid = { lives: 1, ok_n: 1, byLive: { [lv]: { rankers: [{ uid: '31', count: 3 }], comments: 3 } } };

  it.each([
    { byLive: {} },
    { lives: 0, ok_n: 0, byLive: [] },
    { lives: -1, ok_n: 0, byLive: {} },
    { ...valid, byLive: { [lv]: { rankers: [null] } } },
    { ...valid, byLive: { [lv]: { rankers: null } } },
    { ...valid, byLive: { [lv]: [] } }
  ])('集計の形が壊れたら前回の順位を消さない %#', async (body) => {
    expect((await ingest(valid)).code).toBe(200);
    const previous = db.get(comments);
    const response = await ingest(body);
    expect(db.get(comments)).toBe(previous);
    expect(response.code).toBeGreaterThanOrEqual(400);
  });

  it('次の集計に使う名簿が配列に崩れても前回の続きは消さない', async () => {
    const state = (uids) => ({ byLive: { [lv]: { uids, maxNo: 10 } } });
    await ingest({ ...valid, state: state({ 31: { count: 3 } }) });
    const previous = db.get('live:comments:state');
    expect(JSON.parse(previous).byLive[lv].uids['31'].count).toBe(3);
    await ingest({ ...valid, state: state([]) });
    expect(db.get('live:comments:state')).toBe(previous);
  });

  it('順位の壊れた行だけを除き、正常な行と集計済みの空欄を残す', async () => {
    const byLive = { [lv]: { rankers: [null, { uid: '31', count: 3 }] }, lv987654: { rankers: [] } };
    expect((await ingest({ lives: 2, ok_n: 2, byLive })).code).toBe(200);
    expect(JSON.parse(db.get(comments)).byLive).toMatchObject({
      [lv]: { rankers: [{ uid: '31', count: 3 }] }, lv987654: { rankers: [] }
    });
  });

  it('配信ゼロと明記した集計は保存する', async () => {
    expect((await ingest({ lives: 0, ok_n: 0, byLive: {} })).code).toBe(200);
    expect(JSON.parse(db.get(comments)).lives).toBe(0);
  });

  const watch = (program) => '<meta property="og:title" content="番組"><script id="embedded-data" data-props="'
    + JSON.stringify({ program }).replaceAll('"', '&quot;') + '"></script>';

  it('番組の状態が読めないときは単独の順位表を終了扱いにしない', async () => {
    html = watch({ beginTime: 1700000000 });
    expect(await collectSingle(lv)).toMatchObject({ ok: false, code: 502 });
  });

  it('予約中の番組は状態が読めているので、これまで通り順位表を返す', async () => {
    html = watch({ status: 'RELEASED' });
    expect(await collectSingle(lv)).toMatchObject({ ok: true, live: { onAir: false } });
  });

  it.each([['ON_AIR', true], ['RELEASED', false], ['ENDED', false]])('番組情報が直下にあるページでも状態を読む (%s)', async (status, onAir) => {
    html = '<meta property="og:title" content="番組"><script id="embedded-data" data-props="'
      + JSON.stringify({ status, supplierType: 'user' }).replaceAll('"', '&quot;') + '"></script>';
    expect(await collectSingle(lv)).toMatchObject({ ok: true, live: { onAir } });
  });

  it('別の項目の放送中表示で終了番組を配信中に戻さない', async () => {
    html = watch({ status: 'ENDED', related: { status: 'ON_AIR' } });
    expect(await collectSingle(lv)).toMatchObject({ ok: true, live: { onAir: false } });
  });

  it.each([['ON_AIR', 502], [undefined, 502], ['ENDED', 410]])('直近の発言の接続先が無いときは終了の明記を確かめる (%s)', async (state, code) => {
    await ingest(valid);
    html = watch({ status: state });
    expect((await call(recent, { body: { lv, uid: '31' } })).code).toBe(code);
  });
});
