/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】会場の大きさの段階と、箱へ倍率を書くボタン
 * 【この箱に入らないもの】fetch / storage / chrome.*
 * 【書けるstorageキー】なし(保存は呼び出し側)
 * 【正本宣言】会場の大きさの段階はこのファイルのみ
 *
 * 文字・顔・箱の高さは CSS の zoom 一つで揃える。席の描き直しはしない。
 * 倍率は下の4段だけ。選んだ段より大きくはしない。
 */

/** @type {ReadonlyArray<{ id: string, label: string, zoom: number }>} */
export const VENUE_SCALE_STEPS = Object.freeze([
  { id: 's', label: '小', zoom: 0.85 },
  { id: 'm', label: '普通', zoom: 1 },
  { id: 'l', label: '大', zoom: 1.2 },
  { id: 'xl', label: '特大', zoom: 1.4 }
]);

const DEFAULT_INDEX = 1;

/**
 * @param {unknown} id
 * @returns {number}
 */
export function venueScaleIndex(id) {
  const i = VENUE_SCALE_STEPS.findIndex((s) => s.id === id);
  return i >= 0 ? i : DEFAULT_INDEX;
}

/**
 * @param {number} index
 * @param {number} direction 正で大きく、負で小さく。端で止まる。
 */
export function stepVenueScaleIndex(index, direction) {
  const i = Number.isFinite(index) ? index : DEFAULT_INDEX;
  const dir = direction > 0 ? 1 : direction < 0 ? -1 : 0;
  return Math.min(VENUE_SCALE_STEPS.length - 1, Math.max(0, i + dir));
}

export const VENUE_SCALE_CSS = `
  .nlsb-seating {
    zoom: var(--nlsb-venue-user-zoom, 1);
    /* 2026-12-17: 「小」(0.85) では幅を広げない。広げると zoom を掛けても箱が窓より広くなり、右の縦スクロールバーが画面の外へ出ていた */
    width: calc(100% / max(1, var(--nlsb-venue-user-zoom, 1)));
  }
`;

/**
 * @param {HTMLElement} seating
 * @param {{ doc: Document, onChange?: (id: string) => void }} opts
 */
export function createVenueScaleControl(seating, opts) {
  const btn = opts.doc.createElement('button');
  btn.type = 'button';
  btn.className = 'nlsb-comeview-btn nlsb-venue-scale';
  let index = DEFAULT_INDEX;
  let touched = false;
  const apply = () => {
    const step = VENUE_SCALE_STEPS[index];
    seating.style.setProperty('--nlsb-venue-user-zoom', String(step.zoom));
    const text = `大きさ ${step.label}`;
    if (btn.textContent !== text) btn.textContent = text;
    if (btn.title !== '会場の文字と顔と高さを変える') btn.title = '会場の文字と顔と高さを変える';
  };
  /**
   * @param {number} next
   */
  const commit = (next) => {
    if (next === index) return;
    touched = true;
    index = next;
    apply();
    if (typeof opts.onChange === 'function') opts.onChange(VENUE_SCALE_STEPS[index].id);
  };
  apply();
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    commit((index + 1) % VENUE_SCALE_STEPS.length);
  });
  let wheelLockUntil = 0;
  seating.addEventListener('wheel', (e) => {
    if (!e.ctrlKey) return;
    e.preventDefault();
    const now = Date.now();
    if (now < wheelLockUntil) return;
    const next = stepVenueScaleIndex(index, e.deltaY < 0 ? 1 : -1);
    if (next === index) return;
    wheelLockUntil = now + 180;
    commit(next);
  }, { passive: false });
  return {
    button: btn,
    /**
     * 保存の読み戻し。ボタンを押したあとには上書きしない。
     * @param {unknown} id
     */
    setId(id) {
      if (touched) return;
      index = venueScaleIndex(id);
      apply();
    }
  };
}
