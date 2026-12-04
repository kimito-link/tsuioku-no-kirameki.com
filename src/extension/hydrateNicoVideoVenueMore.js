// hydrateNicoVideoVenueMore.js — 横の欄の気持ちの色の一覧を、押した分だけ足して描く(v0.1.2308)。
// 最初の 24 人はカードの HTML。続きは「続きを見る」で 24 人ずつ。全員を一度に DOM へ入れない。
// 新しい Observer・タイマー・通信は使わない。覚えておく人数は、消えない枠(ホスト)に置く。
import { buildNicoVideoVenue, nicoVideoVenueInnerHtml, nicoVideoVenueMoreLabel, NICO_VIDEO_VENUE_SEATS_SHOWN } from '../lib/niconico/nicoVideoVenueHtml.js';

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
    // v0.1.2376(りんく 12-04「ニコ動の横の欄が会場より少ない」): 席の数が同じでも、残りの人数は箱から戻した名簿で変わる。
    //   以前はここで何もしなかったので、カードの「あと 214 人」(238 人)が、箱から戻した 313 人の後も残っていた。文字だけ直す
    const btn = sec.querySelector('[data-nl-nvv-more]');
    const label = nicoVideoVenueMoreLabel(venue.hiddenCount);
    if (btn && btn.textContent !== label) btn.textContent = label;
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
 * @typedef {{ lastSeatsAt: number, lastFeedAt: number, askedCount: number, streak: number, pending: boolean, timer: any, dueAt: number, scrolled: boolean, onScroll: (() => void) | null }} PagingState
 */
/** @type {WeakMap<Element, PagingState>} */
const pagingByHost = new WeakMap();

/**
 * v0.1.2359(再レビューB): 続きが届いたかは、人数ではなく読み込んだコメントの数で見る(同じ人の新しいコメントも「届いた」)。
 *   正本は commentsTotal。無い・0 のときは各人の commentCount / comments、それも無ければ進捗バーの読み込み済み件数。
 *   最後だけ人数(成功した読み込みを失敗に数えない)。
 * @param {any} b
 * @param {HTMLElement} [host]
 */
const loadedCount = (b, host) => {
  const n = Number(b?.commentsTotal);
  let rowsN = 0;
  let anyRowCount = false;
  if (Array.isArray(b?.rows)) {
    for (const r of b.rows) {
      const c = Number(r?.commentCount);
      if (Number.isFinite(c) && c > 0) { rowsN += c; anyRowCount = true; }
      else if (Array.isArray(r?.comments) && r.comments.length > 0) { rowsN += r.comments.length; anyRowCount = true; }
    }
    if (!anyRowCount) rowsN = b.rows.length;
  }
  let feedN = 0;
  try {
    const bar = host?.querySelector?.('[role="progressbar"]');
    const now = Number(bar?.getAttribute?.('aria-valuenow'));
    if (Number.isFinite(now) && now > 0) feedN = now;
  } catch { /* 進捗が無くてもコメント数で見る */ }
  return Math.max(Number.isFinite(n) && n > 0 ? n : 0, rowsN, feedN);
};

/**
 * @param {HTMLElement & { __nlsbBoard?: any }} host
 * @param {{ onReachEnd?: (intent?: { issue?: boolean }) => (boolean | 'busy' | 'inflight' | 'started' | 'failed' | 'empty' | 'done' | void), hasMoreFeed?: () => boolean }} [opts]
 *   onReachEnd: 全員を描いたあと一番下まで送ったとき(コメントの続きを 1 ページ頼む。'all' は使わない)。
 *     'started'/true = 今頼んだ。'inflight'/'busy' = 前の読み込みが途中(頼まない・数えない・予算は戻さない)。
 *     'failed'/'empty' = 0 件か失敗で確定(1 回だけ数える)。'done'/false = もう続きは無い(ここでだけ予算を戻して止める)。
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
  const ps = { lastSeatsAt: 0, lastFeedAt: 0, askedCount: -1, streak: 0, pending: false, timer: 0, dueAt: 0, scrolled: false, onScroll: null };
  pagingByHost.set(host, ps);
  host.addEventListener('click', (ev) => {
    const t = /** @type {any} */ (ev.target);
    const btn = t && typeof t.closest === 'function' ? t.closest('[data-nl-nvv-more], [data-nl-nvv-feed]') : null;
    if (!btn || !host.contains(btn)) return;
    ev.preventDefault();
    ps.scrolled = true;
    if (btn.hasAttribute('data-nl-nvv-more')) showMore(host);
    else { ps.lastFeedAt = 0; ps.streak = 0; ps.askedCount = -1; ps.pending = false; kick(host, ps, 50); } // 手動: 予算を戻して数え直す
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
  // v0.1.2376(りんく 12-04): 行より下まで送り過ぎた(行が画面の上へ抜けた)ときも「下端に来た」と数える。
  //   以前は r.bottom < 0 を「遠い」扱いにしたので、長い POP を一気に下まで送ると 60 人で止まっていた。
  //   足すたびに行は下へ動くので、行が画面の下へ出たところで自然に止まる(読み続けにはならない)。
  if (r.top <= (win.innerHeight || 0) + NICO_VIDEO_VENUE_NEAR_BOTTOM_PX) return true;
  // 横の欄は窓ではなく中のスクロールで動くことがある。下端まで来ていれば、行が窓の外でも続きを読む
  let el = line.parentElement;
  while (el) {
    try {
      if (el.scrollHeight > el.clientHeight + 8 && el.scrollTop + el.clientHeight >= el.scrollHeight - NICO_VIDEO_VENUE_NEAR_BOTTOM_PX) return true;
    } catch { /* 測れない親は飛ばす */ }
    if (el === host) break;
    el = el.parentElement;
  }
  return false;
}

/** @param {unknown} asked */
function feedInflight(asked) {
  return asked === 'busy' || asked === 'inflight';
}
/** @param {unknown} asked */
function feedFailed(asked) {
  return asked === 'failed' || asked === 'empty';
}
/** @param {unknown} asked */
function feedDone(asked) {
  return asked === false || asked === 'done';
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

/** 失敗が確定したあとの待ち(ms)。途中(in-flight)では使わない @param {number} streak */
function failWaitMs(streak) {
  const n = Math.max(0, streak);
  return Math.min(NICO_VIDEO_VENUE_RETRY_MAX_MS, NICO_VIDEO_VENUE_RETRY_BASE_MS * 2 ** Math.max(0, n - 1));
}

/** @param {HTMLElement & { __nlsbBoard?: any }} host @param {PagingState} ps */
function step(host, ps) {
  ps.timer = 0;
  if (!host.isConnected) { unbindScroll(host, ps); return; }
  if (!nearEnd(host)) return;
  const now = Date.now();
  // v0.1.2375(りんく 12-04): 隠れた人が残っていても、同じ回でコメントの続きも頼む。
  //   以前は全員を出し切るまで頼まなかったので、名簿が多い横の欄(YouTube)は 20 件のまま止まっていた(実測: 隠れた人 757→589 の間 1 回も頼まず)。
  const hiddenLeft = !!host.querySelector('[data-nl-nvv-more]');
  if (hiddenLeft) {
    if (now - ps.lastSeatsAt < SEATS_GAP_MS) kick(host, ps, SEATS_GAP_MS - (now - ps.lastSeatsAt));
    else {
      ps.lastSeatsAt = now;
      showMore(host);
      kick(host, ps, SEATS_GAP_MS); // 足してもまだ下端が見えていれば続ける
    }
  }
  const reachEnd = /** @type {any} */ (host).__nlsbNvvReachEnd;
  if (typeof reachEnd !== 'function') return;
  const got = loadedCount(host.__nlsbBoard, host);
  // 空振りが上限まで確定した。押すまで自動では頼まない。途中の依頼は結果が出るまで握ったまま
  if (ps.streak >= NICO_VIDEO_VENUE_RETRY_LIMIT && !ps.pending) return;

  if (ps.pending) {
    // 送った直後のスクロールでは、結果を待たずに次を送らない(2 秒に 1 回まで)
    const held = now - ps.lastFeedAt;
    if (held < FEED_GAP_MS) { kick(host, ps, FEED_GAP_MS - held); return; }
    /** @type {boolean | string | void} */
    let asked;
    try { asked = reachEnd(); } catch { asked = 'inflight'; } // 前の結果を見るだけ。失敗表示では送らない
    // 前の依頼がまだ途中。結果は未確定なので数えず、予算も戻さず、もう送らない
    if (feedInflight(asked)) {
      kick(host, ps, NICO_VIDEO_VENUE_RETRY_BASE_MS);
      return;
    }
    // ボタンが消えて「終わり」に見えるが、頼んだ分の応答がまだ来ていない(遅い 0 件)。予算は戻さない
    if (feedDone(asked)) {
      if (ps.askedCount >= 0 && got > ps.askedCount) {
        ps.streak = 0;
        ps.pending = false;
        ps.askedCount = -1;
        return;
      }
      if (now - ps.lastFeedAt < NICO_VIDEO_VENUE_RETRY_MAX_MS) {
        kick(host, ps, Math.min(NICO_VIDEO_VENUE_RETRY_BASE_MS, NICO_VIDEO_VENUE_RETRY_MAX_MS - (now - ps.lastFeedAt)));
        return;
      }
      ps.pending = false;
      ps.streak = 0;
      ps.askedCount = -1;
      return;
    }
    // 前の依頼が確定した。増えていれば失敗に数えない。0 件・失敗はちょうど 1 回
    const grew = ps.askedCount >= 0 && got > ps.askedCount;
    if (grew) ps.streak = 0;
    else ps.streak += 1;
    ps.lastFeedAt = now;
    ps.askedCount = got;
    if (feedFailed(asked) || ps.streak >= NICO_VIDEO_VENUE_RETRY_LIMIT) {
      ps.pending = false;
      if (ps.streak >= NICO_VIDEO_VENUE_RETRY_LIMIT) return;
      kick(host, ps, failWaitMs(ps.streak));
      return;
    }
    ps.pending = true; // started: この呼び出しが次の 1 ページを既に送っている
    kick(host, ps, ps.streak > 0 ? Math.min(NICO_VIDEO_VENUE_RETRY_MAX_MS, NICO_VIDEO_VENUE_RETRY_BASE_MS * 2 ** ps.streak) : NICO_VIDEO_VENUE_RETRY_BASE_MS);
    return;
  }

  // 席を足した直後と、成功した続きの直後は 2 秒あける。失敗のあとは倍々(ここではまだ送らない)
  // 席を足しただけの直後は待たない(隠れた人が残っている間も続きを頼む)。全員出したあとは従来どおり 2 秒あける
  const seatWait = ps.lastSeatsAt && !hiddenLeft ? FEED_GAP_MS - (now - ps.lastSeatsAt) : 0;
  const feedWait = ps.lastFeedAt && ps.streak === 0 ? FEED_GAP_MS - (now - ps.lastFeedAt) : 0;
  const failWait = ps.streak > 0 ? failWaitMs(ps.streak) - (ps.lastFeedAt ? now - ps.lastFeedAt : NICO_VIDEO_VENUE_RETRY_MAX_MS) : 0;
  const wait = Math.max(seatWait, feedWait, failWait, 0);
  if (wait > 0) { kick(host, ps, wait); return; }
  /** @type {boolean | string | void} */
  let asked;
  try { asked = reachEnd({ issue: true }); } catch { asked = 'started'; } // 待ちのあと・手動。失敗表示が残っていても新しい more を出す
  if (feedInflight(asked)) {
    kick(host, ps, NICO_VIDEO_VENUE_RETRY_BASE_MS);
    return;
  }
  if (feedDone(asked)) {
    ps.streak = 0;
    ps.askedCount = -1;
    ps.lastFeedAt = now; // 「読み直して」を下端のたびに連打しない(2 秒に 1 回まで)
    return;
  }
  if (feedFailed(asked)) {
    ps.streak += 1;
    ps.askedCount = got;
    ps.lastFeedAt = now;
    if (ps.streak >= NICO_VIDEO_VENUE_RETRY_LIMIT) return;
    kick(host, ps, failWaitMs(ps.streak));
    return;
  }
  // started: 今の 1 ページを送った。結果が出るまで pending(ここでは数えない)
  ps.pending = true;
  ps.lastFeedAt = now;
  ps.askedCount = got;
  kick(host, ps, NICO_VIDEO_VENUE_RETRY_BASE_MS);
}
