// venueToggleClearance.js — Twitch / Kick / SHOWROOM / TikTok / ふわっち で、右下の「会場モード」ボタンが公式の送信ボタン・チャット入力欄に被らない位置へ退避する。
//   venueBar.js の行数上限に触れず、ページ側で印と CSS だけ足す(新規タイマー・Observer なし)。
//   位置は入力欄コンテナの実測。既存の見回り(venue-inline の sync)から再計測する。
//   会場オープン中の非表示契約(html.nlsb-venue-open .nlsb-toggle { display:none })は上書きしない。
// @layer L2

export const VENUE_TOGGLE_CLEARANCE_STYLE_ID = 'nlsb-venue-toggle-clearance';
export const VENUE_TOGGLE_CLEARANCE_PLATFORMS = Object.freeze(['twitch', 'kick', 'showroom', 'tiktok', 'whowatch', 'instagram']);
export const VENUE_TOGGLE_CLEARANCE_CSS_VAR = '--nlsb-venue-toggle-bottom';
/** 送信ボタンより上へ上げた従来の下限。入力欄がまだ無いときはこの値。 */
export const VENUE_TOGGLE_CLEARANCE_MIN_BOTTOM_PX = 132;
/** 入力欄の上端との隙間。 */
export const VENUE_TOGGLE_CLEARANCE_GAP_PX = 8;

/** チャット入力欄とスタンプ案内バナーより上へ上げる(画面右下の公式ボタンと重ならない高さ)。実測値は CSS 変数。 */
export const VENUE_TOGGLE_CLEARANCE_CSS = [
  'html[data-nlsb-platform="twitch"] .nlsb-toggle,',
  'html[data-nlsb-platform="kick"] .nlsb-toggle,',
  'html[data-nlsb-platform="showroom"] .nlsb-toggle,',
  'html[data-nlsb-platform="tiktok"] .nlsb-toggle,',
  'html[data-nlsb-platform="whowatch"] .nlsb-toggle,',
  // Instagram は右下に「メッセージ」の札、狭い窓では下にメニューの列がある(入力欄は測らず下限の高さ)
  'html[data-nlsb-platform="instagram"] .nlsb-toggle {',
  `  bottom: var(${VENUE_TOGGLE_CLEARANCE_CSS_VAR}, ${VENUE_TOGGLE_CLEARANCE_MIN_BOTTOM_PX}px);`,
  '  right: 20px;',
  '}',
].join('\n');

/** Twitch / Kick の公式チャット入力・送信。入力の親を辿ってスタンプ案内も含めたコンテナを測る。 */
export const VENUE_TOGGLE_CHAT_INPUT_SELECTORS = Object.freeze({
  twitch: Object.freeze([
    '[data-a-target="chat-input"]',
    'textarea[data-a-target="chat-input"]',
    '[data-a-target="chat-input"] [contenteditable="true"]',
  ]),
  kick: Object.freeze([
    '#message-input',
    '[data-testid="chat-input"]',
    '#chatroom-footer [contenteditable="true"]',
    '[data-lexical-editor="true"]',
  ]),
  showroom: Object.freeze([
    '#js-chat-input-comment',
    'input.st-comment__input',
    '.comment-recommend-label',
  ]),
  // TikTok は入力欄の右に送信といいねのボタンが並ぶ(2026-12-05 PC 実測で会場ボタンが両方を隠していた)
  tiktok: Object.freeze([
    '[data-e2e="room-chat-input-field"]',
  ]),
  whowatch: Object.freeze([]),
});

export const VENUE_TOGGLE_CHAT_SEND_SELECTORS = Object.freeze({
  twitch: Object.freeze(['button[data-a-target="chat-send-button"]', '[data-a-target="chat-send-button"]']),
  kick: Object.freeze([
    '#send-message-button',
    '[data-testid="send-message-button"]',
    '#chatroom-footer button[aria-label*="send" i]',
  ]),
  showroom: Object.freeze([
    'button.st-comment__button',
    'button.comment-recommend-label',
    'button.st-activate__button',
    '.st-activate__button',
  ]),
  tiktok: Object.freeze(['[data-e2e="room-chat-send-btn"]']),
  // ふわっちの右下は、初めての人への Cookie の案内(「閉じる」がある)と、配信ページのイベント順位の枠(2026-12-27 PC 実測で両方に重なっていた)
  whowatch: Object.freeze(['.cc-window', 'a.trigger-button']),
});

/**
 * @param {string | null | undefined} platformId
 * @returns {boolean}
 */
export function shouldClearVenueToggle(platformId) {
  return VENUE_TOGGLE_CLEARANCE_PLATFORMS.includes(String(platformId || ''));
}

/**
 * 入力欄の上端と、ビューポート底からの距離(px)を決める純関数。測れなければ下限のまま。
 * @param {number} viewportHeight
 * @param {Array<{ top?: unknown, height?: unknown } | null | undefined>} rects
 * @param {{ minBottom?: number, gap?: number, maxFraction?: number }} [opts]
 * @returns {number}
 */
export function venueToggleBottomFromRects(viewportHeight, rects, opts = {}) {
  const vh = Number(viewportHeight);
  const minBottom = Number.isFinite(Number(opts.minBottom)) ? Number(opts.minBottom) : VENUE_TOGGLE_CLEARANCE_MIN_BOTTOM_PX;
  const gap = Number.isFinite(Number(opts.gap)) ? Number(opts.gap) : VENUE_TOGGLE_CLEARANCE_GAP_PX;
  const maxFraction = Number.isFinite(Number(opts.maxFraction)) ? Number(opts.maxFraction) : 0.45;
  if (!Number.isFinite(vh) || vh <= 0) return minBottom;
  const tops = (Array.isArray(rects) ? rects : [])
    .map((r) => Number(r && r.top))
    .filter((t) => Number.isFinite(t) && t > 0 && t < vh);
  if (!tops.length) return minBottom;
  const bottom = Math.ceil(vh - Math.min(...tops) + gap);
  const max = Math.max(minBottom, Math.floor(vh * maxFraction));
  return Math.max(minBottom, Math.min(max, bottom));
}

/**
 * 入力欄そのものより、スタンプ案内を含むコンパクトな親コンテナを優先する。
 * チャット欄全体(画面の半分より上・高すぎる箱)までは上がらない。
 * @param {Element | null | undefined} el
 * @param {number} viewportHeight
 * @returns {Element | null}
 */
export function pickChatInputContainer(el, viewportHeight) {
  if (!el || typeof el.getBoundingClientRect !== 'function') return el || null;
  const vh = Number(viewportHeight);
  if (!Number.isFinite(vh) || vh <= 0) return el;
  let best = el;
  let node = el.parentElement;
  let steps = 0;
  const maxH = Math.min(320, Math.floor(vh * 0.4));
  const minTop = Math.floor(vh * 0.45);
  while (node && steps < 8) {
    steps += 1;
    const r = node.getBoundingClientRect();
    if (!r || r.height > maxH || r.top < minTop) break;
    const bestR = best.getBoundingClientRect();
    if (r.top <= bestR.top + 1) best = node;
    node = node.parentElement;
  }
  return best;
}

/**
 * 入力欄の直前にあるスタンプ案内など、同じ列の上の箱も測る（親を辿ってもチャット欄全体には上がらない）。
 * @param {Element | null | undefined} el
 * @param {number} viewportHeight
 * @returns {Array<{ top: number, height: number }>}
 */
export function collectAdjacentUpperRects(el, viewportHeight) {
  /** @type {Array<{ top: number, height: number }>} */
  const out = [];
  const vh = Number(viewportHeight);
  if (!el || !Number.isFinite(vh) || vh <= 0) return out;
  const minTop = Math.floor(vh * 0.45);
  let node = el;
  let hops = 0;
  while (node && hops < 6) {
    hops += 1;
    let sib = node.previousElementSibling;
    while (sib) {
      if (typeof sib.getBoundingClientRect === 'function') {
        const r = sib.getBoundingClientRect();
        if (r && r.height > 0 && r.height <= 240 && r.top >= minTop && Number.isFinite(r.top)) {
          out.push({ top: r.top, height: r.height });
        }
      }
      sib = sib.previousElementSibling;
    }
    node = node.parentElement;
  }
  return out;
}

/**
 * @param {ParentNode | Document | null | undefined} root
 * @param {readonly string[] | undefined} selectors
 * @returns {Element | null}
 */
function firstMatch(root, selectors) {
  if (!root || typeof root.querySelector !== 'function' || !selectors) return null;
  for (const sel of selectors) {
    try {
      const el = root.querySelector(sel);
      if (el) return el;
    } catch {
      /* セレクタが古くても次を試す */
    }
  }
  return null;
}

/**
 * @param {Document | null | undefined} doc
 * @param {string | null | undefined} platformId
 * @returns {Array<{ top: number, height: number }>}
 */
export function measureVenueToggleChatRects(doc, platformId) {
  const id = String(platformId || '');
  if (!doc || !shouldClearVenueToggle(id)) return [];
  const view = doc.defaultView;
  const vh = Number(view && view.innerHeight) || Number(doc.documentElement && doc.documentElement.clientHeight) || 0;
  /** @type {Array<{ top: number, height: number }>} */
  const rects = [];
  /** @param {Element | null | undefined} el */
  const push = (el) => {
    if (!el || typeof el.getBoundingClientRect !== 'function') return;
    const r = el.getBoundingClientRect();
    if (!r || !Number.isFinite(r.top)) return;
    if (r.width <= 0 && r.height <= 0) return;
    rects.push({ top: r.top, height: r.height });
  };
  const known = id === 'twitch' || id === 'kick' || id === 'showroom' || id === 'tiktok' || id === 'whowatch';
  const inputSels = known ? VENUE_TOGGLE_CHAT_INPUT_SELECTORS[id] : undefined;
  const sendSels = known ? VENUE_TOGGLE_CHAT_SEND_SELECTORS[id] : undefined;
  const input = inputSels ? firstMatch(doc, inputSels) : null;
  const container = input ? pickChatInputContainer(input, vh) : null;
  push(container);
  if (input) {
    for (const r of collectAdjacentUpperRects(input, vh)) rects.push(r);
    if (container && container !== input) {
      for (const r of collectAdjacentUpperRects(container, vh)) rects.push(r);
    }
  }
  if (sendSels) {
    for (const sel of sendSels) {
      try { push(doc.querySelector(sel)); } catch { /* セレクタが古くても次を試す */ }
    }
  }
  return rects;
}

/**
 * @param {Document | null | undefined} doc
 * @param {string | null | undefined} platformId
 * @returns {number}
 */
export function measureVenueToggleBottomPx(doc, platformId) {
  const view = doc && doc.defaultView;
  const vh = Number(view && view.innerHeight) || Number(doc && doc.documentElement && doc.documentElement.clientHeight) || 0;
  return venueToggleBottomFromRects(vh, measureVenueToggleChatRects(doc, platformId));
}

/**
 * @param {Document | null | undefined} doc
 * @param {string | null | undefined} platformId
 * @returns {boolean} 退避用の印を付けたか
 */
export function applyVenueToggleClearance(doc, platformId) {
  if (!doc || !doc.documentElement) return false;
  const id = String(platformId || '');
  if (!shouldClearVenueToggle(id)) return false;
  doc.documentElement.setAttribute('data-nlsb-platform', id);
  if (!doc.getElementById(VENUE_TOGGLE_CLEARANCE_STYLE_ID)) {
    const style = doc.createElement('style');
    style.id = VENUE_TOGGLE_CLEARANCE_STYLE_ID;
    style.textContent = VENUE_TOGGLE_CLEARANCE_CSS;
    (doc.head || doc.documentElement).appendChild(style);
  }
  const px = measureVenueToggleBottomPx(doc, id);
  doc.documentElement.style.setProperty(VENUE_TOGGLE_CLEARANCE_CSS_VAR, `${px}px`);
  return true;
}
