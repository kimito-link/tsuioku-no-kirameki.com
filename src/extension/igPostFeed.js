/**
 * igPostFeed.js — Instagram の投稿・リールのコメント。ページが自分で受け取った分(ig-main-entry.js の写し)をためる。
 *   ★Instagram へ自分では取りに行かない。続きは、ページの「他のコメントを見る」を押すか、ページのコメント欄を下まで送って、
 *     ページに読ませる。押すのは、人が会場・横の欄で続きを読んだときだけ。
 * 【書けるstorageキー】なし
 */
import { igCommentPagesIn, igPostsIn, isIgReelsUrl, isIgShortcode, mergeIgPost } from '../lib/instagram/igParse.js';
import { VIDEO_FEED_SIGNED_OUT } from '../lib/videoWatch/videoCommentFeedBar.js';

/** ためておく投稿の数(リールは前後も先に届く) */
const MAX_POSTS = 60;
/** ページが続きを受け取るまで待つ長さ */
const MORE_WAIT_MS = 8000;
/** 続きを続けて頼むときの間 */
const MORE_GAP_MS = 1500;
const MORE_BUTTON = 'svg[aria-label="他のコメントを見る"], svg[aria-label="Load more comments"]';

/** @typedef {import('../lib/instagram/igParse.js').IgComment} IgComment */
/** @typedef {import('../lib/instagram/igParse.js').IgPost} IgPost */
/** @typedef {{ rows: Map<string, IgComment>, hasMore: boolean | null, total: number | null, loading: boolean, askedAt: number, signedOut: boolean, walled: boolean }} IgSlot */

/** 古いものから捨てる @param {Map<string, any>} map */
function trim(map) {
  while (map.size > MAX_POSTS) map.delete(/** @type {string} */ (map.keys().next().value));
}

/**
 * ページのコメント欄(送れる箱)。書いた人のプロフィールへのリンクから上へたどる。
 * @param {readonly IgComment[]} rows
 * @returns {Element | null}
 */
function commentScroller(rows) {
  for (const r of rows.slice(-8).reverse()) {
    for (const a of document.querySelectorAll(`a[href="/${r.username}/"]`)) {
      for (let el = a.parentElement; el && el !== document.body; el = el.parentElement) {
        if (el.scrollHeight > el.clientHeight + 20 && /auto|scroll/.test(getComputedStyle(el).overflowY)) return el;
      }
    }
  }
  return null;
}

/**
 * この投稿の「続き」のボタン。ほかの投稿のボタンも残っていることがあるので、読めたコメントを書いた人のリンクに一番近い物を選ぶ。
 * @param {readonly IgComment[]} rows
 * @returns {HTMLElement | null}
 */
function moreButton(rows) {
  const buttons = [...document.querySelectorAll(MORE_BUTTON)]
    .map((svg) => /** @type {HTMLElement | null} */ (svg.closest('button, [role="button"]')))
    .filter((b) => b !== null);
  if (buttons.length < 2) return buttons[0] || null;
  const mine = new Set(rows.map((r) => `/${r.username}/`));
  const steps = buttons.map((b) => {
    let n = 0;
    for (let el = b.parentElement; el; el = el.parentElement, n += 1) {
      if ([...el.querySelectorAll('a[href]')].some((a) => mine.has(String(a.getAttribute('href'))))) return n;
    }
    return Infinity;
  });
  const best = Math.min(...steps);
  return best === Infinity ? null : buttons[steps.lastIndexOf(best)];
}

/** @param {{ onChange: () => void }} deps */
export function createIgPostFeed({ onChange }) {
  /** @type {Map<string, IgSlot>} 投稿の番号 → コメント */
  const slots = new Map();
  /** @type {Map<string, IgPost>} */
  const posts = new Map();
  /** @type {Set<string>} 埋め込みの JSON を見終わった投稿 */
  const searched = new Set();
  let embeddedRead = false;
  /** @type {Set<() => void>} */
  const waiting = new Set();

  /** @param {string} mediaId */
  const slotOf = (mediaId) => {
    let s = slots.get(mediaId);
    if (!s) slots.set(mediaId, (s = { rows: new Map(), hasMore: null, total: null, loading: false, askedAt: 0, signedOut: false, walled: false }));
    trim(slots);
    return s;
  };

  /** ページに埋め込まれた最初のコメント。文書につき1回だけ見る */
  const readEmbedded = () => {
    if (embeddedRead || document.readyState !== 'complete') return;
    embeddedRead = true;
    for (const el of document.querySelectorAll('script[type="application/json"]')) {
      const text = el.textContent || '';
      if (!text.includes('"comments_connection"')) continue;
      try {
        for (const page of igCommentPagesIn(JSON.parse(text))) {
          const s = slotOf(page.mediaId);
          for (const r of page.rows) if (!s.rows.has(r.commentId)) s.rows.set(r.commentId, r);
          // 通信で続きが届いたあとなら、「続きがあるか」はそちらが新しい
          s.hasMore ??= page.hasMore;
          if (page.signedOut) s.signedOut = true;
        }
      } catch {
        /* 壊れた1つは飛ばす */
      }
    }
  };

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || ev.data?.source !== 'nl-ig-main') return;
    const { t, page, posts: list } = ev.data;
    if (t === 'posts' && Array.isArray(list)) {
      for (const p of list) if (isIgShortcode(p?.code)) posts.set(p.code, mergeIgPost(posts.get(p.code), p));
      trim(posts);
    }
    if (t === 'comments' && Array.isArray(page?.rows)) {
      // 返信の応答は投稿の番号を持たないことがある。親コメントのある投稿に足す
      const mediaId = page.mediaId || [...slots].find(([, s]) => page.rows.some((/** @type {IgComment} */ r) => s.rows.has(r.parentId)))?.[0];
      if (!mediaId) return;
      const s = slotOf(mediaId);
      for (const r of page.rows) if (page.mediaId || s.rows.has(r.parentId)) s.rows.set(r.commentId, r);
      if (typeof page.hasMore === 'boolean') s.hasMore = page.hasMore;
      if (page.total !== null) s.total = page.total;
      waiting.forEach((done) => done());
    }
    onChange();
  });
  window.postMessage({ source: 'nl-ig-iso' }, location.origin);

  return {
    /** @param {string} mediaId */
    rows(mediaId) {
      readEmbedded();
      return [...(slots.get(mediaId)?.rows.values() || [])];
    },
    /**
     * 投稿の情報。直接開いたリールは通信で届かず、ページに埋め込まれた JSON にある。
     * @param {string} code
     */
    post(code) {
      if (!posts.has(code) && !searched.has(code) && document.readyState === 'complete') {
        searched.add(code);
        for (const el of document.querySelectorAll('script[type="application/json"]')) {
          const text = el.textContent || '';
          if (!text.includes(`"code":"${code}"`)) continue;
          try {
            for (const p of igPostsIn(JSON.parse(text))) posts.set(p.code, mergeIgPost(posts.get(p.code), p));
          } catch {
            /* 壊れた1つは飛ばす。コメントは題が無くても出す */
          }
        }
      }
      return posts.get(code) || null;
    },
    /** @param {string} mediaId */
    feedState(mediaId) {
      const s = slots.get(mediaId);
      // リールのコメントは、人がページのコメントボタンを押すまで来ない。待てば出るように見せない
      if (!s) return { loaded: 0, loading: false, hasMore: false, done: false, auto: false, ...(embeddedRead && isIgReelsUrl(location.href) ? { needsOpen: true } : {}) };
      return { loaded: s.rows.size, loading: s.loading, hasMore: s.hasMore === true, done: s.hasMore === false, auto: false, ...(s.walled ? { error: VIDEO_FEED_SIGNED_OUT } : {}), ...(s.total !== null ? { total: s.total } : {}) };
    },
    /** 続きをページに読ませる。新しい行が足されたら true @param {string} mediaId */
    async more(mediaId) {
      const s = slots.get(mediaId);
      if (!s || s.loading || !s.hasMore || s.walled) return false;
      const before = s.rows.size;
      s.loading = true;
      onChange();
      const gap = MORE_GAP_MS - (Date.now() - s.askedAt);
      if (gap > 0) await new Promise((r) => setTimeout(r, gap));
      s.askedAt = Date.now();
      const known = [...s.rows.values()];
      const button = moreButton(known);
      const box = button ? null : commentScroller(known);
      if (button || box) {
        const arrived = new Promise((r) => {
          const done = () => { waiting.delete(done); r(undefined); };
          waiting.add(done);
          setTimeout(done, MORE_WAIT_MS);
        });
        if (button) button.click();
        else if (box) box.scrollTop = box.scrollHeight;
        await arrived;
      }
      s.loading = false;
      // ログインしていないと、Instagram は続きの代わりに登録の案内を出す(2026-12-25 本物のページ)。何度も押さない
      if (s.signedOut && s.rows.size === before) s.walled = true;
      onChange();
      return s.rows.size > before;
    },
  };
}
