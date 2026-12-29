/**
 * igPostFeed.js — Instagram の投稿・リールのコメント。ページが自分で受け取った分(ig-main-entry.js の写し)をためる。
 *   ★Instagram へ自分では取りに行かない。続きは、ページの「他のコメントを見る」を押すか、ページのコメント欄を下まで送って、
 *     ページに読ませる。リールはコメントボタンを押すまで1件も届かないので、そのボタンを押す。
 *     押すのは、人が会場を開いたときと、会場・横の欄で続きを読んだときだけ。
 *   フォロワー数はコメントの応答に無く、名前に触れたときの案内とプロフィールにある。ページが受け取った数を控える。
 *     会場で人が「影響力」を選んだときだけ、名前に触れた合図をページへ送り、1人ずつゆっくり案内を読ませる。
 * 【書けるstorageキー】なし(人数は influenceCacheClient.js が裏方へ渡す)
 */
import { rememberInfluenceCounts, scheduleInfluenceRead } from './influenceCacheClient.js';
import { igCommentPagesIn, igFollowersIn, igPostsIn, igMediaIdFromShortcode, igShortcodeFromUrl, isIgReelsUrl, isIgShortcode, isIgUsername, mergeIgPost } from '../lib/instagram/igParse.js';
import { igReelCommentButton } from '../lib/instagram/igReelComments.js';
import { VIDEO_FEED_COMMENTS_OFF, VIDEO_FEED_SIGNED_OUT } from '../lib/videoWatch/videoCommentFeedBar.js';

/** ためておく投稿の数(リールは前後も先に届く) */
const MAX_POSTS = 60;
/** 1つの投稿で、フォロワー数を読ませる人の数。多いと、使っている人のアカウントが機械の操作とみなされうる */
const FOLLOWER_READ_MAX = 20;
const FOLLOWER_GAP_MS = 2500;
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

/** 名前に触れた・離れた合図 @param {Element} link @param {boolean} over */
function touchName(link, over) {
  for (const type of over ? ['pointerover', 'mouseover', 'pointermove', 'mousemove'] : ['pointerout', 'mouseout']) {
    const Ev = type.startsWith('pointer') ? PointerEvent : MouseEvent;
    link.dispatchEvent(new Ev(type, { bubbles: true, cancelable: true }));
  }
}

/** @param {{ username: string, count: number }[]} people */
function rememberFollowers(people) {
  void rememberInfluenceCounts(people.map((p) => ({ key: `ig:${p.username}`, count: p.count })));
}

/** プロフィールを直接開いたとき、フォロワー数は通信で来ず、ページに埋め込まれている */
function readEmbeddedFollowers() {
  for (const el of document.querySelectorAll('script[type="application/json"]')) {
    const text = el.textContent || '';
    if (!text.includes('"follower_count"')) continue;
    try {
      rememberFollowers(igFollowersIn(JSON.parse(text)));
    } catch {
      /* 壊れた1つは飛ばす */
    }
  }
}

/** まだ届いていない返信の数。親コメントに付いた件数から、届いた分を引く @param {IgSlot} s */
function unreadRepliesOf(s) {
  const rows = [...s.rows.values()];
  const all = rows.reduce((n, r) => n + (r.replyCount || 0), 0);
  return Math.max(0, all - rows.filter((r) => r.parentId).length);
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
  /** コメント欄を開いて、届くのを待っている投稿 */
  let opening = '';
  /** @type {Set<string>} 開いても届かなかった投稿 */
  const unopened = new Set();
  /** @type {Set<() => void>} */
  const waiting = new Set();
  /** この文書で届いたフォロワー数 @type {Map<string, number>} */
  const followers = new Map();
  /** 案内が届かなかった。断られているかもしれないので、この文書ではもう読ませない */
  let followersStopped = false;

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
    let found = false;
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
          found = true;
        }
      } catch {
        /* 壊れた1つは飛ばす */
      }
    }
    // 全部ここにある投稿では、このあと通信が1つも来ない。知らせないと、会場に「続きを見る」が残る
    if (found) setTimeout(onChange, 0);
  };

  window.addEventListener('message', (ev) => {
    if (ev.source !== window || ev.data?.source !== 'nl-ig-main') return;
    const { t, page, posts: list, people } = ev.data;
    if (t === 'followers' && Array.isArray(people)) {
      const found = people.filter((p) => isIgUsername(p?.username));
      for (const p of found) followers.set(p.username, p.count);
      rememberFollowers(found);
      waiting.forEach((done) => done());
      return;
    }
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
  if (document.readyState === 'complete') readEmbeddedFollowers();
  else window.addEventListener('load', readEmbeddedFollowers, { once: true });

  /**
   * まだ続きがあるか。全部届いたあとも Instagram の応答は「続きあり」のことがある(2026-12-28 りんくの画面: 3件中3件で「続きを見る」が残った)。
   *   届いた数が公式の件数に足りていれば、続きは無い。
   * @param {IgSlot} s
   */
  const moreOf = (s) => (s.hasMore && s.total !== null && s.rows.size >= s.total ? false : s.hasMore);

  /** ページがコメントを受け取るまで待つ */
  const nextArrival = () => new Promise((r) => {
    const done = () => { waiting.delete(done); r(undefined); };
    waiting.add(done);
    setTimeout(done, MORE_WAIT_MS);
  });

  /** リールのコメント欄をページに開かせる。コメントが届いたら true @param {string} mediaId */
  const openReel = async (mediaId) => {
    if (opening || !isIgReelsUrl(location.href)) return false;
    const button = igReelCommentButton(document);
    if (button) {
      opening = mediaId;
      onChange();
      const arrived = nextArrival();
      button.click();
      await arrived;
      opening = '';
    }
    const opened = slots.has(mediaId);
    if (!opened) unopened.add(mediaId);
    onChange();
    return opened;
  };

  /** ページに、この人の案内を読ませる。まだ頼めないときは undefined @param {string} username @param {string} mediaId */
  const readFollowers = async (username, mediaId) => {
    const here = () => igMediaIdFromShortcode(igShortcodeFromUrl(location.href)) === mediaId && document.documentElement.classList.contains('nlsb-venue-open');
    if (followersStopped || !here()) return undefined;
    const known = followers.get(username.toLowerCase());
    if (known !== undefined) return known;
    const link = document.querySelector(`a[href="/${username}/"]`);
    if (!link) return undefined;
    touchName(link, true);
    const until = Date.now() + MORE_WAIT_MS;
    while (!followers.has(username.toLowerCase()) && Date.now() < until) await nextArrival();
    touchName(link, false);
    await new Promise((r) => setTimeout(r, FOLLOWER_GAP_MS));
    const got = followers.get(username.toLowerCase());
    if (got === undefined) followersStopped = true;
    return got;
  };

  return {
    /** 会場で「影響力」を選んでいる間に呼ばれる。同じ人は24時間に1回 @param {string} mediaId */
    readInfluence(mediaId) {
      const names = new Set([...(slots.get(mediaId)?.rows.values() || [])].map((r) => r.username));
      for (const username of [...names].slice(0, FOLLOWER_READ_MAX)) {
        scheduleInfluenceRead(`ig:${username.toLowerCase()}`, () => readFollowers(username, mediaId));
      }
    },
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
      readEmbedded();
      const s = slots.get(mediaId);
      if (!s?.rows.size && [...posts.values()].some((p) => p.mediaId === mediaId && p.commentsOff)) return { loaded: 0, loading: false, hasMore: false, done: false, auto: false, unreadReplies: 0, error: VIDEO_FEED_COMMENTS_OFF };
      if (!s) return { loaded: 0, loading: opening === mediaId, hasMore: false, done: false, auto: false, unreadReplies: 0, ...(unopened.has(mediaId) && opening !== mediaId ? { needsOpen: true } : {}) };
      return { loaded: s.rows.size, loading: s.loading, hasMore: moreOf(s) === true, done: moreOf(s) === false, auto: false, unreadReplies: unreadRepliesOf(s), ...(s.walled ? { error: VIDEO_FEED_SIGNED_OUT } : {}), ...(s.total !== null ? { total: s.total } : {}) };
    },
    /** 続きをページに読ませる。新しい行が足されたら true @param {string} mediaId */
    async more(mediaId) {
      const s = slots.get(mediaId);
      if (!s) return openReel(mediaId);
      if (s.loading || !moreOf(s) || s.walled) return false;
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
        const arrived = nextArrival();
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
