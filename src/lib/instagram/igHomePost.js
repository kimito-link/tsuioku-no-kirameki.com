// igHomePost.js — Instagram の一覧(ホーム・プロフィール・発見)で、いま見えている投稿のリンクを探す(DOM を読むだけ)。
import { igProfileUrl, igShortcodeFromUrl } from './igParse.js';

/** 人の名前ではない1段目の道 */
const NOT_PEOPLE = new Set(['accounts', 'direct', 'stories', 'reels', 'reel', 'p', 'tv', 'about', 'legal', 'web', 'emails', 'challenge', 'notifications', 'your_activity', 'archive']);

/** 投稿が並ぶ一覧か(ホーム /・発見 /explore/・プロフィール /<名前>/ と、そのリール・タグ付け) @param {unknown} raw */
export function isIgListUrl(raw) {
  try {
    const u = new URL(String(raw || ''));
    if (!/^(?:www\.)?instagram\.com$/i.test(u.hostname)) return false;
    if (u.pathname === '/') return true;
    const m = /^\/([^/]+)\/(?:(?:reels|tagged|reposts)\/)?$/.exec(u.pathname.replace(/\/?$/, '/'));
    return !!m && !NOT_PEOPLE.has(m[1].toLowerCase()) && !!igProfileUrl(m[1]);
  } catch {
    return false;
  }
}

/**
 * ホームの投稿1件は article で、いちばん大きく見えている物を選ぶ。日時などのリンクが、その投稿のページを指している。
 * プロフィールと発見は写真が並ぶだけなので、見えている中のいちばん上の左を選ぶ。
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
  if (best) return best;
  return [...doc.querySelectorAll('a')].find((a) => {
    if (!igShortcodeFromUrl(a.href)) return false;
    const r = a.getBoundingClientRect();
    return r.width > 0 && r.top >= 0 && r.top + r.height / 2 < height;
  }) || null;
}
