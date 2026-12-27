// ytRelatedVideos.js — YouTube の動画ページ右の「関連動画(おすすめ)」を読んで、横の欄に出す(v0.1.2308)。
// 【この箱に入るもの】視聴ページの DOM から関連動画を読む純関数・保存する形にそろえる・横の欄の HTML。
// 【この箱に入らないもの】通信(ページに出ている分を読むだけ)・保存(裏方の publishVideoWatchCard)。
// りんく 2026-11-30「関連になにがでているかなども」。新しい通信・権限は足さない。

import { readYtLockupMeta } from './ytLockupMeta.js';

/** 一度に持つ関連動画の数(右の欄に最初に出る数より少し多め) */
export const YT_RELATED_MAX = 30;

/**
 * @typedef {{ videoId: string, url: string, title: string, channel: string, channelUrl: string,
 *   viewsText: string, whenText: string, isLive: boolean, thumb: string }} YtRelatedVideo
 */

/** @param {unknown} v @param {number} n */
const str = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);

/** @param {unknown} href @returns {string} */
function ytWatchIdOf(href) {
  try {
    const u = new URL(String(href || ''), 'https://www.youtube.com');
    if (u.hostname !== 'www.youtube.com' || u.pathname !== '/watch') return '';
    const v = u.searchParams.get('v') || '';
    return /^[A-Za-z0-9_-]{11}$/.test(v) ? v : '';
  } catch {
    return '';
  }
}

/** @param {unknown} href @returns {string} */
function ytChannelHrefOf(href) {
  try {
    const u = new URL(String(href || ''), 'https://www.youtube.com');
    if (u.hostname !== 'www.youtube.com' || u.username || u.password) return '';
    return /^\/(@[^/?#]{1,100}|channel\/UC[A-Za-z0-9_-]{22})\/?$/.test(u.pathname) ? `https://www.youtube.com${u.pathname.replace(/\/$/, '')}` : '';
  } catch {
    return '';
  }
}

/** @param {unknown} src @returns {string} */
function safeThumb(src) {
  const s = String(src || '').trim();
  return /^https:\/\/i\d?\.ytimg\.com\//.test(s) ? s : '';
}

/**
 * 保存・表示の前に形をそろえる(壊れた1件だけ捨てる)。
 * @param {unknown} list
 * @returns {YtRelatedVideo[]}
 */
export function normalizeYtRelatedVideos(list) {
  if (!Array.isArray(list)) return [];
  /** @type {YtRelatedVideo[]} */
  const out = [];
  const seen = new Set();
  for (const r of list) {
    if (out.length >= YT_RELATED_MAX) break;
    if (!r || typeof r !== 'object') continue;
    const o = /** @type {any} */ (r);
    const videoId = ytWatchIdOf(o.url) || (/^[A-Za-z0-9_-]{11}$/.test(String(o.videoId || '')) ? String(o.videoId) : '');
    if (!videoId || seen.has(videoId)) continue;
    const title = str(o.title, 200);
    if (!title) continue;
    seen.add(videoId);
    out.push({
      videoId,
      url: `https://www.youtube.com/watch?v=${videoId}`,
      title,
      channel: str(o.channel, 100),
      channelUrl: ytChannelHrefOf(o.channelUrl),
      viewsText: str(o.viewsText, 40),
      whenText: str(o.whenText, 40),
      isLive: o.isLive === true,
      thumb: safeThumb(o.thumb),
    });
  }
  return out;
}

/** 関連動画の1件の題・チャンネル名の要素(ライブかどうかの判定では読まない) */
const RELATED_NAME_SEL = '#video-title, h3, .yt-lockup-metadata-view-model__title, ytd-channel-name, a[href^="/@"], a[href^="/channel/"]';

/**
 * 関連動画の1件がいまライブ中か。題やチャンネル名の「LIVE」「Streamed」では決めない
 * (「【LIVE】東京ドーム公演」のような普通の動画がライブ中に数えられ、横の欄・会場の「関連ライブ」が増えていた)。
 * @param {Element} el
 */
function ytRelatedItemLooksLive(el) {
  const probe = /** @type {Element} */ (el.cloneNode(true));
  for (const n of Array.from(probe.querySelectorAll(RELATED_NAME_SEL))) n.remove();
  const text = String(probe.textContent || '');
  return /ライブ配信中|視聴中|LIVE|watching/.test(text) && !/前に配信|Streamed/.test(text);
}

/**
 * 視聴ページの右の欄(関連動画)を DOM から読む。新しいレイアウト(yt-lockup-view-model)と古いもの(ytd-compact-video-renderer)の両方。
 * @param {Document | null | undefined} doc
 * @returns {YtRelatedVideo[]}
 */
export function ytRelatedVideosFromDom(doc) {
  if (!doc || typeof doc.querySelectorAll !== 'function') return [];
  const host = doc.querySelector('ytd-watch-next-secondary-results-renderer') || doc.querySelector('#secondary') || null;
  if (!host) return [];
  const items = host.querySelectorAll('yt-lockup-view-model, ytd-compact-video-renderer');
  /** @type {any[]} */
  const raw = [];
  for (const el of Array.from(items)) {
    if (raw.length >= YT_RELATED_MAX) break;
    try {
      const a = el.querySelector('a[href*="/watch?v="]');
      if (!a) continue;
      const titleEl = el.querySelector('#video-title, h3 [title], h3, .yt-lockup-metadata-view-model__title');
      const title = titleEl?.getAttribute?.('title') || titleEl?.textContent || a.getAttribute('title') || '';
      const lockup = readYtLockupMeta(el);
      const rows = Array.from(el.querySelectorAll('.yt-content-metadata-view-model__metadata-row, #metadata-line span, ytd-channel-name #text'))
        .map((x) => str(x.textContent, 120))
        .filter(Boolean);
      const chA = el.querySelector('a[href^="/@"], a[href^="/channel/"]');
      const channel = str(el.querySelector('ytd-channel-name #text')?.textContent, 100) || (rows[0] ? rows[0].split('•')[0] : '');
      const metaRow = rows.find((x) => /回|視聴|views|watching|前|ago/.test(x)) || rows[1] || '';
      const parts = metaRow.split(/[•・]/).map((x) => x.trim()).filter(Boolean);
      const viewsText = parts.find((x) => /回|視聴|views|watching/.test(x)) || '';
      const whenText = parts.find((x) => /前|ago|配信/.test(x) && x !== viewsText) || '';
      const isLive = lockup ? lockup.isLive : ytRelatedItemLooksLive(el);
      const img = el.querySelector('img[src^="https://"]');
      raw.push({
        url: a.getAttribute('href') || '',
        title,
        channel: lockup ? lockup.channel : channel,
        channelUrl: chA ? chA.getAttribute('href') || '' : '',
        viewsText: lockup ? lockup.viewsText : viewsText,
        whenText: lockup ? lockup.whenText : whenText,
        isLive,
        thumb: img ? img.getAttribute('src') || '' : '',
      });
    } catch {
      /* 壊れた1件だけ捨てる */
    }
  }
  return normalizeYtRelatedVideos(raw);
}

/**
 * 関連動画のうち「いまライブ中（N人が視聴中）」の件数を数える。
 * @param {readonly YtRelatedVideo[] | null | undefined} list
 * @returns {number}
 */
export function countYtRelatedLiveVideos(list) {
  return normalizeYtRelatedVideos(list).filter((r) => r.isLive === true).length;
}

/** @param {unknown} s */
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * 横の欄の「関連動画」(折りたたみ)。リンクは YouTube の住所だけ。
 * @param {readonly YtRelatedVideo[] | null | undefined} list
 * @returns {string}
 */
export function ytRelatedVideosHtml(list) {
  const items = normalizeYtRelatedVideos(list);
  if (!items.length) return '';
  const li = items.map((r) => {
    const thumb = r.thumb ? `<img class="nlsb-related__thumb" src="${esc(r.thumb)}" alt="" loading="lazy" referrerpolicy="no-referrer" width="96" height="54">` : '';
    const meta = [r.isLive ? 'ライブ中' : '', r.viewsText, r.whenText].filter(Boolean).join(' ・ ');
    const ch = r.channel
      ? (r.channelUrl ? `<a class="nlsb-related__ch" href="${esc(r.channelUrl)}" target="_blank" rel="noopener noreferrer">${esc(r.channel)}</a>` : `<span class="nlsb-related__ch">${esc(r.channel)}</span>`)
      : '';
    return `<li class="nlsb-related__item"><a class="nlsb-related__link" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${thumb}<span class="nlsb-related__title">${esc(r.title)}</span></a>${ch}${meta ? `<span class="nlsb-related__meta">${esc(meta)}</span>` : ''}</li>`;
  }).join('');
  return `<details class="nlsb-related"><summary>関連動画 ${items.length} 本</summary><ul class="nlsb-related__list">${li}</ul></details>`;
}

/**
 * v0.1.2308: 動画ページの頭(題・チャンネル名・登録者数・概要)を DOM から読む。ページに出ている文字だけ(通信なし)。
 * @param {Document | null | undefined} doc
 * @returns {{ pageTitle?: string, channelName?: string, channelIconUrl?: string, subscribersText?: string, description?: string }}
 */
export function ytWatchHeadFromDom(doc) {
  if (!doc || typeof doc.querySelector !== 'function') return {};
  const t = (/** @type {string} */ s, /** @type {number} */ n) => str(doc.querySelector(s)?.textContent, n);
  /** @type {{ pageTitle?: string, channelName?: string, channelIconUrl?: string, subscribersText?: string, description?: string }} */
  const out = {};
  const title = t('ytd-watch-metadata h1', 200);
  if (title) out.pageTitle = title;
  const ch =
    t('ytd-watch-metadata #owner #attributed-channel-name', 100)
    || t('#owner #attributed-channel-name', 100)
    || t('ytd-watch-metadata ytd-channel-name #text', 100)
    || t('#owner ytd-channel-name #text', 100);
  if (ch) out.channelName = ch;
  const iconEl = /** @type {HTMLImageElement | null} */ (
    doc.querySelector('#owner #avatar img[src], ytd-watch-metadata #avatar img[src], ytd-video-owner-renderer #avatar img[src]')
  );
  const iconSrc = str(iconEl?.getAttribute?.('src') || iconEl?.src, 500);
  if (/^https:\/\//.test(iconSrc)) out.channelIconUrl = iconSrc;
  const subs = t('#owner-sub-count', 40);
  if (subs) out.subscribersText = subs;
  const descEl = doc.querySelector('ytd-watch-metadata #description-inline-expander') || doc.querySelector('ytd-watch-metadata #description');
  const desc = String(descEl?.textContent || '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 3000);
  if (desc) out.description = desc;
  return out;
}
