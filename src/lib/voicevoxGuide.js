/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】VOICEVOX への案内を出すかの判定と、その文言・URL
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし(鍵の定義は storageKeys.js・読むのは呼び出し側)
 * 【正本宣言】VOICEVOX への案内の文言・URL・出す条件はこのファイルのみ
 *
 * voicevoxGuide.js — 「いまは PC の声で読んでいます。VOICEVOX を起動すると自動で切り替わります。」を
 *   一度だけ出すかの判定。
 *
 * なぜ: VOICEVOX が見つからず PC の声で読み上げている人は、声が出ているので困っていないように見える。
 *   より良い声への入口(VOICEVOX は無料)と、起動すれば勝手に切り替わることを、数件読んだ後に一度だけ伝える。
 *   PC の声で数件読んだ後にするのは、開いた瞬間に案内を重ねないため。
 *
 * 裏取り: engineMissingLight は voicePlayer._connect の生存確認が失敗し、
 *   shouldFallbackToLightWhenEngineMissing が true のときだけ立つ(voiceLagNotice.js:58 付近と同じ計器)。
 */

import { KEY_VOICEVOX_GUIDE_SEEN } from './storageKeys.js';

export { KEY_VOICEVOX_GUIDE_SEEN };

/** 案内の文(1行)。 */
export const VOICEVOX_GUIDE_TEXT =
  'いまは PC の声で読んでいます。VOICEVOX を起動すると自動で切り替わります。';

/** 案内に添えるリンクの文字。 */
export const VOICEVOX_GUIDE_LINK_TEXT = 'VOICEVOX を入れる(無料)';

/** 案内に添えるリンク先(VOICEVOX 公式)。 */
export const VOICEVOX_GUIDE_URL = 'https://voicevox.hiroshiba.jp/';

/** PC の声でこれだけ読んだら案内を出す(開いた瞬間に重ねない)。 */
export const VOICEVOX_GUIDE_MIN_LIGHT_READS = 3;

/**
 * VOICEVOX への案内を出すか。
 *   - engineMissingLight === true(VOICEVOX が見つからない)のときだけ。
 *   - 一度閉じたら(seen)出さない。
 *   - engineMissingLight が false→true になった時点(lightReadBaseline)から
 *     PC の声で VOICEVOX_GUIDE_MIN_LIGHT_READS 件以上読んでから。
 *     混雑で PC の声に切り替わっていた分(lightReadBaseline より前)は数えない。
 *   - 混雑で PC の声に切り替わっただけ(lightVoiceActive)では出さない(引数に来ても見ない)。
 *   - engineMissingLight が false に戻ったら false=自動で消す。
 *
 * @param {{ engineMissingLight?: unknown, lightReadCount?: unknown, lightReadBaseline?: unknown, seen?: unknown }} [state]
 * @returns {boolean}
 */
export function shouldShowVoicevoxGuide(state = {}) {
  if (state.seen === true) return false;
  if (state.engineMissingLight !== true) return false;
  const reads = Number(state.lightReadCount);
  const baseline = Number(state.lightReadBaseline) || 0;
  return Number.isFinite(reads) && reads - baseline >= VOICEVOX_GUIDE_MIN_LIGHT_READS;
}
