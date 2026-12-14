/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】ニコニコ動画の動画ID の判定と、横の欄のマーケHTML のボタンが開く ID(動画・録画のページ全部)
 *   カード → レポートの入力の変換は v0.1.2291 から videoWatch/videoCardMarketingSource.js(全部の動画のカードで1つ)
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / 新しい Observer / タイマー
 * 【書けるstorageキー】なし(読むのは呼び出し側)
 * 【正本宣言】「ニコ動の動画でマーケHTML を開く ID」と「ニコ動のカード → レポートの入力」はこのファイル。
 *
 * v0.1.2288: ニコ動の動画では横の欄の ID 判定が lv/ch だけ(broadcastUrl.js)でマーケHTML を開けず、
 *   開いても記録(IndexedDB)の行が無いので「コメントが0件です」で止まっていた。
 *   ニコ動のカードは videoRows を持たず、人ごと(behavior.rows)に本文(comments)が付く形なので、そこから行を作る。
 *   匿名(184)の人は人ごとにまとめられて本文が残らないため、行にならない(作らない)。
 */

import { isBroadcastId } from '../broadcastUrl.js';
import { videoPageMarketingId } from '../videoWatch/videoCardMarketingSource.js';

/** マーケHTML の書き出しが受け付けるニコ動の動画 ID(isMarketingExportProgramId の動画の側) */
const NICO_VIDEO_MARKETING_ID_RE = /^(sm|so|nm)\d{1,15}$/;

/** @param {unknown} id */
export function isNicoVideoMarketingId(id) {
  return NICO_VIDEO_MARKETING_ID_RE.test(String(id || '').trim().toLowerCase());
}

/**
 * マーケ分析タブ(marketing-export.html?lv=…)が受け付ける ID。
 *   ニコ生の放送 ID(lv… とチャンネル放送の ch…)と、ニコ動の動画 ID(sm/so/nm…)。
 *   以前は lv… と動画だけで、チャンネル放送の ch… は「?lv= が指定されていません」で止まっていた。
 * @param {unknown} id
 */
export function isMarketingExportProgramId(id) {
  return isBroadcastId(id) || isNicoVideoMarketingId(id);
}

/**
 * 横の欄が照合している前面の動画ページの身元(videoPageIdentityForSidePanel)から、マーケHTML を開く ID。
 *   ニコ動の動画でなければ ''。
 * @param {{ service?: string, key?: string } | null | undefined} identity
 */
export function nicoVideoMarketingIdOf(identity) {
  if (!identity || String(identity.service || '') !== 'niconico') return '';
  const id = String(identity.key || '').trim().toLowerCase();
  return isNicoVideoMarketingId(id) ? id : '';
}

/**
 * マーケHTML のボタンが開く ID。
 *   動画・録画のページ(YouTube 以外)を見ているときは、そのページの動画のカードで開く(videoPageMarketingId)。
 *   カードが無い・コメントの行が0件なら ''(前に見ていたライブの lv を開かない・v0.1.2291)。
 *   YouTube の動画・ライブ・身元なしは今までどおり(横の欄の params の liveId → 保存ボタンの liveId)。
 * @param {unknown} panelLiveId
 * @param {unknown} exportLiveId
 * @param {{ service?: string, key?: string, card?: any } | null | undefined} identity
 */
export function marketingExportLidForPanel(panelLiveId, exportLiveId, identity) {
  const service = identity && typeof identity === 'object' ? String(identity.service || '') : '';
  if (service && service !== 'youtube') return videoPageMarketingId(identity);
  return String(panelLiveId || exportLiveId || '').trim().toLowerCase();
}
