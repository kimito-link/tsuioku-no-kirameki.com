import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import deviceHandler from '../../api/device.js';
import statusHandler from '../../api/status.js';
import { createPhoneVoice } from '../../app/live-view-voice.js';

// 2026-12-25: サーバーの声はトークンごとに1本の列で、配信の区別が無い(番号は配信ごとに1から数え直す)。
//   PC が別の配信に移ると、前の配信の大きい番号の声がしばらく残り、スマホは最初の取得でその番号を
//   「最後の番号」として覚えるため、新しい配信の声(小さい番号)を読まなくなっていた。
//   本物のサーバーの受け口(api/status.js)と本物のスマホの読み上げ(app/live-view-voice.js)で確かめる。

/** Upstash REST を Map で模す(phoneVoiceApi.test.js と同じ)。 */
function mockUpstash(store) {
  return vi.fn(async (_url, init) => {
    const [op, key, ...rest] = JSON.parse(init.body);
    let result = 'OK';
    if (op === 'SET') store.set(key, rest[0]);
    else if (op === 'GET') result = store.get(key) ?? null;
    else if (op === 'EXISTS') result = [key, ...rest].filter((k) => store.has(k)).length;
    else if (op === 'INCR') {
      result = Number(store.get(key) || 0) + 1;
      store.set(key, String(result));
    } else if (op === 'LPUSH') {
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

/** 鳴らすと少し後に鳴り終わる音(順番に全部鳴る)。 */
class Ctx {
  state = 'running';
  destination = {};
  resume() {}
  createBuffer() { return {}; }
  createBufferSource() {
    const src = { connect() {}, onended: null, start() { setTimeout(() => src.onended && src.onended(), 0); } };
    return src;
  }
  decodeAudioData(_b, ok) { ok({ duration: 1 }); }
}
const flush = async () => { for (let i = 0; i < 5; i += 1) await new Promise((r) => setTimeout(r, 0)); };

const OLD_LV = 'lv300000001';
const NEW_LV = 'lv300000002';
/** PC が送るまとめ(コメント鏡の配信と行)。 */
const snap = (liveId, nos) => ({ phoneVoice: 'ok', commentTimelineMirror: { liveId, rows: nos.map((no) => ({ no: String(no), text: `c${no}` })) } });

describe('スマホの読み上げは、PC が別の配信に移っても新しい配信の声を読む', () => {
  let store; let c; let logSpy;
  beforeEach(async () => {
    store = new Map();
    vi.stubGlobal('fetch', mockUpstash(store));
    vi.stubGlobal('localStorage', { getItem: () => 'on', setItem: () => {} });
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    process.env.KV_REST_API_URL = 'https://kv.example';
    process.env.KV_REST_API_TOKEN = 't';
    c = (await call(deviceHandler, { method: 'POST', headers: { 'x-forwarded-for': '1.2.3.4' } })).body;
  });
  afterEach(() => {
    vi.unstubAllGlobals(); logSpy.mockRestore();
    delete process.env.KV_REST_API_URL; delete process.env.KV_REST_API_TOKEN;
  });

  /** PC が声1件を送る(本物の受け口)。 */
  const pcSend = async (no, lv) => {
    const body = lv ? { no, ogg: 'T2dnUw==', lv } : { no, ogg: 'T2dnUw==' };
    const res = await call(statusHandler, { method: 'POST', query: { action: 'voice' }, headers: { 'x-device-id': c.deviceId, 'x-write-key': c.writeKey }, body });
    expect(res.code).toBe(200);
  };
  /** スマホの取得を本物の受け口へつなぐ。 */
  const phoneFetch = async (url) => {
    const u = new URL(url, 'https://example.invalid');
    const res = await call(statusHandler, { method: 'GET', query: Object.fromEntries(u.searchParams) });
    return { ok: res.code === 200, json: async () => res.body };
  };
  const makePhone = () => {
    const v = createPhoneVoice({ token: c.viewToken, fetchImpl: phoneFetch, Ctx, setIntervalImpl: () => 0 });
    const played = [];
    v.onPlay((no) => played.push(no));
    v.wake();
    return { v, played };
  };
  /** live-view.js と同じ順番でまとめを渡す。 */
  const paint = (v, blob) => { v.onSnapshot(blob); if ('onRows' in v) v.onRows(blob.commentTimelineMirror.rows); };

  it('配信が変わってスマホの画面が読み直されても、新しい配信の声(番号が1から)を読む・前の配信の声は読み直さない', async () => {
    for (const no of [500, 501, 502]) await pcSend(no);
    const first = makePhone();
    await flush();
    paint(first.v, snap(OLD_LV, [500, 501, 502]));
    await pcSend(503);
    await first.v.poll();
    await flush();
    expect(first.played).toEqual(['503']);

    // PC が別の配信へ移る。前の配信の声はサーバーに残ったまま、新しい配信の声は 1 から。
    await pcSend(1);
    // スマホは配信が変わったのを見て画面を読み直す(live-view.js の switchToLive)=読み上げも作り直し。
    const phone = makePhone();
    await flush(); // 最初の取得はまとめより先に走る
    paint(phone.v, snap(NEW_LV, [1]));
    await phone.v.poll();
    await pcSend(2);
    await pcSend(3);
    await phone.v.poll();
    await flush();
    expect(phone.played).toEqual(['2', '3']);
    await pcSend(4);
    await phone.v.poll();
    await flush();
    expect(phone.played).toEqual(['2', '3', '4']);
  });

  it('画面を読み直さずにコメント鏡だけ配信が変わっても、新しい配信の声を読む', async () => {
    for (const no of [700, 701]) await pcSend(no);
    const { v, played } = makePhone();
    await flush();
    paint(v, snap(OLD_LV, [700, 701]));
    await pcSend(702);
    await v.poll();
    await flush();
    expect(played).toEqual(['702']);

    await pcSend(1);
    paint(v, snap(NEW_LV, [1]));
    await v.poll(); // 覚えるだけ(前の配信の声も鳴らさない)
    await pcSend(2);
    await v.poll();
    await flush();
    expect(played).toEqual(['702', '2']);
  });

  it('同じ配信のままなら今までどおり: 最初の取得は覚えるだけ・次から新しい番号だけ取る', async () => {
    for (const no of [10, 11]) await pcSend(no);
    const { v, played } = makePhone();
    paint(v, snap(OLD_LV, [10, 11]));
    await flush();
    await pcSend(12);
    await v.poll();
    await flush();
    expect(played).toEqual(['12']);
  });
  // 2026-12-28: 前の番組の声がサーバーに残っていると、スマホはその番号を「鳴らさない番号」として覚え続け、
  //   新しい番組のコメントが同じ番号まで進むと、その声を読まなかった(前の番組の声が混ざって返っていたため)。
  //   新しい拡張は声に番組を付けて送る=サーバーは新しい番組の声だけを返す(スマホの WEB版は今のまま)。
  it('前の番組の声が残っていても、新しい番組のコメントが同じ番号まで進んだらその声を読む(番組を付けて送る拡張)', async () => {
    for (let no = 5; no <= 14; no += 1) await pcSend(no, OLD_LV);
    const { v, played } = makePhone();
    await flush();
    paint(v, snap(OLD_LV, [12, 13, 14]));
    await v.poll();

    // 次の番組へ。番号は 1 から。前の番組の声(5〜14)はサーバーに残ったまま。
    await pcSend(1, NEW_LV);
    paint(v, snap(NEW_LV, [1]));
    await v.poll(); // 覚えるだけ
    for (const no of [2, 3, 4]) await pcSend(no, NEW_LV);
    await v.poll();
    await flush();
    expect(played).toEqual(['2', '3', '4']);
    // 新しい番組のコメントが、前の番組の声と同じ番号(5・6)に進む。
    for (const no of [5, 6]) await pcSend(no, NEW_LV);
    await v.poll();
    await flush();
    expect(played).toEqual(['2', '3', '4', '5', '6']);
  });

  it('★番組を付けない拡張(0.1.2631 の形)なら、サーバーの返し方は今までと同じ', async () => {
    for (const no of [10, 11]) await pcSend(no);
    const { v, played } = makePhone();
    paint(v, snap(OLD_LV, [10, 11]));
    await flush();
    await pcSend(12);
    await v.poll();
    await flush();
    expect(played).toEqual(['12']);
  });

  it('PC が先に次の番組へ移っても、スマホが前の番組を映している間は次の番組の声を鳴らさない', async () => {
    await pcSend(700, OLD_LV);
    const { v, played } = makePhone();
    await flush();
    paint(v, snap(OLD_LV, [700]));
    await pcSend(701, OLD_LV);
    await pcSend(1, NEW_LV);
    await pcSend(702, NEW_LV);
    await v.poll();
    await flush();
    expect(played).toEqual(['701']);
  });
});
