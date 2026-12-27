// igHomePost.js — Instagram のホームの一覧で、いま画面にいちばん大きく見えている投稿のリンクを探す(DOM を読むだけ)。
import { igShortcodeFromUrl } from './igParse.js';

/** ホームの一覧か @param {unknown} raw */
export function isIgHomeUrl(raw) {
  try {
    const u = new URL(String(raw || ''));
    return /^(?:www\.)?instagram\.com$/i.test(u.hostname) && u.pathname === '/';
  } catch {
    return false;
  }
}

/**
 * 投稿1件は article。日時などのリンクが、その投稿のページを指している。
 * @param {Document} doc
 * @returns {HTMLAnchorElement | null}
 */
export function igPostLinkInView(doc) {
  const height = doc.defaultView?.innerHeight || 0;
  let best = null;
  let bestSeen = 0;
  for (const article of doc.querySelectorAll('article')) {
    const r = article.getBoundingClientRect();
    const seen = Math.min(r.bottom, height) - Math.max(r.top, 0);
    if (seen <= bestSeen) continue;
    // 広告など、投稿のページを持たないものは飛ばす
    const link = [...article.querySelectorAll('a')].find((a) => igShortcodeFromUrl(a.href));
    if (!link) continue;
    best = link;
    bestSeen = seen;
  }
  return best;
}
