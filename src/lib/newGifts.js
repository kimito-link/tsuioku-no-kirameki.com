/**
 * ニコ生で新しく出たギフトの一覧(/live/gifts/)の正本(純関数)。集計と HTML の両方。
 *
 * 新しいと数える条件は2つとも満たすこと。
 *   1. 追憶がはじめて見たギフト(見たギフトの控えは api/live-ranking.js が置き場に持つ)
 *   2. 公式の絵の更新日時(画像 URL の ?updatedAt=)が7日以内
 * 1だけだと昔からあるギフトが、2だけだと絵を差し替えた古いギフトが混ざる。
 * 公式のギフトはまとめて絵が更新される日があるので、控えがたまるまで(記録を始めて3日)は入れない。
 *
 * 画像の名前は user<作者のID>_<番号>… が配信者などのオリジナル、それ以外が公式(2026-12-24 実データ)。
 *
 * @module newGifts
 */
import { escapeHtml, formatNumberJa, safeHttpUrl } from './htmlText.js';
import { nicoUserPageUrl } from './nicoUserPage.js';

const DAY_MS = 24 * 60 * 60 * 1000;
export const NEW_GIFT_DAYS = 7;
const OFFICIAL_WARMUP_MS = 3 * DAY_MS;
const NEW_GIFTS_MAX = 60;
const TEXT_MAX = 100;

/** @typedef {{ key: string, name: string, img: string, point: number, madeAt: number, makerId: string, makerName: string, liveId: string, liveTitle: string }} GiftSighting */
/** @typedef {GiftSighting & { firstAt: number, onAir: boolean }} NewGift */
/** @typedef {{ since: number, at: number, gifts: NewGift[] }} NewGiftsStore */

/** @param {unknown} v */
const text = (v) => String(v ?? '').trim().slice(0, TEXT_MAX);

/**
 * 1配信のギフト履歴から、届いたギフトを種類ごとに1つずつ取り出す。
 * @param {any} live collect() の1配信
 * @param {any} json 公式のギフト履歴の応答
 * @returns {GiftSighting[]}
 */
export function giftSightingsOf(live, json) {
  /** @type {Map<string, GiftSighting>} */
  const byKey = new Map();
  for (const h of Array.isArray(json?.data?.histories) ? json.data.histories : []) {
    const img = safeHttpUrl(h?.itemThumbnailUrl);
    const name = text(h?.itemName);
    if (!img || !name) continue;
    const url = new URL(img);
    const key = url.pathname.split('/').pop() || '';
    const madeAt = Number(url.searchParams.get('updatedAt')) * 1000;
    if (!/^[\w.-]{1,120}$/.test(key) || !(madeAt > 0) || byKey.has(key)) continue;
    const makerId = /^user([1-9]\d{0,17})_/.exec(key)?.[1] || '';
    byKey.set(key, {
      key, name, img, madeAt, makerId,
      point: Math.max(0, Math.floor(Number(h.point) || 0)),
      makerName: makerId && makerId === String(live?.streamer?.id || '') ? text(live.streamer.name) : '',
      liveId: String(live?.liveId || ''),
      liveTitle: text(live?.title)
    });
  }
  return [...byKey.values()];
}

/**
 * 一覧に出してよいのは、作ったのも見つけたのも7日以内のものだけ。集計と読み出しの両方で通す。
 * @param {unknown} gifts @param {number} nowMs @returns {NewGift[]}
 */
export function freshGifts(gifts, nowMs) {
  const oldest = nowMs - NEW_GIFT_DAYS * DAY_MS;
  return (Array.isArray(gifts) ? gifts : []).filter((g) => g.firstAt >= oldest && g.madeAt >= oldest);
}

/**
 * @param {NewGiftsStore|null} prev 前回の一覧
 * @param {readonly GiftSighting[]} sightings 今回見たギフト(配信をまたいで重複してよい)
 * @param {ReadonlySet<string>} unseen 控えに無かったギフトの key
 * @param {number} nowMs
 * @returns {NewGiftsStore} はじめて見た日時の新しい順
 */
export function mergeNewGifts(prev, sightings, unseen, nowMs) {
  const since = Number(prev?.since) > 0 ? Number(prev?.since) : nowMs;
  const oldest = nowMs - NEW_GIFT_DAYS * DAY_MS;
  /** @type {Map<string, NewGift>} */
  const byKey = new Map();
  for (const g of freshGifts(prev?.gifts, nowMs)) byKey.set(g.key, { ...g, onAir: false });
  for (const s of sightings) {
    const cur = byKey.get(s.key);
    if (cur) {
      byKey.set(s.key, { ...s, makerName: s.makerName || cur.makerName, firstAt: cur.firstAt, onAir: true });
    } else if (unseen.has(s.key) && s.madeAt >= oldest && (s.makerId || nowMs - since >= OFFICIAL_WARMUP_MS)) {
      byKey.set(s.key, { ...s, firstAt: nowMs, onAir: true });
    }
  }
  const gifts = [...byKey.values()].sort((a, b) => b.firstAt - a.firstAt || b.madeAt - a.madeAt).slice(0, NEW_GIFTS_MAX);
  return { since, at: nowMs, gifts };
}

/** @param {number} ms */
function jstDay(ms) {
  return new Date(ms).toLocaleDateString('ja-JP', { timeZone: 'Asia/Tokyo', month: 'numeric', day: 'numeric' });
}

/** 誰のギフトか。 @param {NewGift} g */
function makerHtml(g) {
  if (!g.makerId) return 'ニコニコ公式';
  return `<a href="${escapeHtml(nicoUserPageUrl(g.makerId))}" target="_blank" rel="noopener noreferrer">${escapeHtml(g.makerName || '作った人のページ')}</a>`;
}

/**
 * 一覧の行。
 * @param {readonly NewGift[]} gifts
 * @param {{ stale?: boolean }} [opts] stale: 集計が止まっている(onAir は最後の集計のときのことなので「放送中」と言わない)
 */
export function newGiftsListHtml(gifts, { stale = false } = {}) {
  return `<ul class="new-gifts">${gifts.map((g) => '<li>'
    + `<img src="${escapeHtml(g.img)}" alt="" width="72" height="72" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    + `<div><b>${escapeHtml(g.name)}</b>`
    + `<p>${g.point > 0 ? `${formatNumberJa(g.point)}pt・` : ''}${makerHtml(g)}・${jstDay(g.firstAt)}に発見</p>`
    + `<p><a href="https://live.nicovideo.jp/watch/${escapeHtml(g.liveId)}" target="_blank" rel="noopener noreferrer">${g.onAir && !stale ? '放送中' : '届いた配信'}: ${escapeHtml(g.liveTitle || g.liveId)}</a></p>`
    + '</div></li>').join('')}</ul>`;
}
