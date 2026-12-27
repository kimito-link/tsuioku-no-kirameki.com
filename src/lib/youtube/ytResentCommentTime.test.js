// @vitest-environment happy-dom
// 送り直したコメント(#2063・#2067)の時刻と並び。記録の recordedAt は「記録係に届いた時刻」なので、
//   書けなかった束を送り直すと、そのあいだに書けた新しいコメントより後ろの時刻で記録される。
//   画面の時刻(capturedAt)が recordedAt のままだと、送り直した古いコメントが「最後の発言」になり、
//   最初のコメントの時刻・書き出しの並びも狂う。画面の側でコメントを拾った時刻(seenAt)で読むか。
//   画面の側(本物の content-chat-entry.js / chatItemsSender.js)→ 裏方(本物の background-entry.js の YT_CHAT_ITEMS)
//   → 本物の ytIdbStore(fake-indexeddb)→ 本物の読み手(ytNicoShim・書き出し・人ごとの集計・会場の席)で確かめる。
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';

const VID = 'sDvfg_jDIqE';
const LV = `yt_${VID}`;

/** @type {Array<(msg: any, sender: any, respond: (res: any) => void) => any>} 裏方の受け口 */
let bgListeners = [];
/** @type {any[]} 送られた束 */
let chatSends = [];
/** 1つめの束を、保存の仕事が固まった(job_timeout)ことにする */
let stallFirst = false;
/** @type {Array<(res: any) => void>} 固まった束の返事(あとで ok:false を返す) */
let stalled = [];
/** @type {Promise<unknown>[]} 裏方の返事の約束 */
let replies = [];
/** @type {Record<string, any>} */
let storageBag = {};

/** 裏方へ届ける(本物の onMessage の受け口を呼ぶ) @param {any} msg @returns {Promise<any>} */
function deliverToBackground(msg) {
  return new Promise((resolve) => {
    for (const fn of bgListeners) {
      if (fn(msg, { tab: { id: 7 }, url: `https://www.youtube.com/live_chat?v=${VID}` }, resolve) === true) return;
    }
    resolve(undefined);
  });
}

/** @param {any} msg @param {any} cb */
function fakeSendMessage(msg, cb) {
  const reply = (/** @type {any} */ res) => {
    if (typeof cb === 'function') cb(res);
  };
  if (msg?.type !== 'YT_CHAT_ITEMS') {
    reply(undefined);
    return undefined;
  }
  chatSends.push(structuredClone(msg.payload));
  if (stallFirst) {
    stallFirst = false;
    // 保存の列の仕事が返ってこない → 20秒で job_timeout(ok:false)。その束は書かれない
    stalled.push(reply);
    return undefined;
  }
  const p = deliverToBackground(msg).then(reply);
  replies.push(p);
  return undefined;
}

/** どこまで読んでも同じ形の chrome(足りない口は何もしない関数) @param {string} path @returns {any} */
function chromeStub(path) {
  return new Proxy(function () {}, {
    get(_t, k) {
      if (k === 'then') return undefined;
      if (k === 'bind' || k === 'call' || k === 'apply') return Reflect.get(Function.prototype, k);
      const at = path ? `${path}.${String(k)}` : String(k);
      if (at === 'runtime.id') return 'ext';
      if (at === 'runtime.lastError') return undefined;
      if (at === 'runtime.sendMessage') return fakeSendMessage;
      if (at === 'runtime.getURL') return (/** @type {string} */ p) => p;
      if (at === 'tabs.query') return async () => [];
      if (at === 'runtime.onMessage') {
        return { addListener: (/** @type {any} */ fn) => bgListeners.push(fn), removeListener() {}, hasListener: () => false };
      }
      if (at === 'storage.local') {
        return {
          get: async (/** @type {any} */ keys) => {
            if (keys == null) return { ...storageBag };
            const list = Array.isArray(keys) ? keys : typeof keys === 'string' ? [keys] : Object.keys(keys);
            /** @type {Record<string, any>} */
            const out = {};
            for (const key of list) if (key in storageBag) out[key] = storageBag[key];
            return out;
          },
          set: async (/** @type {any} */ o) => {
            Object.assign(storageBag, o);
          },
          remove: async () => {},
        };
      }
      return chromeStub(at);
    },
    apply() {
      return Promise.resolve(undefined);
    },
  });
}

/** 裏方の書き込みと返事が済むまで待つ */
async function settle() {
  for (let i = 0; i < 4; i += 1) {
    await Promise.all(replies);
    await vi.advanceTimersByTimeAsync(0);
    await new Promise((r) => setImmediate(r));
  }
}

/** 本物の裏方を立ち上げる(受け口だけを覚える) */
async function startBackground() {
  await import('../../../extension-youtube/src/background-entry.js');
  const mine = bgListeners.slice();
  bgListeners = mine;
}

/** 記録を、画面の読み手と同じ部品でニコ生の行にする(ytNicoShim の読み出しと同じ並び) */
async function readAsScreens() {
  const store = await import('../../../extension-youtube/src/ytIdbStore.js');
  const shim = await import('../../../extension-youtube/src/ytNicoShim.js');
  const rows = await store.getYtStreamCommentsByVideoId(VID);
  const ordered = shim.ytStableOrder(LV, rows);
  const entries = ordered.map((r, i) => shim.ytRecordToNicoEntry(r, i, LV, String(r.channelId || '') || `name:${String(r.name || '')}`, i));
  return { rows, entries };
}

/** @param {string} id @param {string} text */
const commentHtml = (id, text) =>
  `<yt-live-chat-text-message-renderer id="${id}"><div id="content"><yt-live-chat-author-chip><span id="author-name">@same_fan</span></yt-live-chat-author-chip><span id="message">${text}</span></div></yt-live-chat-text-message-renderer>`;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.setSystemTime(new Date('2026-12-25T12:00:00+09:00'));
  vi.resetModules();
  globalThis.indexedDB = new IDBFactory();
  // 試験ごとに別のタブとして始める(送り口はまだ書けていない行をタブの sessionStorage に置き、同じタブで読み込み直すと読み戻す)
  window.sessionStorage.clear();
  bgListeners = [];
  chatSends = [];
  stallFirst = false;
  stalled = [];
  replies = [];
  storageBag = {};
  /** @type {any} */ (globalThis).chrome = chromeStub('');
  // 裏方が配信のページを読みに行く分は外へ出さない(記録の保存には関係しない)
  vi.stubGlobal('fetch', async () => new Response('', { status: 404 }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('送り直したコメント: c1 が書けず、c2 が書け、c1 をあとで送り直す(YouTube・本物の保存の道)', () => {
  it('記録の順は届いた順(c2→c1)のまま、画面の時刻・最後の発言・最初のコメント・書き出しの並びはコメントを拾った順(c1→c2)', async () => {
    await startBackground();
    window.happyDOM.setURL(`https://www.youtube.com/live_chat?continuation=abc&v=${VID}`);
    document.body.innerHTML = '<yt-live-chat-item-list-renderer><div id="items"></div></yt-live-chat-item-list-renderer>';
    await import('../../../extension-youtube/src/content-chat-entry.js');
    await vi.advanceTimersByTimeAsync(1000);

    // c1: 保存の仕事が固まって返事が来ない(あとで job_timeout = ok:false)
    stallFirst = true;
    document.querySelector('#items')?.insertAdjacentHTML('beforeend', commentHtml('c1', '先に書いた方'));
    await vi.advanceTimersByTimeAsync(500);
    expect(chatSends.at(-1)?.items.map((/** @type {any} */ r) => r.id)).toEqual(['c1']);

    // c2: c1 の返事を待っているあいだに来た束は、ふつうに書ける
    await vi.advanceTimersByTimeAsync(1000);
    document.querySelector('#items')?.insertAdjacentHTML('beforeend', commentHtml('c2', 'あとで書いた方'));
    await vi.advanceTimersByTimeAsync(500);
    await settle();
    expect(chatSends.at(-1)?.items.map((/** @type {any} */ r) => r.id)).toEqual(['c2']);

    // 20秒たって c1 の仕事が job_timeout(ok:false)→ 画面の側が持ち直して送り直す
    await vi.advanceTimersByTimeAsync(18_000);
    for (const reply of stalled.splice(0)) reply({ ok: false, error: 'Error: job_timeout' });
    await vi.advanceTimersByTimeAsync(3000);
    await settle();
    expect(chatSends.filter((p) => p.items.some((/** @type {any} */ r) => r.id === 'c1')).length).toBe(2);

    const { rows, entries } = await readAsScreens();
    // 記録(保存の層)は書き換えない: 届いた順・届いた時刻のまま
    expect(rows.map((r) => r.id)).toEqual(['c2', 'c1']);
    const c1 = entries.find((e) => e.id === 'c1');
    const c2 = entries.find((e) => e.id === 'c2');
    expect(c1 && c2).toBeTruthy();
    const seen1 = Number(rows.find((r) => r.id === 'c1')?.seenAt);
    const seen2 = Number(rows.find((r) => r.id === 'c2')?.seenAt);
    expect(seen1).toBeGreaterThan(0);
    expect(seen1).toBeLessThan(seen2);
    // 記録した PC の時間帯も一緒に残る(別の時間帯の PC で開いても、時計の表示を正しく読むため)
    expect(rows.map((r) => r.seenTz)).toEqual([new Date(seen2).getTimezoneOffset(), new Date(seen1).getTimezoneOffset()]);

    // 画面の時刻: 送り直した c1 は、拾った時刻(c2 より前)
    expect(Number(c1?.capturedAt)).toBe(seen1);
    expect(Number(c1?.capturedAt)).toBeLessThan(Number(c2?.capturedAt));

    // 最初のコメントの時刻(時刻のいちばん早い行)は c1
    const first = entries.slice().sort((a, b) => a.capturedAt - b.capturedAt)[0];
    expect(first.id).toBe('c1');

    // ポップアップの人ごとの部屋・ホバーの「最後の発言」は新しい方(c2)
    const { aggregateCommentsByUser } = await import('../userRooms.js');
    const rooms = aggregateCommentsByUser(entries);
    expect(rooms).toHaveLength(1);
    expect(rooms[0].lastText).toBe('あとで書いた方');
    const { collectVenueParticipants } = await import('../venueSeats.js');
    const seats = collectVenueParticipants(entries);
    expect(seats).toHaveLength(1);
    expect(seats[0].lastText).toBe('あとで書いた方');

    // 書き出し(HTML/CSV・マーケ・メディアキット)の行も同じ時刻で、時刻順に並べると c1→c2
    const { exportCommentsFromStoredRows } = await import('./exportStoredComments.js');
    const exported = await exportCommentsFromStoredRows(rows, LV, () => undefined);
    const byTime = exported.slice().sort((a, b) => Number(a.capturedAt) - Number(b.capturedAt));
    expect(byTime.map((r) => r.id)).toEqual(['c1', 'c2']);
    expect(Number(exported.find((r) => r.id === 'c1')?.capturedAt)).toBe(seen1);
  });
});

describe('送り直したコメント: Twitch など(共通の送り口 chatItemsSender.js)', () => {
  it('束を渡した時刻を行に残し、送り直した c1 の画面の時刻は c2 より前・最後の発言は c2', async () => {
    await startBackground();
    const { createChatItemsSender } = await import('../../../extension-youtube/src/chatItemsSender.js');
    const sender = createChatItemsSender();
    const row = (/** @type {string} */ id, /** @type {string} */ text, /** @type {number} */ postedAtMs) => ({
      id: `tw-${id}`,
      channelId: 'tw:same_fan',
      login: 'same_fan',
      name: 'same_fan',
      iconUrl: '',
      text,
      kind: 'text',
      amount: 0,
      currency: '',
      postedAtMs,
    });
    const t0 = Date.now();
    stallFirst = true;
    sender.send({ videoId: VID, items: [row('c1', '先に書いた方', t0 - 300)] });
    await vi.advanceTimersByTimeAsync(1500);
    sender.send({ videoId: VID, items: [row('c2', 'あとで書いた方', t0 + 1200)] });
    await vi.advanceTimersByTimeAsync(10);
    await settle();
    await vi.advanceTimersByTimeAsync(18_000);
    for (const reply of stalled.splice(0)) reply({ ok: false, error: 'Error: job_timeout' });
    await vi.advanceTimersByTimeAsync(3000);
    await settle();

    const { rows, entries } = await readAsScreens();
    expect(rows.map((r) => r.id)).toEqual(['tw-c2', 'tw-c1']);
    const c1 = entries.find((e) => e.id === 'tw-c1');
    const c2 = entries.find((e) => e.id === 'tw-c2');
    expect(Number(c1?.capturedAt)).toBe(t0);
    expect(Number(c1?.capturedAt)).toBeLessThan(Number(c2?.capturedAt));
    const { aggregateCommentsByUser } = await import('../userRooms.js');
    expect(aggregateCommentsByUser(entries)[0].lastText).toBe('あとで書いた方');
  });
});

describe('決まり: ytRowCapturedAt(拾った時刻があれば、それで読む)', () => {
  it('拾った時刻が届いた時刻より前なら拾った時刻・無い/後ろ/24時間より前なら届いた時刻', async () => {
    const { ytRowCapturedAt } = await import('./ytPostedAt.js');
    const rec = Date.UTC(2026, 11, 25, 3, 0, 0);
    expect(ytRowCapturedAt({ recordedAt: rec, seenAt: rec - 22_000 })).toBe(rec - 22_000);
    expect(ytRowCapturedAt({ recordedAt: rec })).toBe(rec);
    expect(ytRowCapturedAt({ recordedAt: rec, seenAt: rec + 5 })).toBe(rec);
    expect(ytRowCapturedAt({ recordedAt: rec, seenAt: rec - 25 * 60 * 60 * 1000 })).toBe(rec);
    expect(ytRowCapturedAt({ recordedAt: rec, seenAt: 'x' })).toBe(rec);
    expect(ytRowCapturedAt({})).toBe(0);
  });

  it('送り口は、ページが付けた拾った時刻を上書きしない(YouTube は1件ずつ付けている)', async () => {
    const { createChatItemsResend } = await import('../platform/chatItemsResend.js');
    /** @type {any[]} */
    const sent = [];
    const resend = createChatItemsResend((payload, done) => {
      sent.push(payload);
      done({ ok: true });
    });
    const now = Date.now();
    resend.send({ videoId: VID, items: [{ id: 'a', seenAt: now - 900 }, { id: 'b' }] });
    expect(sent[0].items).toEqual([{ id: 'a', seenAt: now - 900 }, { id: 'b', seenAt: now }]);
  });
});
