/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】場の空気が赤(強い前向き)のあいだ、送信欄の空きに出す一言と、点滅しないためのならし
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / 温度の再計算
 * 【書けるstorageキー】なし
 * 【正本宣言】赤かは moodTemperatureLabel の「ポジティブ」だけを見る。温度の計算は commentEmotionHeatmap.js
 *
 * commentWarmInvite.js — 場が前向きなとき、空の送信欄へ出す短い一言。
 */

import { moodTemperatureLabel } from './commentEmotionHeatmap.js';
import { deriveCommentPostUiState } from './commentPostUi.js';

/** 空の送信欄に出す一言。押す・急がせる・注意の言葉は使わない。 */
export const COMMENT_WARM_INVITE_TEXT = 'いま書くと届きやすい';

/**
 * 赤とそれ以外が短く往復しても、表示が点滅しない待ち時間。
 * 場のふちの変化(2秒)より長くし、1件の揺らぎでは出さない・消さない。
 */
export const COMMENT_WARM_INVITE_HOLD_MS = 3000;

/**
 * 強い前向き(温度計の赤・ラベル「ポジティブ」)か。ややポジティブは赤に数えない。
 * しきい値は moodTemperatureLabel にあり、ここでは足さない。
 * @param {unknown} temp
 * @returns {boolean}
 */
export function moodIsStrongPositive(temp) {
  const n = Number(temp);
  return moodTemperatureLabel(Number.isFinite(n) ? n : 0) === 'ポジティブ';
}

/**
 * @typedef {{ shown: boolean, arm: ''|'show'|'hide', since: number, text: string }} CommentWarmInviteState
 */

/**
 * いまの温度と時刻から、一言を出すか決める。
 * 出したい状態が HOLD のあいだ続き、反対が短く挟まっても表示は変えない。
 * 新しいタイマーは作らない。呼び出し側の描画のときに now を渡す。
 * @param {CommentWarmInviteState | null | undefined} prev
 * @param {{ temp?: unknown, now?: number, live?: boolean }} input
 * @returns {CommentWarmInviteState}
 */
export function stepCommentWarmInvite(prev, input) {
  const now = Number(input?.now);
  const at = Number.isFinite(now) ? now : 0;
  const live = input?.live !== false;
  const red = live && moodIsStrongPositive(input?.temp);
  const shown = Boolean(prev?.shown);
  const want = red ? 'show' : 'hide';
  const idle = (want === 'show' && shown) || (want === 'hide' && !shown);
  if (idle) {
    return { shown, arm: '', since: at, text: shown ? COMMENT_WARM_INVITE_TEXT : '' };
  }
  const arm = prev?.arm === want && Number.isFinite(Number(prev?.since)) ? prev.arm : want;
  const since = arm === prev?.arm && Number.isFinite(Number(prev?.since)) ? Number(prev.since) : at;
  const heldSince = since > at ? at : since;
  if (at - heldSince >= COMMENT_WARM_INVITE_HOLD_MS) {
    const nextShown = want === 'show';
    return { shown: nextShown, arm: '', since: at, text: nextShown ? COMMENT_WARM_INVITE_TEXT : '' };
  }
  return { shown, arm, since: heldSince, text: shown ? COMMENT_WARM_INVITE_TEXT : '' };
}

/**
 * 送信できる空欄の案内だけを一言に差し替える。
 * 未接続・送信中・エラーの案内は残す(一言で上書きしない)。
 * @param {unknown} basePlaceholder
 * @param {unknown} inviteText
 * @returns {string}
 */
export function commentPlaceholderWithWarmInvite(basePlaceholder, inviteText) {
  const base = String(basePlaceholder ?? '');
  const invite = String(inviteText ?? '');
  if (!invite) return base;
  const idle = deriveCommentPostUiState({ hasWatchUrl: true, hasLiveId: true, hasText: false }).placeholder;
  return base === idle ? invite : base;
}
