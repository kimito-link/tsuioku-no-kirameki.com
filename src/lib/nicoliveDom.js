// @ts-nocheck — React fiber 探索など DOM 内部構造に依存
/**
 * ニコ生 watch ページのコメント一覧からの抽出（セレクタは実機で要調整）
 */

import { isInsideRecommendedLiveSection } from './isInsideRecommendedLiveSection.js';
import { isInsideRecommendedUserSection } from './isInsideRecommendedUserSection.js';
import { isRecommendedUserChipPollutionRow } from './backfillRemoveRecommendedLivePollution.js';
import { parseArrivalCommentText } from './parseArrivalComment.js';

/** 行頭: コメント番号 + 空白 + 本文（table-row 側と桁を揃え長時間配信でも落とさない） */
const LINE_HEAD = /^(\d{1,12})\s+([\s\S]+)$/;

/**
 * プレーンテキスト1行から { commentNo, text } を試す
 * @param {string} text
 * @returns {{ commentNo: string, text: string } | null}
 */
export function parseCommentLineText(text) {
  const t = String(text || '').replace(/\r\n/g, '\n').trim();
  if (!t) return null;
  const m = t.match(LINE_HEAD);
  if (!m) return null;
  const body = m[2].replace(/\n+/g, ' ').trim();
  if (!body) return null;
  return { commentNo: m[1], text: body };
}

/**
 * a[href*="/user/数字"] などからニコニコのユーザーIDを推定
 * @param {Element} el
 * @returns {string|null}
 */
export function extractUserIdFromLinks(el) {
  if (!el || el.nodeType !== 1) return null;
  /** @param {string | null | undefined} href */
  const tryHref = (href) => {
    const h = String(href || '');
    const m =
      h.match(/nicovideo\.jp\/user\/(\d+)/i) ||
      h.match(/live\.nicovideo\.jp\/watch\/user\/(\d+)/i) ||
      h.match(/\/user\/(\d+)/i);
    return m ? m[1] : null;
  };

  const anchors = el.querySelectorAll('a[href]');
  for (const a of anchors) {
    const id = tryHref(a.getAttribute('href'));
    if (id) return id;
  }

  let p = el;
  for (let i = 0; i < 10 && p; i++) {
    if (p.tagName === 'A') {
      const id = tryHref(p.getAttribute('href'));
      if (id) return id;
    }
    p = p.parentElement;
  }

  return null;
}

/**
 * 行内の data-* に user / author / owner が含まれる属性からIDらしき値を拾う
 * @param {Element} el
 * @returns {string|null}
 */
export function extractUserIdFromDataAttributes(el) {
  if (!el || el.nodeType !== 1) return null;
  const nodes = [el, ...el.querySelectorAll('*')];
  for (const n of nodes) {
    const attrs = n.attributes;
    if (!attrs) continue;
    for (let i = 0; i < attrs.length; i++) {
      const name = attrs[i].name.toLowerCase();
      if (
        !name.includes('user') &&
        !name.includes('owner') &&
        !name.includes('author') &&
        !name.includes('account')
      ) {
        continue;
      }
      const v = String(attrs[i].value || '').trim();
      if (/^\d{5,14}$/.test(v)) return v;
      if (/^[a-zA-Z0-9_-]{10,26}$/.test(v)) return v;
    }
  }
  return null;
}

/**
 * img の遅延読み込み用属性名（`collectNicoUserIconUrlPartsFromImg` と content script の MutationObserver.attributeFilter と同期）
 */
export const NICO_USER_ICON_IMG_LAZY_ATTRS = Object.freeze([
  'src',
  'data-src',
  'data-lazy-src',
  'data-original',
  'data-url'
]);

/**
 * img の src / srcset / data-* から URL 断片を集める（遅延読み込み対応）
 * @param {HTMLImageElement} img
 * @returns {string[]}
 */
export function collectNicoUserIconUrlPartsFromImg(img) {
  if (!(img instanceof HTMLImageElement)) return [];
  const urls = [];
  for (const a of NICO_USER_ICON_IMG_LAZY_ATTRS) {
    const v = img.getAttribute(a);
    if (v) urls.push(String(v).trim());
  }
  const srcset = img.getAttribute('srcset');
  if (srcset) {
    for (const chunk of srcset.split(',')) {
      const token = chunk.trim().split(/\s+/)[0];
      if (token) urls.push(token);
    }
  }
  return urls;
}

/**
 * @param {string} url
 */
export function looksLikeNicoUserIconUrl(url) {
  const s = String(url || '');
  if (!s) return false;
  return /nicoaccount\/usericon|\/usericon\/|usericon\.nicovideo|\/usericon\/defaults\//i.test(
    s
  );
}

/** @param {string} raw @param {string} base */
function toAbsoluteHttpUrl(raw, base) {
  const r = String(raw || '').trim();
  if (!r) return '';
  let abs = '';
  try {
    abs = new URL(r, base).href;
  } catch {
    abs = r;
  }
  return /^https?:\/\//i.test(abs) ? abs : '';
}

/** @param {string} abs */
function avatarUrlHeuristicScore(abs) {
  const u = String(abs || '');
  if (!u) return -999;
  let score = 0;
  if (looksLikeNicoUserIconUrl(u)) score += 120;
  if (/(avatar|icon|profile|user|face|user[_-]?image)/i.test(u)) score += 36;
  if (/(emoji|stamp|gift|logo|banner|sprite|program|thumbnail|player)/i.test(u))
    score -= 90;
  if (/(nimg\.jp|nicovideo\.jp|dcdn|cdn)/i.test(u)) score += 10;
  return score;
}

/** @param {HTMLImageElement} img */
function imageSizePenaltyOrBonus(img) {
  const rect = img.getBoundingClientRect();
  const wAttr = Number(img.getAttribute('width') || 0);
  const hAttr = Number(img.getAttribute('height') || 0);
  const w = Number(rect.width || 0) || wAttr || Number(img.naturalWidth || 0) || 0;
  const h = Number(rect.height || 0) || hAttr || Number(img.naturalHeight || 0) || 0;
  if ((w > 0 && w > 96) || (h > 0 && h > 96)) return -999;
  if ((w > 0 && w < 10) || (h > 0 && h < 10)) return -40;
  if ((w > 0 && w <= 64) || (h > 0 && h <= 64)) return 16;
  if ((w > 0 && w <= 96) || (h > 0 && h <= 96)) return 8;
  return 0;
}

/** @param {Element} el */
function avatarElementHintScore(el) {
  const className = String(el.getAttribute?.('class') || '');
  const id = String(el.getAttribute?.('id') || '');
  const alt = String(el.getAttribute?.('alt') || '');
  const aria = String(el.getAttribute?.('aria-label') || '');
  const dataTest = String(el.getAttribute?.('data-testid') || '');
  const all = `${className} ${id} ${alt} ${aria} ${dataTest}`;
  if (/(avatar|icon|user|profile|face)/i.test(all)) return 24;
  return 0;
}

/**
 * @param {string} raw
 * @returns {string|null}
 */
function extractUserIdFromNicoUserIconUrlString(raw) {
  const s = String(raw || '');
  let m = s.match(/\/usericon\/(?:s\/)?(\d+)\/(\d+)\./i);
  if (m?.[2]) return m[2];
  m = s.match(/nicoaccount\/usericon\/(\d+)/i);
  if (m?.[1] && m[1].length >= 5) return m[1];
  return null;
}

/**
 * アイコン URL 等からユーザー数字IDを推定（例: usericon/8625/86255751）。
 * `extractUserIconUrlFromElement` と同様に data-src / srcset を見る（遅延読み込み）。
 * @param {Element} el
 * @returns {string|null}
 */
export function extractUserIdFromIconSrc(el) {
  if (!el || el.nodeType !== 1) return null;
  const imgs = el.querySelectorAll('img');
  for (const img of imgs) {
    if (!(img instanceof HTMLImageElement)) continue;
    for (const raw of collectNicoUserIconUrlPartsFromImg(img)) {
      if (!looksLikeNicoUserIconUrl(raw)) continue;
      const id = extractUserIdFromNicoUserIconUrlString(raw);
      if (id) return id;
    }
  }
  const av = extractUserIconUrlFromElement(el);
  if (av) return extractUserIdFromNicoUserIconUrlString(av);
  return null;
}

/**
 * 1つの img 要素からニコユーザーアイコンの絶対 URL を試す
 * @param {HTMLImageElement} img
 * @param {string} baseHref
 * @returns {string}
 */
export function absoluteNicoUserIconFromImg(img, baseHref) {
  const base = String(baseHref || '').trim() || 'https://live.nicovideo.jp/';
  if (!(img instanceof HTMLImageElement)) return '';
  for (const raw of collectNicoUserIconUrlPartsFromImg(img)) {
    if (!looksLikeNicoUserIconUrl(raw)) continue;
    let abs = '';
    try {
      abs = new URL(raw, base).href;
    } catch {
      abs = raw;
    }
    if (!/^https?:\/\//i.test(abs)) continue;
    const rect = img.getBoundingClientRect();
    if (
      rect.width > 0 &&
      rect.height > 0 &&
      (rect.width > 96 || rect.height > 96)
    ) {
      continue;
    }
    return abs;
  }
  return '';
}

/**
 * 背景画像など CSS 値から url(...) を抜く
 * @param {string} raw
 * @returns {string[]}
 */
function urlsFromCssLikeValue(raw) {
  const s = String(raw || '');
  if (!s) return [];
  const out = [];
  const re = /url\((['"]?)(.*?)\1\)/gi;
  let m;
  while ((m = re.exec(s)) != null) {
    const u = String(m[2] || '').trim();
    if (u) out.push(u);
  }
  return out;
}

/**
 * img から「ユーザーサムネらしい」URLを推定
 * @param {HTMLImageElement} img
 * @param {string} baseHref
 * @returns {string}
 */
function absoluteLikelyAvatarFromImg(img, baseHref) {
  const base = String(baseHref || '').trim() || 'https://live.nicovideo.jp/';
  if (!(img instanceof HTMLImageElement)) return '';
  let best = '';
  let bestScore = -999;
  const sizeScore = imageSizePenaltyOrBonus(img);
  if (sizeScore <= -900) return '';
  const hintScore = avatarElementHintScore(img);
  for (const raw of collectNicoUserIconUrlPartsFromImg(img)) {
    const abs = toAbsoluteHttpUrl(raw, base);
    if (!abs) continue;
    const score = avatarUrlHeuristicScore(abs) + sizeScore + hintScore;
    if (score > bestScore) {
      bestScore = score;
      best = abs;
    }
  }
  return bestScore >= 25 ? best : '';
}

/**
 * img 以外の要素（background-image / data-*）から avatar URL を探す
 * @param {Element} el
 * @param {string} baseHref
 * @returns {string}
 */
function absoluteNicoUserIconFromElementAttrs(el, baseHref) {
  if (!el || el.nodeType !== 1) return '';
  const base = String(baseHref || '').trim() || 'https://live.nicovideo.jp/';
  const attrs = [
    'src',
    'data-src',
    'data-original',
    'data-lazy-src',
    'data-url',
    'data-avatar-url',
    'style'
  ];
  const rawCandidates = [];
  for (const a of attrs) {
    const v = el.getAttribute?.(a);
    if (!v) continue;
    rawCandidates.push(String(v).trim());
    if (a === 'style') {
      rawCandidates.push(...urlsFromCssLikeValue(v));
    }
  }

  const inlineBg = /** @type {HTMLElement} */ (el).style?.backgroundImage || '';
  if (inlineBg) rawCandidates.push(...urlsFromCssLikeValue(inlineBg));
  try {
    const win = el.ownerDocument?.defaultView;
    if (win && el instanceof win.HTMLElement) {
      const computedBg = win.getComputedStyle(el).backgroundImage;
      if (computedBg) rawCandidates.push(...urlsFromCssLikeValue(computedBg));
    }
  } catch {
    // no-op
  }

  let best = '';
  let bestScore = -999;
  const hintScore = avatarElementHintScore(el);
  for (const raw of rawCandidates) {
    const abs = toAbsoluteHttpUrl(raw, base);
    if (!abs) continue;
    let score = avatarUrlHeuristicScore(abs) + hintScore;
    const rect = /** @type {HTMLElement} */ (el).getBoundingClientRect?.();
    const w = Number(rect?.width || 0);
    const h = Number(rect?.height || 0);
    if ((w > 0 && w > 120) || (h > 0 && h > 120)) score -= 50;
    if (score > bestScore) {
      bestScore = score;
      best = abs;
    }
  }
  return bestScore >= 25 ? best : '';
}

/**
 * コメント行などからユーザーアイコン画像の絶対 URL を1つ返す
 * @param {Element} el
 * @param {string} [baseHref] new URL の基底（document.location 相当）
 * @returns {string} 無ければ空文字
 */
export function extractUserIconUrlFromElement(el, baseHref) {
  if (!el || el.nodeType !== 1) return '';
  const base = String(baseHref || '').trim() || 'https://live.nicovideo.jp/';
  const imgs = el.querySelectorAll('img');
  for (const img of imgs) {
    const abs = absoluteNicoUserIconFromImg(/** @type {HTMLImageElement} */ (img), base);
    if (abs) return abs;
  }
  for (const img of imgs) {
    const abs = absoluteLikelyAvatarFromImg(/** @type {HTMLImageElement} */ (img), base);
    if (abs) return abs;
  }
  const nodes = [el, ...el.querySelectorAll('*')];
  for (let i = 0; i < nodes.length && i < 120; i += 1) {
    if (nodes[i] instanceof HTMLImageElement) continue;
    const abs = absoluteNicoUserIconFromElementAttrs(nodes[i], base);
    if (abs) return abs;
  }
  return '';
}

/** @param {Document|null|undefined} doc */
function documentBaseHref(doc) {
  try {
    return String(doc?.defaultView?.location?.href || '').trim();
  } catch {
    return '';
  }
}

/**
 * React fiber の内部状態からユーザーIDを探索する。
 * ニコ生は React 描画のため、table-row コンポーネントの props/state に
 * userId / user_id / hashedUserId 等が含まれている場合がある。
 * @param {Element} el
 * @returns {string|null}
 */
export function extractUserIdFromReactFiber(el) {
  if (!el || el.nodeType !== 1) return null;
  const targets = [el, el.parentElement].filter(Boolean);
  for (const node of targets) {
    const fiber = getReactFiber(node);
    if (!fiber) continue;
    const id = walkFiberForUserId(fiber, 6);
    if (id) return id;
  }
  return null;
}

/**
 * コメント table-row 自身の fiber のみ見る（親リストの配信者コンテキストを拾わない）
 * @param {Element} el
 * @returns {string|null}
 */
export function extractUserIdFromReactFiberSelfOnly(el) {
  if (!el || el.nodeType !== 1) return null;
  const fiber = getReactFiber(el);
  if (!fiber) return null;
  return pickUserIdFromFiber(fiber);
}

/**
 * 行サブツリー内の要素だけを幅優先でたどり、各ノードの fiber（return 連鎖含む）から userId を探す。
 * 行ルートの fiber は配信者コンテキストになりやすいので既定ではスキップする。
 *
 * @param {Element} root
 * @param {number} [maxNodes]
 * @param {{ skipRoot?: boolean }} [opts]
 * @returns {string|null}
 */
export function extractUserIdFromReactFiberInSubtree(
  root,
  maxNodes = 56,
  opts = {}
) {
  if (!root || root.nodeType !== 1) return null;
  const skipRoot = Boolean(opts.skipRoot);
  /** @type {Element[]} */
  const queue = [];
  if (!skipRoot) queue.push(root);
  for (const c of root.children) queue.push(c);
  let seen = 0;
  while (queue.length > 0 && seen < maxNodes) {
    const el = queue.shift();
    if (!el || el.nodeType !== 1) continue;
    seen += 1;
    const id = extractUserIdFromReactFiberSelfOnly(el);
    if (id) return id;
    for (const c of el.children) queue.push(c);
  }
  return null;
}

/**
 * PC コメント一覧の1行に閉じた userId 推定（親DOM・祖先 fiber に上らない）
 * @param {Element} row
 * @returns {string|null}
 */
export function resolveUserIdForNicoLiveCommentRow(row) {
  if (!row || row.nodeType !== 1) return null;
  const fromAttr =
    row.getAttribute('data-user-id') ||
    row.getAttribute('data-userid') ||
    row.getAttribute('data-owner-id') ||
    '';
  let userId = String(fromAttr || '').trim() || null;
  if (!userId) userId = extractUserIdFromLinks(row);
  if (!userId) userId = extractUserIdFromIconSrc(row);
  if (!userId) userId = extractUserIdFromDataAttributes(row);
  if (!userId) {
    userId = extractUserIdFromReactFiberInSubtree(row, 56, { skipRoot: true });
  }
  if (!userId) userId = extractUserIdFromOuterHtml(row);
  return userId;
}

/**
 * @param {string|undefined|null} raw
 * @returns {string}
 */
function cleanNicknameCandidate(raw) {
  const t = String(raw ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!t || t.length > 128) return '';
  if (/^https?:\/\//i.test(t)) return '';
  return t;
}

/**
 * PC コメント table-row から表示名（intercept 不調時の DOM フォールバック）
 * @param {Element} row
 * @param {string} commentText
 * @returns {string}
 */
function extractNicknameFromNicoLiveCommentRow(row, commentText) {
  if (!row || row.nodeType !== 1) return '';
  const bodyNorm = String(commentText || '').replace(/\s+/g, ' ').trim();

  /** @param {string} n */
  const accept = (n) => {
    const s = cleanNicknameCandidate(n);
    if (!s) return '';
    if (bodyNorm && s === bodyNorm) return '';
    return s;
  };

  try {
    const links = row.querySelectorAll('a[href*="/user/"]');
    for (const a of links) {
      const t = accept(a.getAttribute('title') || '');
      if (t) return t;
      const ar = accept(a.getAttribute('aria-label') || '');
      if (ar) return ar;
    }
  } catch {
    // no-op
  }

  const dataHints = [
    row.getAttribute('data-user-name'),
    row.getAttribute('data-username'),
    row.getAttribute('data-display-name')
  ];
  for (const d of dataHints) {
    const t = accept(d || '');
    if (t) return t;
  }

  try {
    const namedChild = row.querySelector('[data-user-name]');
    if (namedChild) {
      const t = accept(namedChild.getAttribute('data-user-name') || '');
      if (t) return t;
    }
  } catch {
    // no-op
  }

  const fromFiber = extractNicknameFromReactFiberInSubtree(row, 56, {
    skipRoot: true
  });
  if (fromFiber) {
    const t = accept(fromFiber);
    if (t) return t;
  }

  return '';
}

/** @param {Element|null} el */
function getReactFiber(el) {
  if (!el) return null;
  const keys = Object.keys(el);
  for (const k of keys) {
    if (k.startsWith('__reactFiber$') || k.startsWith('__reactInternalInstance$')) {
      return el[k] || null;
    }
  }
  return null;
}

const USERID_PROP_KEYS = [
  'userId', 'user_id', 'userid',
  'hashedUserId', 'hashed_user_id',
  'senderUserId', 'accountId', 'uid',
  'rawUserId', 'raw_user_id',
  'anonymousUserId', 'userIdHash'
];

/**
 * @param {unknown} fiber
 * @param {number} maxDepth
 * @returns {string|null}
 */
function walkFiberForUserId(fiber, maxDepth) {
  let cur = fiber;
  for (let i = 0; i < maxDepth && cur; i++) {
    const id = pickUserIdFromFiber(cur);
    if (id) return id;
    cur = cur.return;
  }
  return null;
}

/** @param {Record<string, unknown>} fiber @returns {string|null} */
function pickUserIdFromFiber(fiber) {
  if (!fiber || typeof fiber !== 'object') return null;
  for (const bag of [fiber.memoizedProps, fiber.pendingProps]) {
    const id = pickUserIdFromBag(bag);
    if (id) return id;
  }
  return null;
}

/** @param {string} s @returns {boolean} */
function looksLikeUserId(s) {
  if (!s) return false;
  if (/^\d{4,14}$/.test(s)) return true;
  if (/^[a-zA-Z0-9_-]{8,64}$/.test(s)) return true;
  if (/^[a-zA-Z0-9]{2}:[a-zA-Z0-9_-]{4,}$/.test(s)) return true;
  return false;
}

/** @param {unknown} bag @returns {string|null} */
function pickUserIdFromBag(bag) {
  if (!bag || typeof bag !== 'object') return null;
  const obj = /** @type {Record<string, unknown>} */ (bag);
  for (const key of USERID_PROP_KEYS) {
    const v = obj[key];
    if (v == null) continue;
    const s = String(v).trim();
    if (looksLikeUserId(s)) return s;
  }
  for (const key of ['comment', 'data', 'item', 'chat', 'message', 'user', 'sender', 'commenter']) {
    const nested = obj[key];
    if (!nested || typeof nested !== 'object') continue;
    const nestedObj = /** @type {Record<string, unknown>} */ (nested);
    for (const uid of USERID_PROP_KEYS) {
      const v = nestedObj[uid];
      if (v == null) continue;
      const s = String(v).trim();
      if (looksLikeUserId(s)) return s;
    }
  }
  if (typeof obj.user === 'object' && obj.user) {
    const u = /** @type {Record<string, unknown>} */ (obj.user);
    if (typeof u.id === 'number' && u.id > 0) return String(u.id);
    if (typeof u.id === 'string' && looksLikeUserId(String(u.id).trim())) return String(u.id).trim();
  }
  return null;
}

/** @type {readonly string[]} */
const NICKNAME_PROP_KEYS = [
  'name',
  'nickname',
  'nickName',
  'userName',
  'screenName',
  'handleName',
  'displayName',
  'userNickname',
  'senderName',
  'profileName'
];

/**
 * React props 断片から表示名を推定（userId 取得と同系のネストを辿る）
 * @param {unknown} bag
 * @returns {string}
 */
function pickNicknameFromBag(bag) {
  if (!bag || typeof bag !== 'object') return '';
  const obj = /** @type {Record<string, unknown>} */ (bag);
  for (const key of NICKNAME_PROP_KEYS) {
    const v = obj[key];
    if (v == null) continue;
    const s = cleanNicknameCandidate(String(v));
    if (s) return s;
  }
  for (const key of ['comment', 'data', 'item', 'chat', 'message']) {
    const nested = obj[key];
    if (!nested || typeof nested !== 'object') continue;
    const nestedObj = /** @type {Record<string, unknown>} */ (nested);
    for (const nk of NICKNAME_PROP_KEYS) {
      const v = nestedObj[nk];
      if (v == null) continue;
      const s = cleanNicknameCandidate(String(v));
      if (s) return s;
    }
  }
  return '';
}

/**
 * @param {unknown} fiber
 * @returns {string}
 */
function pickNicknameFromFiber(fiber) {
  if (!fiber || typeof fiber !== 'object') return '';
  const f = /** @type {{ memoizedProps?: unknown, pendingProps?: unknown }} */ (
    fiber
  );
  for (const bag of [f.memoizedProps, f.pendingProps]) {
    const n = pickNicknameFromBag(bag);
    if (n) return n;
  }
  return '';
}

/**
 * @param {Element} el
 * @returns {string}
 */
function extractNicknameFromReactFiberSelfOnly(el) {
  if (!el || el.nodeType !== 1) return '';
  const fiber = getReactFiber(el);
  if (!fiber) return '';
  return pickNicknameFromFiber(fiber);
}

/**
 * 行サブツリー内の fiber から表示名を探す（DOM の a[href*="/user/"] が無い環境向け）
 *
 * @param {Element} root
 * @param {number} [maxNodes]
 * @param {{ skipRoot?: boolean }} [opts]
 * @returns {string}
 */
export function extractNicknameFromReactFiberInSubtree(
  root,
  maxNodes = 56,
  opts = {}
) {
  if (!root || root.nodeType !== 1) return '';
  const skipRoot = Boolean(opts.skipRoot);
  /** @type {Element[]} */
  const queue = [];
  if (!skipRoot) queue.push(root);
  for (const c of root.children) queue.push(c);
  let seen = 0;
  while (queue.length > 0 && seen < maxNodes) {
    const el = queue.shift();
    if (!el || el.nodeType !== 1) continue;
    seen += 1;
    const n = extractNicknameFromReactFiberSelfOnly(el);
    if (n) return n;
    for (const c of el.children) queue.push(c);
  }
  return '';
}

/**
 * サーバからのJSON断片がDOMに残っている場合の救済（誤検知に注意し最短マッチ）
 * @param {Element} el
 * @param {number} [maxLen]
 * @returns {string|null}
 */

export function extractUserIdFromOuterHtml(el, maxLen = 12000) {
  if (!el || el.nodeType !== 1) return null;
  let html = '';
  try {
    html = String(el.outerHTML || '').slice(0, maxLen);
  } catch {
    return null;
  }
  const patterns = [
    /"userId"\s*:\s*"([^"\\]+)"/,
    /"user_id"\s*:\s*"([^"\\]+)"/,
    /"userId"\s*:\s*(\d+)/,
    /data-user-id\s*=\s*"([^"]+)"/i,
    /data-userid\s*=\s*"([^"]+)"/i
  ];
  for (const p of patterns) {
    const m = html.match(p);
    if (!m?.[1]) continue;
    const v = String(m[1]).trim();
    if (/^\d{5,14}$/.test(v)) return v;
    if (/^[a-zA-Z0-9_-]{10,26}$/.test(v)) return v;
  }
  return null;
}

/**
 * @param {Element} el
 * @returns {string|null}
 */
export function resolveUserIdOnElement(el) {
  if (!el || el.nodeType !== 1) return null;
  const userAttr =
    el.getAttribute('data-user-id') ||
    el.getAttribute('data-userid') ||
    el.getAttribute('data-owner-id') ||
    el.closest('[data-user-id]')?.getAttribute('data-user-id') ||
    el.closest('[data-userid]')?.getAttribute('data-userid') ||
    null;
  let userId = userAttr ? String(userAttr).trim() || null : null;
  if (!userId) userId = extractUserIdFromLinks(el);
  if (!userId) userId = extractUserIdFromIconSrc(el);
  if (!userId) userId = extractUserIdFromDataAttributes(el);
  if (!userId) userId = extractUserIdFromReactFiber(el);
  if (!userId) userId = extractUserIdFromOuterHtml(el);
  if (!userId) {
    let p = el.parentElement;
    for (let i = 0; i < 10 && p; i++) {
      userId =
        extractUserIdFromLinks(p) ||
        extractUserIdFromIconSrc(p) ||
        extractUserIdFromDataAttributes(p) ||
        extractUserIdFromReactFiber(p) ||
        extractUserIdFromOuterHtml(p);
      if (userId) break;
      p = p.parentElement;
    }
  }
  return userId;
}

/** 追憶がページに置いた会場。html に付く nlsb-venue-open は会場ではない。 */
function isInsideOwnVenue(el) {
  return Boolean(el?.closest?.('#nlsb-venue-root'));
}

function containsOwnVenue(el) {
  const doc = el.ownerDocument || document;
  const first = doc.getElementById?.('nlsb-venue-root');
  if (first && first !== el && el.contains?.(first)) return true;
  // 文書から外れた要素と、開き直しなどで会場が重なった場合も、含む会場を読む前に除く。
  if (el.isConnected === false) return Boolean(el.querySelector?.('#nlsb-venue-root'));
  if (first) {
    const venues = doc.querySelectorAll('#nlsb-venue-root');
    for (let i = 1; i < venues.length; i++) {
      if (venues[i] !== el && el.contains?.(venues[i])) return true;
    }
  }
  return false;
}

/**
 * 1 つの table-row が「収穫可能な本物のコメント行か」を判定する純関数（受理門の正本）。
 *
 * 番号必須が parseNicoLiveTableRow / closestHarvestableNicoCommentRow /
 * collectNicoLiveTableRows の 3 箇所に散らばってドリフトしうるため、構造的な受理判定を
 * ここ 1 つに寄せる（OneComme の「受理門を 1 箇所に・身元+本文で受理」原則の DOM 版。
 * 詳細: council/comment-number-missing-dom-rescue-SYNTHESIS.md）。
 *
 * 段階導入の第 1 コミット時点では `requireNumber` 既定 true で、従来の
 * 「.comment-number セル + .comment-text セル 両方必須」と同値（挙動完全不変）。
 * 第 2 コミットで `requireNumber:false` + `data-comment-type` 構造ガードを開放して
 * 番号セルが消えた現行ニコ生の行を救う（誤検知は data-comment-type + section ガードで防ぐ）。
 *
 * ⚠️ ここは「セルの有無（構造）」だけを見る。.comment-number の桁検証（^\d{1,18}$）や
 *   本文の非空チェックは値の検証なので呼び出し側（parseNicoLiveTableRow）に残す
 *   （closest/collect は従来から桁検証していない＝そちらの挙動を変えないため）。
 *
 * @param {Element|null|undefined} row 判定対象の table-row 要素
 * @param {{ requireNumber?: boolean, guardRecommendedSections?: boolean }} [opts]
 *   - requireNumber: true(既定) なら .comment-number セルが必須（従来挙動）。
 *     false なら番号セルが無くても data-comment-type を持つ行を受理（第 2 コミットで使用）。
 *   - guardRecommendedSections: true なら おすすめ生放送/ユーザー セクション内を除外。
 *     既定 false（呼び出し側でガード済み or 従来ガード無しの箇所と挙動を揃える）。
 * @returns {boolean}
 */
export function isHarvestableNicoCommentRow(row, opts = {}) {
  if (!row || row.nodeType !== 1) return false;
  if (isInsideOwnVenue(row)) return false;
  const requireNumber = opts.requireNumber !== false;
  const guardSections = Boolean(opts.guardRecommendedSections);
  if (guardSections) {
    if (isInsideRecommendedLiveSection(row)) return false;
    if (isInsideRecommendedUserSection(row)) return false;
  }
  if (!row.querySelector?.('.comment-text')) return false;
  const hasNumber = Boolean(row.querySelector?.('.comment-number'));
  if (requireNumber) {
    if (hasNumber) return true;
    // 来場の公式通知だけ、番号セルが無くても収穫する。他の system 行は従来どおり落とす。
    if (String(row.getAttribute?.('data-comment-type') || '') !== 'generalSystemMessage') return false;
    const notice = String(row.querySelector?.('.comment-text')?.textContent || '')
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    return Boolean(parseArrivalCommentText(notice));
  }
  // requireNumber:false — 番号セルが無くても、niconico 供給の構造ラベル
  //   data-comment-type を持つ行なら本物のコメント行として受理（おすすめカードには無い）。
  if (hasNumber) return true;
  return Boolean(row.getAttribute?.('data-comment-type'));
}

/**
 * 新ニコ生PC: div.table-row + .comment-number + .comment-text
 * data-comment-type は normal 以外（generalSystemMessage 等）も公式コメント数に含まれるため、
 * 番号・本文が取れる行は種類を問わず記録する。
 *
 * ⚠️【既知のドリフト・2026-06-17 実DOM確証】現行ニコ生はコメント行から `.comment-number`(番号セル)を
 *   外した。実DOM(Chrome DevTools 確認)は role="grid" の data-grid で、行は
 *   `<div class="table-row" data-comment-type="normal"><span ...><div class="content-area">
 *    <span class="comment-text">本文</span></div></span></div>` ＝ 本文(.comment-text)はあるが
 *   .comment-number が無い。従来の「番号セル必須」判定で DOM観測コメントが全捨てになり、
 *   commentIngestBySource.visible=0 / commentTablePresent=false になる(NDGR経由では取れている)。
 *   → 受理門を isHarvestableNicoCommentRow に正本化済（第 1 コミット＝挙動不変）。番号必須を
 *     緩める（requireNumber:false + data-comment-type 構造ガード）のは第 2 コミットで開放する。
 *     誤検知(おすすめ生放送等)ガードが必須なので段階導入。
 *     設計: council/comment-number-missing-dom-rescue-SYNTHESIS.md。
 * @param {Element} el — 行要素またはその子孫
 * @returns {{ commentNo: string, text: string, userId: string|null, nickname?: string, avatarUrl?: string } | null}
 */
export function parseNicoLiveTableRow(el) {
  if (!el || el.nodeType !== 1) return null;
  const row = el.matches?.('.table-row')
    ? el
    : el.closest?.('div.table-row[role="row"]') || el.closest?.('.table-row');
  if (!row) return null;
  if (isInsideRecommendedLiveSection(row)) return null;
  if (isInsideRecommendedUserSection(row)) return null;

  // 受理門は isHarvestableNicoCommentRow に正本化。来場通知もここで会場を除く。
  if (!isHarvestableNicoCommentRow(row, { requireNumber: true })) return null;

  // 来場の公式通知は番号セルが無いことがある。本文が来場の文のときだけ、番号なしでも残す。
  const arrivalType = String(row.getAttribute?.('data-comment-type') || '');
  if (arrivalType === 'generalSystemMessage') {
    const arrivalText = String(row.querySelector?.('.comment-text')?.textContent || '')
      .replace(/\u00a0/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (parseArrivalCommentText(arrivalText)) {
      const arrivalNo = String(row.querySelector?.('.comment-number')?.textContent || '')
        .replace(/\s+/g, '')
        .trim();
      return {
        commentNo: /^\d{1,18}$/.test(arrivalNo) ? arrivalNo : '',
        text: arrivalText,
        userId: null
      };
    }
  }


  const numEl = row.querySelector('.comment-number');
  const textEl = row.querySelector('.comment-text');

  const commentNo = String(numEl?.textContent || '').replace(/\s+/g, '').trim();
  /* 長時間・高流量配信で番号桁が伸びても拾えるよう上限は寛め（従来 12 桁で落ちる取りこぼし防止） */
  if (!commentNo || !/^\d{1,18}$/.test(commentNo)) return null;

  const text = String(textEl.textContent || '')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return null;

  const userId = resolveUserIdForNicoLiveCommentRow(row);
  const base =
    documentBaseHref(row.ownerDocument) || 'https://live.nicovideo.jp/';
  const avatarUrl = extractUserIconUrlFromElement(row, base);
  const nickname = extractNicknameFromNicoLiveCommentRow(row, text);
  const out = { commentNo, text, userId };
  if (nickname) out.nickname = nickname;
  if (avatarUrl) out.avatarUrl = avatarUrl;
  return out;
}

/**
 * コメントを書く欄か(欄そのもの・その中・それを含む箱)。
 * 2026-12-22: 残り文字数の「75」と、ボタンの「コメント」や未ログインの案内文がつながり、
 *   「75番のコメント」として保存されていた。コメントの行に入力欄が入ることは無い。
 * @param {Element} el
 */
function isCommentPostArea(el) {
  const sel = 'form,[class*="comment-post"]';
  return Boolean(el.closest?.(sel) || el.querySelector?.(sel));
}

/**
 * 読み取った番号が、コメントの本文の頭にある数字か。
 * 番号の欄が無いコメント一覧では、何行分もの文がつながり、拍手の「8888」が番号になって
 *   「8888番のコメント」として保存されていた(2026-12-22・国会中継)。
 * @param {Element} el
 * @param {{ commentNo: string }} parsed
 */
function isNumberFromCommentBody(el, parsed) {
  if (el.closest?.('.table-row .comment-text')) return true;
  const bodies = el.querySelectorAll?.('.comment-text') || [];
  if (bodies.length !== 1) return bodies.length > 1;
  const norm = (/** @type {Element} */ e) => String(e.textContent || '').replace(/\s+/g, ' ').trim();
  const body = norm(bodies[0]);
  return body.startsWith(`${parsed.commentNo} `) && norm(el).startsWith(body);
}

/**
 * @param {Element} el
 * @returns {{ commentNo: string, text: string, userId: string|null, nickname?: string, avatarUrl?: string } | null}
 */
export function parseCommentElement(el) {
  if (!el || el.nodeType !== 1) return null;
  if (isInsideOwnVenue(el)) return null;
  if (isInsideRecommendedLiveSection(el)) return null;
  if (isInsideRecommendedUserSection(el)) return null;
  const fromGrid = parseNicoLiveTableRow(el);
  if (fromGrid) return fromGrid;

  const raw = (
    ('innerText' in el ? /** @type {HTMLElement} */ (el).innerText : '') ||
    el.textContent ||
    ''
  )
    .replace(/\u00a0/g, ' ')
    .trim();
  if (!raw) return null;

  // v0.1.1814: uid・アイコンは「コメント行だと分かってから」だけ探す(結果は同じ)。
  //   以前は先に探していたため、550ms ごとの全体読み直しで行でない要素にも親10段の outerHTML を
  //   作っていた(実測: 拡張ありで視聴ページの描画が30秒中2.5〜7.5秒止まる・大半がここ)。
  const withAv = (/** @type {{ commentNo: string, text: string }} */ o) => {
    const userId = resolveUserIdOnElement(el);
    const base =
      documentBaseHref(el.ownerDocument) || 'https://live.nicovideo.jp/';
    const avatarUrl = extractUserIconUrlFromElement(el, base);
    return {
      ...o,
      userId,
      ...(avatarUrl ? { avatarUrl } : {})
    };
  };

  const lines = raw
    .split(/\n+/)
    .map((l) => l.trim())
    .filter(Boolean);
  for (const line of lines) {
    const p = parseCommentLineText(line);
    if (p) return containsOwnVenue(el) || isCommentPostArea(el) || isNumberFromCommentBody(el, p) ? null : withAv(p);
  }
  const oneLine = raw.replace(/\s+/g, ' ').trim();
  const p = parseCommentLineText(oneLine);
  if (p && !containsOwnVenue(el) && !isCommentPostArea(el) && !isNumberFromCommentBody(el, p)) return withAv(p);
  return null;
}

/**
 * MutationObserver 等: コメント番号・本文セルがある table-row を辿る。
 * @param {Element|null|undefined} el
 * @returns {Element|null}
 */
export function closestHarvestableNicoCommentRow(el) {
  if (!el || el.nodeType !== 1) return null;
  const row =
    el.closest?.('div.table-row[role="row"]') || el.closest?.('div.table-row');
  if (!row) return null;
  // 受理門は isHarvestableNicoCommentRow に正本化（第 1 コミット＝従来と同値・section ガードは
  // 従来どおりここでは掛けない＝呼び出し側の MutationObserver 経路で別途除外している）。
  if (!isHarvestableNicoCommentRow(row, { requireNumber: true })) return null;
  return row;
}

const ROW_QUERY = [
  'li',
  '[role="listitem"]',
  '[class*="comment" i]',
  '[class*="Comment" i]'
].join(',');

/**
 * 要素自身＋子孫のニコ生コメント table-row（番号・本文セルがある行）
 * @param {Element} el
 * @returns {Element[]}
 */
function collectNicoLiveTableRows(el) {
  if (!el || el.nodeType !== 1) return [];
  const set = new Set();
  /** @param {Element} r */
  const maybeAdd = (r) => {
    // 受理門は isHarvestableNicoCommentRow に正本化（第 1 コミット＝従来と同値）。
    // section ガードは従来どおり受理門と独立に掛ける（v0.1.200 真因 fix を維持）。
    if (!isHarvestableNicoCommentRow(r, { requireNumber: true })) return;
    // v0.1.200: おすすめ生放送セクション内の DOM は除外（真因 fix）
    if (isInsideRecommendedLiveSection(r)) return;
    if (isInsideRecommendedUserSection(r)) return;
    set.add(r);
  };
  try {
    if (el.matches?.('div.table-row')) maybeAdd(el);
    el.querySelectorAll?.('div.table-row').forEach((r) => maybeAdd(r));
  } catch {
    // no-op
  }
  return [...set];
}

/**
 * 追加されたノード以下からコメント行候補を集める
 * @param {Node} root
 * @returns {{ commentNo: string, text: string, userId: string|null, nickname?: string, avatarUrl?: string }[]}
 */
export function extractCommentsFromNode(root) {
  if (!root || root.nodeType !== 1) return [];
  const el = /** @type {Element} */ (root);
  // v0.1.200: ルート自身が「おすすめ生放送」セクションの子孫なら全部スキップ（真因 fix）
  if (isInsideRecommendedLiveSection(el)) return [];
  if (isInsideRecommendedUserSection(el)) return [];
  const seen = new Set();
  /** @type {{ commentNo: string, text: string, userId: string|null, nickname?: string, avatarUrl?: string }[]} */
  const out = [];

  /** @param {{ commentNo: string, text: string, userId: string|null, nickname?: string, avatarUrl?: string } | null} parsed */
  function push(parsed) {
    if (!parsed) return;
    // ルートが section 等で user-recommend を closest できないとき、結合 innerText の
    // 1 行だけが parseCommentLineText にマッチする経路がある（おすすめユーザー誤抽出）。
    if (isRecommendedUserChipPollutionRow(parsed)) return;
    const k = `${parsed.commentNo}\t${parsed.text}`;
    if (seen.has(k)) return;
    seen.add(k);
    out.push(parsed);
  }

  const tableRows = collectNicoLiveTableRows(el);
  for (const row of tableRows) {
    push(parseNicoLiveTableRow(row));
  }

  const tag = el.tagName?.toLowerCase() || '';
  // table-row グリッドを持つ塊は子の結合 innerText で誤検知するため、ルートは行形式のみ試さない
  const skipRootBlobParse = tableRows.length > 0;
  // ul/ol は子 li に任せ、親の結合 innerText で二重計上しない
  if (!skipRootBlobParse && tag !== 'ul' && tag !== 'ol') {
    push(parseCommentElement(el));
  }

  const genericQuery =
    tableRows.length > 0 ? 'li,[role="listitem"]' : ROW_QUERY;

  if (genericQuery) {
    try {
      el.querySelectorAll(genericQuery).forEach((node) => {
        if (node.closest?.('.program-recommend-panel')) return;
        if (node.closest?.('article.program-card')) return;
        // v0.1.200: CSS Modules ハッシュ命名の「おすすめ生放送」も除外（真因 fix）
        if (isInsideRecommendedLiveSection(node)) return;
        if (isInsideRecommendedUserSection(node)) return;
        push(parseCommentElement(node));
      });
    } catch {
      // セレクタが古い環境で失敗しても続行
      el.querySelectorAll('li').forEach((node) => {
        if (node.closest?.('.program-recommend-panel')) return;
        if (node.closest?.('article.program-card')) return;
        // v0.1.200: CSS Modules ハッシュ命名の「おすすめ生放送」も除外（真因 fix）
        if (isInsideRecommendedLiveSection(node)) return;
        if (isInsideRecommendedUserSection(node)) return;
        push(parseCommentElement(node));
      });
    }
  }

  return out;
}
