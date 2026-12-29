/**
 * igPostFeed.js — Instagram の投稿・リールのコメント。ページが自分で受け取った分(ig-main-entry.js の写し)をためる。
 *   ★Instagram へ自分では取りに行かない。続きは、ページの「他のコメントを見る」を押すか、ページのコメント欄を下まで送って、
 *     ページに読ませる。親コメントを読み終えたら、たたまれた返信を開く。
 *     会場か横の欄が開いている間は、人が送らなくても続ける(2026-12-29 りんく「スクロールしないとPOPなどがよみこまれなかった」)。
 *     アカウントが機械の操作とみなされないよう、人が読み進める速さで、1投稿とタブごとの回数に上限を置く。
 *     リールはコメントボタンを押すまで1件も届かない。このボタンは、会場を開いたときと人が押したときだけ押す。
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
/** 1回の「続き」で読む数(ほかのサービスの pagedCommentFeed.js と同じ) */
const STEPS_PER_MORE = 3;
/** 自分から続ける上限(1回で約10件)。超えたら、人が「続きを見る」を押したときだけ読む */
const AUTO_STEPS_PER_POST = 40;
const AUTO_STEPS_PER_HOUR = 150;
const HOUR_MS = 3_600_000;
/** 続けて何も届かなければ、自分からは続けない */
const AUTO_DRY_MAX = 2;
/** 返信は、もう届いていて数が増えないことがある。続きより1回多く待つ */
const AUTO_EMPTY_REPLIES_MAX = 3;
/** コメント欄を下まで送ってから、読んでいた場所へ戻すまで。続きが届いたらすぐ戻す。
 *  短いとページが続きを読み始めない(2026-12-30 会社PC の本物のリール: 200ms は2回とも0件、600ms なら届いた) */
const SCROLL_HOLD_MS = 1500;
const REPLY_BUTTON_TEXT = /^(?:返信\d+件を見る|\d+件の返信をすべて見る|View (?:all )?\d+ repl(?:y|ies)|View replies \(\d+\))$/;
const MORE_BUTTON = 'svg[aria-label="他のコメントを見る"], svg[aria-label="Load more comments"]';

/** @typedef {import('../lib/instagram/igParse.js').IgComment} IgComment */
/** @typedef {import('../lib/instagram/igParse.js').IgPost} IgPost */
/** @typedef {{ rows: Map<string, IgComment>, hasMore: boolean | null, total: number | null, loading: boolean, askedAt: number, signedOut: boolean, walled: boolean, steps: number, dry: number, emptyReplies: number, repliesShut: boolean }} IgSlot */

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

/** たたまれた返信を開くボタン。押しても変わらなかった物は飛ばす @param {readonly IgComment[]} rows @param {WeakSet<Element>} pressed @returns {HTMLElement | null} */
function replyButton(rows, pressed) {
  for (const b of (commentScroller(rows) || document).querySelectorAll('button, [role="button"]')) {
    if (!pressed.has(b) && REPLY_BUTTON_TEXT.test(String(b.textContent).trim())) return /** @type {HTMLElement} */ (b);
  }
  return null;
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
  /** 見終わった埋め込みの JSON @type {WeakSet<Element>} */
  const embeddedSeen = new WeakSet();
  /** @type {WeakSet<Element>} */
  const repliesPressed = new WeakSet();
  /** 自分で読ませた時刻(1時間ぶん) @type {number[]} */
  let stepTimes = [];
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
    if (!s) slots.set(mediaId, (s = { rows: new Map(), hasMore: null, total: null, loading: false, askedAt: 0, signedOut: false, walled: false, steps: 0, dry: 0, emptyReplies: 0, repliesShut: false }));
    trim(slots);
    return s;
  };

  /** ページに埋め込まれた最初のコメント。画像や動画の読み込みを待たず、文書が来た分から見る */
  const readEmbedded = () => {
    if (document.readyState === 'loading') return;
    let found = false;
    for (const el of document.querySelectorAll('script[type="application/json"]')) {
      if (embeddedSeen.has(el)) continue;
      embeddedSeen.add(el);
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

  /** 開けばまだ届く返信があるか。ボタンが無くて止めたあとも、ボタンが出てくれば続ける @param {IgSlot} s */
  const repliesLeft = (s) => moreOf(s) === false && !s.signedOut && unreadRepliesOf(s) > 0 && (!s.repliesShut || replyButton([...s.rows.values()], repliesPressed) !== null);
  /** @param {IgSlot} s */
  const canRead = (s) => moreOf(s) === true || repliesLeft(s);
  /** 人が押さなくても続けてよいか @param {IgSlot} s */
  const autoOk = (s) => {
    stepTimes = stepTimes.filter((t) => Date.now() - t < HOUR_MS);
    return s.dry < AUTO_DRY_MAX && s.emptyReplies < AUTO_EMPTY_REPLIES_MAX && s.steps < AUTO_STEPS_PER_POST && stepTimes.length < AUTO_STEPS_PER_HOUR;
  };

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

  /** 続きを1回ぶんページに読ませる。新しい行が足されたら true @param {IgSlot} s */
  const readStep = async (s) => {
    const before = s.rows.size;
    const gap = MORE_GAP_MS - (Date.now() - s.askedAt);
    if (gap > 0) await new Promise((r) => setTimeout(r, gap));
    s.askedAt = Date.now();
    s.steps += 1;
    stepTimes.push(s.askedAt);
    const known = [...s.rows.values()];
    const replies = repliesLeft(s);
    const button = replies ? replyButton(known, repliesPressed) : moreButton(known);
    const box = replies || button ? null : commentScroller(known);
    if (button) {
      const arrived = nextArrival();
      if (replies) repliesPressed.add(button);
      button.click();
      await arrived;
    } else if (box) {
      const arrived = nextArrival();
      const was = box.scrollTop;
      box.scrollTop = box.scrollHeight;
      const bottom = box.scrollTop;
      await Promise.race([arrived, new Promise((r) => setTimeout(r, SCROLL_HOLD_MS))]);
      // ページでコメントを読んでいる人の場所を動かさない
      if (Math.abs(box.scrollTop - bottom) < 2) box.scrollTop = was;
      await arrived;
    } else if (replies && known.some((r) => document.querySelector(`a[href="/${r.username}/"]`))) {
      s.repliesShut = true; // コメント欄は出ているのに、開くボタンが無い。残りの数は unreadReplies が言う
    }
    const added = s.rows.size > before;
    s.dry = added || (button && replies) ? 0 : s.dry + 1;
    if (added) s.emptyReplies = 0;
    else if (button && replies) s.emptyReplies += 1;
    return added;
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
      if (!posts.has(code) && !searched.has(code) && document.readyState !== 'loading') {
        if (document.readyState === 'complete') searched.add(code);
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
      if (!s) return { loaded: 0, loading: opening === mediaId, hasMore: false, done: false, auto: false, unreadReplies: 0, unread: isIgReelsUrl(location.href), ...(unopened.has(mediaId) && opening !== mediaId ? { needsOpen: true } : {}) };
      return { loaded: s.rows.size, loading: s.loading, hasMore: canRead(s), done: moreOf(s) === false && !repliesLeft(s), auto: autoOk(s), unreadReplies: unreadRepliesOf(s), ...(s.walled ? { error: VIDEO_FEED_SIGNED_OUT } : {}), ...(s.total !== null ? { total: s.total } : {}) };
    },
    /** 続きをページに読ませる。新しい行が足されたら true @param {string} mediaId */
    async more(mediaId) {
      const s = slots.get(mediaId);
      if (!s) return openReel(mediaId);
      if (s.loading || !canRead(s) || s.walled || document.hidden) return false;
      const before = s.rows.size;
      s.loading = true;
      onChange();
      for (let i = 0; i < STEPS_PER_MORE && canRead(s); i += 1) {
        const opening = repliesLeft(s);
        // 途中で別の投稿へ移ったら、前の投稿の続きを読ませない
        if (i > 0 && igMediaIdFromShortcode(igShortcodeFromUrl(location.href)) !== mediaId) break;
        if (!(await readStep(s)) && !opening) break;
      }
      s.loading = false;
      // ログインしていないと、Instagram は続きの代わりに登録の案内を出す(2026-12-25 本物のページ)。何度も押さない
      if (s.signedOut && s.rows.size === before) s.walled = true;
      onChange();
      return s.rows.size > before;
    },
  };
}
