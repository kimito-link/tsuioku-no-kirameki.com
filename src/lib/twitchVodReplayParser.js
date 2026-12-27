/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】Twitch 録画の再生チャット1行の時刻・返信先・ギフト(ビッツ/サブスク/ギフトサブ)の正規化と集計
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / Observer / タイマー / 外部AI
 * 【書けるstorageキー】なし
 * 【正本宣言】Twitch 録画コメントの時刻・返信・ギフトの読み取り形はこのファイル
 *
 * twitchVodReplayParser.js — Muse から移植した純関数(DOM や通信は使わない)。
 *   呼び出し側(vodCommentsFromDom)が描かれた行から材料を渡し、ここで形をそろえる。
 */

/** @param {unknown} value @returns {Record<string, any>} */
function asObject(value) {
  return value && typeof value === 'object' ? value : {};
}

/** @param {unknown} value @returns {string} */
function asString(value) {
  return typeof value === 'string' ? value : '';
}

/** @param {unknown} value @returns {string} */
function trimmedString(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/** @param {unknown} value @returns {number | null} */
function toFiniteNumber(value) {
  try {
    if (typeof value === 'number') {
      return Number.isFinite(value) ? value : null;
    }
    if (typeof value === 'string') {
      const s = value.normalize('NFKC').trim();
      if (s === '') return null;
      const n = Number(s);
      return Number.isFinite(n) ? n : null;
    }
    return null;
  } catch {
    return null;
  }
}

/** @param {unknown} text @returns {number} */
function sumCheersInText(text) {
  try {
    const s = asString(text);
    if (!s) return 0;
    let total = 0;
    // \bcheer<digits>\b , case-insensitive. "Cheer100", "cheer500", etc.
    const re = /\bcheer(\d+)\b/gi;
    let m;
    while ((m = re.exec(s)) !== null) {
      const n = Number.parseInt(m[1], 10);
      if (Number.isFinite(n) && n > 0) total += n;
    }
    return total;
  } catch {
    return 0;
  }
}

// 1. Offset ---------------------------------------------------------------

/**
 * @param {unknown} offsetText
 * @returns {number | null}
 */
export function parseTwitchOffsetSeconds(offsetText) {
  try {
    if (typeof offsetText !== 'string') return null;
    const s = offsetText.normalize('NFKC').trim();
    if (s === '') return null;
    // No signs, no decimals, no other characters.
    if (!/^\d+(?::\d+){1,2}$/.test(s)) return null;

    const parts = s.split(':').map((p) => Number.parseInt(p, 10));
    if (parts.some((n) => !Number.isFinite(n) || n < 0)) return null;

    if (parts.length === 2) {
      const [minutes, seconds] = parts;
      if (minutes >= 60 || seconds >= 60) return null;
      return minutes * 60 + seconds;
    }
    // parts.length === 3
    const [hours, minutes, seconds] = parts;
    if (minutes >= 60 || seconds >= 60) return null;
    return hours * 3600 + minutes * 60 + seconds;
  } catch {
    return null;
  }
}

// 2. Reply ----------------------------------------------------------------

/**
 * @param {unknown} text
 * @param {unknown} explicitReplyAuthor
 * @param {unknown} explicitReplyText
 * @returns {{ replyToAuthor: string | null, replyToText: string | null, bodyText: string }}
 */
export function parseTwitchVodReply(text, explicitReplyAuthor, explicitReplyText) {
  try {
    const body = asString(text);

    const replyToTextRaw = trimmedString(explicitReplyText);
    const replyToText = replyToTextRaw !== '' ? replyToTextRaw : null;

    // Explicit author takes priority.
    let explicit = trimmedString(explicitReplyAuthor);
    if (explicit.startsWith('@')) explicit = explicit.slice(1).trim();
    if (explicit !== '') {
      return { replyToAuthor: explicit, replyToText, bodyText: body };
    }

    // Implicit: body starts with "@username" + whitespace / fullwidth space.
    // Username: 2-25 chars of [A-Za-z0-9_]. The character after the username
    // must be whitespace, so a longer name or an address-like token fails.
    // This is anchored at the start, so "foo@example.com" never matches,
    // and a lone "@" (no 2+ char username + whitespace) never matches.
    const m = /^@([A-Za-z0-9_]{2,25})[ \t\r\n\u3000]+/.exec(body);
    if (m) {
      return {
        replyToAuthor: m[1],
        replyToText,
        bodyText: body.slice(m[0].length),
      };
    }

    return { replyToAuthor: null, replyToText, bodyText: body };
  } catch {
    return { replyToAuthor: null, replyToText: null, bodyText: asString(text) };
  }
}

// 3. Support / gifts ------------------------------------------------------

/**
 * @typedef {{ hasGift: boolean, giftKind: 'sub_gift'|'bits'|'sub'|'other'|null, giftLabel: string | null, amount: number | null }} TwitchVodSupport
 * @param {unknown} raw
 * @returns {TwitchVodSupport}
 */
export function parseTwitchVodSupport(raw) {
  try {
    const input = asObject(raw);
    /** @type {TwitchVodSupport} */
    const none = { hasGift: false, giftKind: null, giftLabel: null, amount: null };

    const giftCount = toFiniteNumber(input.giftCount);
    if (giftCount !== null && giftCount > 0) {
      return {
        hasGift: true,
        giftKind: 'sub_gift',
        giftLabel: 'サブスクギフト',
        amount: giftCount,
      };
    }

    const bitsField = toFiniteNumber(input.bits);
    let bitsAmount = null;
    if (bitsField !== null && bitsField > 0) {
      bitsAmount = bitsField;
    } else if (bitsField === null || bitsField === 0) {
      // bits unspecified (or zero): fall back to cheer tokens in the text.
      const fromText = sumCheersInText(input.text);
      if (fromText > 0) bitsAmount = fromText;
    }
    if (bitsAmount !== null && bitsAmount > 0) {
      return {
        hasGift: true,
        giftKind: 'bits',
        giftLabel: 'ビッツ',
        amount: bitsAmount,
      };
    }

    const subMonths = toFiniteNumber(input.subMonths);
    if (subMonths !== null && subMonths > 0) {
      return {
        hasGift: true,
        giftKind: 'sub',
        giftLabel: 'サブスク',
        amount: subMonths,
      };
    }

    const label = trimmedString(input.giftLabel);
    if (label !== '') {
      return { hasGift: true, giftKind: 'other', giftLabel: label, amount: null };
    }

    return none;
  } catch {
    return { hasGift: false, giftKind: null, giftLabel: null, amount: null };
  }
}

// 4. Normalize ------------------------------------------------------------

/** @param {Record<string, any>} raw @returns {string | null} */
function buildAuthorKey(raw) {
  try {
    const login = trimmedString(raw.authorLogin);
    if (login !== '') {
      return 'tw:' + login.normalize('NFKC').toLowerCase();
    }
    const author = trimmedString(raw.author);
    if (author !== '') {
      return 'twname:' + author.normalize('NFKC').toLowerCase();
    }
    return null;
  } catch {
    return null;
  }
}

/** @param {number | null | undefined} offsetSec @param {string | null | undefined} authorKey @param {unknown} text @returns {string} */
function buildFallbackId(offsetSec, authorKey, text) {
  const offsetPart = offsetSec === null || offsetSec === undefined ? 'no-offset' : String(offsetSec);
  const authorPart = authorKey ? authorKey : 'anon';
  const textPart = asString(text).slice(0, 24);
  return `tw-fallback:${offsetPart}:${authorPart}:${textPart}`;
}

/**
 * @param {unknown} raw
 * @returns {{
 *   id: string,
 *   offsetSec: number | null,
 *   offsetText: string | null,
 *   author: string | null,
 *   authorKey: string | null,
 *   text: string,
 *   bodyText: string,
 *   replyToAuthor: string | null,
 *   replyToText: string | null,
 *   hasGift: boolean,
 *   giftKind: TwitchVodSupport['giftKind'],
 *   giftLabel: string | null,
 *   giftAmount: number | null,
 * }}
 */
export function normalizeTwitchVodComment(raw) {
  try {
    const input = asObject(raw);

    const text = asString(input.text);
    const offsetSec = parseTwitchOffsetSeconds(input.offsetText);
    const offsetText = typeof input.offsetText === 'string' ? input.offsetText : null;

    const authorRaw = trimmedString(input.author);
    const author = authorRaw !== '' ? authorRaw : null;
    const authorKey = buildAuthorKey(input);

    const reply = parseTwitchVodReply(text, input.replyToAuthor, input.replyToText);
    const support = parseTwitchVodSupport(input);

    const idRaw = trimmedString(input.id);
    const idFromNumber =
      typeof input.id === 'number' && Number.isFinite(input.id) ? String(input.id) : '';
    const id = idRaw !== '' ? idRaw : idFromNumber !== '' ? idFromNumber : buildFallbackId(offsetSec, authorKey, text);

    return {
      id,
      offsetSec,
      offsetText,
      author,
      authorKey,
      text,
      bodyText: reply.bodyText,
      replyToAuthor: reply.replyToAuthor,
      replyToText: reply.replyToText,
      hasGift: support.hasGift,
      giftKind: support.giftKind,
      giftLabel: support.giftLabel,
      giftAmount: support.amount,
    };
  } catch {
    return {
      id: buildFallbackId(null, null, ''),
      offsetSec: null,
      offsetText: null,
      author: null,
      authorKey: null,
      text: '',
      bodyText: '',
      replyToAuthor: null,
      replyToText: null,
      hasGift: false,
      giftKind: null,
      giftLabel: null,
      giftAmount: null,
    };
  }
}

// 4b. Mass gift -----------------------------------------------------------

/** まとめ贈りの行(「alice is gifting 10 Tier 1 Subs to bob's community!」)。数は (\d+) */
const TW_VOD_MASS_GIFT_RE = /\bis gifting (\d+) Tier \d+ Subs?\b|(\d+)\s*件のサブスクギフト|サブスクギフトを(\d+)件/i;
/** 受け取った人ごとの行(「alice gifted a Tier 1 sub to pcrjm!」) */
const TW_VOD_GIFT_RECIPIENT_RE = /\bgifted a Tier \d+ sub to\b|サブスクギフトを贈りました/i;
/** まとめ贈りの行から、受け取った人ごとの行を内訳とみなす再生位置の幅(秒)。実測では次の 1 秒に続く */
export const TWITCH_VOD_MASS_GIFT_WINDOW_SEC = 60;

/**
 * 2026-12-22: Twitch 録画の再生チャットは、まとめ贈り 1 回を「is gifting 10 Tier 1 Subs」の 1 行と、
 *   同じ人の「gifted a Tier 1 sub to <受け取った人>!」の 10 行で出す(実測 twitch-vod-2940252213・0:03 と 0:04)。
 *   ライブ(twIrcParse.js の giftPartOf を入口で捨てる)と同じく、内訳の行はコメントにもギフトにも数えない。
 *   まとめの行の後 TWITCH_VOD_MASS_GIFT_WINDOW_SEC 秒以内の、同じ人の受け取り行を、まとめの件数ぶんだけ外す。
 *   まとめの無い 1 件だけの贈り物は残す。並び(DOM と種を合わせた順)は変えない。
 * @template {{ authorKey?: string | null, offsetSec?: number | null, giftKind?: string | null, bodyText?: string, text?: string }} T
 * @param {readonly T[]} items normalizeTwitchVodComment の行
 * @returns {T[]}
 */
export function dropTwitchVodMassGiftRecipients(items) {
  if (!Array.isArray(items) || items.length < 2) return Array.isArray(items) ? [...items] : [];
  const order = items
    .map((it, i) => ({ i, off: typeof it?.offsetSec === 'number' && Number.isFinite(it.offsetSec) ? it.offsetSec : null }))
    .filter((x) => x.off !== null)
    .sort((a, b) => /** @type {number} */ (a.off) - /** @type {number} */ (b.off) || a.i - b.i);
  /** @type {Map<string, { left: number, at: number }>} */
  const open = new Map();
  /** @type {Set<number>} */
  const drop = new Set();
  for (const { i, off } of order) {
    const it = items[i];
    const key = typeof it?.authorKey === 'string' ? it.authorKey : '';
    if (!key || it.giftKind !== 'sub_gift' || off === null) continue;
    const body = asString(it.bodyText) || asString(it.text);
    const mass = TW_VOD_MASS_GIFT_RE.exec(body);
    if (mass) {
      const n = Number.parseInt(mass[1] || mass[2] || mass[3] || '0', 10);
      const prev = open.get(key);
      if (Number.isFinite(n) && n > 0) open.set(key, { left: (prev && prev.left > 0 ? prev.left : 0) + n, at: off });
      continue;
    }
    const st = open.get(key);
    if (!st || st.left <= 0 || !TW_VOD_GIFT_RECIPIENT_RE.test(body)) continue;
    if (off < st.at || off - st.at > TWITCH_VOD_MASS_GIFT_WINDOW_SEC) continue;
    st.left -= 1;
    drop.add(i);
  }
  return drop.size ? items.filter((_, i) => !drop.has(i)) : [...items];
}

// 5. Summarize ------------------------------------------------------------

/**
 * 1 行が何個ぶんか。まとめ贈り(is gifting 10)は 10、ビッツ・サブスクは 1。ライブの Twitch と同じ数え方。
 * @param {any} it normalizeTwitchVodComment の行
 * @returns {number}
 */
export function twitchVodGiftUnits(it) {
  if (it?.hasGift !== true) return 0;
  const n = it.giftKind === 'sub_gift' ? toFiniteNumber(it.giftAmount) : null;
  return n !== null && n >= 1 ? Math.floor(n) : 1;
}

/**
 * @param {unknown} normalizedItems
 * @returns {{ totalComments: number, uniqueAuthors: number, replyCount: number, giftCount: number, totalBits: number, withOffsetCount: number }}
 */
export function summarizeTwitchVodCapture(normalizedItems) {
  const empty = {
    totalComments: 0,
    uniqueAuthors: 0,
    replyCount: 0,
    giftCount: 0,
    totalBits: 0,
    withOffsetCount: 0,
  };
  try {
    if (!Array.isArray(normalizedItems)) return { ...empty };

    const authors = new Set();
    let replyCount = 0;
    let giftCount = 0;
    let totalBits = 0;
    let withOffsetCount = 0;

    for (const item of normalizedItems) {
      const it = asObject(item);
      if (typeof it.authorKey === 'string' && it.authorKey !== '') {
        authors.add(it.authorKey);
      }
      if (typeof it.replyToAuthor === 'string' && it.replyToAuthor !== '') {
        replyCount += 1;
      }
      giftCount += twitchVodGiftUnits(it);
      if (it.giftKind === 'bits') {
        const amt = toFiniteNumber(it.giftAmount);
        if (amt !== null && amt > 0) totalBits += amt;
      }
      if (typeof it.offsetSec === 'number' && Number.isFinite(it.offsetSec)) {
        withOffsetCount += 1;
      }
    }

    return {
      totalComments: normalizedItems.length,
      uniqueAuthors: authors.size,
      replyCount,
      giftCount,
      totalBits,
      withOffsetCount,
    };
  } catch {
    return { ...empty };
  }
}