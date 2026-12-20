/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】会場の最大化（高さ全部へ広げ、リスナーを最優先表示する）の状態・ボタン・CSS
 * 【この箱に入らないもの】fetch / storage / chrome.*
 * 【書けるstorageキー】なし(保存は呼び出し側)
 * 【正本宣言】会場の最大化クラス・文言・高さ優先の CSS はこのファイルのみ
 */

/** 最大化しているあいだ会場の土台(.nlsb-root)に付けるクラス。 */
export const VENUE_MAXIMIZE_CLASS = 'nlsb-is-maximized';

/**
 * 保存値を最大化フラグへ正規化する。true のときだけ最大化。未保存は既定の通常高さ。
 * @param {unknown} raw
 * @returns {boolean}
 */
export function normalizeVenueMaximized(raw) {
  return raw === true;
}

/**
 * 最大化状態に応じたボタン表示（文字・ツールチップ・aria-pressed）。
 * @param {boolean} maximized
 * @returns {{ label: string, title: string, ariaPressed: 'true' | 'false' }}
 */
export function venueMaximizeButtonState(maximized) {
  if (maximized) {
    return {
      label: '元に戻す',
      title: '会場を元の高さに戻す',
      ariaPressed: 'true'
    };
  }
  return {
    label: '最大化',
    title: '会場を高さ全部に広げてリスナーを最優先表示する',
    ariaPressed: 'false'
  };
}

/**
 * 会場の style 末尾（VENUE_FIT_CSS の後ろ）に足す。
 * 通常時(.nlsb-is-maximized なし)には一切効かず、最大化時だけ映像セーフエリアと装飾を畳み、
 * 画面の高さ全部をリスナーの席(.nlsb-seats)へ渡す。全サービス（ライブ＋動画）共通。
 */
export const VENUE_MAXIMIZE_CSS = `
  .nlsb-venue-maximize[aria-pressed='true'] {
    border-color: rgb(141 200 255 / 75%);
    background: rgb(35 66 104 / 85%);
    color: #fff;
  }
  .nlsb-root.${VENUE_MAXIMIZE_CLASS} .nlsb-stage {
    padding: 8px 12px;
  }
  .nlsb-root.${VENUE_MAXIMIZE_CLASS} .nlsb-stage-layout {
    grid-template-rows: 0 minmax(0, 1fr);
    gap: 0;
  }
  .nlsb-root.${VENUE_MAXIMIZE_CLASS} .nlsb-safe-area,
  .nlsb-root.${VENUE_MAXIMIZE_CLASS} .nlsb-move-grip,
  .nlsb-root.${VENUE_MAXIMIZE_CLASS} .nlsb-residents,
  .nlsb-root.${VENUE_MAXIMIZE_CLASS} .nlsb-charframe {
    display: none;
  }
  .nlsb-root.${VENUE_MAXIMIZE_CLASS} .nlsb-toprow,
  .nlsb-root.${VENUE_MAXIMIZE_CLASS} .nlsb-seating > .nlsb-vgrid-mood {
    cursor: default;
  }
  .nlsb-root.${VENUE_MAXIMIZE_CLASS} .nlsb-seating {
    align-self: stretch;
    height: 100%;
    max-height: 100%;
    border-radius: 10px;
    translate: none !important;
  }
  .nlsb-root.${VENUE_MAXIMIZE_CLASS} .nlsb-seating > .nlsb-seats {
    min-height: 0;
  }
  .nlsb-root.${VENUE_MAXIMIZE_CLASS} .nlsb-seating > .nlsb-header {
    padding: 4px 10px;
    gap: 6px;
    row-gap: 4px;
  }
  .nlsb-root.${VENUE_MAXIMIZE_CLASS} .nlsb-seating > .nlsb-header .nlsb-note {
    display: none;
  }
  .nlsb-root.${VENUE_MAXIMIZE_CLASS} .nlsb-seating > .nlsb-header .nlsb-stat-strip {
    flex-wrap: nowrap;
    overflow-x: auto;
    scrollbar-width: thin;
  }
  .nlsb-root.${VENUE_MAXIMIZE_CLASS} .nlsb-seating > .nlsb-header .nlsb-voice-status,
  .nlsb-root.${VENUE_MAXIMIZE_CLASS} .nlsb-seating > .nlsb-header .nlsb-voice-gpu-tip {
    flex: 1 1 120px;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
`;

/**
 * 会場の「最大化 / 元に戻す」ボタンを作る。
 * @param {HTMLElement} root 会場の土台(.nlsb-root)
 * @param {{ doc: Document, onChange?: (maximized: boolean) => void }} opts
 */
export function createVenueMaximizeControl(root, opts) {
  const btn = opts.doc.createElement('button');
  btn.type = 'button';
  btn.className = 'nlsb-comeview-btn nlsb-venue-maximize';
  let maximized = false;
  let touched = false;

  const apply = () => {
    root.classList.toggle(VENUE_MAXIMIZE_CLASS, maximized);
    const state = venueMaximizeButtonState(maximized);
    if (btn.textContent !== state.label) btn.textContent = state.label;
    if (btn.title !== state.title) btn.title = state.title;
    if (btn.getAttribute('aria-pressed') !== state.ariaPressed) {
      btn.setAttribute('aria-pressed', state.ariaPressed);
    }
  };

  /** @param {boolean} next */
  const commit = (next) => {
    const val = next === true;
    if (val === maximized) return;
    touched = true;
    maximized = val;
    apply();
    if (typeof opts.onChange === 'function') opts.onChange(maximized);
  };

  apply();
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    commit(!maximized);
  });

  return {
    button: btn,
    isMaximized: () => maximized,
    /**
     * 保存値の読み戻し。すでに利用者が押したあとには上書きしない(force=true を除く)。
     * @param {unknown} raw
     * @param {{ force?: boolean }} [setOpts]
     */
    setMaximized(raw, setOpts = {}) {
      if (touched && !setOpts.force) return;
      maximized = normalizeVenueMaximized(raw);
      apply();
    }
  };
}
