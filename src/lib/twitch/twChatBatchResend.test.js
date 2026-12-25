// Twitch の記録係: コメントの束を記録係(裏方)へ送ったあと、届かなかった・書けなかったときに送り直すか。
//   以前は送った時点で束を手放していたので、裏方が作り直されている最中や ok:false のとき、そのコメントは記録から消えた。
//   入口(tw-content-entry.js)を本物のまま読み込み、ページ(location・fetch・chrome・WebSocket)だけを差し替える。
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const ORIGIN = 'https://www.twitch.tv';
const loc = { href: `${ORIGIN}/kimito_link`, hostname: 'www.twitch.tv', pathname: '/kimito_link' };

/** @type {'ok' | 'reject' | 'undefined' | 'notOk' | 'lastError'} */
let mode = 'ok';
/** @type {any[]} */
let chatSends = [];
/** @type {any[]} */
let sockets = [];

/** @param {string} id @param {string} text */
const privmsg = (id, text) =>
  `@badge-info=;badges=;color=#1E90FF;display-name=Rinku_Fan;emotes=;first-msg=0;id=${id};mod=0;room-id=713936733;subscriber=0;tmi-sent-ts=1766541600123;turbo=0;user-id=58355428;user-type= :rinku_fan!rinku_fan@rinku_fan.tmi.twitch.tv PRIVMSG #kimito_link :${text}`;

/** @param {string} id */
const timesSent = (id) => chatSends.flatMap((p) => p.items || []).filter((r) => r.id === id).length;

beforeEach(() => {
  vi.useFakeTimers({ now: Date.parse('2026-12-24T02:00:00Z') });
  vi.resetModules();
  mode = 'ok';
  chatSends = [];
  sockets = [];
  const listeners = () => ({ addEventListener() {}, removeEventListener() {} });
  const runtime = {
    id: 'x',
    lastError: /** @type {any} */ (undefined),
    sendMessage: (/** @type {any} */ m, /** @type {any} */ cb) => {
      const reply = (/** @type {any} */ res) => {
        if (typeof cb === 'function') cb(res);
      };
      if (m?.type !== 'YT_CHAT_ITEMS') return reply(undefined);
      chatSends.push(structuredClone(m.payload));
      if (mode === 'reject') return Promise.reject(new Error('Could not establish connection. Receiving end does not exist.'));
      if (mode === 'lastError') {
        runtime.lastError = { message: 'The message port closed before a response was received.' };
        reply(undefined);
        runtime.lastError = undefined;
        return undefined;
      }
      reply(mode === 'ok' ? { ok: true } : mode === 'notOk' ? { ok: false, error: 'job_timeout' } : undefined);
      return undefined;
    },
    onMessage: { addListener() {} },
  };
  Object.assign(globalThis, {
    location: loc,
    window: Object.assign(listeners(), { location: loc }),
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
    // GQL は読めない(配信の番号が分からないときは日付の鍵で記録する=fail-soft の道)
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
});
afterEach(() => {
  vi.useRealTimers();
});

/** @param {string} line */
function ircLine(line) {
  const ws = sockets.find((s) => String(s.url).includes('irc-ws.chat.twitch.tv'));
  expect(ws).toBeTruthy();
  ws.onmessage?.({ data: line });
}

describe('Twitch の記録係: 送った束が裏方に届かない・書けないとき', () => {
  for (const failMode of /** @type {const} */ (['reject', 'undefined', 'notOk', 'lastError'])) {
    it(`${failMode}: 裏方が戻ったら同じコメントを送り直す`, async () => {
      await import('../../../extension-youtube/src/tw-content-entry.js');
      await vi.advanceTimersByTimeAsync(3000);
      mode = failMode;
      ircLine(privmsg('b34ccfc7-4977-403a-8a94-33c6bac34fb8', 'こんばんは'));
      await vi.advanceTimersByTimeAsync(3000);
      // 届かない間に送った回数(顔を聞く待ちのあとに1回。送り直しが1回挟まることもある)
      const whileDown = timesSent('b34ccfc7-4977-403a-8a94-33c6bac34fb8');
      expect(whileDown).toBeGreaterThanOrEqual(1);
      mode = 'ok';
      await vi.advanceTimersByTimeAsync(70_000);
      expect(timesSent('b34ccfc7-4977-403a-8a94-33c6bac34fb8')).toBe(whileDown + 1);
      await vi.advanceTimersByTimeAsync(200_000);
      expect(timesSent('b34ccfc7-4977-403a-8a94-33c6bac34fb8')).toBe(whileDown + 1);
    });
  }

  it('ok:true が返った束は送り直さない', async () => {
    await import('../../../extension-youtube/src/tw-content-entry.js');
    await vi.advanceTimersByTimeAsync(3000);
    ircLine(privmsg('aaaaaaaa-1111-2222-3333-444444444444', 'ふつう'));
    await vi.advanceTimersByTimeAsync(200_000);
    expect(timesSent('aaaaaaaa-1111-2222-3333-444444444444')).toBe(1);
  });
});
