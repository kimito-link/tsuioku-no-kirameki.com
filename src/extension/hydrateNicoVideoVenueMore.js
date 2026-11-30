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

/**
 * @param {HTMLElement & { __nlsbBoard?: any }} host
 */
export function hydrateNicoVideoVenueMore(host) {
  if (!host || host.nodeType !== 1) return;
  const board = host.__nlsbBoard;
  const shown = shownByHost.get(host) || NICO_VIDEO_VENUE_SEATS_SHOWN;
  shownByHost.set(host, shown);
  if (board) paintShown(host, board, shown);
  if (host.getAttribute('data-nl-nvv-bound') === '1') return;
  host.setAttribute('data-nl-nvv-bound', '1');
  host.addEventListener('click', (ev) => {
    const t = /** @type {any} */ (ev.target);
    const btn = t && typeof t.closest === 'function' ? t.closest('[data-nl-nvv-more]') : null;
    if (!btn || !host.contains(btn)) return;
    ev.preventDefault();
    const b = host.__nlsbBoard;
    if (!b) return;
    const nextShown = (shownByHost.get(host) || NICO_VIDEO_VENUE_SEATS_SHOWN) + NICO_VIDEO_VENUE_SEATS_SHOWN;
    shownByHost.set(host, nextShown);
    paintShown(host, b, nextShown);
  });
}
