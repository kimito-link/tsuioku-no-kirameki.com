/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】横の欄(POP)の一番上に出す「配信者カード」(アイコン・名前・題・フォロー/チャンネルのボタン)の HTML
 * 【正本宣言】ライブ(popup.html の #casterBanner)と動画のカードの頭は、同じ class(nl-caster-banner*)・同じ並びで出す。
 *   見た目の CSS は extension/popup.html の .nl-caster-banner にだけある(サービス専用の見た目にしない)。
 *   ライブは popup-entry.js が #casterBanner の中身を書き換える。動画はここの HTML を動画のカードの先頭に置く。
 */

import { officialDomRankBadgeThumb } from './topSupportRankStripLines.js';
import { FOLLOWER_NOUN, formatFollowerSampleText, parseFollowerCountText } from './platform/followerCountSample.js';

/** @param {unknown} s */
function esc(s) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** @param {unknown} v */
function httpsOrEmpty(v) {
  const s = String(v ?? '').trim();
  return /^https:\/\//i.test(s) ? s : '';
}

/**
 * Official broadcaster count shared by live and recorded-video cards.
 * @param {unknown} raw
 * @param {unknown} platform
 * @returns {string}
 */
export function broadcasterCountText(raw, platform) {
  const sample = typeof raw === 'string'
    ? parseFollowerCountText(raw)
    : raw && typeof raw === 'object'
      ? /** @type {Record<string, unknown>} */ (raw)
      : null;
  const count = sample && typeof sample.count === 'number' && Number.isInteger(sample.count) && sample.count >= 0
    ? sample.count
    : null;
  if (count == null) return '';
  const rounded = sample.rounded === true;
  const rawCount = typeof sample.raw === 'string' ? sample.raw.slice(0, 80) : undefined;
  const noun = /** @type {Record<string, string>} */ (FOLLOWER_NOUN)[String(platform || '').trim()] || 'フォロワー';
  const formatted = formatFollowerSampleText({ count, rounded, ...(rawCount ? { raw: rawCount } : {}) }, 'ja-compact');
  const value = rounded ? formatted : formatted.replace(/人$/, '');
  return value ? `${noun} ${value}` : '';
}

/**
 * 録画・動画ページの持ち主の ID から、そのサービスの配信者ページを作る(ID が無いサービスは空)。
 * @param {unknown} platform
 * @param {unknown} ownerId
 * @returns {{ pageUrl: string, followLabel: string }}
 */
export function vodOwnerPage(platform, ownerId) {
  const id = String(ownerId ?? '').trim();
  const none = { pageUrl: '', followLabel: '' };
  if (!id || !/^[A-Za-z0-9_.:-]{1,80}$/.test(id)) return none;
  const p = id; // 上の文字だけ(URL に入れても壊れない)
  switch (String(platform || '')) {
    case 'twitch': return /^[A-Za-z0-9_]+$/.test(id) ? { pageUrl: `https://www.twitch.tv/${p}`, followLabel: 'チャンネルを見る' } : none;
    case 'kick': return { pageUrl: `https://kick.com/${p}`, followLabel: 'チャンネルを見る' };
    case 'twitcasting': return { pageUrl: `https://twitcasting.tv/${p}`, followLabel: 'チャンネルを見る' };
    case 'tiktok': return { pageUrl: `https://www.tiktok.com/@${p}`, followLabel: 'プロフィールを見る' };
    case 'instagram': return { pageUrl: `https://www.instagram.com/${p}/`, followLabel: 'プロフィールを見る' };
    case 'showroom': return { pageUrl: `https://www.showroom-live.com/r/${p}`, followLabel: 'ルームを見る' };
    case 'mixch': return /^\d+$/.test(id) ? { pageUrl: `https://mixch.tv/u/${p}`, followLabel: 'プロフィールを見る' } : none;
    case 'niconico': return /^\d+$/.test(id) ? { pageUrl: `https://www.nicovideo.jp/user/${p}`, followLabel: 'フォロー' } : none;
    default: return none;
  }
}

/**
 * カードに出す題。名前の繰り返し(「ABEMA NEWSチャンネル | …」)を落とし、名前+「の配信」だけの決まり文句は出さない。
 * @param {unknown} name
 * @param {unknown} title
 * @returns {string}
 */
export function casterTitleText(name, title) {
  const n = String(name ?? '').replace(/\s+/g, ' ').trim();
  let t = String(title ?? '').replace(/\s+/g, ' ').trim();
  if (!t || t === '-') return '';
  if (n && t.startsWith(n)) t = t.slice(n.length).replace(/^[\s|｜:：\-–—/]+/, '').trim();
  if (n && t.endsWith(n)) t = t.slice(0, -n.length).replace(/[\s|｜:：\-–—/]+$/, '').trim();
  if (!t || /^の(?:配信|ライブ|放送)$/.test(t)) return '';
  return t;
}

/**
 * 顔が無いときの代わり(ライブの配信者カードと同じ「未取得」の札)。
 * @param {unknown} name
 */
export function casterFallbackIcon(name) {
  return officialDomRankBadgeThumb(null, String(name ?? '') || 'broadcaster');
}

/**
 * 配信者カードの HTML。名前が無ければ空(題だけの行は動画のカード側で出す)。
 * @param {{ name?: unknown, pageUrl?: unknown, iconUrl?: unknown, followLabel?: unknown, sub?: unknown, count?: unknown, platform?: unknown, title?: unknown } | null | undefined} head
 * @returns {string}
 */
export function broadcasterHeadHtml(head) {
  const name = String(head?.name ?? '').replace(/\s+/g, ' ').trim();
  if (!name) return '';
  const pageUrl = httpsOrEmpty(head?.pageUrl);
  const iconUrl = httpsOrEmpty(head?.iconUrl);
  const count = broadcasterCountText(head?.count, head?.platform);
  const sub = count ? '' : String(head?.sub ?? '').trim();
  const title = casterTitleText(name, head?.title);
  const followLabel = String(head?.followLabel ?? '').trim() || 'チャンネルを見る';
  const fallback = casterFallbackIcon(name);
  const icon = `<img class="nl-caster-banner__icon" src="${esc(iconUrl || fallback)}" alt="" width="40" height="40" decoding="async" referrerpolicy="no-referrer" data-fallback-src="${esc(fallback)}" />`;
  const text =
    `<span class="nl-caster-banner__text">` +
    `<span class="nl-caster-banner__name-row"><span class="nl-caster-banner__name">${esc(name)}</span>` +
    (count ? `<span class="nl-caster-banner__count">${esc(count)}</span>` : '') +
    `</span>` +
    (sub ? `<span class="nl-caster-banner__sub">${esc(sub)}</span>` : '') +
    (title ? `<span class="nl-caster-banner__title">${esc(title)}</span>` : '') +
    `</span>`;
  const link = pageUrl
    ? `<a class="nl-caster-banner__link" href="${esc(pageUrl)}" target="_blank" rel="noopener noreferrer">${icon}${text}</a>`
    : `<span class="nl-caster-banner__link">${icon}${text}</span>`;
  const follow = pageUrl
    ? `<a class="nl-caster-banner__follow" href="${esc(pageUrl)}" target="_blank" rel="noopener noreferrer">${esc(followLabel)}</a>`
    : '';
  return `<div class="nl-caster-banner" data-nl-caster-head="1">${link}${follow}</div>`;
}
