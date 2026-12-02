/**
 * ページの React の中からコメントした人を拾う「fiber の見回り」を、その URL で回すか。
 * ニコニコ動画の動画ページ（www.nicovideo.jp/watch/sm…）には、見回りが探すライブのコメント欄が無い。
 * 動画のコメントはページが読んだ取得の応答から拾うので、ここでは回さない（1.5秒ごとの空振りを止める）。
 * ライブ（live.nicovideo.jp）はこれまでどおり回す。
 *
 * @module nicoFiberScanGate
 */
import { isNicoVideoWatchUrl } from './nicoVideoWatchMeta.js';

/**
 * @param {string} href
 * @returns {boolean}
 */
export function shouldRunNicoFiberScan(href) {
  return !isNicoVideoWatchUrl(String(href || ''));
}
