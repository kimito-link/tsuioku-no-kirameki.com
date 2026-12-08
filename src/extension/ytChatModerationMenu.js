// ytChatModerationMenu.js — YouTube のチャット欄で、その人の最新のコメントの公式メニュー(︙)を開く(2026-12-08)。
//   横の欄「ネガティブ寄りの人」の「BAN・タイムアウト」から呼ばれる。正本の判断は src/lib/moderationActions.js。
//   選ぶ(タイムアウト・チャンネルで非表示)のは利用者。拡張はメニューを開くところまで(押し間違いで BAN しない)。

const ITEM_SEL = 'yt-live-chat-text-message-renderer, yt-live-chat-paid-message-renderer, yt-live-chat-paid-sticker-renderer';

/** @param {unknown} s */
function normName(s) {
  return String(s || '').replace(/\s+/g, ' ').trim().replace(/^@/, '').toLowerCase();
}

/**
 * その名前の人の、いちばん新しいコメントの要素。
 * @param {ParentNode} root
 * @param {string} name
 * @returns {HTMLElement | null}
 */
export function findLatestChatItemByAuthor(root, name) {
  const want = normName(name);
  if (!want) return null;
  // 上の固定表示(ピン留め)の中の同じ人は除く。流れているチャットの一覧だけを見る(実ページで固定の方は︙が開かなかった)
  const list = root.querySelector('yt-live-chat-item-list-renderer #items');
  const items = [...(list || root).querySelectorAll(ITEM_SEL)];
  for (let i = items.length - 1; i >= 0; i -= 1) {
    const el = /** @type {HTMLElement} */ (items[i]);
    const author = el.querySelector('#author-name, #author-name-v2');
    if (normName(author?.textContent) === want) return el;
  }
  return null;
}

/**
 * その人の最新のコメントを見える所へ出し、︙ を押してメニューを開く。
 * @param {Document} doc
 * @param {string} name
 * @param {(ms: number) => Promise<void>} sleep
 * @returns {Promise<{ ok: boolean, reason?: string }>}
 */
export async function openChatItemMenuForAuthor(doc, name, sleep) {
  const item = findLatestChatItemByAuthor(doc, name);
  if (!item) return { ok: false, reason: 'no-message' };
  item.scrollIntoView({ block: 'center' });
  item.dispatchEvent(new MouseEvent('mouseenter', { bubbles: true }));
  item.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
  await sleep(150);
  // 実ページ(2026-12-08): ︙ は yt-icon-button#menu-button の中の button を押すと開く(外側の要素を押しても開かない)
  const btn = /** @type {HTMLElement | null} */ (item.querySelector('#menu-button button') || item.querySelector('#menu button'));
  if (!btn) return { ok: false, reason: 'no-menu' };
  btn.click();
  for (let i = 0; i < 15; i += 1) {
    await sleep(100);
    const pop = doc.querySelector('ytd-menu-popup-renderer');
    if (pop && /** @type {HTMLElement} */ (pop).getClientRects().length > 0) return { ok: true };
  }
  return { ok: false, reason: 'no-menu' };
}
