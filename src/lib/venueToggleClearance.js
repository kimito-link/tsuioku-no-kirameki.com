// venueToggleClearance.js — Twitch / Kick で、右下の「会場モード」ボタンが公式の送信ボタンに被らない位置へ退避する。
//   venueBar.js の行数上限に触れず、ページ側で印と CSS だけ足す(新規タイマー・Observer なし)。
//   会場オープン中の非表示契約(html.nlsb-venue-open .nlsb-toggle { display:none })は上書きしない。
// @layer L2

export const VENUE_TOGGLE_CLEARANCE_STYLE_ID = 'nlsb-venue-toggle-clearance';
export const VENUE_TOGGLE_CLEARANCE_PLATFORMS = Object.freeze(['twitch', 'kick']);

/** チャット入力欄とスタンプ案内バナーより上へ上げる(画面右下の公式送信ボタンと重ならない高さ)。 */
export const VENUE_TOGGLE_CLEARANCE_CSS = [
  'html[data-nlsb-platform="twitch"] .nlsb-toggle,',
  'html[data-nlsb-platform="kick"] .nlsb-toggle {',
  '  bottom: 132px;',
  '  right: 20px;',
  '}',
].join('\n');

/**
 * @param {string | null | undefined} platformId
 * @returns {boolean}
 */
export function shouldClearVenueToggle(platformId) {
  return VENUE_TOGGLE_CLEARANCE_PLATFORMS.includes(String(platformId || ''));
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
  if (doc.getElementById(VENUE_TOGGLE_CLEARANCE_STYLE_ID)) return true;
  const style = doc.createElement('style');
  style.id = VENUE_TOGGLE_CLEARANCE_STYLE_ID;
  style.textContent = VENUE_TOGGLE_CLEARANCE_CSS;
  (doc.head || doc.documentElement).appendChild(style);
  return true;
}
