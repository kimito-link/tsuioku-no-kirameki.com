// venueSpokenHold.js — 話したばかりで、まだ記録の集計に入っていない人の席を持っておく。
// @layer L1 — 計算だけ(画面も保存も触らない)
//
// 会場の席は「記録の集計(30秒おき)」と「横の欄の鏡(数秒おき)」から作り直す。どちらにもまだ居ない人は
//   作り直しのたびに席から消え、次の集計で別の番号の席に戻っていた
//   (2026-12-28 ツイキャスの本物のページ: 23人が座った0.6秒後に1人になり、117秒で143人中32人の席の番号が変わった)。
// 集計に入ったら手放す。いつまでも入らない人(記録しない設定など)は、最後に話してから HOLD_MS で手放す。

import { ageMsOf } from './timeAuthority.js';

/** 記録のまとめ書きを待つ長さ。集計(30秒おき)が数回まわれば足りる */
export const VENUE_SPOKEN_HOLD_MS = 5 * 60_000;

/** @typedef {{ userId: string, name: string, avatar: string, text: string, capturedAt: number, [k: string]: any }} HeldRow */

export function createVenueSpokenHold() {
  /** @type {Map<string, HeldRow>} */
  const held = new Map();
  return {
    /**
     * @param {ReadonlyArray<{ userId?: string, name?: string }>} speeches
     * @param {number} nowMs
     */
    note(speeches, nowMs) {
      for (const sp of speeches) {
        const userId = String(sp?.userId || '').trim();
        if (!userId) continue;
        const name = String(sp.name || '').trim() || held.get(userId)?.name || '';
        held.set(userId, { userId, name, avatar: '', text: '', capturedAt: nowMs });
      }
    },
    /**
     * 作り直した行の後ろに、まだ入っていない人を足す。足す人が居なければ同じ配列を返す。
     * @template {{ userId?: unknown }} R
     * @param {ReadonlyArray<R>} rows
     * @param {{ has: (userId: string) => boolean }} recorded 記録の集計に入った人
     * @param {number} nowMs
     * @param {(userId: string) => boolean} isExcluded 席に出さない人(配信者・コメントを消された人)
     * @returns {Array<R | HeldRow>}
     */
    appendTo(rows, recorded, nowMs, isExcluded) {
      for (const [userId, row] of held) {
        if (recorded.has(userId) || isExcluded(userId) || (ageMsOf(row.capturedAt, nowMs) || 0) > VENUE_SPOKEN_HOLD_MS) held.delete(userId);
      }
      if (!held.size) return /** @type {Array<R | HeldRow>} */ (rows);
      const seated = new Set(rows.map((r) => String(r?.userId || '').trim()));
      return [...rows, ...[...held.values()].filter((r) => !seated.has(r.userId)).map((r) => ({ ...r }))];
    },
    clear() { held.clear(); }
  };
}
