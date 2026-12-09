/**
 * 【層】L0 判定層(純粋関数・DOM/chrome.* には触れない)
 * 【この箱に入るもの】「+N件」札が意味どおりかの自己検査(発言していない人に札が付いた数)
 * 【この箱に入らないもの】札そのものの判定(laneHeatTracker.js が正本)・描画・storage
 * 【書けるstorageキー】なし
 * 【正本宣言】札の自己検査の数え方はこのファイルのみ
 *
 * lanePulseProbe.js — 札の自己検査(2026-12-07・退化を止める計器 2)
 *
 * ■ なぜ要るか(りんく「散々禁止したはず」「計器いれてないの？」)
 *   ニコ生の横の欄で、発言していない人を含むほぼ全員に「+N件」札が付いた。札の意味は「直近60秒に発言した人」だが、
 *   判定(laneHeatTracker)は件数が増えたかだけを見るので、過去のコメントが読み足されると全員が光る。
 *   状態ページの診断には「描いた札が意味どおりか」を確かめる項目が無く、赤にならなかった。
 *
 * ■ 何を数えるか
 *   札が付いた人のうち、その人の最新の発言(集計が持つ時刻)が窓(60秒)より古い人の数。0 が正常。
 *   記録の再生が要らないので、本物の配信でそのまま動く。札の判定を直しても、この検査は残す(また崩れたら赤)。
 *   あわせて、崩れたときの供給(暫定か・行数・最大の増分)を控え、どの届き方で起きたかを後から読めるようにする。
 * @module lanePulseProbe
 */

/** 札の窓の端で揺れないための余裕(描き直しの間隔ぶん)。 */
export const LANE_PULSE_STALE_SLACK_MS = 5_000;

/**
 * @typedef {{
 *   observes: number, badgedNow: number, staleNow: number, staleMax: number, staleObserves: number,
 *   lastAt: number, lastStaleAt: number,
 *   worst: { at: number, stale: number, badged: number, people: number, provisional: boolean, maxDelta: number, oldestSec: number }|null
 * }} LanePulseProbeState
 */

/** @returns {LanePulseProbeState} */
export function createLanePulseProbe() {
  return { observes: 0, badgedNow: 0, staleNow: 0, staleMax: 0, staleObserves: 0, lastAt: 0, lastStaleAt: 0, worst: null };
}

/**
 * 札の結果を、集計が持つ最新の発言時刻と突き合わせる。
 * @param {ReadonlyMap<string, { heat: number }>|null|undefined} heatByUid laneHeatTracker の結果
 * @param {ReadonlyMap<string, number>} lastSpokeAtByUid uid → 最新の発言時刻(ms)。時刻が無い人は検査しない
 * @param {number} nowMs
 * @param {number} windowMs 札の窓
 * @returns {{ badged: number, stale: number, maxDelta: number, oldestSec: number }}
 */
export function countStalePulses(heatByUid, lastSpokeAtByUid, nowMs, windowMs) {
  let badged = 0;
  let stale = 0;
  let maxDelta = 0;
  let oldestMs = 0;
  if (!heatByUid || typeof heatByUid.forEach !== 'function') return { badged, stale, maxDelta, oldestSec: 0 };
  heatByUid.forEach((v, uid) => {
    const heat = Number(v && v.heat);
    if (!(heat > 0)) return;
    badged += 1;
    const at = Number(lastSpokeAtByUid.get(uid));
    if (!(at > 0)) return;
    const age = nowMs - at;
    if (age < windowMs + LANE_PULSE_STALE_SLACK_MS) return;
    stale += 1;
    if (heat > maxDelta) maxDelta = heat;
    if (age > oldestMs) oldestMs = age;
  });
  return { badged, stale, maxDelta, oldestSec: Math.round(oldestMs / 1000) };
}

/**
 * 1回の観測を控える。
 * @param {LanePulseProbeState} probe
 * @param {{ badged: number, stale: number, maxDelta: number, oldestSec: number }} counted
 * @param {{ nowMs: number, people: number, provisional: boolean }} ctx
 */
export function recordLanePulseObserve(probe, counted, ctx) {
  probe.observes += 1;
  probe.lastAt = ctx.nowMs;
  probe.badgedNow = counted.badged;
  probe.staleNow = counted.stale;
  if (counted.stale <= 0) return;
  probe.staleObserves += 1;
  probe.lastStaleAt = ctx.nowMs;
  if (counted.stale > probe.staleMax) {
    probe.staleMax = counted.stale;
    probe.worst = {
      at: ctx.nowMs, stale: counted.stale, badged: counted.badged, people: ctx.people,
      provisional: ctx.provisional === true, maxDelta: counted.maxDelta, oldestSec: counted.oldestSec
    };
  }
}

/**
 * 診断 JSON 用の写し。
 * @param {LanePulseProbeState} probe
 * @param {number} nowMs
 */
export function snapshotLanePulseProbe(probe, nowMs) {
  return {
    observes: probe.observes,
    badgedNow: probe.badgedNow,
    staleNow: probe.staleNow,
    staleMax: probe.staleMax,
    staleObserves: probe.staleObserves,
    lastAgoMs: probe.lastAt ? Math.max(0, nowMs - probe.lastAt) : null,
    lastStaleAgoMs: probe.lastStaleAt ? Math.max(0, nowMs - probe.lastStaleAt) : null,
    worst: probe.worst ? { ...probe.worst, agoMs: Math.max(0, nowMs - probe.worst.at) } : null
  };
}
