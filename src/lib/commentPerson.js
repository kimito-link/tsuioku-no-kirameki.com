/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】コメントの行から「誰の発言か」の ID を読む決まりと、配信者本人の行かの決まり
 * 【この箱に入らないもの】来場のお知らせを外す判断・表示名・HTML・storage
 * 【書けるstorageキー】なし
 * 【正本宣言】「コメントした人」を数えるときの1人は、この ID 1つ。
 *   ID の無い行は誰の発言か分からないので、人には数えず件数にだけ入れる(1件=1人にすると人数が増える)。
 */

import { isForeignPseudoUid } from './influentialViewer.js';

/**
 * @param {unknown} row
 * @returns {string} 分からないときは ''
 */
export function commentPersonId(row) {
  if (!row || typeof row !== 'object') return '';
  const r = /** @type {Record<string, unknown>} */ (row);
  if (r.isAnonymous === true) return '';
  // is184 の印は見ない: userId があれば人の鍵は userId(匿名 a: もこの配信の中では同じ人)。
  // 旧い取り込みは表示位置(下・上)を is184 と読み、数値 ID の人にも印を付けていた(2026-12-15)。
  return String(r.userId || r.ytChannelId || r.channelId || '').trim();
}

/**
 * 配信者(投稿者)本人の行か。
 * @param {unknown} row
 * @param {string} broadcaster
 */
export function isBroadcasterRow(row, broadcaster) {
  if (!row || typeof row !== 'object') return false;
  const rec = /** @type {Record<string, unknown>} */ (row);
  if (rec.isCreator === true) return true;
  if (!broadcaster) return false;
  // 外すのはサービスの前置き(tw: kk: など2文字)だけ。ニコ生の匿名の a: は前置きではない
  const bare = (/** @type {string} */ s) => s.replace(/^[a-z]{2}:/, '');
  // 他サービスの行の userId は画面が割り当てた仮の10桁のことがある。本物の ID ではないので、前置きを外して比べない
  return [rec.userId, rec.channelId, rec.ytChannelId].some((value) => {
    const s = String(value ?? '').trim();
    return !!s && (s === broadcaster || (!isForeignPseudoUid(s) && !isForeignPseudoUid(broadcaster) && (bare(s) === broadcaster || bare(broadcaster) === s)));
  });
}
