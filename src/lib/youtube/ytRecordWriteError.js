/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】YouTube 系の記録係がコメントを書けなかったときに、横の欄の「保存に失敗しました」に出す値とキー
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*(書き込みは呼び出し側=extension-youtube/src/background-entry.js)
 * 【書けるstorageキー】なし
 *
 * ytRecordWriteError.js — コメントの記録(IndexedDB)が書けないとき、黙って止めずに横の欄へ出す(2026-12-15)。
 *
 * ■ なぜ要るか(「100年後も安全」)
 *   ディスクの空きが無い・容量の上限に当たる(QuotaExceededError)と、記録係は yt_ingest_diag に書くだけで、
 *   どの画面もそれを読まなかった。記録が止まっても横の欄は何も言わない。
 *   横の欄はニコ生版の画面の写しで、ニコ生版の「保存に失敗しました」の帯(KEY_STORAGE_WRITE_ERROR を読む)を
 *   そのまま持っている。記録係が YouTube 版の保存場所へ同じキーを書けば、その帯がそのまま出る。
 * ■ 決まり
 *   - 本体に同梱した版(merged)は「ytm:」付きのキー、単体の YouTube 版は素のキー(仕切りは画面側だけにある)。
 *   - 記録係が書いた印には source を付け、次に書けたとき消すのは自分の印だけ(画面が書いた別の失敗は消さない)。
 *   - 疑似の配信番号は利用者に意味が無いので liveId は付けない(帯はどの配信を見ていても出る)。
 */
import { KEY_STORAGE_WRITE_ERROR } from '../storageKeys.js';
import { buildStorageWriteErrorPayload } from '../storageErrorState.js';
import { ytMergedStorageKey } from './ytMergedIsolation.js';

/** 記録係が書いた印の目印 */
export const YT_RECORD_WRITE_ERROR_SOURCE = 'yt_record';

/** @param {boolean} merged 本体に同梱した版か */
export function ytStorageWriteErrorKey(merged) {
  return merged ? ytMergedStorageKey(KEY_STORAGE_WRITE_ERROR) : KEY_STORAGE_WRITE_ERROR;
}

/**
 * 帯の中に出す一言。容量の上限だけは何が起きたかを言葉で言う(ほかは名前をそのまま短く)。
 * @param {unknown} err
 * @returns {string}
 */
export function ytRecordWriteErrorMessage(err) {
  const e = /** @type {any} */ (err);
  const name = String((e && typeof e === 'object' && e.name) || '').trim();
  const msg = String((e && typeof e === 'object' && e.message) || (typeof err === 'string' ? err : '') || '').trim();
  if (name === 'QuotaExceededError' || /quota/i.test(msg)) {
    return 'コメントを記録できませんでした: 保存できる容量が足りません';
  }
  if (msg === 'job_timeout') return 'コメントを記録できませんでした: 書き込みに時間がかかりすぎています';
  const why = (name && name !== 'Error' ? name : msg).slice(0, 80);
  return why ? `コメントを記録できませんでした: ${why}` : 'コメントを記録できませんでした';
}

/**
 * @param {unknown} err
 * @returns {{ at: number, message?: string, source: string }}
 */
export function buildYtRecordWriteError(err) {
  return { ...buildStorageWriteErrorPayload(null, { message: ytRecordWriteErrorMessage(err) }), source: YT_RECORD_WRITE_ERROR_SOURCE };
}

/**
 * 記録係が書いた印か(次に書けたとき、これだけを消す)。
 * @param {unknown} v
 * @returns {boolean}
 */
export function isYtRecordWriteError(v) {
  return Boolean(v && typeof v === 'object' && /** @type {any} */ (v).source === YT_RECORD_WRITE_ERROR_SOURCE);
}
