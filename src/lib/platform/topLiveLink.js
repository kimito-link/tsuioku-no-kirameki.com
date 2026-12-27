// topLiveLink.js — 各サービスのトップで、いま画面にいちばん大きく流れている配信の住所を探す(DOM を読むだけ)。
//   2026-12-27 本物のページで確認: Kick・ミクチャは映像を包むリンク、Twitch は映像の横の説明欄、ふわっちは映像の部品(shadow DOM)の外のリンク、
//   ニコ生は埋め込みの枠の住所が配信を指す。SHOWROOM・ツイキャス・YouTube のトップの見える所に配信は流れず、ABEMA は広告、TikTok は録画なので入れない。
import { buildWatchUrlFromBroadcastId, extractLiveIdFromUrl, isNicoLiveWatchUrl } from '../broadcastUrl.js';
import { platformChannelOfUrl } from './streamPlatform.js';

const TOP_HOSTS = new Set(['kick.com', 'www.twitch.tv', 'mixch.tv', 'whowatch.tv', 'live.nicovideo.jp']);
/** これより小さい映像は、一覧の見本や広告とみなす */
const MIN_WIDTH = 240;
/** 映像から上へたどる段数。これより上は、ほかの配信の一覧を含む */
const MAX_UP = 8;

/** 配信が流れるトップか @param {unknown} href */
export function isTopWithLive(href) {
  try {
    const u = new URL(String(href || ''));
    return TOP_HOSTS.has(u.hostname) && u.pathname === '/';
  } catch {
    return false;
  }
}

/** 画面に見えている面積。小さすぎるものは 0 @param {Element} el */
function seenArea(el) {
  const r = el.getBoundingClientRect();
  if (r.width < MIN_WIDTH) return 0;
  const win = el.ownerDocument.defaultView;
  const w = Math.min(r.right, win?.innerWidth || 0) - Math.max(r.left, 0);
  const h = Math.min(r.bottom, win?.innerHeight || 0) - Math.max(r.top, 0);
  return w > 0 && h > 0 ? w * h : 0;
}

/** @template {Element} T @param {T[]} list @returns {T | null} */
function largestInView(list) {
  let best = null;
  let bestArea = 0;
  for (const el of list) {
    const area = seenArea(el);
    if (area > bestArea) {
      best = el;
      bestArea = area;
    }
  }
  return best;
}

/** 部品(shadow DOM)の中も含めた映像 @param {Document | ShadowRoot} root @returns {HTMLVideoElement[]} */
function videosIn(root) {
  const inside = [...root.querySelectorAll('*')].flatMap((el) => (el.shadowRoot ? videosIn(el.shadowRoot) : []));
  return [...root.querySelectorAll('video'), ...inside];
}

/** @param {Element} el @returns {Element | null} */
function parentOf(el) {
  const root = el.getRootNode();
  return el.parentElement || (root instanceof ShadowRoot ? root.host : null);
}

/** 配信のリンクなら、その配信者 @param {string} href */
const loginOf = (href) => platformChannelOfUrl(href)?.login || '';

/** 開いた先が押した配信かを照合する番号(ニコ生は放送の ID・ほかは配信者) @param {string} href */
export const topLiveId = (href) => loginOf(href) || extractLiveIdFromUrl(href) || undefined;

/**
 * @param {Document} doc
 * @returns {{ href: string, link: HTMLAnchorElement | null } | null} link=押せばページを読み込み直さずに移れるリンク
 */
export function topLiveInView(doc) {
  if (doc.location.hostname === 'live.nicovideo.jp') {
    const frame = largestInView([...doc.querySelectorAll('iframe')].filter((f) => isNicoLiveWatchUrl(f.src)));
    return frame && { href: buildWatchUrlFromBroadcastId(topLiveId(frame.src)), link: null };
  }
  /** @type {Element | null} */
  let el = largestInView(videosIn(doc));
  for (let i = 0; el && i <= MAX_UP; i += 1, el = parentOf(el)) {
    const all = [...(el instanceof HTMLAnchorElement ? [el] : []), ...el.querySelectorAll('a')];
    const links = all.filter((a) => loginOf(a.href));
    if (!links.length) continue;
    // 2人以上の配信が並ぶ段まで来たら、流れているのがどれか分からない
    return new Set(links.map((a) => loginOf(a.href))).size === 1 ? { href: links[0].href, link: links[0] } : null;
  }
  return null;
}
