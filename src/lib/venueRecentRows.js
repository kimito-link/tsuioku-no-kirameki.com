/**
 * 会場だけを開いている(横の欄の鏡が無い)ときの「+N件」札の元になる、直近に届いた行の控え。
 * 数え方の正本は laneHeatTracker.js。ここは同じ行を2度入れず、古い行を落とすだけ。
 * @module venueRecentRows
 */
import { LANE_HEAT_WINDOW_MS, laneHeatFromRows } from './laneHeatTracker.js';
import { attachLaneTilePulse, heatPulseByUid } from './laneTileStats.js';
import { venueSpeechKey } from './venueSpeech.js';

/** 札の窓より長く持つ(窓の外かどうかは laneHeatFromRows が決める)。 */
const KEEP_MS = LANE_HEAT_WINDOW_MS * 2;

export function createVenueRecentRows() {
  /** @type {Map<string, { row: any, seenAt: number }>} */
  const byKey = new Map();
  return {
    /** @param {ReadonlyArray<any>|null|undefined} rows @param {number} nowMs */
    note(rows, nowMs) {
      for (const row of rows || []) {
        const key = venueSpeechKey(row);
        const held = byKey.get(key);
        if (held) held.seenAt = nowMs; // 末尾の控えに載っている間は落とさない(落とすと次に読んだとき新着に見える)
        else byKey.set(key, { row, seenAt: nowMs });
      }
      for (const [key, held] of byKey) if (nowMs - held.seenAt > KEEP_MS) byKey.delete(key);
    },
    /**
     * 直近に書いた人へ札を付けた段を返す。hot は札が付く人がいるか(札は時間で消えるので、描き直しが要る)。
     * @template {Record<string, any[]>} B
     * @param {B} buckets @param {number} nowMs @param {number|null} [vposBaseMs] ニコ生の vpos の基準(分かれば)
     */
    attach(buckets, nowMs, vposBaseMs) {
      const heat = heatPulseByUid(laneHeatFromRows(Array.from(byKey.values(), (h) => h.row), nowMs, { vposBaseMs }));
      return { buckets: attachLaneTilePulse(buckets, heat), hot: heat.size > 0 };
    },
    clear: () => byKey.clear()
  };
}
