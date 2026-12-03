// hydrateNicoVideoVenueMore.js — 横の欄の気持ちの色の一覧を、押した分だけ足して描く(v0.1.2308)。
// 最初の 24 人はカードの HTML。続きは「続きを見る」で 24 人ずつ。全員を一度に DOM へ入れない。
// 新しい Observer・タイマー・通信は使わない。覚えておく人数は、消えない枠(ホスト)に置く。
import { buildNicoVideoVenue, nicoVideoVenueInnerHtml, NICO_VIDEO_VENUE_SEATS_SHOWN } from '../lib/niconico/nicoVideoVenueHtml.js';

/** @type {WeakMap<Element, number>} */
const shownByHost = new WeakMap();

/**
 * @param {number} shown
 * @param {any} venue
 */
function sigOf(shown, venue) {
  const first = venue?.seats?.[0]?.key || '';
  return `${shown}:${venue?.hiddenCount || 0}:${first}:${venue?.seats?.length || 0}`;
}

/**
 * @param {HTMLElement} host
 * @param {any} board
 * @param {number} shown
 */
function paintShown(host, board, shown) {
  const venue = buildNicoVideoVenue(board, { maxShown: shown });
  const sec = host.querySelector('.nlsb-nvv');
  if (!venue || !sec) return;
  const sig = sigOf(shown, venue);
  const seats = sec.querySelectorAll('.nlsb-nvv__seat').length;
  const hasMore = !!sec.querySelector('[data-nl-nvv-more]');
  if (sec.getAttribute('data-nl-nvv-sig') === sig && seats === venue.seats.length) return;
  if (seats === venue.seats.length && hasMore === venue.hiddenCount > 0) {
    sec.setAttribute('data-nl-nvv-sig', sig);
    return;
  }
  const html = nicoVideoVenueInnerHtml(venue, board.platform || 'niconico');
  if (!html) return;
  const wrap = host.ownerDocument.createElement('div');
  wrap.innerHTML = html;
  const next = wrap.firstElementChild;
  if (!next) return;
  next.setAttribute('data-nl-nvv-sig', sig);
  sec.replaceWith(next);
}

/** v0.1.2354: 下端からこの距離まで来たら、続きを出す(会場の VIDEO_GRID_NEAR_BOTTOM_PX と同じ考え) */
export const NICO_VIDEO_VENUE_NEAR_BOTTOM_PX = 160;
/** 席を足すのは手元の DOM だけ(1.2 秒に 1 回まで)。コメントの続き(通信)は 2 秒に 1 回まで(低スペック機・全部読むと同じ間隔) */
const SEATS_GAP_MS = 1200;
const FEED_GAP_MS = 2000;
/** v0.1.2354: 頼んでも増えなかった(失敗・0 件)ときの再試行の間。4 秒から倍々・最大 30 秒 */
export const NICO_VIDEO_VENUE_RETRY_BASE_MS = 4000;
export const NICO_VIDEO_VENUE_RETRY_MAX_MS = 30000;
/** v0.1.2359(レビュー③): 頼んでも増えない空振りがこの回数続いたら、自動では頼まない(押す・増えたら数え直す) */
export const NICO_VIDEO_VENUE_RETRY_LIMIT = 5;
/** 続きのコメントがあるのに全員描き終えたとき、下端の一行に出す文 */
export const NICO_VIDEO_VENUE_MORE_FEED = '▼ 続きを見る（コメントの続きを読み込みます）';

/**
 * @typedef {{ lastSeatsAt: number, lastFeedAt: number, askedCount: number, streak: number, timer: any, dueAt: number, scrolled: boolean, onScroll: (() => void) | null }} PagingState
 */
/** @type {WeakMap<Element, PagingState>} */
const pagingByHost = new WeakMap();

/**
 * v0.1.2359(再レビューB): 続きが届いたかは、人数ではなく読み込んだコメントの数で見る(同じ人の新しいコメントも「届いた」)。
 *   commentsTotal が無い一覧だけ人数で見る。
 * @param {any} b
 */
const loadedCount = (b) => {
  const n = Number(b?.commentsTotal);
  if (Number.isFinite(n) && n > 0) return n;
  return Array.isArray(b?.rows) ? b.rows.length : 0;
};

/**
 * @param {HTMLElement & { __nlsbBoard?: any }} host
 * @param {{ onReachEnd?: () => (boolean | 'busy' | void), hasMoreFeed?: () => boolean }} [opts]
 *   onReachEnd: 全員を描いたあと一番下まで送ったとき(コメントの続きを 1 ページ頼む。'all' は使わない)。
 *     true(頼んだ) / 'busy'(前の読み込みがまだ途中なので頼まなかった) / false(もう続きは無い=終わり)
 *   hasMoreFeed: コメントの続きがまだあるか(あれば全員描いても「すべて表示しました」にしない)
 */
export function hydrateNicoVideoVenueMore(host, opts = {}) {
  if (!host || host.nodeType !== 1) return;
  const board = host.__nlsbBoard;
  const shown = shownByHost.get(host) || NICO_VIDEO_VENUE_SEATS_SHOWN;
  shownByHost.set(host, shown);
  if (board) paintShown(host, board, shown);
  /** @type {any} */ (host).__nlsbNvvReachEnd = typeof opts.onReachEnd === 'function' ? opts.onReachEnd : null;
  /** @type {any} */ (host).__nlsbNvvHasMoreFeed = typeof opts.hasMoreFeed === 'function' ? opts.hasMoreFeed : null;
  paintDoneLine(host);
  if (host.getAttribute('data-nl-nvv-bound') === '1') {
    // 描き直し(新しいコメントが届いた)のたび: 一番下にいれば、スクロールを待たずに次へ(途中で止まらない)
    const ps = pagingByHost.get(host);
    if (ps && ps.scrolled) kick(host, ps, 50);
    return;
  }
  host.setAttribute('data-nl-nvv-bound', '1');
  /** @type {PagingState} */
  const ps = { lastSeatsAt: 0, lastFeedAt: 0, askedCount: -1, streak: 0, timer: 0, dueAt: 0, scrolled: false, onScroll: null };
  pagingByHost.set(host, ps);
  host.addEventListener('click', (ev) => {
    const t = /** @type {any} */ (ev.target);
    const btn = t && typeof t.closest === 'function' ? t.closest('[data-nl-nvv-more], [data-nl-nvv-feed]') : null;
    if (!btn || !host.contains(btn)) return;
    ev.preventDefault();
    ps.scrolled = true;
    if (btn.hasAttribute('data-nl-nvv-more')) showMore(host);
    else { ps.lastFeedAt = 0; ps.streak = 0; ps.askedCount = -1; kick(host, ps, 50); } // 手動: 数え直す
  });
  // v0.1.2354(りんく 12-03): 一番下まで送ったら、押さなくても続きを出す。全員出したあとはコメントの続きを 1 ページずつ頼む。
  //   既存のスクロールの知らせを読むだけ(新しい Observer は作らない)。人が一度スクロールしてから動く。
  const doc = host.ownerDocument;
  if (!doc) return;
  // v0.1.2359(レビュー④): リスナーは host ごとに 1 つ(印 data-nl-nvv-bound で二重に付けない)。host が捨てられたら外す
  const onScroll = () => {
    if (!host.isConnected) { unbindScroll(host, ps); return; }
    ps.scrolled = true;
    kick(host, ps, 0);
  };
  ps.onScroll = onScroll;
  doc.addEventListener('scroll', onScroll, { capture: true, passive: true });
}

/** host が DOM から外れた: document の scroll リスナーとタイマーを外す(捨てた host を握り続けない) @param {HTMLElement} host @param {PagingState} ps */
function unbindScroll(host, ps) {
  if (ps.timer) { clearTimeout(ps.timer); ps.timer = 0; }
  const fn = ps.onScroll;
  if (!fn) return;
  ps.onScroll = null;
  try { host.ownerDocument?.removeEventListener('scroll', fn, { capture: true }); } catch { /* 外せなくても止めない */ }
}

/** @param {HTMLElement & { __nlsbBoard?: any }} host */
function showMore(host) {
  const b = host.__nlsbBoard;
  if (!b) return false;
  const nextShown = (shownByHost.get(host) || NICO_VIDEO_VENUE_SEATS_SHOWN) + NICO_VIDEO_VENUE_SEATS_SHOWN;
  shownByHost.set(host, nextShown);
  paintShown(host, b, nextShown);
  paintDoneLine(host);
  return true;
}

/** 全員描いたが、コメントの続きがまだある: 「すべて表示しました」ではなく「続きを見る」(押しても読める) @param {HTMLElement} host */
function paintDoneLine(host) {
  const line = host.querySelector('.nlsb-nvv__more--done, [data-nl-nvv-feed]');
  if (!line) return;
  const fn = /** @type {any} */ (host).__nlsbNvvHasMoreFeed;
  let more = false;
  try { more = typeof fn === 'function' && fn() === true; } catch { more = false; }
  const text = more ? NICO_VIDEO_VENUE_MORE_FEED : 'すべて表示しました';
  if (line.textContent !== text) line.textContent = text;
  if (more) {
    line.setAttribute('data-nl-nvv-feed', '1');
    line.classList.remove('nlsb-nvv__more--done');
    line.setAttribute('role', 'button');
  } else {
    line.removeAttribute('data-nl-nvv-feed');
    line.classList.add('nlsb-nvv__more--done');
    line.removeAttribute('role');
  }
}

/** @param {HTMLElement} host */
function nearEnd(host) {
  const line = host.querySelector('.nlsb-nvv__more');
  const win = host.ownerDocument?.defaultView;
  if (!line || !win) return false;
  const r = line.getBoundingClientRect();
  return !(r.top > (win.innerHeight || 0) + NICO_VIDEO_VENUE_NEAR_BOTTOM_PX || r.bottom < 0);
}

/** タイマーは 1 本だけ。早く見直したいときだけ付け替える @param {HTMLElement} host @param {PagingState} ps @param {number} ms */
function kick(host, ps, ms) {
  const due = Date.now() + Math.max(0, ms);
  if (ps.timer) {
    if (due >= ps.dueAt) return;
    clearTimeout(ps.timer);
  }
  ps.dueAt = due;
  ps.timer = setTimeout(() => step(host, ps), Math.max(0, ms));
}

/** @param {HTMLElement & { __nlsbBoard?: any }} host @param {PagingState} ps */
function step(host, ps) {
  ps.timer = 0;
  if (!host.isConnected) { unbindScroll(host, ps); return; }
  if (!nearEnd(host)) return;
  const now = Date.now();
  if (host.querySelector('[data-nl-nvv-more]')) {
    if (now - ps.lastSeatsAt < SEATS_GAP_MS) { kick(host, ps, SEATS_GAP_MS - (now - ps.lastSeatsAt)); return; }
    ps.lastSeatsAt = now;
    showMore(host);
    kick(host, ps, SEATS_GAP_MS); // 足してもまだ下端が見えていれば続ける
    return;
  }
  const reachEnd = /** @type {any} */ (host).__nlsbNvvReachEnd;
  if (typeof reachEnd !== 'function') return;
  const got = loadedCount(host.__nlsbBoard);
  // 前に頼んだ分(ps.askedCount>=0 のあいだ未判定)の結果: 増えていれば間隔を戻す。増えていなければ(失敗・0 件)倍々で間をあける
  const emptySoFar = ps.askedCount >= 0 && got <= ps.askedCount;
  if (ps.askedCount >= 0 && !emptySoFar) ps.streak = 0;
  // v0.1.2359(レビュー③): 空振りが上限まで確定した。押すまで(または終わりまで)自動では頼まない
  if (ps.streak >= NICO_VIDEO_VENUE_RETRY_LIMIT) return;
  const gap = emptySoFar ? Math.max(FEED_GAP_MS, Math.min(NICO_VIDEO_VENUE_RETRY_MAX_MS, NICO_VIDEO_VENUE_RETRY_BASE_MS * 2 ** ps.streak)) : FEED_GAP_MS;
  const since = Math.min(now - ps.lastFeedAt, now - ps.lastSeatsAt);
  if (since < gap) { kick(host, ps, gap - since); return; }
  let asked;
  try { asked = reachEnd(); } catch { asked = true; /* 頼めなくても一覧は残す(間をあけて再試行) */ }
  if (asked === false) { ps.askedCount = -1; ps.streak = 0; return; } // 終わり(本当に続きが無い): 止めて数え直す
  if (asked === 'busy') {
    // v0.1.2359(再レビューA): 前の読み込みがまだ途中。結果は未確定なので数えず、予算も戻さず、少しあとに見直す
    kick(host, ps, Math.min(NICO_VIDEO_VENUE_RETRY_MAX_MS, NICO_VIDEO_VENUE_RETRY_BASE_MS * 2 ** ps.streak));
    return;
  }
  // 頼めた = 前の読み込みは終わっている。前の分が増えずに終わっていたら、ここで 1 回だけ数える
  if (emptySoFar) ps.streak += 1;
  ps.lastFeedAt = now;
  ps.askedCount = got;
  kick(host, ps, Math.min(NICO_VIDEO_VENUE_RETRY_MAX_MS, NICO_VIDEO_VENUE_RETRY_BASE_MS * 2 ** ps.streak)); // 何も届かなくても見直す
}
