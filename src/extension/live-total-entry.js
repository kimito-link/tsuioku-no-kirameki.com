/**
 * live-total-entry.js — `/live/total/` 総合ランキング(ニコ生・ギフト/広告/コメント)の描画。
 *
 * データは /api/live-ranking?total=1(足し算は src/server/supporterTotals.js)。
 * ここに残るのは DOM だけ: 取得・期間の切り替え・組み立て・画像失敗時の差し替え。
 */

import { escapeHtml as esc, formatNumberJa as num } from '../lib/htmlText.js';
import { deriveAvatarUrlFromUid } from '../lib/deriveAvatarUrlFromUid.js';
import { nicoUserPageUrl } from '../lib/nicoUserPage.js';

const elRoot = /** @type {HTMLElement} */ (document.getElementById('total-root'));
const elMeta = /** @type {HTMLElement} */ (document.getElementById('meta'));
const elPeriod = /** @type {HTMLFormElement} */ (document.getElementById('period'));

const IMG_BASE = '/extension/images/yukkuri-charactore-english/';
const COLS = [
  { kind: 'gift', title: 'ギフト', unit: 'pt', face: IMG_BASE + 'konta/kitsune-yukkuri-smile-mouth-open.thumb128.png' },
  { kind: 'ad', title: '広告', unit: 'pt', face: IMG_BASE + 'tanunee/tanuki-yukkuri-normal-mouth-open.thumb128.png' },
  { kind: 'comment', title: 'コメント', unit: '件', face: IMG_BASE + 'link/link-yukkuri-smile-mouth-open.thumb128.png' }
];
const EMPTY_FACE = IMG_BASE + 'tanunee/tanuki-yukkuri-half-eyes-mouth-closed.thumb128.png';
/** @type {Record<string, string>} */
const PERIOD_TEXT = { week: '今週', month: '今月', all: '全期間' };

/** @type {any|null} */
let data = null;

/** @param {number} ms */
function jstDate(ms) {
  return new Date(ms).toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric' });
}

/** @param {number} ms */
function jstTime(ms) {
  return new Date(ms).toLocaleTimeString('ja-JP', { timeZone: 'Asia/Tokyo', hour: '2-digit', minute: '2-digit' });
}

/** @param {string} key 'YYYY-MM-DD'(週の月曜) */
function weekLabel(key) {
  const [, m, d] = key.split('-').map(Number);
  return `${m}月${d}日(月)から`;
}

/** @param {string} period @param {any} board */
function periodNote(period, board) {
  if (period === 'week') return weekLabel(board.key);
  if (period === 'month') return `${Number(board.key.slice(5))}月`;
  return `${jstDate(data.since)}から`;
}

/** @param {{ rank: number, uid: string, name: string, value: number }} r @param {string} unit */
function rowHtml(r, unit) {
  const ava = deriveAvatarUrlFromUid(r.uid);
  const img = ava
    ? `<img class="ava" src="${esc(ava)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : '<span class="ava"></span>';
  const inner = `<span class="no${r.rank <= 3 ? ' top' : ''}">${r.rank}</span>${img}`
    + `<span class="nm">${esc(r.name || r.uid)}</span><span class="pt">${num(r.value)}${unit}</span>`;
  const url = nicoUserPageUrl(r.uid);
  return `<li>${url ? `<a class="rank-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${inner}</a>` : inner}</li>`;
}

/** @param {string} period */
function render(period) {
  const cols = COLS.map((c) => {
    const board = data.boards[c.kind][period];
    const head = `<h3><img src="${esc(c.face)}" alt="" loading="lazy" decoding="async">${c.title}`
      + `<span class="sum">${num(board.people)}人</span></h3>`;
    const body = board.rows.length
      ? `<ol class="rank">${board.rows.map((/** @type {any} */ r) => rowHtml(r, c.unit)).join('')}</ol>`
      : `<p class="empty"><img src="${esc(EMPTY_FACE)}" alt="" loading="lazy" decoding="async">まだいません</p>`;
    return `<div class="col">${head}${body}</div>`;
  }).join('');
  const first = data.boards.gift[period];
  elRoot.innerHTML = `<section class="live"><h2 class="total-head">${PERIOD_TEXT[period]}<small>${esc(periodNote(period, first))}</small></h2>`
    + `<div class="cols">${cols}</div></section>`;
  for (const img of elRoot.querySelectorAll('img.ava')) {
    img.addEventListener('error', () => {
      const span = document.createElement('span');
      span.className = 'ava';
      img.replaceWith(span);
    }, { once: true });
  }
}

function currentPeriod() {
  return String(new FormData(elPeriod).get('period') || 'week');
}

async function load() {
  const res = await fetch('/api/live-ranking?total=1');
  if (res.status === 404) {
    elMeta.textContent = 'まだ数え始めていません。最初の集計まで少し待ってください（5〜15分）。';
    elRoot.innerHTML = '';
    return;
  }
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  data = await res.json();
  elMeta.innerHTML = `<b>${esc(jstDate(data.since))}</b>から数えています。最後の集計 ${esc(jstTime(data.at))}`;
  render(currentPeriod());
}

elPeriod.addEventListener('change', () => { if (data) render(currentPeriod()); });

load().catch(() => {
  elMeta.textContent = '読み込めませんでした。少し待ってから開き直してください。';
});
