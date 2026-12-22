/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】会場ヘッダーの「ほか N件」開閉(文言・件数・ボタン)
 * 【この箱に入らないもの】fetch / storage / chrome.*
 * 【書けるstorageキー】なし(開いたことは覚えない)
 * 【正本宣言】しまう対象とボタン文言はこのファイルのみ
 *
 * venueHeaderFold.js — 会場の箱(高さの上限は venueFit.js のまま)で、
 * あまり開かない上段(数字の帯・場の空気・読み上げの長い案内)を1つのボタンにしまう。
 * 発言欄と応援者トップは出したまま。席の人が見える高さを戻す。
 * 2026-12-22: 開いたことは覚えない。会場を開くたびに、しまった形(席が広い形)から始める。
 */

import { PANEL_OPEN_CLASS } from './panelPresence.js';

/** 開いているときヘッダーに付く印。無いときが既定(しまった状態)。 */
export const VENUE_HEADER_EXTRAS_OPEN_CLASS = 'is-extras-open';

/** しまう対象。数字のチップは帯の中を1件ずつ数える。 */
const FOLD_BLOCK_SELECTOR = '.nlsb-stat-strip, .nlsb-atm, .nlsb-voice-status, .nlsb-voice-lag, .nlsb-voice-gpu-tip';

/**
 * @param {unknown} count
 * @param {boolean} open
 */
export function venueHeaderFoldLabel(count, open) {
  const n = Math.max(0, Math.floor(Number(count) || 0));
  return `${open ? '▴' : '▾'} ほか ${n}件`;
}

/**
 * いましまってある(またはしまえる)件数。
 * 数字のチップは、数字が無くて hidden の欄を除いて1つずつ。場の空気は出ているときだけ1件。
 * 読み上げの案内は文字がある行だけ(空や hidden は数えない)。
 * 折りたたみの display は見ない(しまったままでも件数は残す)。
 * @param {ParentNode | null | undefined} header
 */
export function countVenueHeaderFoldItems(header) {
  if (!header || typeof header.querySelectorAll !== 'function') return 0;
  // POP が開いている間、数字の帯は会場に出ない(panelPresence.js)
  const statsShown = !(header instanceof Element && header.closest(`.${PANEL_OPEN_CLASS}`));
  let n = statsShown ? header.querySelectorAll('.nlsb-stat:not([hidden])').length : 0;
  const atm = header.querySelector('.nlsb-atm');
  if (atm && /** @type {HTMLElement} */ (atm).hidden !== true) n += 1;
  for (const sel of ['.nlsb-voice-status', '.nlsb-voice-lag', '.nlsb-voice-gpu-tip']) {
    const el = /** @type {HTMLElement | null} */ (header.querySelector(sel));
    if (!el || el.hidden) continue;
    if (String(el.textContent || '').trim()) n += 1;
  }
  return n;
}

/**
 * @param {Document} doc
 * @param {{ onChange?: (open: boolean) => void }} [opts]
 */
export function createVenueHeaderFold(doc, opts = {}) {
  const btn = doc.createElement('button');
  btn.type = 'button';
  btn.className = 'nlsb-header-fold';
  let open = false;
  let touched = false;

  const paint = () => {
    // 「ほか」が下の発言欄や帯へ移っても、数字の段(.nlsb-header)を開け閉めし、件数もそこから数える
    const host = btn.closest('.nlsb-seating') || btn.closest('.nlsb-header');
    const header = btn.closest('.nlsb-header') || (host ? host.querySelector(':scope > .nlsb-header') : null);
    if (host) host.classList.toggle(VENUE_HEADER_EXTRAS_OPEN_CLASS, open);
    if (header && header !== host) header.classList.toggle(VENUE_HEADER_EXTRAS_OPEN_CLASS, open);
    const label = venueHeaderFoldLabel(header ? countVenueHeaderFoldItems(header) : 0, open);
    if (btn.textContent !== label) btn.textContent = label;
    const tip = open ? '数字と案内をしまう' : '数字と案内を出す';
    if (btn.title !== tip) btn.title = tip;
  };

  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    touched = true;
    open = !open;
    paint();
    if (typeof opts.onChange === 'function') opts.onChange(open);
  });

  return {
    el: btn,
    paint,
    /**
     * クリックによらず開け閉めする(onChange は呼ばない)。
     * @param {unknown} next
     */
    setOpen(next) {
      open = next === true;
      paint();
    },
    isOpen: () => open,
    touched: () => touched
  };
}

/** 会場の style に足す。発言欄・操作ボタン・応援者トップは隠さない。 */
export const VENUE_HEADER_FOLD_CSS = `
  .nlsb-header-fold {
    flex: 0 0 auto;
    order: 0;
    align-self: center;
    margin: 0;
    padding: 1px 2px;
    border: 0;
    background: transparent;
    color: rgb(207 230 255 / 92%);
    cursor: pointer;
    font: inherit;
    font-size: 11px;
    font-weight: 700;
    line-height: 1.3;
    text-align: left;
    white-space: nowrap;
  }
  .nlsb-header-fold:hover {
    color: #fff;
  }
  .nlsb-header-fold:focus-visible {
    outline: 2px solid rgb(141 200 255);
    outline-offset: 2px;
  }
  .nlsb-header:not(.${VENUE_HEADER_EXTRAS_OPEN_CLASS}) :is(${FOLD_BLOCK_SELECTOR}) {
    display: none;
  }
`;
