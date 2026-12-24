import { escapeHtml, escapeAttr } from './htmlEscape.js';
import { faceOnErrorAttr } from './faceOnError.js';
import { influenceBadgeHtml } from './influenceBadge.js';
import { influenceFaceAttr } from './personTileDom.js';

/**
 * コメントティッカー（最新 1 件）の表示 HTML を組み立てる純関数。
 *
 * popup-entry.js の renderCommentTicker から「DOM 非依存の HTML 文字列組み立て」
 * 部分だけを抽出したもの（pure refactor、挙動不変）。DOM 取得・innerHTML 代入・
 * title / referrerPolicy の後付けは呼び出し側（popup）に残す。
 *
 * - 数値 ID のユーザーは行全体（アバター＋名前＋本文）を niconico ユーザーページ
 *   への `<a>` リンクにする（userPageHref が空でなければ）。
 * - 匿名（a:xxx）やハッシュ風 ID は userPageHref が '' なので `<span>` のまま。
 * - label が空のときは名前 span とコロンを出さない（本文のみ）。
 *
 * @param {{
 *   label?: string,
 *   avatarSrc?: string,
 *   textShown?: string,
 *   userPageHref?: string,
 *   userId?: string,
 *   person?: unknown,
 *   influence?: { label: string, gold?: boolean } | null
 * }} input person・influence: 顔の右下の人数の札(ほかの顔と同じ部品)
 * @returns {string} segA に入れる innerHTML（`<a>` または `<span>` のラッパ）
 */
export function buildCommentTickerLatestHtml(input) {
  const label = String(input?.label ?? '');
  const avatarSrc = String(input?.avatarSrc ?? '');
  const textShown = String(input?.textShown ?? '');
  const userPageHref = String(input?.userPageHref ?? '');

  const labelHtml = label
    ? `<span class="nl-ticker-latest__name">${escapeHtml(label)}</span>` +
      `<span class="nl-ticker-latest__colon">：</span>`
    : '';

  const rowInnerHtml =
    `<span class="nl-ticker-latest__row">` +
    `<span class="nl-influence-face"${influenceFaceAttr(input?.person)}><img class="nl-ticker-latest__avatar" alt="" src="${escapeHtml(avatarSrc)}" ${faceOnErrorAttr(avatarSrc, input?.userId)}>${influenceBadgeHtml(input?.influence, 'face')}</span>` +
    labelHtml +
    `<span class="nl-ticker-latest__text">${escapeHtml(textShown)}</span>` +
    `</span>`;

  return userPageHref
    ? `<a class="nl-ticker-item nl-ticker-latest nl-ticker-latest--linkable" aria-live="polite" href="${escapeAttr(userPageHref)}" target="_blank" rel="noopener noreferrer">${rowInnerHtml}</a>`
    : `<span class="nl-ticker-item nl-ticker-latest" aria-live="polite">${rowInnerHtml}</span>`;
}
