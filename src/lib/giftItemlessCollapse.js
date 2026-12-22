/**
 * 保存を通らない「NDGR の生のギフト」を、1回の投げ=1件にそろえる純粋部品(#1334・#1344・#1361 の続き)。
 *
 * 実配信では1回の投げごとに NDGR が2件送ってくる:
 *   1件目: アイテムID・アイテム名が空。pt・送り主は本物。
 *   2件目: 50〜220ms 後。本当のアイテム。同じ pt・同じ送り主。別のメッセージ番号。
 * 拡張の取り込み口(giftItemlessHold)と保存(appendGiftEvents)は #1361 で直った。
 * ここは保存を通らずに生の NDGR を直接見る画面(スマホアプリの live-ranking「💬 コメントを流す」)のための部品。
 *
 * 2件が同じ投げかどうかは giftEventStore.isItemlessGiftTwin の1つの決まりだけで決める(ここに別の決まりを書かない)。
 *   - pairItemlessGiftTwins: 1回分の束の中で、アイテム無しの1件とアイテム付きの片割れを組にする(届く順に関係なし)。
 *   - collapseItemlessGiftTwins: 組になったアイテム無しの1件を落として、片割れに番号だけ残す。
 *   - takeDirectGiftRows: 束をまたいで組にする(segment は約16秒の窓なので、2件が別の束に分かれることがある)。
 *     先にアイテム無しの1件を出していたら、あとから来た片割れでその行を「置き換える」(行は増えない)。
 * 片割れが来なかったアイテム無しの1件は消さない=1回として数える。
 *
 * 保存されたギフト(nls_gift_events_<lv>)を読むところは、みんな readStoredGiftEvents を通す。
 *   #1361 より前に保存した放送には、1回の投げが2件のまま残っている(保存は書き換えない)。
 *   読むたびにここで1回=1件にそろえるので、合計・一覧・順位・書き出しが過去の放送でも1回分になる。
 */

import { ITEMLESS_GIFT_TWIN_WINDOW_MS, giftEventTwinAt, giftThrowIdentityKey, isItemlessGiftEvent, isItemlessGiftTwin, isMessageIdGiftGhost } from './giftEventStore.js';

/**
 * @template T
 * @typedef {{
 *   timeOf?: (row: T) => number,
 *   eventOf?: (row: T) => Record<string, any>,
 *   windowMs?: number
 * }} TwinOptions
 *   timeOf: その1件が届いた(または配信上の)時刻。既定は at → atMs(保存されたギフトは呼び出し側が時刻の読み方を渡す)。
 *   eventOf: isItemlessGiftTwin が読む形(userId / nickname / itemId / itemName / point)に直す。既定はそのまま。
 */

/** @param {Record<string, any>} row */
function defaultTimeOf(row) {
  return Number(row?.at ?? row?.atMs) || 0;
}

/**
 * 束の中で、アイテム無しの1件とアイテム付きの片割れを組にする(副作用なし)。
 *   アイテム無しの1件を時刻順に見て、まだ組になっていない片割れのうち時刻がいちばん近いものと組む
 *   (同じ人が同じ pt を続けて投げても、それぞれ自分の片割れと組む)。
 *   すでにアイテム無しの1件を組み込んだ記録(mergedItemless)は、もう片割れにしない。
 * @template T
 * @param {T[]} rows
 * @param {TwinOptions<T>} [opts]
 * @returns {Array<[number, number]>} [アイテム無しの位置, 片割れの位置] の組
 */
export function pairItemlessGiftTwins(rows, opts = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const timeOf = opts.timeOf || /** @type {(row: T) => number} */ (defaultTimeOf);
  const eventOf = opts.eventOf || ((/** @type {any} */ row) => row);
  const windowMs = opts.windowMs ?? ITEMLESS_GIFT_TWIN_WINDOW_MS;
  const evs = list.map((r) => (r && typeof r === 'object' ? eventOf(r) : null));
  const ats = list.map((r) => (r && typeof r === 'object' ? Number(timeOf(r)) || 0 : 0));
  /** @type {number[]} */
  const itemless = [];
  /** @type {number[]} */
  const fulls = [];
  evs.forEach((e, i) => {
    if (!e || typeof e !== 'object') return;
    if (isItemlessGiftEvent(e)) itemless.push(i);
    else if (e.mergedItemless !== true && /** @type {any} */ (list[i]).mergedItemless !== true) fulls.push(i);
  });
  itemless.sort((a, b) => ats[a] - ats[b] || a - b);
  const claimed = new Set();
  /** @type {Array<[number, number]>} */
  const pairs = [];
  for (const i of itemless) {
    let best = -1;
    let bestGap = Infinity;
    for (const j of fulls) {
      if (claimed.has(j)) continue;
      if (!isItemlessGiftTwin(evs[i], evs[j], ats[i], ats[j], windowMs)) continue;
      const gap = Math.abs(ats[j] - ats[i]);
      // 同じ近さなら、あとから届いた方(NDGR は必ずアイテム無しを先に送る)。
      if (gap < bestGap || (gap === bestGap && ats[j] >= ats[i])) {
        best = j;
        bestGap = gap;
      }
    }
    if (best >= 0) {
      claimed.add(best);
      pairs.push([i, best]);
    }
  }
  return pairs;
}

/**
 * 束の中で組になったアイテム無しの1件を落とし、片割れに mergedItemless と番号(itemlessMessageId)を残す。
 * 組にならなかった1件はそのまま(並びも変えない)。
 * @template {Record<string, any>} T
 * @param {T[]} rows
 * @param {TwinOptions<T>} [opts]
 * @returns {T[]}
 */
export function collapseItemlessGiftTwins(rows, opts = {}) {
  const list = Array.isArray(rows) ? rows : [];
  const pairs = pairItemlessGiftTwins(list, opts);
  if (pairs.length === 0) return list.slice();
  const drop = new Set(pairs.map(([i]) => i));
  /** @type {Map<number, number>} */
  const fullToItemless = new Map(pairs.map(([i, j]) => [j, i]));
  /** @type {T[]} */
  const out = [];
  list.forEach((row, idx) => {
    if (drop.has(idx)) return;
    const i = fullToItemless.get(idx);
    if (i === undefined) {
      out.push(row);
      return;
    }
    const mid = String(list[i]?.messageId ?? '').trim();
    out.push({ ...row, mergedItemless: true, ...(mid ? { itemlessMessageId: mid } : {}) });
  });
  return out;
}

/** 束をまたいで覚えておく時間の幅(配信上の時刻)。片割れの幅より十分長く。 */
const DIRECT_RECENT_SPAN_MS = ITEMLESS_GIFT_TWIN_WINDOW_MS * 4;
/** 束をまたいで覚えておく件数の上限。 */
const DIRECT_RECENT_MAX = 200;

/**
 * @typedef {{ name: string, itemName: string, point: number|null, atMs: number, userId?: string, itemId?: string, messageId?: string, mergedItemless?: boolean, itemlessMessageId?: string }} DirectGiftRow
 * @typedef {{ key: string, row: DirectGiftRow, paired: boolean }} DirectRecent
 * @typedef {{ recent: DirectRecent[] }} DirectGiftState
 */

/** @returns {DirectGiftState} */
export function emptyDirectGiftState() {
  return { recent: [] };
}

/** @param {DirectGiftRow} r */
function directEventOf(r) {
  return { userId: r.userId || '', nickname: r.name || '', itemId: r.itemId || '', itemName: r.itemName || '', point: r.point };
}

/** @param {DirectGiftRow} r */
function directTimeOf(r) {
  return Number(r.atMs) || 0;
}

/**
 * 生の NDGR ギフト行(ndgrGiftsFromSegment)を、1回の投げ=1行にして画面へ渡す(副作用なし)。
 *   add: 新しく並べる行。key は呼び出し側の keyOf の値(行を置き換えるときの目印)。
 *   replace: すでに並べたアイテム無しの行を、片割れ(アイテム付き)で置き換える。
 * 時刻は配信上の時刻(atMs)で比べる。segment は読み終わってから届くので、届いた時刻では比べられない。
 * @param {DirectGiftState} state
 * @param {DirectGiftRow[]} incoming
 * @param {(row: DirectGiftRow) => string} keyOf
 * @returns {{ add: Array<{ key: string, row: DirectGiftRow }>, replace: Array<{ key: string, row: DirectGiftRow }>, state: DirectGiftState }}
 */
export function takeDirectGiftRows(state, incoming, keyOf) {
  const fresh = (Array.isArray(incoming) ? incoming : []).filter((r) => r && typeof r === 'object');
  const recent = (state?.recent || []).map((r) => ({ ...r }));
  const open = recent.filter((r) => !r.paired);
  // 先に並べたまだ組になっていない行 + 新しい行を、1つの決まりでまとめて組にする。
  const pool = [...open.map((r) => r.row), ...fresh];
  const pairs = pairItemlessGiftTwins(pool, { timeOf: directTimeOf, eventOf: directEventOf });
  const nOld = open.length;
  /** @type {Set<number>} 新しい行のうち並べないもの(位置は fresh の中) */
  const skip = new Set();
  /** @type {Map<number, DirectGiftRow>} 新しい行のうち片割れを組み込んで並べるもの */
  const merged = new Map();
  /** @type {Array<{ key: string, row: DirectGiftRow }>} */
  const replace = [];
  for (const [i, j] of pairs) {
    const itemless = pool[i];
    const full = pool[j];
    const mid = String(itemless.messageId ?? '').trim();
    const row = { ...full, name: full.name || itemless.name, mergedItemless: true, ...(mid ? { itemlessMessageId: mid } : {}) };
    if (i < nOld && j >= nOld) {
      // 先に出したアイテム無しの行を、あとから来た片割れで置き換える。
      open[i].paired = true;
      open[i].row = row;
      replace.push({ key: open[i].key, row });
      skip.add(j - nOld);
    } else if (i >= nOld && j < nOld) {
      // 片割れはもう並んでいる=アイテム無しの1件は足さない。
      open[j].paired = true;
      skip.add(i - nOld);
    } else if (i >= nOld && j >= nOld) {
      skip.add(i - nOld);
      merged.set(j - nOld, row);
    }
  }
  /** @type {Array<{ key: string, row: DirectGiftRow }>} */
  const add = [];
  fresh.forEach((r, idx) => {
    if (skip.has(idx)) return;
    const row = merged.get(idx) || r;
    const key = String(keyOf(r) ?? '');
    add.push({ key, row });
    recent.push({ key, row, paired: merged.has(idx) });
  });
  const newest = recent.reduce((m, r) => Math.max(m, directTimeOf(r.row)), 0);
  const pruned = recent.filter((r) => newest - directTimeOf(r.row) <= DIRECT_RECENT_SPAN_MS).slice(-DIRECT_RECENT_MAX);
  return { add, replace, state: { recent: pruned } };
}

/**
 * 保存されたギフト(nls_gift_events_<lv> の値)を、画面・合計・書き出しに渡せる形で読む(副作用なし)。
 *   #1361 より前の放送では1回の投げが「アイテム無し」+「アイテム付き」の2件で残っている。
 *   組になったアイテム無しの1件を落とし、アイテム付きの1件だけを数える(collapseItemlessGiftTwins と同じ1つの決まり)。
 *   両方アイテム付き・両方アイテム無しの2件は別々の2回のまま。#1361 以後の保存はそのまま返る。
 *   過去ログの読み違いでできた偽のギフト(isMessageIdGiftGhost)も落とす。
 *   時刻は NDGR が届いた時刻(giftEventTwinAt)で比べる。何度通しても同じ結果。保存は書き換えない。
 *   投げられた時刻(thrownAt)が分かるものは、capturedAt をその時刻にして渡す。「もう出したか」の鍵は保存のときのまま。
 * @param {unknown} raw storage から読んだ値
 * @returns {any[]}
 */
export function readStoredGiftEvents(raw) {
  if (!Array.isArray(raw)) return [];
  return collapseItemlessGiftTwins(raw.filter((e) => !isMessageIdGiftGhost(e)), { timeOf: giftEventTwinAt }).map(withThrownTime);
}

/** @param {any} e */
function withThrownTime(e) {
  if (!(Number(e?.thrownAt) > 0) || e.capturedAt === e.thrownAt) return e;
  return { ...e, throwIdentity: giftThrowIdentityKey(e), ndgrAt: giftEventTwinAt(e), capturedAt: e.thrownAt };
}
