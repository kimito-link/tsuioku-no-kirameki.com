// ig-main-entry.js — Instagram のページ自身の世界(MAIN)で動く小さな写し役。
/* global window, location, XMLHttpRequest */
//
// ★Instagram へは何も送らない。ページが自分で受け取ったコメントと投稿の情報だけを縮めて、
//   隔離された世界(src/extension/igPostFeed.js)へ渡す。人の案内・プロフィールの応答からは、フォロワー数だけを渡す。ページの受信は変えない・止めない。

import {
  igCommentPageFromApi,
  igCommentPageFromGraphql,
  igCommentsApiOf,
  igFollowersIn,
  igMediaIdFromGraphqlBody,
  igPostsIn,
  isIgGraphqlUrl,
  isIgUsersApiUrl,
} from '../../src/lib/instagram/igParse.js';

/** 入口が来る前に届いた分(開いた投稿のコメントは入口より先に届く) */
const KEEP = 40;
/** これより大きい応答は読まない */
const MAX_TEXT = 4_000_000;

(() => {
  if (window.__nlIgMain) return;
  window.__nlIgMain = true;
  /** @type {any[]} */
  let kept = [];
  let ready = false;

  /** @param {any} msg */
  const post = (msg) => {
    if (ready) window.postMessage({ source: 'nl-ig-main', ...msg }, location.origin);
    else kept = [...kept, msg].slice(-KEEP);
  };

  /** @param {string} url @param {unknown} body @param {string} text */
  const consider = (url, body, text) => {
    if (!text || text.length > MAX_TEXT) return;
    const api = igCommentsApiOf(url);
    if (!api && !/"(?:comments_connection|parent_comment_id|comment_count|follower_count|edge_followed_by)"/.test(text)) return;
    const json = JSON.parse(text);
    const page = api ? igCommentPageFromApi(json, api) : igCommentPageFromGraphql(json, igMediaIdFromGraphqlBody(body));
    if (page) post({ t: 'comments', page });
    const posts = api ? [] : igPostsIn(json);
    if (posts.length) post({ t: 'posts', posts });
    // メッセージの画面で届くのは、やり取りの相手の情報。控えない
    const people = location.pathname.startsWith('/direct/') ? [] : igFollowersIn(json);
    if (people.length) post({ t: 'followers', people });
  };

  /** @param {unknown} url */
  const wanted = (url) => !!igCommentsApiOf(url) || isIgGraphqlUrl(url) || isIgUsersApiUrl(url);

  const nativeFetch = window.fetch;
  window.fetch = function igFetch(...args) {
    const input = args[0];
    const url = input instanceof Request ? input.url : String(input);
    if (!wanted(url)) return nativeFetch.apply(this, args);
    // Request で渡されたときの本文は、送る前に写さないと読めない
    const body = args[1]?.body ?? (input instanceof Request && !input.bodyUsed ? input.clone().text() : '');
    const ret = nativeFetch.apply(this, args);
    Promise.all([body, ret.then((res) => res.clone().text())]).then(([sent, text]) => consider(url, sent, text)).catch(() => {});
    return ret;
  };

  /** @type {WeakMap<XMLHttpRequest, string>} */
  const urls = new WeakMap();
  const { open, send } = XMLHttpRequest.prototype;
  XMLHttpRequest.prototype.open = function igOpen(method, url, ...rest) {
    urls.set(this, String(url));
    return open.call(this, method, url, ...rest);
  };
  XMLHttpRequest.prototype.send = function igSend(body) {
    const url = urls.get(this) || '';
    if (wanted(url)) {
      this.addEventListener('load', () => {
        try {
          consider(url, body, this.responseType === '' || this.responseType === 'text' ? this.responseText : JSON.stringify(this.response));
        } catch {
          /* 読めない形。ページはそのまま */
        }
      });
    }
    return send.call(this, body);
  };

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || ev.data?.source !== 'nl-ig-iso') return;
    ready = true;
    const queued = kept;
    kept = [];
    queued.forEach(post);
  });
})();
