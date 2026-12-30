/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】この端末に保存済みの Instagram の投稿のカードから、インスタグラマーどうしの比較表を作ること
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / 外部への送信 / 自動の巡回
 * 【正本宣言】比較表の行と「未取得」の出し方はここだけ。
 *   比べるのは保存済みの記録だけ。無い値は作らず「未取得」。
 */

import { escapeHtml } from './htmlEscape.js';
import {
  INSTAGRAMMER_MISSING,
  instagrammerEngagementText,
  instagrammerProfileFromCard,
} from './instagrammerProfile.js';

/** @param {unknown} n */
const num = (n) => (typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString('ja-JP') : INSTAGRAMMER_MISSING);

/**
 * 保存済みのカードの包みから、アカウントごとの比較行。
 * 同じアカウントの投稿が複数あれば、最後に保存した投稿のいいね・コメント・再生を使う。
 * フォロワー数は、そのアカウントの保存済みの値のうち最後に分かったもの。
 * @param {readonly any[]} wraps
 * @param {{ influenceCache?: unknown, nowMs?: number }} [opts]
 */
export function instagrammerCompareRows(wraps, opts = {}) {
  /** @type {Map<string, any>} */
  const byAccount = new Map();
  for (const wrap of Array.isArray(wraps) ? wraps : []) {
    const profile = instagrammerProfileFromCard(wrap, opts);
    if (!profile) continue;
    const account = String(profile.username || '').toLowerCase();
    const pageKey = String(wrap?.videoId || wrap?.card?.videoId || '');
    const key = account || ('post:' + (pageKey || String(byAccount.size)));
    const savedAt = profile.savedAt || 0;
    const prev = byAccount.get(key);
    if (!prev) {
      byAccount.set(key, { ...profile, accountKey: key, posts: new Set(pageKey ? [pageKey] : ['one']), latestAt: savedAt });
      continue;
    }
    if (pageKey) prev.posts.add(pageKey);
    if (prev.followers == null && profile.followers != null) prev.followers = profile.followers;
    if (savedAt >= prev.latestAt) {
      const followers = profile.followers ?? prev.followers;
      byAccount.set(key, {
        ...profile,
        followers,
        engagement: profile.likes == null || profile.comments == null || followers == null || followers <= 0
          ? null
          : (profile.likes + profile.comments) / followers,
        accountKey: key,
        posts: prev.posts,
        latestAt: savedAt,
      });
    }
  }
  return [...byAccount.values()]
    .map((row) => ({
      username: row.username,
      name: row.name,
      iconUrl: row.iconUrl,
      profileUrl: row.profileUrl,
      followers: row.followers,
      likes: row.likes,
      comments: row.comments,
      views: row.views,
      engagement: row.engagement,
      savedPosts: row.posts.size,
      latestAt: row.latestAt,
    }))
    .sort((a, b) => (b.latestAt || 0) - (a.latestAt || 0) || String(a.username).localeCompare(String(b.username)));
}

/**
 * 比較表。保存済みのインスタグラマーが2人未満なら、比べられない理由だけを出す。
 * @param {ReturnType<typeof instagrammerCompareRows>} rows
 */
export function instagrammerCompareHtml(rows) {
  const list = Array.isArray(rows) ? rows : [];
  if (list.length < 2) {
    return '<h3>インスタグラマーの比較</h3>\n<p class="mkt-note">この端末に保存したインスタグラマーが2人以上あると、ここに比較表が出ます。いま保存されているのは ' + list.length + ' 人です。</p>';
  }
  const body = list.map((row) => {
    const nameText = row.name || row.username || INSTAGRAMMER_MISSING;
    const nameHtml = row.profileUrl
      ? '<a href="' + escapeHtml(row.profileUrl) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(nameText) + '</a>'
      : escapeHtml(nameText);
    const iconHtml = row.iconUrl
      ? '<img src="' + escapeHtml(row.iconUrl) + '" alt="" width="28" height="28" style="border-radius:50%;vertical-align:middle;margin-right:6px">'
      : '';
    return '<tr><td>' + iconHtml + nameHtml + '</td><td>' + escapeHtml(row.username ? '@' + row.username : INSTAGRAMMER_MISSING) + '</td><td>' + escapeHtml(num(row.followers)) + '</td><td>' + escapeHtml(String(row.savedPosts)) + '</td><td>' + escapeHtml(num(row.likes)) + '</td><td>' + escapeHtml(num(row.comments)) + '</td><td>' + escapeHtml(num(row.views)) + '</td><td>' + escapeHtml(instagrammerEngagementText(row.engagement)) + '</td></tr>';
  }).join('');
  return '<h3>インスタグラマーの比較</h3>\n<p class="mkt-note">この端末に保存した投稿の記録どうしだけを比べています。いいね・コメント・再生は、そのインスタグラマーで最後に保存した投稿の値です。読めていない項目は「未取得」と書いています。反応率は、いいねとコメントの合計をフォロワー数で割った値です。</p>\n<div class="mkt-table-scroll"><table class="mkt-rank"><thead><tr><th>インスタグラマー</th><th>アカウント</th><th>フォロワー</th><th>保存した投稿</th><th>いいね</th><th>コメント</th><th>再生</th><th>反応率</th></tr></thead><tbody>' + body + '</tbody></table></div>';
}
