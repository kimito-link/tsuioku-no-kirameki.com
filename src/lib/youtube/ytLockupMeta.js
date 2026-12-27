// ytLockupMeta.js — YouTube の動画の札(yt-lockup-view-model)の、題より下の行とサムネの札を読む。
// @layer L0 — 渡された要素を読むだけ(通信・保存・書き換えなし)
//
// 2026-12-28 の本物のページ: クラス名が yt-content-metadata-view-model__metadata-row から
//   ytContentMetadataViewModelMetadataRow に変わり、再生数は「1.5万」だけで「1.5万回視聴」は aria-label にある。
//   区切りも「•」ではなく空白の要素。関連動画の一覧(ytRelatedVideos.js)とレポートの控え(ytRelatedChipSnapshot.js)が、ここを通る。

const LIVE_TEXT_RE = /ライブ配信中|視聴中|\bwatching\b/;
const VIEWS_RE = /回視聴|\bviews?\b/i;

/** @param {unknown} v */
const clean = (v) => String(v ?? '').replace(/\s+/g, ' ').trim();

/**
 * 再生数の1つ分。日本語は読み上げ用の文(「1.5万回視聴」)がそのまま使える。英語は「19 thousand views」なので、見えている数に views を付ける。
 * @param {string} shown
 * @param {string} label
 */
function viewsWithUnit(shown, label) {
  if (!shown || VIEWS_RE.test(shown) || !VIEWS_RE.test(label)) return shown;
  return /回視聴/.test(label) ? label : `${shown} views`;
}

/**
 * @param {Element} el 動画の札
 * @returns {{ channel: string, viewsText: string, whenText: string, isLive: boolean, duration: string } | null} 新しい形でなければ null
 */
export function readYtLockupMeta(el) {
  const rows = Array.from(el.querySelectorAll('.ytContentMetadataViewModelMetadataRow'));
  if (!rows.length) return null;
  const partsOf = (/** @type {Element} */ row) => Array.from(row.querySelectorAll('.ytContentMetadataViewModelMetadataText'))
    .map((x) => viewsWithUnit(clean(x.textContent), clean(x.getAttribute('aria-label'))))
    .filter(Boolean);
  // 1行目がチャンネル名。1行しか無い札(自分のチャンネルの一覧など)は再生数の行
  const channel = rows.length > 1 ? partsOf(rows[0]).join(' ') : '';
  const parts = rows.slice(rows.length > 1 ? 1 : 0).flatMap(partsOf);
  const viewsText = parts.find((x) => VIEWS_RE.test(x) || LIVE_TEXT_RE.test(x)) || '';
  const whenText = parts.find((x) => x !== viewsText && /前|\bago\b|配信/.test(x)) || '';
  return {
    channel,
    viewsText,
    whenText,
    isLive: !!el.querySelector('.ytBadgeShapeThumbnailLive') || LIVE_TEXT_RE.test(viewsText),
    duration: clean(el.querySelector('.ytBadgeShapeThumbnailDefault .ytBadgeShapeText')?.textContent),
  };
}
