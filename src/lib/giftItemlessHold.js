/**
 * NDGR のギフトを保存する前の取り込み口で、「アイテム無しの1件」を少しだけ待たせる(#1334・#1344)。
 *
 * 実配信では1回の投げごとに、NDGR がまずアイテムID・アイテム名の無い1件を送り、50〜220ms 後に
 * 本当のアイテム付きの1件を送ってくる。両方を保存すると回数・pt が倍になり、コメビュの行・会場の演出・
 * 効果音・読み上げも2回出ていた。
 *
 * 保存(appendGiftEvents)も同じ決まり(giftEventStore.isItemlessGiftTwin)で2件を1件にまとめるが、
 * アイテム無しの1件を先に保存すると、コメビュと会場は「ギフト」という名前で先に出してしまう。
 * そこでここでアイテム無しの1件を最大 ITEMLESS_GIFT_TWIN_WINDOW_MS だけ待たせる:
 *   - 片割れ(同じ人・同じ pt のアイテム付き)が来たら、アイテム無しの1件は保存しない(片割れに番号だけ残す)。
 *   - 片割れが先に来ていたら、あとのアイテム無しの1件は保存しない。
 *   - 待っても片割れが来なければ、そのまま1回として保存する(onFlush)。
 * どの画面も保存されたギフト(nls_gift_events_<lv>)を読むので、ここ1か所で全部の画面が1回になる。
 */

import { ITEMLESS_GIFT_TWIN_WINDOW_MS, isItemlessGiftEvent, isItemlessGiftTwin } from './giftEventStore.js';

/**
 * @typedef {Record<string, any>} RawGift
 * @typedef {{ liveId: string, event: RawGift, at: number }} HeldGift
 * @typedef {{ liveId: string, event: RawGift, at: number, used: boolean }} RecentGift
 * @typedef {{ held: HeldGift[], recent: RecentGift[] }} ItemlessHoldState
 */

/** @returns {ItemlessHoldState} */
export function emptyItemlessHoldState() {
  return { held: [], recent: [] };
}

/**
 * 届いたギフトのうち、今保存してよいもの(pass)と、待たせる・捨てるものを分ける(副作用なし)。
 * @param {ItemlessHoldState} state
 * @param {string} liveId
 * @param {RawGift[]} incoming
 * @param {number} now
 * @param {number} [windowMs]
 * @returns {{ pass: RawGift[], state: ItemlessHoldState }}
 */
export function takeItemlessGiftTwins(state, liveId, incoming, now, windowMs = ITEMLESS_GIFT_TWIN_WINDOW_MS) {
  const held = [...(state?.held || [])];
  const recent = (state?.recent || []).filter((r) => now - r.at <= windowMs).map((r) => ({ ...r }));
  /** @type {RawGift[]} */
  const pass = [];
  for (const ev of Array.isArray(incoming) ? incoming : []) {
    if (!ev || typeof ev !== 'object') continue;
    if (isItemlessGiftEvent(ev)) {
      const twin = recent.find((r) => r.liveId === liveId && !r.used && isItemlessGiftTwin(ev, r.event, now, r.at, windowMs));
      if (twin) {
        twin.used = true; // 片割れが先に保存済み=この1件は足さない
        continue;
      }
      held.push({ liveId, event: ev, at: now });
      continue;
    }
    const i = held.findIndex((h) => h.liveId === liveId && isItemlessGiftTwin(h.event, ev, h.at, now, windowMs));
    if (i >= 0) {
      const [h] = held.splice(i, 1);
      const mid = String(h.event.messageId ?? '').trim();
      pass.push({ ...ev, mergedItemless: true, ...(mid ? { itemlessMessageId: mid } : {}) });
      continue;
    }
    pass.push(ev);
    recent.push({ liveId, event: ev, at: now, used: false });
  }
  return { pass, state: { held, recent } };
}

/**
 * 待たせた時間を過ぎたアイテム無しの1件を取り出す(片割れが来なかった=1回として保存する)。
 * @param {ItemlessHoldState} state
 * @param {number} now
 * @param {number} [windowMs]
 * @returns {{ flush: HeldGift[], state: ItemlessHoldState }}
 */
export function expireHeldItemlessGifts(state, now, windowMs = ITEMLESS_GIFT_TWIN_WINDOW_MS) {
  const held = state?.held || [];
  const flush = held.filter((h) => now - h.at >= windowMs);
  return {
    flush,
    state: { held: held.filter((h) => now - h.at < windowMs), recent: (state?.recent || []).filter((r) => now - r.at <= windowMs) }
  };
}

/**
 * 取り込み口用の小さな入れ物(時計とタイマーを持つ)。
 * @param {{
 *   onFlush: (liveId: string, events: RawGift[], at: number) => void,
 *   now?: () => number,
 *   setTimer?: (fn: () => void, ms: number) => unknown,
 *   windowMs?: number
 * }} opts
 */
export function createItemlessGiftHold(opts) {
  const now = opts.now || (() => Date.now());
  const setTimer = opts.setTimer || ((fn, ms) => setTimeout(fn, ms));
  const windowMs = opts.windowMs ?? ITEMLESS_GIFT_TWIN_WINDOW_MS;
  let state = emptyItemlessHoldState();
  let timerPending = false;

  const schedule = () => {
    if (timerPending || state.held.length === 0) return;
    const due = Math.min(...state.held.map((h) => h.at + windowMs));
    timerPending = true;
    setTimer(() => {
      timerPending = false;
      const r = expireHeldItemlessGifts(state, now(), windowMs);
      state = r.state;
      for (const h of r.flush) {
        try {
          opts.onFlush(h.liveId, [h.event], h.at);
        } catch {
          // 保存の失敗は呼び出し側が記録する。ここで止めると残りが流れない。
        }
      }
      schedule();
    }, Math.max(0, due - now()));
  };

  return {
    /**
     * @param {string} liveId
     * @param {RawGift[]} events
     * @returns {RawGift[]} 今保存してよいギフト
     */
    take(liveId, events) {
      const r = takeItemlessGiftTwins(state, liveId, events, now(), windowMs);
      state = r.state;
      schedule();
      return r.pass;
    },
    /** テスト・診断用: 待っている件数 */
    heldCount() {
      return state.held.length;
    }
  };
}
