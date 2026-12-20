// ytChatParse.js — YouTube Live チャット DOM 1要素の取得・正規化パーサー（純関数）
// @layer L0 — 純粋計算（ブラウザ グローバル API 直接参照禁止。渡された要素オブジェクトのみ読む）

import { safeHttpUrl } from '../htmlText.js';
import { JA_COMPOUND_COUNT_SOURCE, parseJaCompoundCount } from '../jaCompoundCount.js';
import { ytMembershipEventFromHeader } from './ytMembershipEvent.js';
import { parseYtMembershipGiftCount } from './ytMembershipGift.js';

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

const CURRENCY_PREFIX_MAP = [
  ['NT$', 'TWD'],
  ['HK$', 'HKD'],
  ['CA$', 'CAD'],
  ['A$', 'AUD'],
  ['NZ$', 'NZD'],
  ['MX$', 'MXN'],
  ['US$', 'USD'],
  ['R$', 'BRL'],
  ['S$', 'SGD'],
  ['￥', 'JPY'],
  ['¥', 'JPY'],
  ['$', 'USD'],
  ['₩', 'KRW'],
  ['€', 'EUR'],
  ['£', 'GBP'],
  ['₹', 'INR'],
  ['₱', 'PHP'],
  ['₫', 'VND'],
  ['฿', 'THB'],
  // イスラエル(Super Chat の対象国)。ja・en-US とも「₪1,234.50」、he-IL は「‏1,234.50 ‏₪」(Intl.NumberFormat で確認)
  ['₪', 'ILS'],
];

/**
 * 純粋 JavaScript による Base64 デコード（ASCII バイナリ文字列を返す）。
 * @param {string} input
 * @returns {string}
 */
function decodeBase64Ascii(input) {
  const clean = String(input || '')
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .replace(/[^A-Za-z0-9+/=]/g, '');
  if (!clean) return '';

  let out = '';
  let buffer = 0;
  let bits = 0;
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (ch === '=') break;
    const val = BASE64_CHARS.indexOf(ch);
    if (val < 0) continue;
    buffer = (buffer << 6) | val;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out += String.fromCharCode((buffer >> bits) & 0xff);
    }
  }
  return out;
}

/**
 * YouTube チャット要素の `whole-message-clickable` に埋め込まれた
 * `liveChatItemContextMenuEndpoint.params` から投稿者のチャンネル ID (`UC...`) を抽出する。
 *
 * 実ページ（2026年時点の ShadyDOM）では `params` を Base64 デコードすると
 * URL エンコードされた内部 Base64 文字列になり、さらにデコードした protobuf 内に
 * 配信者チャンネルID（先頭）と投稿者チャンネルID（末尾）が含まれる。
 *
 * @param {string} params
 * @returns {string}
 */
export function extractChannelIdFromContextMenuParams(params) {
  if (!params || typeof params !== 'string') return '';
  try {
    const step1 = decodeBase64Ascii(params.trim());
    if (!step1) return '';

    let candidates = step1.match(/UC[A-Za-z0-9_-]{22}/g) || [];
    let decodedUri = step1;
    try {
      decodedUri = decodeURIComponent(step1);
    } catch {
      decodedUri = step1;
    }
    const step2 = decodeBase64Ascii(decodedUri);
    if (step2) {
      const innerMatches = step2.match(/UC[A-Za-z0-9_-]{22}/g);
      if (innerMatches && innerMatches.length > 0) {
        candidates = innerMatches;
      }
    }
    if (candidates.length === 0) return '';
    return candidates[candidates.length - 1];
  } catch {
    return '';
  }
}

/**
 * 表示の言語で書き方が違う金額の数字を読む（「5.00」「5,00」「1,000」「1.000,50」「1 000」）。
 * 最後の区切りの後ろが3桁ちょうどなら桁区切り、それ以外は小数点とみなす。
 * @param {string} raw
 * @returns {number}
 */
export function localeAmountNumber(raw) {
  const t = String(raw || '').replace(/[\s\u202f]/g, '');
  if (!/^\d[\d.,]*$/.test(t)) return Number.NaN;
  const last = Math.max(t.lastIndexOf(','), t.lastIndexOf('.'));
  if (last < 0) return Number(t);
  const tail = t.slice(last + 1);
  const head = t.slice(0, last).replace(/[.,]/g, '');
  const other = t[last] === ',' ? '.' : ',';
  // 後ろが3桁で、もう片方の区切りが前に無い: 「1,000」「1.000」「1,000,000」は桁区切り
  if (tail.length === 3 && !t.slice(0, last).includes(other)) return Number(head + tail);
  return Number(`${head}.${tail}`);
}

/**
 * スパチャ・ステッカー・スーパーサンクスの金額表記（例: `￥500`, `$10.00`, `NT$150.00`, `SGD 20.00`,
 * `1.234,56 €`, `500 JPY`）を数値と通貨コードに分解する。通貨換算は行わない。
 * 金額の文字を読むのはこの関数だけ（記号の表 CURRENCY_PREFIX_MAP を1か所で持つ）。
 *
 * @param {string} raw
 * @returns {{ amount: number, currency: string }}
 */
export function parsePurchaseAmount(raw) {
  // 右から左の言語(ヘブライ語・アラビア語)は金額と記号の前に向きの印(U+200F 等)が付く
  const s = String(raw || '').replace(/\u00a0/g, ' ').replace(/[\u200e\u200f\u061c\u202a-\u202e\u2066-\u2069]/g, '').trim();
  if (!s) return { amount: 0, currency: '' };

  let currency = '';
  let rest = s;

  // 1) ISO 3文字通貨コード（先頭: "SGD 20.00", "JPY 500" / 後ろ: "500 JPY", "20.00 SGD"）
  const isoMatch = rest.match(/^([A-Z]{3})\s*(\d[\d.,\s]*)$/) || rest.match(/^(\d[\d.,\s]*?)\s*([A-Z]{3})$/);
  if (isoMatch) {
    const headIsCode = /^[A-Z]/.test(isoMatch[1]);
    currency = headIsCode ? isoMatch[1] : isoMatch[2];
    rest = headIsCode ? isoMatch[2] : isoMatch[1];
  } else {
    // 2) 通貨記号プレフィックス。3) 欧州などの「1.000,00 €」のように後ろに付く記号
    for (const [symbol, code] of CURRENCY_PREFIX_MAP) {
      if (rest.startsWith(symbol)) {
        currency = code;
        rest = rest.slice(symbol.length).trim();
        break;
      }
      if (rest.endsWith(symbol) && /\d\s*$/.test(rest.slice(0, -symbol.length))) {
        currency = code;
        rest = rest.slice(0, -symbol.length).trim();
        break;
      }
    }
  }

  if (!currency) return { amount: 0, currency: '' };

  const amount = localeAmountNumber(rest);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { amount: 0, currency: '' };
  }
  return { amount, currency };
}

/**
 * DOM ノードからテキストと絵文字 `<img alt="...">` を安全に連結して取り出す。
 * @param {any} root
 * @returns {string}
 */
function extractMessageTextWithEmoji(root) {
  if (!root) return '';
  let out = '';

  /** @param {any} node */
  const walk = (node) => {
    if (!node) return;
    const nodeType = node.nodeType;
    if (nodeType === 3) {
      out += node.nodeValue || '';
      return;
    }
    if (nodeType === 1) {
      const tag = String(node.tagName || '').toLowerCase();
      if (tag === 'img') {
        const alt =
          (typeof node.getAttribute === 'function' &&
            (node.getAttribute('alt') || node.getAttribute('shared-tooltip-text'))) ||
          '';
        out += alt;
        return;
      }
      const children = node.childNodes;
      if (children && typeof children.length === 'number') {
        for (let i = 0; i < children.length; i += 1) {
          walk(children[i]);
        }
      }
    }
  };

  walk(root);
  return out.replace(/\s+/g, ' ').trim();
}

/**
 * 要素から投稿者バッジ一覧（`owner` / `moderator` / `member` / `verified`）を抽出する。
 * @param {any} el
 * @returns {string[]}
 */
function extractBadges(el) {
  const badgeSet = new Set();
  const authorType = String(el.getAttribute?.('author-type') || '').trim().toLowerCase();
  if (authorType === 'owner' || authorType === 'moderator' || authorType === 'member') {
    badgeSet.add(authorType);
  }

  const badgeEls = el.querySelectorAll?.('yt-live-chat-author-badge-renderer') || [];
  for (let i = 0; i < badgeEls.length; i += 1) {
    const b = badgeEls[i];
    const t = String(b.getAttribute?.('type') || '').trim().toLowerCase();
    if (t) badgeSet.add(t);
  }
  return Array.from(badgeSet);
}

/**
 * 要素から投稿者アイコン画像の URL を抽出する。
 * `yt-gift-message-view-model` 等の新旧コンポーネント構造に対応し、
 * ギフト箱イラスト（`#gift-image`）やバッジ画像・絵文字は除外する。
 *
 * @param {any} el
 * @returns {string}
 */
export function extractAuthorIconUrl(el) {
  if (!el || typeof el.querySelectorAll !== 'function') return '';

  /** @param {any} raw */
  const normalizeCandidateUrl = (raw) => {
    const trimmed = String(raw || '').trim();
    if (!trimmed) return '';
    const withProtocol = trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
    return safeHttpUrl(withProtocol);
  };

  // 0) ページの世界で行のデータから読んだ本物の顔(content-chat-main.js が置く)。
  //    画面に出るまで img は 1×1 の透明な絵なので、これがいちばん確か。
  const fromData = normalizeCandidateUrl(el.getAttribute?.('data-nl-author-photo'));
  if (fromData) return fromData;

  // 1) 投稿者アイコン専用コンテナを優先探索
  const prioritySelectors = [
    '#author-photo img',
    'yt-img-shadow#author-photo img',
    '#avatar img',
    'yt-avatar-shape img',
    '.yt-spec-avatar-shape img',
    'img.yt-spec-avatar-shape__image',
  ];
  for (const sel of prioritySelectors) {
    const imgs = el.querySelectorAll(sel) || [];
    for (let i = 0; i < imgs.length; i += 1) {
      const img = imgs[i];
      const rawSrc =
        img?.getAttribute?.('src') || (typeof img?.src === 'string' ? img.src : '');
      const valid = normalizeCandidateUrl(rawSrc);
      if (valid) return valid;
    }
  }

  // 2) フォールバック: 要素内の img からギフト絵柄・絵文字・バッジ・通貨アイコンを除いて探索
  const allImgs = el.querySelectorAll('#img, yt-img-shadow img, img') || [];
  for (let i = 0; i < allImgs.length; i += 1) {
    const img = allImgs[i];
    if (!img) continue;
    if (
      typeof img.closest === 'function' &&
      img.closest(
        '#gift-image, #sticker, #sticker-bumper, #currency-img, #chat-badges, #chip-badges, #prepend-chat-badges, yt-live-chat-author-badge-renderer, #message, #message-v2',
      )
    ) {
      continue;
    }
    const cls = String(img.getAttribute?.('class') || '');
    if (cls.includes('emoji')) continue;

    const rawSrc =
      img.getAttribute?.('src') || (typeof img.src === 'string' ? img.src : '');
    const valid = normalizeCandidateUrl(rawSrc);
    if (!valid) continue;
    if (valid.includes('/youtube/img/pdg/gift/') || valid.includes('/notoemoji/')) {
      continue;
    }
    return valid;
  }

  return '';
}

/** 同時視聴としてあり得る上限(これを超える数は読み違いとして捨てる) */
const YT_MAX_PLAUSIBLE_VIEWERS = 50_000_000;

/**
 * YouTube 視聴ページ（`/watch`）の視聴人数テキスト（例: `"1,234 人が視聴中"`, `"1.2万 人が視聴中"`, `"3,456 watching now"`）から
 * 同時接続数（整数）を抽出する。該当しない文字列や異常値の場合は `null` を返す（AGENTS.md §3.6 fail-soft）。
 *
 * @param {string} rawText
 * @returns {number | null}
 */
export function extractYtWatchConcurrentViewersFromText(rawText) {
  if (typeof rawText !== 'string' || !rawText.trim()) return null;
  const normalized = rawText
    .replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0))
    .replace(/，/g, ',')
    .replace(/．/g, '.')
    .replace(/\s+/g, ' ')
    .trim();

  // 数字は「3桁区切り」か「9桁まで」だけ(長い数字の連なりを1つの数と読み違えない・2026-11-03 実機で 12,345,678,901,234… と出た)
  const NUM = '(?<![0-9,.])((?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]{1,9})(?:\\.[0-9]+)?)';
  // 「1万2345 人が視聴中」は丸ごと読む(下の「2345」だけにしない)。
  const jaCompound = parseJaCompoundCount(
    normalized.match(new RegExp(`(${JA_COMPOUND_COUNT_SOURCE})\\s*人(?:が)?\\s*視聴中`))?.[1],
  );
  if (jaCompound) return jaCompound.value <= YT_MAX_PLAUSIBLE_VIEWERS ? jaCompound.value : null;
  const jaMatch = normalized.match(new RegExp(`${NUM}\\s*(万|億)?\\s*人(?:が)?\\s*視聴中`));
  if (jaMatch) {
    const base = Number.parseFloat(jaMatch[1].replace(/,/g, ''));
    if (!Number.isFinite(base) || base < 0) return null;
    const unit = jaMatch[2] || '';
    const mult = unit === '億' ? 100_000_000 : unit === '万' ? 10_000 : 1;
    const v = Math.round(base * mult);
    return v <= YT_MAX_PLAUSIBLE_VIEWERS ? v : null;
  }

  const enMatch = normalized.match(new RegExp(`${NUM}\\s*([KkMm])?\\s*watching(?:\\s+now)?\\b`, 'i'));
  if (enMatch) {
    const base = Number.parseFloat(enMatch[1].replace(/,/g, ''));
    if (!Number.isFinite(base) || base < 0) return null;
    const unit = (enMatch[2] || '').toUpperCase();
    const mult = unit === 'M' ? 1_000_000 : unit === 'K' ? 1_000 : 1;
    const v = Math.round(base * mult);
    return v <= YT_MAX_PLAUSIBLE_VIEWERS ? v : null;
  }

  return null;
}

/**
 * @param {any} el
 * @param {string} name
 * @returns {string}
 */
function extractChannelId(el, name) {
  const direct =
    el.getAttribute?.('data-author-external-channel-id') ||
    el.getAttribute?.('author-external-channel-id') ||
    '';
  if (direct && direct.trim()) return direct.trim();

  const clickableRaw = el.getAttribute?.('whole-message-clickable') || '';
  if (clickableRaw) {
    try {
      const parsed = JSON.parse(clickableRaw);
      const params = parsed?.liveChatItemContextMenuEndpoint?.params || '';
      const fromParams = extractChannelIdFromContextMenuParams(params);
      if (fromParams) return fromParams;
    } catch {
      // JSON パース失敗時はフォールバックへ進む
    }
  }

  const linkEl = el.querySelector?.('a[href*="/channel/UC"]');
  const href = linkEl?.getAttribute?.('href') || '';
  const m = href.match(/\/channel\/(UC[A-Za-z0-9_-]{22})/);
  if (m) return m[1];

  if (name) {
    return `handle:${name}`;
  }
  return '';
}

/**
 * YouTube Live チャット DOM の 1 要素を正規化オブジェクトへ変換する。
 * 未対応のシステム要素や壊れた要素の場合は例外を投げずに `null` を返す（AGENTS.md §3.6 fail-soft）。
 *
 * @param {any} el
 * @returns {{
 *   id: string,
 *   channelId: string,
 *   name: string,
 *   iconUrl: string,
 *   text: string,
 *   kind: 'text' | 'superchat' | 'sticker' | 'membership' | 'membership_gift' | 'yt_gift',
 *   amount: number,
 *   currency: string,
 *   badges: string[],
 *   ts: string,
 *   subEvent?: 'sub' | 'resub',
 *   subMonths?: number,
 *   giftCount?: number
 * } | null}
 */
export function parseYtChatElement(el) {
  try {
    if (!el || typeof el.tagName !== 'string') return null;
    const tag = el.tagName.toLowerCase();

    /** @type {'text' | 'superchat' | 'sticker' | 'membership' | 'membership_gift' | 'yt_gift' | ''} */
    let kind = '';
    if (tag === 'yt-live-chat-text-message-renderer') {
      kind = 'text';
    } else if (tag === 'yt-live-chat-paid-message-renderer') {
      kind = 'superchat';
    } else if (tag === 'yt-live-chat-paid-sticker-renderer') {
      kind = 'sticker';
    } else if (tag === 'yt-live-chat-membership-item-renderer') {
      kind = 'membership';
    } else if (
      tag === 'ytd-sponsorships-live-chat-gift-purchase-announcement-renderer' ||
      tag === 'yt-live-chat-sponsorships-gift-purchase-announcement-renderer' ||
      tag === 'yt-gift-message-view-model'
    ) {
      kind = 'membership_gift';
    } else {
      return null;
    }

    const rawId = String(el.getAttribute?.('id') || '').trim();

    const authorEl = el.querySelector?.('#author-name, #author-name-v2');
    const name = String(authorEl?.textContent || '').replace(/\s+/g, ' ').trim();
    if (!rawId && !name) return null;

    const channelId = extractChannelId(el, name);

    const iconUrl = extractAuthorIconUrl(el);

    const badges = extractBadges(el);

    let text = '';
    const msgEl = el.querySelector?.('#message, #message-v2');
    if (msgEl) {
      text = extractMessageTextWithEmoji(msgEl);
    }

    // 加入とメンバー歴(マイルストーン)は同じ renderer。上の行(#header-primary-text)が空なら加入(ytMembershipEvent.js)
    /** @type {{ subEvent?: 'sub' | 'resub', subMonths?: number }} */
    let memberEvent = {};
    let memberHead = '';
    if (kind === 'membership') {
      memberHead = extractMessageTextWithEmoji(el.querySelector?.('#header-primary-text')).replace(/\s+/g, ' ').trim();
      memberEvent = ytMembershipEventFromHeader(memberHead);
    }

    if (!text && kind === 'membership') {
      // 一言の無いメンバー歴は「メンバー歴 N か月」、加入は歓迎の一文(下の行は段階の名前なのでメンバー歴には使わない)
      text = memberHead || extractMessageTextWithEmoji(el.querySelector?.('#header-subtext'));
    } else if (!text && kind === 'membership_gift') {
      const giftEl = el.querySelector?.('#primary-text, #header-primary-text');
      text = extractMessageTextWithEmoji(giftEl);
    } else if (!text && kind === 'sticker') {
      const stickerImg = el.querySelector?.('#sticker img, #sticker-bumper img');
      const alt = String(stickerImg?.getAttribute?.('alt') || '').trim();
      text = alt || 'スーパーステッカー';
    }

    // ★yt-gift-message-view-model は2種類ある: メンバーシップのギフトと、YouTube の新しい「ギフト」
    //   (ジュエルで送るスタンプ。例「ハイ を送信しました」・絵は gstatic の /pdg/gift/assets/)。
    //   後者をメンバーシップギフトとして数えると取り違える(2026-11-04 MasuoTV の配信で実物を確認)。
    let giftName = '';
    let giftImageUrl = '';
    if (tag === 'yt-gift-message-view-model') {
      const imgs = el.querySelectorAll?.('img') || [];
      for (let i = 0; i < imgs.length; i += 1) {
        const src = String(imgs[i].getAttribute?.('src') || '');
        if (/\/pdg\/gift\/assets\//.test(src)) {
          giftImageUrl = src.startsWith('//') ? `https:${src}` : src;
          break;
        }
      }
      const sent = text.match(/^(.+?)\s*を送信しました/) || text.match(/^sent\s+(.+?)\s*$/i);
      if (giftImageUrl || (sent && !/メンバーシップ|membership/i.test(text))) {
        kind = 'yt_gift';
        giftName = sent ? sent[1].trim() : '';
      }
    }

    // まとめて贈ったメンバーシップギフトの件数(「10 件の…ギフトを贈りました」)。読めなければ付けない=1件(ytMembershipGift.js)
    const giftCount = kind === 'membership_gift'
      ? parseYtMembershipGiftCount(text) ||
        parseYtMembershipGiftCount(el.querySelector?.('#primary-text, #header-primary-text')?.textContent)
      : 0;

    let amount = 0;
    let currency = '';
    if (kind === 'superchat' || kind === 'sticker') {
      const amountEl = el.querySelector?.('#purchase-amount, #purchase-amount-chip');
      const parsedAmount = parsePurchaseAmount(amountEl?.textContent || '');
      amount = parsedAmount.amount;
      currency = parsedAmount.currency;
    }

    // 名前もテキストも金額も取れない空要素は破棄する
    if (!name && !text && amount <= 0) {
      return null;
    }

    // 2026-12-05: メッセージなしのスーパーチャットは本文が空で、吹き出しも読み上げも出なかった=金額を本文にする
    //   (id は下で元の本文から作るので、ここでは別の名前で持つ)
    const amountText = kind === 'superchat' && !text && amount > 0
      ? String(el.querySelector?.('#purchase-amount, #purchase-amount-chip')?.textContent || '').replace(/\s+/g, '').trim()
      : '';

    const tsEl = el.querySelector?.('#timestamp');
    const ts = String(tsEl?.textContent || '').replace(/\s+/g, ' ').trim();
    const id = rawId || `${kind}:${channelId || name}:${ts || text.slice(0, 32)}`;

    return {
      id,
      channelId,
      name,
      iconUrl,
      text: text || (amountText ? `${amountText}のスーパーチャット` : ''),
      kind,
      amount,
      currency,
      badges,
      ts,
      ...(kind === 'yt_gift' ? { giftName, giftImageUrl } : {}),
      ...(kind === 'membership' ? memberEvent : {}),
      ...(giftCount > 0 ? { giftCount } : {}),
    };
  } catch {
    return null;
  }
}
