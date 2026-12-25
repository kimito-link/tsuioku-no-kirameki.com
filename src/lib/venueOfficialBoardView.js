/**
 * venueOfficialBoardView.js — 会場の「応援者トップ」の横に出す、そのサービス公式の応援ランキング(上位)の見た目の材料。
 *
 * 2026-12-06 りんく決定(会場にも公式を出す)。材料は横の欄と同じ `nls_koken_api_contrib_<lv>`(新しい取得なし):
 *   - ニコ生: 公式のギフト貢献度(koken API・content script が書く正本)。
 *   - 他のサービス: YouTube 版の入口(ytNicoShim)が、公式の順位表(トップファン・Bits・KICKs など)があるときだけ
 *     同じ形で答え、`venueBoard: { heading, unit }` を付ける。公式が無い配信(記録から数えた合計順)には付けない。
 *   ★記録から数えた順位を「公式」と書かない(数字を作らない)。疑似 lv で印が無いものは出さない。
 */
import { anonymousIdenticonDataUrl } from './anonymousIdenticon.js';
import { faceInsteadOfSilhouette } from './avatarFallbackFromUrl.js';
import { noteFaceName } from './letterFace.js';
import { pickKokenStorageRows } from './officialContributionRankingResolver.js';
import { isYtPseudoLvShape } from './youtube/ytPseudoLv.js';

export const VENUE_OFFICIAL_BOARD_MAX = 3;
export const NICO_OFFICIAL_BOARD_HEADING = 'ニコ生 公式のギフト貢献度';
export const NICO_OFFICIAL_BOARD_UNIT = '貢';

/**
 * @typedef {{ rank: number, name: string, value: string, thumbnailUrl: string, userId: string, faceKey: string }} VenueOfficialRow
 * @typedef {{ heading: string, rows: VenueOfficialRow[], sig: string }} VenueOfficialBoardView
 */

/**
 * @param {unknown} data `nls_koken_api_contrib_<lv>` の値(chrome.storage.local.get の結果)
 * @param {string} liveId
 * @param {{ max?: number }} [opts]
 * @returns {VenueOfficialBoardView | null} 出さないときは null
 */
export function buildVenueOfficialBoardView(data, liveId, opts = {}) {
  const rows = pickKokenStorageRows(data, liveId);
  if (!rows) return null;
  const d = /** @type {any} */ (data);
  const tag = d && typeof d.venueBoard === 'object' && d.venueBoard ? d.venueBoard : null;
  let heading = '';
  let unit = '';
  if (tag && String(tag.heading || '').trim()) {
    heading = String(tag.heading).trim();
    unit = String(tag.unit || '').trim();
  } else if (!isYtPseudoLvShape(liveId)) {
    heading = NICO_OFFICIAL_BOARD_HEADING;
    unit = NICO_OFFICIAL_BOARD_UNIT;
  } else {
    return null;
  }
  const max = Math.max(1, Math.min(10, Number(opts.max) || VENUE_OFFICIAL_BOARD_MAX));
  /** @type {VenueOfficialRow[]} */
  const out = [];
  for (const r of rows) {
    if (out.length >= max) break;
    if (!r || typeof r !== 'object') continue; // 壊れた1件だけ捨てる(AGENTS §3.6)
    const name = String(r.name ?? '').trim();
    if (!name) continue;
    const n = Number(r.contribution);
    const value = Number.isFinite(n) && n > 0 ? `${n.toLocaleString('ja-JP')}${unit && /^[A-Za-z]/.test(unit) ? ' ' : ''}${unit}` : '';
    // 影響力の札を引くための本人の手がかり(ユーザーページの数字・他サービスの身元 kk:1002 など・@ハンドル)。無ければ空
    const userId = (String(r.userPageUrl || '').match(/\/user\/(\d+)/) || [])[1] || String(r.influenceId || '') || (name.startsWith('@') ? name : '');
    const faceKey = /^\d+$/.test(userId) ? userId : `name:${name}`; // 横の欄の順位表と同じ顔にする(personFaceKey.js)
    noteFaceName(faceKey, name);
    const thumb = String(r.thumbnailUrl || '');
    out.push({
      rank: Number(r.rank) > 0 ? Number(r.rank) : out.length + 1,
      name,
      value,
      thumbnailUrl: /^https:\/\//.test(thumb) ? faceInsteadOfSilhouette(thumb, faceKey) : anonymousIdenticonDataUrl(faceKey),
      userId,
      faceKey,
    });
  }
  if (!out.length) return null;
  const sig = `${heading}|${out.map((r) => `${r.rank}:${r.name}:${r.value}:${r.thumbnailUrl}:${r.userId}`).join('|')}`;
  return { heading, rows: out, sig };
}
