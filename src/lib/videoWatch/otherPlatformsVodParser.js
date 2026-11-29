// otherPlatformsVodParser.js
// Local, on-device common normalizer for SHOWROOM / MixChannel (mixch) /
// TikTok / ABEMA / Whowatch (fuwacchi) VOD & archive comments.
// No DOM, network, timers, Date.now, or randomness. All functions are pure
// and never throw.

export const OTHER_VOD_SERVICES = Object.freeze([
  'showroom',
  'mixch',
  'tiktok',
  'abema',
  'whowatch',
]);

/** @param {unknown} v */
function isObject(v) {
  return v !== null && typeof v === 'object';
}

/** @param {unknown} v */
function trimStr(v) {
  return typeof v === 'string' ? v.trim() : '';
}

/** @param {unknown} v */
function positiveNum(v) {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null;
}

// 1. Service -----------------------------------------------------------------

const SERVICE_ALIASES = new Map([
  ['showroom', 'showroom'],
  ['mixch', 'mixch'],
  ['mixchannel', 'mixch'],
  ['mix channel', 'mixch'],
  ['ミクチャ', 'mixch'],
  ['tiktok', 'tiktok'],
  ['tik tok', 'tiktok'],
  ['abema', 'abema'],
  ['abematv', 'abema'],
  ['abema tv', 'abema'],
  ['whowatch', 'whowatch'],
  ['fuwacchi', 'whowatch'],
  ['ふわっち', 'whowatch'],
]);

/** @param {unknown} service @returns {string} */
export function normalizeOtherPlatformService(service) {
  try {
    if (typeof service !== 'string') return 'unknown';
    const key = service.normalize('NFKC').trim().toLowerCase();
    if (key === '') return 'unknown';
    return SERVICE_ALIASES.get(key) ?? 'unknown';
  } catch {
    return 'unknown';
  }
}

// 2. Support / gift ----------------------------------------------------------

/** @param {unknown} service @param {unknown} raw
 * @returns {{ hasGift: boolean, giftLabel: string | null, count: number | null, coins: number | null }}
 */
export function parseOtherPlatformSupport(service, raw) {
  /** @type {{ hasGift: boolean, giftLabel: string | null, count: number | null, coins: number | null }} */
  const none = { hasGift: false, giftLabel: null, count: null, coins: null };
  try {
    const svc = normalizeOtherPlatformService(service);
    if (svc === 'abema') return { ...none };
    if (!isObject(raw)) return { ...none };
    const rec = /** @type {Record<string, any>} */ (raw);

    const giftName = trimStr(rec.giftName);
    const giftCountPos = positiveNum(rec.giftCount);
    const coinPos = positiveNum(rec.coinAmount);
    const pricePos = positiveNum(rec.itemPrice);

    const hasGift =
      giftName !== '' ||
      giftCountPos !== null ||
      coinPos !== null ||
      pricePos !== null ||
      rec.isGift === true;

    if (!hasGift) return { ...none };

    const giftLabel = giftName !== '' ? giftName : 'ギフト';

    const count =
      typeof rec.giftCount === 'number' &&
      Number.isInteger(rec.giftCount) &&
      rec.giftCount > 0
        ? rec.giftCount
        : 1;

    const coins = coinPos !== null ? coinPos : pricePos !== null ? pricePos : null;

    return { hasGift: true, giftLabel, count, coins };
  } catch {
    return { ...none };
  }
}

// 3. Like count --------------------------------------------------------------

/** @param {unknown} rawLike @returns {number} */
export function parseOtherPlatformLikeCount(rawLike) {
  try {
    if (typeof rawLike === 'number') {
      if (!Number.isFinite(rawLike) || rawLike < 0) return 0;
      return Math.floor(rawLike);
    }
    if (typeof rawLike !== 'string') return 0;

    const s = rawLike.normalize('NFKC').trim().replace(/[,、\s]/g, '');
    if (s === '') return 0;

    const m = /^(\d+(?:\.\d+)?)([kKmM万億]?)$/.exec(s);
    if (!m) return 0;

    const value = Number(m[1]);
    if (!Number.isFinite(value) || value < 0) return 0;

    const suffix = m[2];
    let mult = 1;
    if (suffix === 'k' || suffix === 'K') mult = 1000;
    else if (suffix === 'm' || suffix === 'M') mult = 1000000;
    else if (suffix === '万') mult = 10000;
    else if (suffix === '億') mult = 100000000;

    // Add a tiny epsilon before flooring so 1.2 * 10000 does not become 11999.
    return Math.floor(value * mult + 1e-9);
  } catch {
    return 0;
  }
}

// 4. Normalize ---------------------------------------------------------------

/** @param {unknown} v @returns {number | null} */
function normalizeOffsetSec(v) {
  try {
    if (typeof v === 'number') {
      if (!Number.isFinite(v) || v < 0) return null;
      return Math.floor(v);
    }
    if (typeof v === 'string') {
      const s = v.normalize('NFKC').trim();
      if (!/^\d+(?:\.\d+)?$/.test(s)) return null;
      const n = Number(s);
      if (!Number.isFinite(n) || n < 0) return null;
      return Math.floor(n);
    }
    return null;
  } catch {
    return null;
  }
}

/** @param {unknown} text @param {unknown} explicitReplyAuthor */
function splitReply(text, explicitReplyAuthor) {
  const bodyTrimmed = typeof text === 'string' ? text.trim() : '';

  const explicitRaw = trimStr(explicitReplyAuthor);
  if (explicitRaw !== '') {
    const explicit = explicitRaw.replace(/^@+/, '').trim();
    if (explicit !== '') {
      return { replyToAuthor: explicit, bodyText: bodyTrimmed };
    }
  }

  if (bodyTrimmed === '') return { replyToAuthor: null, bodyText: '' };

  // Leading "@id " only. Id: 2-30 chars of [A-Za-z0-9_.-], followed by a
  // half-width or full-width space. A string that does not start with "@"
  // (e.g. an email address "foo@example.com ...") is never split.
  const m = /^@([A-Za-z0-9_.-]{2,30})[ \u3000]+([\s\S]*)$/.exec(bodyTrimmed);
  if (m && !/^[.-]+$/.test(m[1])) {
    return { replyToAuthor: m[1], bodyText: m[2].trim() };
  }

  return { replyToAuthor: null, bodyText: bodyTrimmed };
}

/** @param {unknown} raw */
export function normalizeOtherPlatformComment(raw) {
  try {
    const src = isObject(raw) ? /** @type {Record<string, any>} */ (raw) : {};

    const service = normalizeOtherPlatformService(src.service);
    const offsetSec = normalizeOffsetSec(src.offsetSec);
    const author = trimStr(src.author) || null;

    let authorKey = null;
    const authorIdTrim = trimStr(src.authorId);
    const authorIdStr =
      authorIdTrim !== ''
        ? authorIdTrim
        : typeof src.authorId === 'number' && Number.isFinite(src.authorId)
          ? String(src.authorId)
          : '';
    if (authorIdStr !== '') {
      authorKey = `${service}:${authorIdStr.toLowerCase()}`;
    } else if (author !== null) {
      authorKey = `${service}name:${author.toLowerCase()}`;
    }

    const text = trimStr(src.text);
    const { replyToAuthor, bodyText } = splitReply(text, src.replyToAuthor);
    const likeCount = parseOtherPlatformLikeCount(src.likeCount);
    const support = parseOtherPlatformSupport(service, src);

    let id = '';
    if (typeof src.id === 'string') id = src.id.trim();
    else if (typeof src.id === 'number' && Number.isFinite(src.id)) id = String(src.id);

    if (id === '') {
      const offsetPart = offsetSec === null ? 'unknown' : String(offsetSec);
      const authorPart = authorKey === null ? 'unknown' : authorKey;
      const textPart = text.slice(0, 24) || 'unknown';
      id = `${service}-fallback:${offsetPart}:${authorPart}:${textPart}`;
    }

    return {
      service,
      id,
      offsetSec,
      author,
      authorKey,
      text,
      bodyText,
      replyToAuthor,
      likeCount,
      hasGift: support.hasGift,
      giftLabel: support.giftLabel,
      giftCount: support.count,
      giftCoins: support.coins,
    };
  } catch {
    return {
      service: 'unknown',
      id: 'unknown-fallback:unknown:unknown:unknown',
      offsetSec: null,
      author: null,
      authorKey: null,
      text: '',
      bodyText: '',
      replyToAuthor: null,
      likeCount: 0,
      hasGift: false,
      giftLabel: null,
      giftCount: null,
      giftCoins: null,
    };
  }
}

// 5. Summarize ---------------------------------------------------------------

/** @param {unknown} items */
export function summarizeOtherPlatformCapture(items) {
  const empty = {
    totalComments: 0,
    uniqueAuthors: 0,
    replyCount: 0,
    likeTotal: 0,
    likedCommentCount: 0,
    giftCount: 0,
    byService: {},
  };
  try {
    if (!Array.isArray(items)) return { ...empty, byService: {} };

    const authors = new Set();
    /** @type {Record<string, number>} */
    const byService = {};
    let totalComments = 0;
    let replyCount = 0;
    let likeTotal = 0;
    let likedCommentCount = 0;
    let giftCount = 0;

    for (const item of items) {
      if (!isObject(item)) continue;
      totalComments += 1;

      const svc =
        typeof item.service === 'string' && item.service.trim() !== ''
          ? item.service.trim()
          : 'unknown';
      byService[svc] = (byService[svc] ?? 0) + 1;

      if (typeof item.authorKey === 'string' && item.authorKey !== '') {
        authors.add(item.authorKey);
      }
      if (typeof item.replyToAuthor === 'string' && item.replyToAuthor !== '') {
        replyCount += 1;
      }
      const likes =
        typeof item.likeCount === 'number' &&
        Number.isFinite(item.likeCount) &&
        item.likeCount > 0
          ? Math.floor(item.likeCount)
          : 0;
      if (likes > 0) {
        likeTotal += likes;
        likedCommentCount += 1;
      }
      if (item.hasGift === true) {
        giftCount +=
          typeof item.giftCount === 'number' &&
          Number.isInteger(item.giftCount) &&
          item.giftCount > 0
            ? item.giftCount
            : 1;
      }
    }

    return {
      totalComments,
      uniqueAuthors: authors.size,
      replyCount,
      likeTotal,
      likedCommentCount,
      giftCount,
      byService,
    };
  } catch {
    return { ...empty, byService: {} };
  }
}