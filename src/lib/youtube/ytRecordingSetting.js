/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】YouTube 系の記録係が読む「記録を ON / OFF」のキーと判定
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*(読み取りは呼び出し側が渡す)
 * 【書けるstorageキー】なし
 * 【正本宣言】YouTube 系の記録 ON/OFF の判断根拠はこのファイルのみ
 *
 * ytRecordingSetting.js — 横の欄の記録 ON/OFF を YouTube 系の記録係に効かせる。
 */
// YouTube 系(YouTube・Twitch・Kick・ふわっち・SHOWROOM・ミクチャ・ツイキャス・TikTok・ABEMA)の
//   記録係(extension-youtube/src/background-entry.js)が、横の欄の「記録を ON / OFF」を読むための小さな部品。
//
// ■ なぜ要るか(2026-12-05 実測)
//   横の欄(yt-sidepanel.html)はニコ生版の画面の写しで、設定は仕切り(ytMergedIsolation.js)を通って
//   「ytm:nls_recording_enabled」に保存される。ところが記録係はこのキーを一度も読んでいなかったので、
//   「OFF＝見るだけ（保存されない）」にしてもコメントが保存され続けていた。
// ■ 決まり
//   - 本体に同梱した版(merged)は「ytm:」付きのキー、単体の YouTube 版は素のキーを読む(仕切りは画面側だけにある)。
//   - 既定は ON(ニコ生版の isRecordingEnabled と同じ=false を明示したときだけ OFF)。
//   - 読めなかったときは ON に倒す(設定の読み取り失敗で記録が黙って止まるのを避ける)。
import { KEY_RECORDING, isRecordingEnabled } from '../storageKeys.js';
import { ytMergedStorageKey } from './ytMergedIsolation.js';

/** @param {boolean} merged 本体に同梱した版か */
export function ytRecordingStorageKey(merged) {
  return merged ? ytMergedStorageKey(KEY_RECORDING) : KEY_RECORDING;
}

/**
 * @param {(keys: string) => Promise<Record<string, unknown> | undefined>} storageGet chrome.storage.local.get
 * @param {boolean} merged
 * @returns {Promise<boolean>}
 */
export async function readYtRecordingEnabled(storageGet, merged) {
  const key = ytRecordingStorageKey(merged);
  try {
    const bag = await storageGet(key);
    return isRecordingEnabled(bag?.[key]);
  } catch {
    return true;
  }
}
