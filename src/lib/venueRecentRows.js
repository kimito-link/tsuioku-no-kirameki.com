/**
 * 会場だけを開いている(横の欄の鏡が無い・横の欄を閉じて鏡が止まった)ときの「+N件」札の元になる、直近に届いた行の控え。
 * 数え方の正本は laneHeatTracker.js。ここは同じ行を2度入れず、古い行を落とすだけ。
 * @module venueRecentRows
 */
import { LANE_HEAT_WINDOW_MS, laneHeatFromRows } from './laneHeatTracker.js';
import { attachLaneTilePulse, heatPulseByUid } from './laneTileStats.js';
import { isLaneMirrorStopped } from './laneMirrorWriteGate.js';
import { CANONICAL_TIME_FIELD } from './timeAuthority.js';
import { VENUE_HEAT_WINDOW_MS } from './venueHeat.js';
import { VENUE_LANE_MIRROR_HARD_WINDOW_MS } from './venueLaneParity.js';
import { venueSpeechKey } from './venueSpeech.js';
import { isMarketingSupportRow } from './viewerCommentPace.js';

/** 札の窓より長く持つ(窓の外かどうかは laneHeatFromRows が決める)。 */
const KEEP_MS = LANE_HEAT_WINDOW_MS * 2;

export function createVenueRecentRows() {
  /** @type {Map<string, { row: any, seenAt: number, capturedAt: number }>} */
  const byKey = new Map();
  /** 人ごとの、届いた発言の番号と時刻(ギフト・加入などの行は、鏡と保存の集計と同じく件数に入れない)。鏡が数えた行より後の分だけ足すので、鏡が使われる15分ぶん持つ。 @type {Map<string, { key: string, no: number, at: number }[]>} */
  const recentByUid = new Map();
  let prunedAt = 0;
  /** 保存から集計した人の一覧と、その件数の索引(同じ一覧なら作り直さない)。 @type {{ list: unknown, byUid: Map<string, number> }} */
  let stored = { list: null, byUid: new Map() };
  /** @param {number} nowMs @param {number|null} [vposBaseMs] */
  const heatAt = (nowMs, vposBaseMs) =>
    heatPulseByUid(laneHeatFromRows(Array.from(byKey.values(), (h) => h.row), nowMs, { vposBaseMs }));
  return {
    /** @param {ReadonlyArray<any>|null|undefined} rows @param {number} nowMs */
    note(rows, nowMs) {
      for (const row of rows || []) {
        const key = venueSpeechKey(row);
        const held = byKey.get(key);
        if (held) {
          held.seenAt = nowMs; // 末尾の控えに載っている間は落とさない(落とすと次に読んだとき新着に見える)
          held.capturedAt ||= Number(row?.capturedAt) || 0;
        } else {
          byKey.set(key, { row, seenAt: nowMs, capturedAt: Number(row?.capturedAt) || 0 });
          const uid = String(row?.userId || '').trim();
          const at = Number(row?.[CANONICAL_TIME_FIELD]) || 0;
          if (uid && String(row?.text || '').trim() && !isMarketingSupportRow(row) && nowMs - at < VENUE_LANE_MIRROR_HARD_WINDOW_MS) {
            const recent = (recentByUid.get(uid) || []).filter((r) => nowMs - r.at < VENUE_LANE_MIRROR_HARD_WINDOW_MS);
            // 直近の控え(byKey)から落ちた後に同じ行がもう一度来ても、2件と数えない
            if (!recent.some((r) => r.key === key)) recent.push({ key, no: Number(row?.commentNo) || 0, at });
            recentByUid.set(uid, recent);
          }
        }
      }
      for (const [key, held] of byKey) if (nowMs - held.seenAt > KEEP_MS) byKey.delete(key);
      if (nowMs - prunedAt < 60_000) return;
      prunedAt = nowMs;
      for (const [uid, recent] of recentByUid) if (recent.every((r) => nowMs - r.at >= VENUE_LANE_MIRROR_HARD_WINDOW_MS)) recentByUid.delete(uid);
    },
    /**
     * 直近に書いた人へ札を付けた段を返す。hot は札が付く人がいるか(札は時間で消えるので、描き直しが要る)。
     * @template {Record<string, any[]>} B
     * @param {B} buckets @param {number} nowMs @param {number|null} [vposBaseMs] ニコ生の vpos の基準(分かれば)
     */
    attach(buckets, nowMs, vposBaseMs) {
      const heat = heatAt(nowMs, vposBaseMs);
      return { buckets: attachLaneTilePulse(buckets, heat), hot: heat.size > 0 };
    },
    /**
     * 横の欄の鏡から作った段に、鏡が数えた行より後の分の札と件数を足す。横の欄を閉じると鏡は書かれなくなり、
     * 会場は最長15分その鏡を使い続けるので、足さないと件数が止まり、札は出ないか出たままになる。
     * 鏡を書いた時刻とは比べない(行の時刻は配信サーバーのことがあり、端末の時計が10秒遅れているだけで、数え済みの行を二重に足した)。
     * 番号のあるサービスは番号で比べ、番号の無い行は足さない。番号の無いサービスは行の時刻どうしで比べる。
     * 鏡が書かれたあとに取り込んだ過去のコメントは番号が前なので、この足し算に入らない。会場が保存から集計した件数
     * (鏡の件数と同じ数え方)に、集計した最後の番号より後の行を足した方が多ければ、そちらを出す。
     * @template {Record<string, any[]>} B
     * @param {B} buckets @param {number} nowMs @param {number|null|undefined} vposBaseMs
     * @param {{ capturedAt?: number, countedThrough?: import('./laneHeatTracker.js').CountedThrough }} mirror
     * @param {ReadonlyArray<{ userId?: unknown, commentCount?: unknown }>} [storedCandidates] 会場が保存から集計した人
     * @param {number} [storedThroughNo] その集計に入っている一番後ろの公式番号(分からなければ 0 = 後の行を足さない)
     */
    attachOverMirror(buckets, nowMs, vposBaseMs, mirror, storedCandidates, storedThroughNo = 0) {
      const stopped = isLaneMirrorStopped(mirror, nowMs);
      /** @type {Map<string, number>} */
      const added = new Map();
      const through = mirror.countedThrough;
      if (through) {
        for (const [uid, rows] of recentByUid) {
          const n = rows.filter((r) => (through.no > 0 ? r.no > through.no : r.at > through.at)).length;
          if (n) added.set(uid, n);
        }
      }
      if (storedCandidates && storedCandidates !== stored.list) {
        stored = { list: storedCandidates, byUid: new Map(storedCandidates.map((c) => [String(c?.userId || '').trim(), Number(c?.commentCount) || 0])) };
      }
      const countOf = (/** @type {any} */ item) => {
        const uid = String(item?.entry?.userId || '').trim();
        const base = Number(item?.stats?.commentCount) || 0;
        let fromStored = (uid && storedCandidates && stored.byUid.get(uid)) || 0;
        if (fromStored && storedThroughNo > 0) fromStored += (recentByUid.get(uid) || []).filter((r) => r.no > storedThroughNo).length;
        return { base, now: Math.max(base + (added.get(uid) || 0), fromStored) };
      };
      const behind = (/** @type {any} */ item) => { const c = countOf(item); return c.now > c.base; };
      if (!stopped && added.size === 0 && !Object.values(buckets).some((items) => items.some(behind))) return { buckets, hot: false };
      const out = /** @type {any} */ ({ ...buckets });
      let mirrorHasPulse = false;
      for (const tier of Object.keys(out)) {
        out[tier] = out[tier].map((/** @type {any} */ item) => {
          if (item.pulse) mirrorHasPulse = true;
          const count = countOf(item);
          const next = stopped && item.pulse ? { ...item, pulse: undefined } : item;
          return count.now > count.base ? { ...next, stats: { giftPt: null, adPt: null, ...next.stats, commentCount: count.now } } : next;
        });
      }
      // 横の欄が動いていて新しい行も無ければ、札は鏡のまま(会場が持つ直近の行は一部だけのことがある)
      if (!stopped && added.size === 0) return { buckets: /** @type {B} */ (out), hot: false };
      const bases = [Number(vposBaseMs), Number(through?.vposBaseMs)].filter((b) => b > 0);
      const heat = heatAt(nowMs, bases.length ? Math.min(...bases) : null);
      return { buckets: /** @type {B} */ (attachLaneTilePulse(out, heat)), hot: heat.size > 0 || (mirrorHasPulse && !stopped) };
    },
    /**
     * 会場の熱量(venueHeat.js)を数える行。届いた束だけで数えると、視聴ページから直送された数行(時刻なし)で「静か」、
     * 保存の末尾で「大盛況」と1秒ごとに往復し、そのたびに会場全体を塗り直していた(2026-12-27 計測)。
     * 渡すのは熱量の窓の中の行だけ。控えは2分ぶんあり、コメントが多い配信では届くたびに数千行を写していた。
     * @param {number} nowMs
     */
    captured(nowMs) {
      const since = nowMs - VENUE_HEAT_WINDOW_MS;
      const rows = [];
      for (const { row, capturedAt } of byKey.values()) {
        if (capturedAt >= since) rows.push(row.capturedAt === capturedAt ? row : { ...row, capturedAt });
      }
      return rows;
    },
    clear() {
      byKey.clear();
      recentByUid.clear();
      stored = { list: null, byUid: new Map() };
    }
  };
}
