/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】会場モードで「動画の席・動画の帯」を出すページ種類の判定
 * 【この箱に入らないもの】fetch / storage / chrome.* / Observer / タイマー
 * 【正本宣言】いま配信中でない動画・アーカイブ(コメント欄があるページ)は、チャットリプレイの有無に関係なく動画側。
 *   ライブ配信(live)は決して動画側にしない。
 */

/**
 * 画面内会場を動画グリッド／動画の帯にする種類か。
 *   video と live_replay(終わった配信・プレミアのアーカイブ)は true。live・不明は false。
 * @param {unknown} contentKind
 * @returns {boolean}
 */
export function isVideoVenueContentKind(contentKind) {
  const kind = String(contentKind || '').trim();
  return kind === 'video' || kind === 'live_replay';
}
