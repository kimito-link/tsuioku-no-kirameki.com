/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】この端末に保存済みの Instagram の投稿のカードから、インスタグラマーどうしの比較表を作ること
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / 外部への送信 / 自動の巡回
 * 【正本宣言】比較表の行と「未取得」の出し方はここだけ。
 *   比べるのは保存済みの記録だけ。無い値は作らず「未取得」。
 */

import { escapeHtml } from './htmlEscape.js';
import { igProfileUrl, safeIgImageUrl } from './instagram/igParse.js';
import { vodPageHrefFromPageKey } from './videoWatch/vodWatchUrl.js';
import {
  INSTAGRAMMER_MISSING,
  instagrammerDateText,
  instagrammerPostedText,
  instagrammerEngagementRate,
  instagrammerEngagementText,
  instagrammerProfileFromCard,
} from './instagrammerProfile.js';

export const INSTAGRAMMER_COMPARE_LIMIT = 50;

/** @typedef {import('./instagrammerProfile.js').InstagrammerProfile} Profile */
/**
 * @typedef {{
 *   username: string, name: string, iconUrl: string, profileUrl: string, postUrl: string,
 *   followers: number | null, followersAt: number | null, followersSource: string, followersRounded: boolean,
 *   likes: number | null, comments: number | null, views: number | null,
 *   engagement: number | null, savedPosts: number, latestAt: number, postedAt: number | null, postedText: string
 * }} InstagrammerCompareRow
 * @typedef {{ status: 'ok' | 'error', rows: InstagrammerCompareRow[], unknownAccountPosts: number, unidentifiedPosts: number, unreadable: number }} InstagrammerCompareData
 */

/** @param {unknown} n */
const num = (n) => (typeof n === 'number' && Number.isFinite(n) ? n.toLocaleString('ja-JP') : INSTAGRAMMER_MISSING);

/** 新しい順。同じ日時でも入力の並びに左右されない。 @param {Profile} a @param {Profile} b */
function newestFirst(a, b) {
  const d = (b.savedAt || 0) - (a.savedAt || 0);
  if (d) return d;
  if (a.postKey !== b.postKey) return a.postKey < b.postKey ? -1 : 1;
  const x = JSON.stringify(a);
  const y = JSON.stringify(b);
  return x < y ? -1 : x > y ? 1 : 0;
}

/**
 * 保存済みのカードを、投稿ごとに1枚にしてからアカウントごとにまとめる。
 * 保存カードには変わらない利用者 ID が無いので、アカウント名（大文字小文字を区別しない）でまとめる。
 * @param {readonly any[] | null} wraps 読めなかったときは null
 * @param {{ influenceCache?: unknown, nowMs?: number, unreadable?: number }} [opts] unreadable: 読めずに外した記録の数
 * @returns {InstagrammerCompareData}
 */
export function instagrammerCompareData(wraps, opts = {}) {
  if (!Array.isArray(wraps)) return { status: 'error', rows: [], unknownAccountPosts: 0, unidentifiedPosts: 0, unreadable: 0 };
  const nowMs = opts.nowMs ?? Date.now();
  /** @type {Profile[]} */
  const profiles = [];
  let unidentifiedPosts = 0;
  for (const wrap of wraps) {
    const p = instagrammerProfileFromCard(wrap, { ...opts, nowMs });
    if (!p) continue;
    if (!p.postKey) {
      unidentifiedPosts += 1;
      continue;
    }
    profiles.push(p);
  }
  profiles.sort(newestFirst);

  /** @type {Map<string, Profile[]>} */
  const posts = new Map();
  for (const p of profiles) {
    const copies = posts.get(p.postKey);
    if (copies) copies.push(p);
    else posts.set(p.postKey, [p]);
  }

  /** @type {Map<string, { latest: Profile, latestAt: number, count: number, copies: Profile[] }>} */
  const accounts = new Map();
  let unknownAccountPosts = 0;
  for (const copies of posts.values()) {
    // 同じ投稿の写しのうち、アカウントの分かる最新のもので所属を決める。
    const known = copies.find((p) => p.username);
    if (!known) {
      unknownAccountPosts += 1;
      continue;
    }
    const account = known.username.toLowerCase();
    const same = copies.filter((p) => p.username.toLowerCase() === account);
    const latest = same[0];
    const prev = accounts.get(account);
    if (!prev) {
      accounts.set(account, { latest, latestAt: copies[0].savedAt || 0, count: 1, copies: [...same] });
    } else {
      prev.count += 1;
      prev.copies.push(...same);
      if (newestFirst(latest, prev.latest) < 0) prev.latest = latest;
      prev.latestAt = Math.max(prev.latestAt, copies[0].savedAt || 0);
    }
  }

  /** @type {InstagrammerCompareRow[]} */
  const rows = [];
  for (const group of accounts.values()) {
    const copies = [...group.copies].sort(newestFirst);
    const latest = group.latest;
    /** @type {{ value: number, at: number | null, source: string, rounded: boolean } | null} */
    let follower = null;
    /** @param {number | null} value @param {number | null} at @param {string} source @param {boolean} rounded */
    const consider = (value, at, source, rounded) => {
      if (value == null) return;
      if (!follower || (at || 0) > (follower.at || 0)) follower = { value, at, source, rounded };
    };
    for (const p of copies) {
      if (p.followersSource === 'card') consider(p.followers, p.followersAt, 'card', p.followersRounded);
      consider(p.cachedFollowers, p.cachedFollowersAt, 'cache', false);
    }
    const f = /** @type {{ value: number, at: number | null, source: string, rounded: boolean } | null} */ (follower);
    rows.push({
      username: latest.username,
      name: copies.find((p) => p.name)?.name || '',
      iconUrl: copies.find((p) => p.iconUrl)?.iconUrl || '',
      profileUrl: latest.profileUrl,
      postUrl: latest.postUrl,
      followers: f ? f.value : null,
      followersAt: f ? f.at : null,
      followersSource: f ? f.source : '',
      followersRounded: f?.rounded === true,
      likes: latest.likes,
      comments: latest.comments,
      views: latest.views,
      engagement: f && !f.rounded ? instagrammerEngagementRate(latest.likes, latest.comments, f.value) : null,
      savedPosts: group.count,
      latestAt: latest.savedAt || 0,
      postedAt: latest.postedAt,
      postedText: latest.postedText,
    });
  }
  rows.sort((a, b) => (b.latestAt || 0) - (a.latestAt || 0) || a.username.toLowerCase().localeCompare(b.username.toLowerCase(), 'en'));
  return { status: 'ok', rows, unknownAccountPosts, unidentifiedPosts, unreadable: opts.unreadable || 0 };
}

/**
 * @param {readonly any[]} wraps
 * @param {{ influenceCache?: unknown, nowMs?: number }} [opts]
 * @returns {InstagrammerCompareRow[]}
 */
export function instagrammerCompareRows(wraps, opts = {}) {
  return instagrammerCompareData(Array.isArray(wraps) ? wraps : [], opts).rows;
}

/**
 * 比較表。保存済みのアカウントが2つ未満なら、比べられない理由だけを出す。
 * @param {InstagrammerCompareRow[] | InstagrammerCompareData} input
 * @param {{ maskShare?: boolean }} [opts]
 */
export function instagrammerCompareHtml(input, opts = {}) {
  const heading = '<h3>インスタグラマーの比較</h3>';
  if (!input || (!Array.isArray(input) && input.status !== 'ok')) {
    return heading + '\n' + '<p class="mkt-note">保存した投稿の記録を読み込めなかったため、比較は未取得です。時間をおいてレポートを作り直してください。</p>';
  }
  const list = Array.isArray(input) ? input : input.rows;
  const unknown = Array.isArray(input) ? 0 : input.unknownAccountPosts;
  const unidentified = Array.isArray(input) ? 0 : input.unidentifiedPosts;
  const masked = opts.maskShare === true;
  const notes = [];
  if (unknown > 0) notes.push(`アカウントを読めなかった保存投稿が ${unknown.toLocaleString('ja-JP')} 件あります。この投稿は比較とアカウント数に入れていません。`);
  if (unidentified > 0) notes.push(`どの投稿か分からない記録が ${unidentified.toLocaleString('ja-JP')} 件あります。この記録は比較に入れていません。`);
  const unreadable = Array.isArray(input) ? 0 : input.unreadable;
  if (unreadable > 0) notes.push(`読めなかった記録が ${unreadable.toLocaleString('ja-JP')} 件あります。この記録は比較に入れていません。`);
  if (masked) notes.push('共有用に伏せる設定のため、インスタグラマーの名前・アカウント・アイコン・投稿へのリンクは出していません。');
  const extra = notes.map((n) => `<p class="mkt-note">${escapeHtml(n)}</p>`).join('');
  const grouping = '保存されたカードには変わらない利用者の番号が無いため、アカウント名でまとめています。改名したインスタグラマーは別々のアカウントとして数え、別の人が同じアカウント名を使ったときは同じ行に混ざります。';
  if (list.length < 2) {
    return heading + '\n' + `<p class="mkt-note">この端末の記録の箱に保存したインスタグラマーのアカウントが2つ以上あると、ここに比較表が出ます。いま保存されているのは ${list.length} アカウントです。</p>` + extra;
  }
  const shown = list.slice(0, INSTAGRAMMER_COMPARE_LIMIT);
  const body = shown.map((row, i) => {
    const nameText = row.name || row.username || INSTAGRAMMER_MISSING;
    const profileUrl = igProfileUrl(row.username);
    let nameHtml;
    if (masked) {
      nameHtml = escapeHtml(`インスタグラマー ${i + 1}`);
    } else {
      nameHtml = profileUrl
        ? '<a href="' + escapeHtml(profileUrl) + '" target="_blank" rel="noopener noreferrer">' + escapeHtml(nameText) + '</a>'
        : escapeHtml(nameText);
      const icon = safeIgImageUrl(row.iconUrl);
      if (icon) nameHtml = '<img src="' + escapeHtml(icon) + '" alt="" width="28" height="28" loading="lazy" referrerpolicy="no-referrer" style="border-radius:50%;vertical-align:middle;margin-right:6px">' + nameHtml;
    }
    const date = `${escapeHtml(instagrammerDateText(row.latestAt))}<br><small>投稿: ${escapeHtml(instagrammerPostedText(row))}</small>`;
    const post = !masked && row.postUrl && row.postUrl === vodPageHrefFromPageKey(`igpost:${row.postUrl.replace(/^https:\/\/www\.instagram\.com\/p\//, '').replace(/\/$/, '')}`)
      ? `<br><a href="${escapeHtml(row.postUrl)}" target="_blank" rel="noopener noreferrer">投稿を開く</a>`
      : '';
    const follower = row.followers == null
      ? INSTAGRAMMER_MISSING
      : escapeHtml(`${row.followersRounded ? '約' : ''}${num(row.followers)}`) + `<br><small>${row.followersSource === 'cache' ? '端末の控え' : '記録'}: ${escapeHtml(instagrammerDateText(row.followersAt))}</small>`;
    return '<tr><td>' + nameHtml + '</td><td>' + escapeHtml(masked ? '伏せています' : (row.username ? '@' + row.username : INSTAGRAMMER_MISSING))
      + '</td><td>' + follower
      + '</td><td>' + escapeHtml(String(row.savedPosts))
      + '</td><td>' + date + post
      + '</td><td>' + escapeHtml(num(row.likes))
      + '</td><td>' + escapeHtml(num(row.comments))
      + '</td><td>' + escapeHtml(num(row.views))
      + '</td><td>' + escapeHtml(instagrammerEngagementText(row.engagement))
      + '</td></tr>';
  }).join('');
  const rest = list.length - shown.length;
  const restHtml = rest > 0
    ? `<p class="mkt-note">ほか ${rest.toLocaleString('ja-JP')} アカウントあります。保存した日時が新しい順に ${INSTAGRAMMER_COMPARE_LIMIT} アカウントまで出しています。</p>`
    : '';
  return heading + '\n'
    + '<p class="mkt-note">この端末の記録の箱に保存した投稿だけを比べています。読めていない項目は「未取得」と書いています。</p>' + extra + '\n'
    + '<div class="mkt-table-scroll"><table class="mkt-rank"><thead><tr><th>インスタグラマー</th><th>アカウント</th><th>フォロワー</th><th>保存した投稿</th><th>最後に保存した日時</th><th>いいね</th><th>コメント</th><th>再生</th><th>反応率</th></tr></thead><tbody>'
    + body + '</tbody></table></div>' + restHtml + '\n'
    + '<p class="mkt-note">記録を止めていた間に見ただけの投稿は入れていません。いいね・コメント・再生は、そのアカウントで最後に保存した投稿の値です。フォロワーは最後に分かった値で、いいね等と日付が違うことがあります。フォロワーが「約」のときは反応率を計算しません。反応率は、いいねとコメントの合計をフォロワー数で割った値です。'
    + grouping + '</p>';
}
