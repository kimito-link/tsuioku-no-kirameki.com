/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】保存済みの Instagram の投稿のカードから、レポートに出すインスタグラマーのプロフィールを決めること
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【正本宣言】インスタグラマーのプロフィールの項目と「未取得」の出し方はここだけ。
 *   数字は画面の「ページの公式の数」と同じ値だけを反応率に使う。無い値は作らず「未取得」。
 */

import { escapeHtml } from './htmlEscape.js';
import { videoMetricCount } from './videoWatch/videoFacts.js';
import { igProfileUrl, igShortcodeFromUrl, isIgShortcode, safeIgImageUrl } from './instagram/igParse.js';
import { readInfluenceCount } from './influentialViewer.js';
import { videoCardKey } from './videoWatch/videoCardMarketingSource.js';
import { vodIdentityFromPageKey, vodPageHrefFromPageKey } from './videoWatch/vodWatchUrl.js';

export const INSTAGRAMMER_MISSING = '未取得';

/** @param {unknown} raw */
function canonicalPost(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  const id = vodIdentityFromPageKey(s);
  if (id) return id.platform === 'instagram' ? id.pageKey : '';
  if (/^https?:\/\//i.test(s)) {
    const code = igShortcodeFromUrl(s);
    return code ? `igpost:${code}` : '';
  }
  return isIgShortcode(s) ? `igpost:${s}` : '';
}

/**
 * Instagram の投稿の鍵を igpost:<shortcode> の1つの形にする。大文字と小文字は区別する。
 * @param {any} wrap
 */
export function instagrammerPostKey(wrap) {
  if (!wrap || typeof wrap !== 'object') return '';
  for (const raw of [videoCardKey(wrap), wrap.videoId, wrap.card?.pageKey, wrap.card?.videoId]) {
    const key = canonicalPost(raw);
    if (key) return key;
  }
  return '';
}

/** @param {unknown} ms */
export function instagrammerDateText(ms) {
  const n = Number(ms);
  if (!(n > 0)) return INSTAGRAMMER_MISSING;
  const d = new Date(n);
  if (Number.isNaN(d.getTime())) return INSTAGRAMMER_MISSING;
  const p = (/** @type {number} */ v) => String(v).padStart(2, '0');
  return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** 投稿した日時。時刻まで分からないカードは日付だけ。 @param {{ postedAt?: number | null, postedText?: string }} p */
export function instagrammerPostedText(p) {
  return p.postedAt ? instagrammerDateText(p.postedAt) : p.postedText || INSTAGRAMMER_MISSING;
}

/**
 * 反応率 = (いいね + コメント) ÷ フォロワー数。どれかが未取得、またはフォロワー数が 0 なら null。
 * @param {number | null} likes
 * @param {number | null} comments
 * @param {number | null} followers
 */
export function instagrammerEngagementRate(likes, comments, followers) {
  if (likes == null || comments == null || followers == null || followers <= 0) return null;
  return (likes + comments) / followers;
}

/** @param {number | null} rate */
export function instagrammerEngagementText(rate) {
  if (rate == null || !Number.isFinite(rate)) return INSTAGRAMMER_MISSING;
  const percent = rate * 100;
  if (percent > 0 && percent < 0.1) return '0.1%未満';
  if (percent < 100 && Math.round(percent * 10) / 10 === 100) return '100%未満';
  return `${(Math.round(rate * 1000) / 10).toLocaleString('ja-JP')}%`;
}

/**
 * @typedef {{
 *   status: 'ok' | 'missing' | 'error',
 *   username: string, name: string, iconUrl: string, profileUrl: string, postUrl: string, postKey: string,
 *   followers: number | null, followersAt: number | null, followersSource: 'card' | 'cache' | '',
 *   cachedFollowers: number | null, cachedFollowersAt: number | null,
 *   likes: number | null, comments: number | null, views: number | null,
 *   engagement: number | null, savedAt: number | null, postedAt: number | null, postedText: string, recordingPaused: boolean, followersRounded: boolean
 * }} InstagrammerProfile
 */

/** @param {'missing' | 'error'} status @returns {InstagrammerProfile} */
export function instagrammerUnavailable(status) {
  return {
    status, username: '', name: '', iconUrl: '', profileUrl: '', postUrl: '', postKey: '',
    followers: null, followersAt: null, followersSource: '', cachedFollowers: null, cachedFollowersAt: null,
    likes: null, comments: null, views: null, engagement: null, savedAt: null, postedAt: null, postedText: '', recordingPaused: false, followersRounded: false,
  };
}

/**
 * 保存済みの投稿のカード1枚から、プロフィールの値。Instagram のカードでなければ null。
 * @param {any} wrap 保存済みのカードの包み { videoId, card }
 * @param {{ influenceCache?: unknown, nowMs?: number }} [opts]
 * @returns {InstagrammerProfile | null}
 */
export function instagrammerProfileFromCard(wrap, opts = {}) {
  const card = wrap && typeof wrap === 'object' && wrap.card && typeof wrap.card === 'object' ? wrap.card : null;
  if (!card || String(card.platform || '') !== 'instagram') return null;
  const facts = card.facts && typeof card.facts === 'object' ? card.facts : {};
  const username = String(card.ownerId || '').trim().replace(/^@/, '');
  const name = String(card.ownerName || '').trim();
  const icon = safeIgImageUrl(card.ownerIconUrl);
  const likes = videoMetricCount(facts.likes);
  const comments = videoMetricCount(facts.commentTotal);
  const views = videoMetricCount(card.viewCount ?? facts.views);
  const savedAt = Number(wrap.at) > 0 ? Number(wrap.at) : null;
  let followers = videoMetricCount(facts.followers);
  /** @type {'card' | 'cache' | ''} */
  let followersSource = followers != null ? 'card' : '';
  let followersAt = followers != null ? savedAt : null;
  /** @type {number | null} */
  let cachedFollowers = null;
  /** @type {number | null} */
  let cachedFollowersAt = null;
  if (username) {
    const key = `ig:${username.toLowerCase()}`;
    const saved = readInfluenceCount(opts.influenceCache, key, opts.nowMs ?? Date.now());
    if (typeof saved === 'number') {
      cachedFollowers = saved;
      cachedFollowersAt = Number(/** @type {any} */ (opts.influenceCache)[key].at) || null;
    }
  }
  if (followers == null && cachedFollowers != null) {
    followers = cachedFollowers;
    followersSource = 'cache';
    followersAt = cachedFollowersAt;
  }
  const postKey = instagrammerPostKey(wrap);
  const followersRounded = followersSource === 'card' && card.broadcasterCount?.rounded === true && Number(card.broadcasterCount.count) === followers;
  return {
    status: 'ok',
    username,
    name,
    iconUrl: icon,
    profileUrl: igProfileUrl(username),
    postUrl: postKey ? vodPageHrefFromPageKey(postKey) : '',
    postKey,
    followers,
    followersAt,
    followersSource,
    cachedFollowers,
    cachedFollowersAt,
    likes,
    comments,
    views,
    engagement: followersRounded ? null : instagrammerEngagementRate(likes, comments, followers),
    savedAt,
    postedAt: Date.parse(String(facts.publishDate || '')) || null,
    // 保存したカードには日付の文字(2017/04/12)だけが残る
    postedText: String(facts.publishedText || '').trim().slice(0, 40),
    recordingPaused: wrap.recordingPaused === true,
    followersRounded,
  };
}

/**
 * 公式の数の表に出す値を1か所で決める。ページの値を優先し、ページに無いときだけ保存済みの値で補う。
 * 反応率も、ここで決めた値だけで計算する。
 * @template {{ key: string, label: string, value: number | null, state: 'ok' | 'unread', text: string }} T
 * @param {InstagrammerProfile} p
 * @param {readonly T[]} officialRows
 * @param {any} facts
 * @param {(key: string, value: number | null) => T} makeRow
 */
export function instagrammerUnifiedMetrics(p, officialRows, facts, makeRow) {
  const rows = officialRows.map((r) => ({ ...r }));
  /** @type {Record<string, number | null>} */
  const fallback = { likes: p.likes, comments: p.comments, views: p.views, followers: p.followers };
  /** @type {Record<string, string>} */
  const labels = { likes: 'いいね', comments: 'コメント', views: '再生', followers: 'フォロワー' };
  const followerNote = (/** @type {string} */ source, /** @type {number | null} */ at) =>
    `${source === 'cache' ? 'この端末のフォロワー数の控え' : '保存した投稿の記録'}・${instagrammerDateText(at)}`;
  for (const key of ['views', 'comments', 'likes', 'followers']) {
    let i = rows.findIndex((r) => r.key === key);
    const current = i >= 0 && rows[i].state === 'ok' ? rows[i].value : null;
    if (current != null) {
      if (key === 'followers' && p.status === 'ok' && p.followersSource === 'card' && p.followers === current && p.savedAt) {
        rows[i] = { ...rows[i], text: `${rows[i].text}（${followerNote('card', p.savedAt)}）` };
      }
      continue;
    }
    if (key === 'followers' && rows.some((r) => r.key === 'supporters' && r.state === 'ok')) continue;
    const v = fallback[key];
    let row;
    if (v != null) {
      row = makeRow(key, v);
      const note = key === 'followers'
        ? followerNote(p.followersSource, p.followersAt)
        : `${p.recordingPaused ? '記録を止めていた間に読んだ値' : '保存した投稿の記録'}・${instagrammerDateText(p.savedAt)}`;
      row = { ...row, text: `${row.text}（${note}）` };
    } else if (key === 'followers' && i < 0) {
      row = makeRow(key, null);
    } else {
      continue;
    }
    if (!row.label) row = { ...row, label: labels[key] };
    if (i >= 0) rows[i] = row;
    else {
      rows.push(row);
      i = rows.length - 1;
    }
  }
  const value = (/** @type {string} */ key) => {
    const r = rows.find((x) => x.key === key);
    return r && r.state === 'ok' ? r.value : null;
  };
  const f = facts && typeof facts === 'object' ? facts : {};
  const followers = value('followers');
  const rounded = followers != null && (
    (f.broadcasterCount?.rounded === true && Number(f.broadcasterCount.count) === followers)
    || (p.followersRounded && p.followers === followers && !officialRows.some((r) => r.key === 'followers' && r.state === 'ok'))
  );
  if (rounded) {
    const at = rows.findIndex((r) => r.key === 'followers');
    rows[at] = { ...rows[at], text: `約${rows[at].text}` };
  }
  const engagement = rounded ? null : instagrammerEngagementRate(value('likes'), value('comments'), followers);
  return { rows, profile: { ...p, engagement, followersRounded: rounded } };
}

/**
 * @param {InstagrammerProfile | null | undefined} p
 * @param {{ maskShare?: boolean }} [opts]
 */
export function instagrammerProfileHtml(p, opts = {}) {
  if (!p) return '';
  const masked = opts.maskShare === true;
  const status = p.status || 'ok';
  const nameText = p.name || p.username || INSTAGRAMMER_MISSING;
  const profileUrl = igProfileUrl(p.username);
  const nameHtml = profileUrl
    ? `<a href="${escapeHtml(profileUrl)}" target="_blank" rel="noopener noreferrer">${escapeHtml(nameText)}</a>`
    : escapeHtml(nameText);
  const safeIcon = safeIgImageUrl(p.iconUrl);
  const iconHtml = safeIcon
    ? `<img src="${escapeHtml(safeIcon)}" alt="" width="48" height="48" loading="lazy" referrerpolicy="no-referrer" style="border-radius:50%;vertical-align:middle;margin-right:8px">`
    : '';
  const hidden = '共有用に伏せています';
  const rows = [
    ['名前', masked ? hidden : `${iconHtml}${nameHtml}`],
    ['アカウント', masked ? hidden : escapeHtml(p.username ? `@${p.username}` : INSTAGRAMMER_MISSING)],
    ['反応率', escapeHtml(instagrammerEngagementText(p.engagement))],
    ['この投稿の日時', escapeHtml(instagrammerPostedText(p))],
    ['自己紹介・連絡先・投稿の頻度', '確認できず（投稿のページには出ません）'],
  ];
  if (status === 'ok') {
    rows.push([p.recordingPaused ? '読んだ日時（記録は停止中）' : '記録の日時', escapeHtml(instagrammerDateText(p.savedAt))]);
  }
  const reason = status === 'missing'
    ? '<p class="mkt-note">この投稿のインスタグラマーの記録は、この端末に保存されていません。</p>'
    : status === 'error'
      ? '<p class="mkt-note">この投稿のインスタグラマーの記録を読み込めませんでした。時間をおいてレポートを作り直してください。</p>'
      : '';
  const maskNote = masked ? '<p class="mkt-note">共有用に伏せる設定のため、インスタグラマーの名前・アカウント・アイコンは出していません。</p>' : '';
  return `<h3>インスタグラマーのプロフィール</h3>
${reason}${maskNote}<p class="mkt-note">読めていない項目は「未取得」と書いています。</p>
<div class="mkt-table-scroll"><table class="mkt-rank"><tbody>${rows.map(([k, v]) => `<tr><th>${escapeHtml(k)}</th><td>${v}</td></tr>`).join('')}</tbody></table></div>
<p class="mkt-note">反応率は、「ページの公式の数」にあるいいねとコメントの合計を、同じ表のフォロワー数で割った値です。フォロワー数と投稿の数は、記録した時期が違うことがあります。フォロワー数が「約」のときは計算しません。</p>`;
}
