/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】VOICEVOX 案内を出すかの判定と、閉じた印の読み書きの形
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし（キー名の定数だけ。読み書きは呼び出し側）
 * 【正本宣言】案内を出すか・閉じた印の形はこのファイルのみ
 *
 * voicevoxGuide.js — VOICEVOX が無いので PC の声で読んでいる間だけの小さな案内。
 * 文言の正本は voiceLagNotice.js。
 */

/** 閉じたことを覚えるキー。true にしたら、もう出さない。 */
export const VOICEVOX_GUIDE_SEEN_KEY = 'nls_voicevox_guide_seen_v1';

/** 入手先。公式サイト以外へは飛ばさない。起動はしない。 */
export const VOICEVOX_OFFICIAL_URL = 'https://voicevox.hiroshiba.jp/';

/**
 * 保存された値が「閉じた」か。true 以外は閉じていない（壊れた値で永久に隠さない）。
 * @param {unknown} value
 */
export function isVoicevoxGuideSeen(value) {
  return value === true;
}

/**
 * chrome.storage.local.get の戻りから、閉じたかどうかを読む。
 * @param {unknown} bag
 */
export function readVoicevoxGuideSeen(bag) {
  if (!bag || typeof bag !== 'object') return false;
  return isVoicevoxGuideSeen(/** @type {Record<string, unknown>} */ (bag)[VOICEVOX_GUIDE_SEEN_KEY]);
}

/**
 * storage.set に渡す形。
 * @returns {Record<string, true>}
 */
export function voicevoxGuideSeenPatch() {
  return { [VOICEVOX_GUIDE_SEEN_KEY]: true };
}

/**
 * 案内を出すか。
 * engineMissingLight（VOICEVOX が無く PC の声で読んでいる）のあいだだけ。
 * 混雑で PC の声になっている lightVoiceActive では出さない。閉じたあとも出さない。
 * @param {{ engineMissingLight?: boolean, lightVoiceActive?: boolean } | null | undefined} diag
 * @param {unknown} seen
 */
export function shouldShowVoicevoxGuide(diag, seen) {
  if (isVoicevoxGuideSeen(seen)) return false;
  if (!diag || diag.engineMissingLight !== true) return false;
  if (diag.lightVoiceActive === true) return false;
  return true;
}
