/**
 * 配信者タイル / casterBanner で出す「配信者の page URL とアイコン」を、
 * snapshot から純粋関数で導出する。
 *
 * 設計（0.1.20 U: 公式チャンネル / 業者放送のフォロー導線）:
 *   従来は `broadcasterUserId` が数値の時だけタイルを出していたが、
 *   公式チャンネル放送（運営・業者）は `supplier.pageUrl` が
 *   `https://ch.nicovideo.jp/<handle>` 形式で uid に数値が入らないため
 *   タイルが出ず「フォロー」導線が無くなっていた。
 *   本ヘルパは:
 *     - 数値 uid あり → `kind=user`、CDN の usericon URL を生成
 *     - pageUrl が `ch.nicovideo.jp/...` → `kind=channel`、ch URL をそのまま
 *     - 名前も URL も無い → `kind=none`（タイル非表示）
 */

import { buildNiconicoDefaultUserIconUrl } from './reportUserThumb.js';

/**
 * @typedef {{
 *   broadcasterName?: string,
 *   broadcasterUserId?: string,
 *   broadcasterLevel?: number|null,
 *   broadcasterPageUrl?: string,
 *   broadcasterIconUrl?: string
 * }} BroadcasterFollowSnapshotShape
 */

/**
 * @typedef {'user' | 'channel' | 'none'} BroadcasterFollowKind
 */

/**
 * @typedef {{
 *   kind: BroadcasterFollowKind,
 *   name: string,
 *   level: number|null,
 *   pageUrl: string,
 *   iconUrl: string,
 *   followLabel: string
 * }} BroadcasterFollowTarget
 */

const NONE_RESULT = Object.freeze({
  kind: /** @type {const} */ ('none'),
  name: '',
  level: null,
  pageUrl: '',
  iconUrl: '',
  followLabel: ''
});

/**
 * @param {string} url
 * @returns {boolean}
 */
function isHttpOrHttpsUrl(url) {
  if (!url) return false;
  return /^https?:\/\//i.test(url);
}

/**
 * @param {unknown} v
 * @returns {string}
 */
function clean(v) {
  return String(v == null ? '' : v).trim();
}

/**
 * ニコニコ以外の配信者のページへのボタンの言葉。TikTok は「チャンネル」でなくプロフィール(2026-12-05 PC 実ページ)。
 * @param {string} pageUrl
 */
function foreignPageFollowLabel(pageUrl) {
  try {
    const host = new URL(pageUrl).hostname.toLowerCase();
    if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) return 'プロフィールを見る';
  } catch {
    /* 壊れた URL は既定の言葉 */
  }
  return 'チャンネルを見る';
}

/**
 * @param {BroadcasterFollowSnapshotShape | null | undefined} [snapshot]
 * @returns {BroadcasterFollowTarget}
 */
export function resolveBroadcasterFollowTarget(snapshot) {
  if (!snapshot || typeof snapshot !== 'object') return { ...NONE_RESULT };

  const name = clean(snapshot.broadcasterName);
  if (!name || name === '-') return { ...NONE_RESULT };

  const uid = clean(snapshot.broadcasterUserId);
  const pageUrlRaw = clean(snapshot.broadcasterPageUrl);
  const iconUrlRaw = clean(snapshot.broadcasterIconUrl);

  const lvNum = Number(snapshot.broadcasterLevel);
  const level = Number.isFinite(lvNum) && lvNum > 0 ? lvNum : null;

  // 1. 数値 uid → user 経路。ニコニコの人は従来どおり CDN の usericon。
  //    他のサービス(数値 uid は合成)は、配信者のページがそのサービスの URL で来る。
  //    そのときはそのページと、ニコニコ以外の絵を出す。絵が無いときに CDN の既定アイコンへ落とすと、
  //    読める白い丸のまま残るので、顔は空にしてタイル側へ任せる。
  if (/^\d+$/.test(uid)) {
    const isNicoUrl = (/** @type {string} */ u) => /nicovideo\.jp|nimg\.jp|nico\.ms/i.test(u);
    const foreignPage = /^https:\/\//i.test(pageUrlRaw) && !isNicoUrl(pageUrlRaw);
    const foreignIcon = /^https:\/\//i.test(iconUrlRaw) && !isNicoUrl(iconUrlRaw);
    if (foreignPage) {
      return {
        kind: 'user',
        name,
        level,
        pageUrl: pageUrlRaw,
        iconUrl: foreignIcon ? iconUrlRaw : '',
        followLabel: foreignPageFollowLabel(pageUrlRaw)
      };
    }
    return {
      kind: 'user',
      name,
      level,
      pageUrl: `https://www.nicovideo.jp/user/${uid}`,
      iconUrl: foreignIcon ? iconUrlRaw : buildNiconicoDefaultUserIconUrl(uid),
      followLabel: 'フォロー'
    };
  }

  // 2. pageUrl が ch.nicovideo.jp/... → channel 経路。
  //    URL の安全性も確認（http(s) のみ許可）。
  if (isHttpOrHttpsUrl(pageUrlRaw) && /\bch\.nicovideo\.jp\b/.test(pageUrlRaw)) {
    return {
      kind: 'channel',
      name,
      level,
      pageUrl: pageUrlRaw,
      iconUrl: isHttpOrHttpsUrl(iconUrlRaw) ? iconUrlRaw : '',
      followLabel: 'チャンネルを見る'
    };
  }

  // 3. YouTube の /@名前/live は、動画 id が分かる前でも配信者の名前とチャンネルを出す。
  if (isHttpOrHttpsUrl(pageUrlRaw)) {
    try {
      const host = new URL(pageUrlRaw).hostname.toLowerCase();
      if (host === 'youtube.com' || host.endsWith('.youtube.com')) {
        return {
          kind: 'channel',
          name,
          level,
          pageUrl: pageUrlRaw,
          iconUrl: isHttpOrHttpsUrl(iconUrlRaw) ? iconUrlRaw : '',
          followLabel: 'チャンネルを見る'
        };
      }
    } catch {
      /* 壊れた URL は導線にしない */
    }
  }

  // 4. その他は導線なし。
  return { ...NONE_RESULT };
}
