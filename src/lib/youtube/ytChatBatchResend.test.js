// @vitest-environment happy-dom
// コメントの束を記録係(裏方)へ送ったあと、届かなかった・書けなかったときに画面の側で束を持ち直して送り直すか。
//   以前は送った時点で束を空にしていたので、裏方が作り直されている最中(Could not establish connection /
//   message port closed)や ok:false のとき、そのコメントは記録から消えた(#2063 の残り)。
//   入口(content-chat-entry.js)を本物のまま読み込み、chrome.runtime.sendMessage だけを差し替える。
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';

const VID = 'sDvfg_jDIqE';

/** @typedef {'ok' | 'reject' | 'undefined' | 'notOk' | 'lastError' | 'throw'} Mode */
/** @type {Mode} */
let mode = 'ok';
/** @type {any[]} */
let chatSends = [];
/** @type {((payload: any) => Promise<any>) | null} 裏方の代わり(省くと mode どおりに返す) */
let backend = null;

/** @param {any} msg @param {any} cb */
function fakeSendMessage(msg, cb) {
  if (msg?.type !== 'YT_CHAT_ITEMS') {
    if (typeof cb === 'function') cb(undefined);
    return undefined;
  }
  chatSends.push(structuredClone(msg.payload));
  const m = mode;
  if (m === 'throw') throw new Error('Extension context invalidated.');
  if (m === 'reject') return Promise.reject(new Error('Could not establish connection. Receiving end does not exist.'));
  const reply = (/** @type {any} */ res) => {
    if (typeof cb === 'function') cb(res);
  };
  if (m === 'lastError') {
    const rt = /** @type {any} */ (globalThis).chrome.runtime;
    rt.lastError = { message: 'The message port closed before a response was received.' };
    reply(undefined);
    rt.lastError = undefined;
    return undefined;
  }
  if (backend) {
    void backend(msg.payload).then(reply);
    return undefined;
  }
  reply(m === 'ok' ? { ok: true, addedCount: msg.payload.items.length } : m === 'notOk' ? { ok: false, error: 'QuotaExceededError' } : undefined);
  return undefined;
}

/** @param {string} id @param {string} text */
const commentHtml = (id, text) =>
  `<yt-live-chat-text-message-renderer id="${id}"><div id="content"><yt-live-chat-author-chip><span id="author-name">@fan_${id}</span></yt-live-chat-author-chip><span id="message">${text}</span></div></yt-live-chat-text-message-renderer>`;

/** @param {string} id @param {string} text */
const addComment = (id, text) => document.querySelector('#items')?.insertAdjacentHTML('beforeend', commentHtml(id, text));

/** 送った束に、そのコメントが何回入っていたか @param {string} id */
const timesSent = (id) => chatSends.flatMap((p) => p.items || []).filter((r) => r.id === id).length;

async function openChat() {
  window.happyDOM.setURL(`https://www.youtube.com/live_chat?continuation=abc&v=${VID}`);
  document.body.innerHTML = '<yt-live-chat-item-list-renderer><div id="items"></div></yt-live-chat-item-list-renderer>';
  await import('../../../extension-youtube/src/content-chat-entry.js');
  await vi.advanceTimersByTimeAsync(1000);
}

beforeEach(() => {
  // IndexedDB の見本(fake-indexeddb)は setImmediate で進むので、それは本物のまま
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'] });
  vi.resetModules();
  mode = 'ok';
  chatSends = [];
  backend = null;
  /** @type {any} */ (globalThis).chrome = {
    runtime: { id: 'x', lastError: undefined, sendMessage: fakeSendMessage, onMessage: { addListener() {} }, getURL: (/** @type {string} */ p) => p },
    storage: { local: { get: async () => ({}), set: async () => {}, remove: async () => {} }, onChanged: { addListener() {} } },
  };
});
afterEach(() => {
  vi.useRealTimers();
});

describe('YouTube の記録係: 送った束が裏方に届かない・書けないとき', () => {
  /** @type {Mode[]} */
  const failures = ['reject', 'undefined', 'notOk', 'lastError', 'throw'];
  for (const failMode of failures) {
    it(`${failMode}: 裏方が戻ったら同じコメントを送り直す(記録から消えない)`, async () => {
      await openChat();
      mode = failMode;
      addComment('c1', 'こんばんは');
      await vi.advanceTimersByTimeAsync(500);
      expect(timesSent('c1')).toBe(1);
      // 裏方が戻る。次の束が来なくても、少し待てば送り直す
      mode = 'ok';
      await vi.advanceTimersByTimeAsync(70_000);
      expect(timesSent('c1')).toBe(2);
      // 書けたと返ったあとは、もう送らない
      await vi.advanceTimersByTimeAsync(200_000);
      expect(timesSent('c1')).toBe(2);
    });
  }

  it('届かなかった束は、次のコメントの束の先頭に足して一緒に送る', async () => {
    await openChat();
    mode = 'reject';
    addComment('c1', '1つめ');
    await vi.advanceTimersByTimeAsync(500);
    mode = 'ok';
    addComment('c2', '2つめ');
    await vi.advanceTimersByTimeAsync(500);
    const last = chatSends[chatSends.length - 1];
    expect(last.videoId).toBe(VID);
    expect(last.items.map((/** @type {any} */ r) => r.id)).toEqual(['c1', 'c2']);
    // 一緒に書けたので、あとから c1 だけを送り直さない
    await vi.advanceTimersByTimeAsync(200_000);
    expect(timesSent('c1')).toBe(2);
    expect(timesSent('c2')).toBe(1);
  });

  it('ok:true が返った束は送り直さない(今までどおり1回だけ)', async () => {
    await openChat();
    addComment('c1', 'ふつう');
    await vi.advanceTimersByTimeAsync(200_000);
    expect(timesSent('c1')).toBe(1);
  });

  it('裏方が書いたあとに止まって返事が無くても、送り直しで記録の行は二重にならない(同じ配信+id は1行)', async () => {
    globalThis.indexedDB = new IDBFactory();
    const store = await import('../../../extension-youtube/src/ytIdbStore.js');
    let calls = 0;
    /** @type {Promise<unknown>[]} */
    const writes = [];
    // 1回目: 書き終えてから service worker が止まる(返事が来ない)。2回目以降: ふつうに書いて ok:true
    backend = (payload) => {
      calls += 1;
      const n = calls;
      const w = store.appendYtStreamCommentsIdb(payload.videoId, payload.items, { rejectOwnedElsewhere: true }).then(() => (n === 1 ? undefined : { ok: true }));
      writes.push(w);
      return w;
    };
    const settle = async () => {
      await Promise.all(writes);
      await vi.advanceTimersByTimeAsync(0);
    };
    await openChat();
    addComment('c1', '書けたけど返事が無い');
    await vi.advanceTimersByTimeAsync(500);
    await settle();
    addComment('c2', '次のコメント');
    await vi.advanceTimersByTimeAsync(500);
    await settle();
    await vi.advanceTimersByTimeAsync(70_000);
    await settle();
    expect(calls).toBe(2);
    expect(timesSent('c1')).toBe(2);
    const rows = await store.getYtStreamCommentsByVideoId(VID);
    expect(rows.map((r) => r.id).sort()).toEqual(['c1', 'c2']);
  });
});
