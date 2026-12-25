import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import deviceHandler from '../../api/device.js';
import statusHandler from '../../api/status.js';
import { PHONE_VOICE_AUTHOR_WAIT_MS, createPhoneVoice } from '../../app/live-view-voice.js';
import { readBlocklist } from '../../app/live-view-block.js';
import {
  COMMENT_AUTHOR_MEMORY_MAX,
  PHONE_BLOCKLIST_KEY,
  applyPhoneBlocklist,
  isBlockedCommentNo,
  isUnknownAuthorCommentNo,
  rememberCommentAuthors
} from '../../src/lib/phoneBlocklist.js';

// 2026-12-25: WEB版の読み上げは声を3秒ごと・コメント鏡を5秒ごと(Ably は3秒ごと)に取る。
//   PC は鏡を送ってから声を作るが、スマホでは声が鏡より先に届くことがある。そのとき書いた人が分からず、
//   🚩 で隠した人のコメントでも読み上げていた(isBlockedCommentNo は分からなければ読む)。
//   本物のサーバーの受け口(api/status.js)と本物のスマホの読み上げ(app/live-view-voice.js)を、
//   live-view.js と同じつなぎ方(書いた人を覚える→隠す→onSnapshot→onRows)で確かめる。

/** Upstash REST を Map で模す(声の列に要る分だけ)。 */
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
const flush = () => vi.advanceTimersByTimeAsync(0);

const LV = 'lv400000001';
const HIDDEN = 'a:hidden';
const NORMAL = 'a:normal';
/** PC が送るまとめ。 @param {[number, string][]} rows [番号, 書いた人] */
const snap = (rows) => ({ phoneVoice: 'ok', commentTimelineMirror: { liveId: LV, rows: rows.map(([no, userId]) => ({ no: String(no), userId, text: `c${no}` })) } });

describe('スマホの読み上げは、声がコメント鏡より先に届いても隠した人のコメントを読まない', () => {
  let store; let c; let logSpy; let kept;
  beforeEach(async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    store = new Map();
    kept = new Map([['nls_phone_voice_v1', 'on']]);
    vi.stubGlobal('fetch', mockUpstash(store));
    vi.stubGlobal('localStorage', { getItem: (k) => kept.get(k) ?? null, setItem: (k, x) => kept.set(k, x) });
    logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    process.env.KV_REST_API_URL = 'https://kv.example';
    process.env.KV_REST_API_TOKEN = 't';
    c = (await call(deviceHandler, { method: 'POST', headers: { 'x-forwarded-for': '1.2.3.4' } })).body;
  });
  afterEach(() => {
    vi.useRealTimers(); vi.unstubAllGlobals(); logSpy.mockRestore();
    delete process.env.KV_REST_API_URL; delete process.env.KV_REST_API_TOKEN;
  });

  const hide = (...ids) => kept.set(PHONE_BLOCKLIST_KEY, JSON.stringify(ids));
  /** PC が声1件を送る(本物の受け口)。 */
  const pcSend = async (no) => {
    const res = await call(statusHandler, { method: 'POST', query: { action: 'voice' }, headers: { 'x-device-id': c.deviceId, 'x-write-key': c.writeKey }, body: { no, ogg: 'T2dnUw==' } });
    expect(res.code).toBe(200);
  };
  /** スマホの取得を本物の受け口へつなぐ。 */
  const phoneFetch = async (url) => {
    const u = new URL(url, 'https://example.invalid');
    const res = await call(statusHandler, { method: 'GET', query: Object.fromEntries(u.searchParams) });
    return { ok: res.code === 200, json: async () => res.body };
  };
  /** live-view.js と同じつなぎ方のスマホ(_commentAuthors・isHiddenPersonVoiceNo・isUnknownAuthorVoiceNo・取り直し)。 */
  const makePhone = () => {
    const authors = new Map();
    const waited = [];
    const v = createPhoneVoice({
      token: c.viewToken,
      fetchImpl: phoneFetch,
      Ctx,
      setIntervalImpl: () => 0,
      skipNo: (no) => isBlockedCommentNo(authors, no, readBlocklist()),
      waitNo: (no) => isUnknownAuthorCommentNo(authors, no, readBlocklist()),
      onWait: (no) => waited.push(no)
    });
    const played = [];
    v.onPlay((no) => played.push(no));
    v.wake();
    /** fetchSnapshot(書いた人を覚えてから隠す)→ paintAllMirrors(onSnapshot → onRows) と同じ順番。 */
    const paint = (blob) => {
      rememberCommentAuthors(authors, blob.commentTimelineMirror.rows, COMMENT_AUTHOR_MEMORY_MAX, { keepNoAuthor: true });
      const shown = applyPhoneBlocklist(blob, readBlocklist());
      v.onSnapshot(shown);
      v.onRows(shown.commentTimelineMirror.rows);
    };
    return { v, played, waited, paint };
  };

  it('★隠した人の声が鏡より先に届いても読まない・鏡が届いたら後ろのふつうの人の声を読む', async () => {
    hide(HIDDEN);
    await pcSend(10);
    const phone = makePhone();
    await flush(); // 最初の取得は覚えるだけ
    phone.paint(snap([[10, NORMAL]]));
    // PC は 11(隠した人)・12(ふつうの人)の鏡を送ってから声を作る。スマホの鏡の取得はまだ。
    await pcSend(11);
    await pcSend(12);
    await phone.v.poll();
    await flush();
    expect(phone.played).toEqual([]);
    expect(phone.waited).toEqual(['11']); // 待つ間に鏡を取り直す
    phone.paint(snap([[10, NORMAL], [11, HIDDEN], [12, NORMAL]]));
    await flush();
    expect(phone.played).toEqual(['12']);
  });

  it('隠している人がいなければ、鏡より先に届いた声もすぐ読む(待たない)', async () => {
    await pcSend(10);
    const phone = makePhone();
    await flush();
    phone.paint(snap([[10, NORMAL]]));
    await pcSend(11);
    await phone.v.poll();
    await flush();
    expect(phone.played).toEqual(['11']);
    expect(phone.waited).toEqual([]);
  });

  it('待っても書いた人が分からない声は読まない・後ろの声は順番どおり待ってから読む', async () => {
    hide(HIDDEN);
    await pcSend(20);
    const phone = makePhone();
    await flush();
    phone.paint(snap([[20, NORMAL], [22, NORMAL]]));
    await pcSend(21); // 鏡に載らないまま(書いた人が分からない)
    await pcSend(22);
    await phone.v.poll();
    await flush();
    await vi.advanceTimersByTimeAsync(PHONE_VOICE_AUTHOR_WAIT_MS - 100);
    expect(phone.played).toEqual([]); // 22 は分かっていても 21 を追い越さない
    await vi.advanceTimersByTimeAsync(200);
    expect(phone.played).toEqual(['22']);
  });

  it('書いた人の無い行(userId が空)は届いた行として扱い、隠している人がいても待たずに読む', async () => {
    hide(HIDDEN);
    await pcSend(40);
    const phone = makePhone();
    await flush();
    phone.paint(snap([[40, NORMAL], [41, '']]));
    await pcSend(41);
    await phone.v.poll();
    await flush();
    expect(phone.played).toEqual(['41']);
    expect(phone.waited).toEqual([]);
  });

  it('待っている間に鏡が届き、ふつうの人の声と分かれば順番どおり読む', async () => {
    hide(HIDDEN);
    await pcSend(30);
    const phone = makePhone();
    await flush();
    phone.paint(snap([[30, NORMAL]]));
    await pcSend(31);
    await pcSend(32);
    await phone.v.poll();
    await flush();
    expect(phone.played).toEqual([]);
    phone.paint(snap([[30, NORMAL], [31, NORMAL], [32, NORMAL]]));
    await flush();
    expect(phone.played).toEqual(['31', '32']);
  });
});

describe('配線: WEB版の読み上げに、書いた人が分からない番号かと取り直しを渡す', () => {
  const liveView = readFileSync(new URL('../../app/live-view.js', import.meta.url), 'utf8');
  it('★live-view.js は上のテストと同じ判定(isUnknownAuthorCommentNo)と鏡の取り直しを渡す', () => {
    expect(liveView).toContain('return isUnknownAuthorCommentNo(_commentAuthors, no, readBlocklist());');
    expect(liveView).toContain('rememberCommentAuthors(_commentAuthors, rows, COMMENT_AUTHOR_MEMORY_MAX, { keepNoAuthor: true });');
    expect(liveView).toContain('rememberCommentAuthors(_commentAuthors, jsonBlob?.commentTimelineMirror?.rows || [], COMMENT_AUTHOR_MEMORY_MAX, { keepNoAuthor: true });');
    expect(liveView).toContain('skipNo: isHiddenPersonVoiceNo, waitNo: isUnknownAuthorVoiceNo, onWait: () => { refresh(token).catch(() => {}); }');
  });
});
