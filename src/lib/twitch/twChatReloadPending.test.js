// Twitch の記録係: 拡張が入れ替わってから配信タブが読み込み直されるまでの数秒に届いたコメントが、読み込み直しで記録から消えないか。
//   入れ替わった直後の読み取り役は記録係と話せない(chrome.runtime.id が無い)。控えは画面のメモリにしか無く、
//   Twitch は読み込み直しても前のコメントを流し直さないので、その数秒が記録から抜けていた。
//   入口(tw-content-entry.js)を本物のまま読み込み、同じ窓(sessionStorage はそのまま)で入口を読み込み直して確かめる。
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import 'fake-indexeddb/auto';

const ORIGIN = 'https://www.twitch.tv';
const loc = { href: `${ORIGIN}/kimito_link`, hostname: 'www.twitch.tv', pathname: '/kimito_link' };

/** @type {any[]} */
let chatSends = [];
/** @type {any[]} */
let sockets = [];
/** @type {Map<string, Array<(ev: any) => void>>} */
let winListeners = new Map();
/** @type {((payload: any) => Promise<any>) | null} 裏方の代わり(省くと ok:true) */
let backend = null;

/** タブの sessionStorage(読み込み直しても残る) */
class TabSessionStorage {
  constructor() {
    /** @type {Map<string, string>} */ this.m = new Map();
  }
  get length() {
    return this.m.size;
  }
  /** @param {number} i */
  key(i) {
    return [...this.m.keys()][i] ?? null;
  }
  /** @param {string} k */
  getItem(k) {
    return this.m.has(k) ? /** @type {string} */ (this.m.get(k)) : null;
  }
  /** @param {string} k @param {string} v */
  setItem(k, v) {
    this.m.set(k, String(v));
  }
  /** @param {string} k */
  removeItem(k) {
    this.m.delete(k);
  }
}
/** @type {TabSessionStorage} */
let tabStorage = new TabSessionStorage();

/** @param {string} id @param {string} text */
const privmsg = (id, text) =>
  `@badge-info=;badges=;color=#1E90FF;display-name=Rinku_Fan;emotes=;first-msg=0;id=${id};mod=0;room-id=713936733;subscriber=0;tmi-sent-ts=1766541600123;turbo=0;user-id=58355428;user-type= :rinku_fan!rinku_fan@rinku_fan.tmi.twitch.tv PRIVMSG #kimito_link :${text}`;

/** @param {string} id */
const timesSent = (id) => chatSends.flatMap((p) => p.items || []).filter((r) => r.id === id).length;

const runtime = {
  /** @type {string | undefined} */ id: 'x',
  lastError: /** @type {any} */ (undefined),
  sendMessage: (/** @type {any} */ m, /** @type {any} */ cb) => {
    // 入れ替わった後の古い読み取り役は、送ろうとするとその場で投げる
    if (!runtime.id) throw new Error('Extension context invalidated.');
    const reply = (/** @type {any} */ res) => {
      if (typeof cb === 'function') cb(res);
    };
    if (m?.type !== 'YT_CHAT_ITEMS') return reply(undefined);
    chatSends.push(structuredClone(m.payload));
    if (backend) {
      void backend(m.payload).then(reply);
      return undefined;
    }
    reply({ ok: true });
    return undefined;
  },
  onMessage: { addListener() {} },
};

/** ページを開く(読み込み直しのときも同じ窓・同じ sessionStorage で) */
function openPage() {
  sockets = [];
  winListeners = new Map();
  const listeners = () => ({ addEventListener() {}, removeEventListener() {} });
  const win = {
    location: loc,
    /** @param {string} type @param {(ev: any) => void} fn */
    addEventListener(type, fn) {
      const list = winListeners.get(type) || [];
      list.push(fn);
      winListeners.set(type, list);
    },
    removeEventListener() {},
    sessionStorage: tabStorage,
  };
  Object.assign(globalThis, {
    location: loc,
    window: win,
    sessionStorage: tabStorage,
    document: Object.assign(listeners(), {
      hidden: false,
      visibilityState: 'visible',
      querySelector: () => null,
      querySelectorAll: () => [],
      getElementById: () => null,
      documentElement: { getAttribute: () => null },
    }),
    chrome: {
      runtime,
      storage: { local: { get: async () => ({}), set: async () => {} }, onChanged: { addListener() {} } },
    },
    fetch: async () => ({ ok: false, status: 500, json: async () => null }),
    WebSocket: class {
      /** @param {string} url */
      constructor(url) {
        this.url = url;
        this.readyState = 0;
        /** @type {any} */ this.onmessage = null;
        sockets.push(this);
      }
      send() {}
      close() {}
      addEventListener() {}
    },
  });
  /** @type {any} */ (globalThis.window).top = globalThis.window;
}

/** 拡張が入れ替わったあと、タブが読み込み直される(古いページのプログラムは止まり、新しい版が同じタブで動き出す) */
async function reloadTab({ pagehide = true } = {}) {
  if (pagehide) for (const fn of winListeners.get('pagehide') || []) fn({ persisted: false });
  vi.clearAllTimers(); // 古いページの待ち・送り直しは読み込み直しで消える
  vi.resetModules();
  runtime.id = 'x'; // 新しい版は記録係と話せる
  openPage();
  await import('../../../extension-youtube/src/tw-content-entry.js');
  await vi.advanceTimersByTimeAsync(3000);
}

/** @param {string} line */
function ircLine(line) {
  const ws = sockets.find((s) => String(s.url).includes('irc-ws.chat.twitch.tv'));
  expect(ws).toBeTruthy();
  ws.onmessage?.({ data: line });
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'], now: Date.parse('2026-12-24T02:00:00Z') });
  vi.resetModules();
  chatSends = [];
  backend = null;
  runtime.id = 'x';
  tabStorage = new TabSessionStorage();
  openPage();
  await import('../../../extension-youtube/src/tw-content-entry.js');
  await vi.advanceTimersByTimeAsync(3000);
});
afterEach(() => {
  vi.useRealTimers();
});

const A = 'b34ccfc7-4977-403a-8a94-33c6bac34fb8';
const B = 'c9d1e2f3-0000-4a4a-9b9b-123456789abc';

describe('Twitch の記録係: 拡張の入れ替えから読み込み直しまでに届いたコメント', () => {
  it('読み込み直したあと、同じ配信の最初の束の先頭に足して送る(記録から消えない)', async () => {
    ircLine(privmsg('aaaaaaaa-1111-2222-3333-444444444444', '入れ替わる前'));
    await vi.advanceTimersByTimeAsync(3000);
    const keyBefore = chatSends[chatSends.length - 1].videoId;
    runtime.id = undefined; // 拡張が入れ替わった
    ircLine(privmsg(A, '入れ替わった直後のコメント'));
    await vi.advanceTimersByTimeAsync(3000);
    expect(timesSent(A)).toBe(0); // 古い読み取り役からは届かない
    await reloadTab();
    ircLine(privmsg(B, '読み込み直したあとのコメント'));
    await vi.advanceTimersByTimeAsync(3000);
    expect(timesSent(A)).toBe(1);
    expect(timesSent(B)).toBe(1);
    const sentA = chatSends.find((p) => p.items.some((/** @type {any} */ r) => r.id === A));
    expect(sentA.videoId).toBe(keyBefore);
    expect(sentA.items.map((/** @type {any} */ r) => r.id)).toEqual([A, B]);
    // 書けたあとは送り直さない・控えも消える
    await vi.advanceTimersByTimeAsync(200_000);
    expect(timesSent(A)).toBe(1);
    expect(tabStorage.length).toBe(0);
  });

  it('別の配信の記録には入れない(配信キーが違えば読み戻さない)', async () => {
    runtime.id = undefined;
    ircLine(privmsg(A, '前の配信'));
    await vi.advanceTimersByTimeAsync(3000);
    // 置いた控えの配信キーを別の配信のものに書き換える(読み込み直しで別の配信を開いたのと同じ)
    for (const k of [...tabStorage.m.keys()]) {
      const v = JSON.parse(/** @type {string} */ (tabStorage.getItem(k)));
      tabStorage.removeItem(k);
      tabStorage.setItem(k.replace(/:.*$/, ':tw.other_channel.1'), JSON.stringify({ ...v, key: 'tw.other_channel.1' }));
    }
    await reloadTab({ pagehide: false });
    ircLine(privmsg(B, 'いまの配信'));
    await vi.advanceTimersByTimeAsync(3000);
    expect(timesSent(A)).toBe(0);
    expect(timesSent(B)).toBe(1);
  });

  it('30分より前の控えは読み戻さない', async () => {
    runtime.id = undefined;
    ircLine(privmsg(A, '古い'));
    await vi.advanceTimersByTimeAsync(3000);
    vi.setSystemTime(Date.now() + 31 * 60 * 1000);
    await reloadTab();
    ircLine(privmsg(B, '新しい'));
    await vi.advanceTimersByTimeAsync(3000);
    expect(timesSent(A)).toBe(0);
  });

  it('書けたのに返事が来なかった束を読み戻して送り直しても、記録の行は二重にならない(同じ配信+id は1行)', async () => {
    globalThis.indexedDB = new IDBFactory();
    const store = await import('../../../extension-youtube/src/ytIdbStore.js');
    /** @type {Promise<unknown>[]} */
    const writes = [];
    let calls = 0;
    // 1回目: 書き終えたところで拡張が入れ替わる(返事は来ない)。2回目以降: ふつうに書いて ok:true
    backend = (payload) => {
      calls += 1;
      const n = calls;
      const w = store.appendYtStreamCommentsIdb(payload.videoId, payload.items, { rejectOwnedElsewhere: true }).then(() => {
        if (n === 1) runtime.id = undefined;
        return n === 1 ? undefined : { ok: true };
      });
      writes.push(w);
      return w;
    };
    const settle = async () => {
      await vi.waitFor(async () => {
        await Promise.all(writes);
      });
      await vi.advanceTimersByTimeAsync(0);
    };
    ircLine(privmsg(A, '書けたけど返事が無い'));
    await vi.advanceTimersByTimeAsync(3000);
    await settle();
    await vi.advanceTimersByTimeAsync(1000);
    expect(tabStorage.length).toBe(1);
    const key = chatSends[0].videoId;
    await reloadTab();
    ircLine(privmsg(B, '読み込み直したあと'));
    await vi.advanceTimersByTimeAsync(3000);
    await settle();
    expect(timesSent(A)).toBe(2);
    const rows = await store.getYtStreamCommentsByVideoId(key);
    expect(rows.map((r) => r.id).sort()).toEqual([A, B].sort());
  });
});
