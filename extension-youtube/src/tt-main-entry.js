// tt-main-entry.js — TikTok のページ自身の世界(MAIN)で動く小さな写し役(council/tiktok-support-PLAN.md)。
/* global window, location, Blob, XMLHttpRequest, Request, URLSearchParams, FormData */
//
// ★TikTok のコメントのソケット(webcast-ws.tiktok.com)は X-Bogus の署名つきで、拡張から同じものを開けない。
//   そこでページが自分で開いたソケットの「受信」だけを写し、隔離された世界(tt-content-entry.js)へ渡す。
//   - 送ったり、ページの受信を変えたり止めたりはしない(写すだけ)。
//   - ギフトの日本語の名前のため、ページが自分で読む gift/list の応答も写す(必要な欄だけに縮めて渡す)。
//   - 自分が送ったコメントは受信に返ってこないので、送信(/webcast/room/chat/)が受け付けられたら文と番号だけ渡す。
//   - 開いた瞬間に出ている直近のコメントはソケットには来ず、ページが読む /webcast/im/fetch/ の応答に入っている。その応答も写す。
//   - 入口(document_idle)が来る前の受信は、入口が「hello」と言うまで最大 400 通ためておく。

(() => {
  if (window.__nlTtMain) return;
  window.__nlTtMain = true;
  const OUT = 'nl-tt-main';
  const IN = 'nl-tt-iso';
  /** @type {any[]} */
  let backlog = [];
  let ready = false;
  /** @type {any} */
  let giftList = null;
  /** @type {Map<WebSocket, string>} */
  const open = new Map();

  /** @param {any} msg */
  const post = (msg) => {
    if (!ready) {
      backlog.push(msg);
      if (backlog.length > 400) backlog.shift();
      return;
    }
    try {
      window.postMessage({ source: OUT, ...msg }, location.origin);
    } catch {
      /* 送れない形 */
    }
  };

  /**
   * コメントのソケットなら URL の room_id(無ければ '')、そうでなければ null。
   *   ★ページはこのソケットを配信をまたいで使い回す(room_id は最初の配信のまま)。どの配信の受信かは入口が中身で見分ける
   * @param {unknown} url
   */
  const roomIdOf = (url) => {
    try {
      const u = new URL(String(url || ''), location.href);
      if (u.protocol !== 'wss:' || !/^webcast[^.]*\.(?:[a-z0-9-]+\.)*tiktokv?\.com$/i.test(u.hostname)) return null;
      const r = String(u.searchParams.get('room_id') || '');
      return /^\d{5,20}$/.test(r) ? r : '';
    } catch {
      return null;
    }
  };

  /** @param {WebSocket} ws @param {unknown} url */
  const watch = (ws, url) => {
    const roomId = roomIdOf(url);
    if (roomId == null) return;
    open.set(ws, roomId);
    post({ t: 'open', roomId, at: Date.now() });
    ws.addEventListener('message', (ev) => {
      const d = ev.data;
      if (d instanceof ArrayBuffer) post({ t: 'frame', roomId, buf: d });
      else if (d instanceof Blob) void d.arrayBuffer().then((buf) => post({ t: 'frame', roomId, buf })).catch(() => {});
    });
    ws.addEventListener('close', () => {
      open.delete(ws);
      post({ t: 'close', roomId, at: Date.now() });
    });
  };

  const Native = window.WebSocket;
  if (typeof Native === 'function') {
    window.WebSocket = new Proxy(Native, {
      construct(target, args, newTarget) {
        const ws = Reflect.construct(target, args, newTarget);
        try {
          watch(ws, args[0]);
        } catch {
          /* 写せなくてもページはそのまま */
        }
        return ws;
      },
    });
  }

  // ---- gift/list(ギフトの日本語の名前・コイン・連打できるか・絵)----
  /** @param {any} json */
  const takeGiftList = (json) => {
    const gifts = json?.data?.gifts;
    if (!Array.isArray(gifts) || !gifts.length) return;
    const pick = (/** @type {any} */ img) => (Array.isArray(img?.url_list) ? img.url_list.slice(0, 2) : []);
    giftList = {
      data: {
        gifts: gifts.slice(0, 3000).map((g) => ({
          id: g?.id,
          name: g?.name,
          diamond_count: g?.diamond_count,
          combo: g?.combo,
          type: g?.type,
          image: { url_list: pick(g?.image) },
          icon: { url_list: pick(g?.icon) },
        })),
      },
    };
    post({ t: 'gifts', json: giftList });
  };
  const GIFT_RE = /\/webcast\/gift\/list\//;

  // ---- 開いた瞬間に出ている直近のコメント(中身はソケットの本体と同じ形)----
  //   2026-12-24 本物のページ: XHR・arraybuffer。最初の 6 件が im/fetch/、さかのぼる 20 件が im/fetch/history/
  const HISTORY_RE = /\/webcast\/im\/fetch\/(?:history\/)?(?:\?|$)/;
  /** @param {string} url @param {ArrayBuffer} buf */
  const takeHistory = (url, buf) => {
    if (buf.byteLength) post({ t: 'history', roomId: String(new URL(url, location.href).searchParams.get('room_id') || ''), buf });
  };

  // ---- 自分が送ったコメント ----
  const CHAT_RE = /\/webcast\/room\/chat\/?(?:\?|$)/;
  let chatNo = 0;
  /**
   * 送信が出たことを入口へ知らせ、応答の渡し口を返す。応答は受け付け(ok)・断り(refused)・読めない(unread)。
   * 入口は unread のときだけ、画面に出たかを見て足す。
   * @param {string} url @param {unknown} body
   * @returns {(httpOk: boolean, json: any) => void}
   */
  const beginOwnChat = (url, body) => {
    const query = new URL(url, location.href).searchParams;
    let form = null;
    if (body instanceof URLSearchParams || body instanceof FormData) form = body;
    else if (typeof body === 'string') form = new URLSearchParams(body);
    const of = (/** @type {string} */ k) => String(query.get(k) || form?.get(k) || '');
    const no = (chatNo += 1);
    const sentText = of('content');
    post({ t: 'ownChatSent', no, text: sentText });
    return (httpOk, json) => {
      const data = json?.data || {};
      const text = sentText || String(data.content || '');
      const code = json?.status_code;
      let state = 'ok';
      if (code === undefined || code === null || code === '') state = 'unread';
      else if (!httpOk || Number(code) !== 0) state = 'refused';
      else if (!text) state = 'unread';
      // 数の msg_id は桁が落ちて受信の番号と合わないので、文字の番号だけ使う
      post({ t: 'ownChat', no, state, roomId: of('room_id'), text, msgId: String(data.msg_id_str || '') });
    };
  };

  const nativeFetch = window.fetch;
  if (typeof nativeFetch === 'function') {
    window.fetch = function (/** @type {any} */ input, /** @type {any} */ init) {
      const p = nativeFetch.call(this, input, init);
      try {
        const url = String(input instanceof Request ? input.url : input);
        if (GIFT_RE.test(url)) {
          void p
            .then((r) => r.clone().json())
            .then(takeGiftList)
            .catch(() => {});
        } else if (HISTORY_RE.test(url)) {
          void p
            .then((r) => r.clone().arrayBuffer())
            .then((buf) => takeHistory(url, buf))
            .catch(() => {});
        } else if (CHAT_RE.test(url)) {
          const reply = beginOwnChat(url, init?.body);
          void p.then(async (r) => reply(r.ok, await r.clone().json().catch(() => null))).catch(() => reply(false, null));
        }
      } catch {
        /* no-op */
      }
      return p;
    };
  }
  /** @param {XMLHttpRequest} x */
  const readXhrJson = (x) => (x.responseType === 'json' ? x.response : x.responseType === '' || x.responseType === 'text' ? JSON.parse(x.responseText) : null);
  /** @type {WeakMap<XMLHttpRequest, string>} */
  const chatUrls = new WeakMap();
  const XS = XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.send = function (/** @type {any} */ body) {
    const url = chatUrls.get(this);
    if (url) {
      chatUrls.delete(this);
      const reply = beginOwnChat(url, body);
      // loadend は中断・失敗でも必ず来る(load だけだと、使い回された XHR の次の応答で古い文を渡す)
      this.addEventListener('loadend', () => {
        let json = null;
        try {
          json = readXhrJson(this);
        } catch {
          /* 読めない応答 */
        }
        reply(this.status >= 200 && this.status < 300, json);
      }, { once: true });
    }
    return XS.apply(this, /** @type {any} */ (arguments));
  };
  const XO = XMLHttpRequest.prototype.open;
  XMLHttpRequest.prototype.open = function (/** @type {any} */ method, /** @type {any} */ url) {
    try {
      if (GIFT_RE.test(String(url || ''))) {
        this.addEventListener('load', () => {
          try {
            const body = readXhrJson(this);
            if (body) takeGiftList(body);
          } catch {
            /* 読めない応答 */
          }
        });
      }
      if (HISTORY_RE.test(String(url || ''))) {
        this.addEventListener('load', () => {
          if (this.response instanceof ArrayBuffer) takeHistory(String(url), this.response);
        }, { once: true });
      }
      chatUrls.set(this, CHAT_RE.test(String(url || '')) ? String(url) : '');
    } catch {
      /* no-op */
    }
    return XO.apply(this, /** @type {any} */ (arguments));
  };

  // 入口から hello / fetchRoom が来たら応答する
  window.addEventListener('message', (ev) => {
    if (ev.source !== window || ev.data?.source !== IN) return;
    if (ev.data?.t === 'hello') {
      ready = true;
      const list = backlog;
      backlog = [];
      post({ t: 'state', rooms: [...open.values()] });
      if (giftList) post({ t: 'gifts', json: giftList });
      for (const m of list) if (m.t !== 'gifts') post(m);
      return;
    }
    if (ev.data?.t === 'fetchRoom') {
      const reqId = String(ev.data.reqId || '');
      const rawUrl = String(ev.data.url || '');
      if (!reqId || !rawUrl) return;
      let okUrl = false;
      try {
        const u = new URL(rawUrl, location.href);
        okUrl = u.origin === location.origin && u.pathname.startsWith('/api-live/user/room/');
      } catch {
        okUrl = false;
      }
      const reply = (/** @type {any} */ payload) => {
        try {
          window.postMessage({ source: OUT, t: 'roomRes', reqId, ...payload }, location.origin);
        } catch {
          /* no-op */
        }
      };
      if (!okUrl) {
        reply({ ok: false, status: 0, json: null });
        return;
      }
      // ページ自身の window.fetch（X-Dynosaur 等の署名付き）で読む
      const fn = typeof window.fetch === 'function' ? window.fetch : nativeFetch;
      if (typeof fn !== 'function') {
        reply({ ok: false, status: 0, json: null });
        return;
      }
      void fn
        .call(window, rawUrl, { credentials: 'include', headers: { Accept: 'application/json' } })
        .then(async (r) => {
          const json = r.ok ? await r.json().catch(() => null) : null;
          reply({ ok: Boolean(r.ok && json), status: r.status || 0, json });
        })
        .catch(() => {
          reply({ ok: false, status: 0, json: null });
        });
    }
  });
})();
