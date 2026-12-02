/**
 * 顔グリッドの「見える行だけ DOM に置く」計算と、既存のスクロール枠への取り付け。
 *
 * ★これは上限(cap)ではない。名簿からは1人も消さない。スクロールすれば全員に届く。
 * ★MutationObserver は使わない。content-visibility / canvas も使わない。
 * ★会場(席に包むレーン)は呼び出し側が対象外にする。
 *
 * セル寸法は .nl-story-userlane-cell（幅 52、gap 6、顔 40＋名前行）に合わせる。
 */

export const VIRTUAL_FACE_CELL_W = 52;
export const VIRTUAL_FACE_GAP = 6;
export const VIRTUAL_FACE_ROW_H = 58; // 40 + 12(meta) + 6(gap)
export const VIRTUAL_FACE_OVERSCAN_ROWS = 3;
/** この枚数以上のとき、測れるスクロール枠があれば窓描画する（49 は既存の CSS 窓と同じ下限） */
export const VIRTUAL_FACE_MIN_TILES = 49;

/**
 * @param {number} width
 * @param {{ cellW?: number, gap?: number }} [opts]
 * @returns {number}
 */
export function colsForWidth(width, opts) {
  const cellW = opts && opts.cellW != null ? opts.cellW : VIRTUAL_FACE_CELL_W;
  const gap = opts && opts.gap != null ? opts.gap : VIRTUAL_FACE_GAP;
  const w = Number(width);
  if (!Number.isFinite(w) || w <= 0) return 1;
  return Math.max(1, Math.floor((w + gap) / (cellW + gap)));
}

/**
 * @param {number} itemCount
 * @param {number} width
 * @param {{ cellW?: number, gap?: number, rowH?: number }} [opts]
 * @returns {{ cols: number, rows: number, rowH: number, totalHeight: number }}
 */
export function gridMetrics(itemCount, width, opts) {
  const n = Number.isFinite(Number(itemCount)) && Number(itemCount) > 0 ? Math.floor(Number(itemCount)) : 0;
  const cols = colsForWidth(width, opts);
  const rows = n === 0 ? 0 : Math.ceil(n / cols);
  const rowH = opts && opts.rowH != null ? opts.rowH : VIRTUAL_FACE_ROW_H;
  return { cols, rows, rowH, totalHeight: rows * rowH };
}

/**
 * 行単位で見える範囲（開始は行の先頭、終了は行の末尾）。
 * @param {{ scrollTop: number, viewHeight: number, itemCount: number, cols: number, rowH: number, overscanRows?: number }} input
 * @returns {{ startRow: number, endRow: number, startIndex: number, endIndex: number, padTop: number, padBottom: number }}
 */
export function visibleRange(input) {
  const itemCount = Math.max(0, Math.floor(Number(input && input.itemCount) || 0));
  const cols = Math.max(1, Math.floor(Number(input && input.cols) || 1));
  const rowH = Math.max(1, Number(input && input.rowH) || VIRTUAL_FACE_ROW_H);
  const viewHeight = Math.max(0, Number(input && input.viewHeight) || 0);
  const scrollTop = Math.max(0, Number(input && input.scrollTop) || 0);
  const overscan = input && input.overscanRows != null
    ? Math.max(0, Math.floor(Number(input.overscanRows)))
    : VIRTUAL_FACE_OVERSCAN_ROWS;
  const rows = itemCount === 0 ? 0 : Math.ceil(itemCount / cols);
  if (rows === 0) {
    return { startRow: 0, endRow: 0, startIndex: 0, endIndex: 0, padTop: 0, padBottom: 0 };
  }
  const first = Math.floor(scrollTop / rowH) - overscan;
  const visibleRows = Math.max(1, Math.ceil(viewHeight / rowH));
  const last = Math.floor(scrollTop / rowH) + visibleRows + overscan;
  const startRow = Math.min(rows - 1, Math.max(0, first));
  const endRow = Math.min(rows - 1, Math.max(startRow, last));
  const startIndex = startRow * cols;
  const endIndex = Math.min(itemCount, (endRow + 1) * cols);
  const padTop = startRow * rowH;
  const padBottom = Math.max(0, (rows - endRow - 1) * rowH);
  return { startRow, endRow, startIndex, endIndex, padTop, padBottom };
}

/**
 * 会場の名簿アイテムが1つでもあれば、この段は仮想化しない。
 * 席番号が -1（席に結びつかない会場アイテム）でも会場の段と見る。
 * @param {unknown[]} items
 * @returns {boolean}
 */
export function laneItemsLookLikeVenue(items) {
  if (!Array.isArray(items)) return false;
  for (const it of items) {
    const raw = /** @type {any} */ (it) && /** @type {any} */ (it)._venueSeatIndex;
    if (raw == null || raw === '') continue;
    if (Number.isInteger(Number(raw))) return true;
  }
  return false;
}


/**
 * 窓描画中の段で、スクロールすれば届く人数の下限（最終行は欠けていても1人と見る）。
 * DOM の枚数は窓の分だけでもよい。
 * @param {{ width: number, scrollHeight: number, padTop?: number, padBottom?: number, domTiles?: number }} input
 * @returns {number}
 */
export function reachableCountFromLaneMetrics(input) {
  const src = /** @type {{ width?: number, scrollHeight?: number, padTop?: number, padBottom?: number, domTiles?: number }} */ (input && typeof input === 'object' ? input : {});
  const domTiles = Math.max(0, Math.floor(Number(src.domTiles) || 0));
  const padTop = Math.max(0, Number(src.padTop) || 0);
  const padBottom = Math.max(0, Number(src.padBottom) || 0);
  const scrollHeight = Math.max(0, Number(src.scrollHeight) || 0);
  const width = Number(src.width);
  if (!(padTop > 0 || padBottom > 0) || !Number.isFinite(width) || width <= 0 || scrollHeight <= 0) {
    return domTiles;
  }
  const cols = colsForWidth(width);
  const rows = Math.max(0, Math.round(scrollHeight / VIRTUAL_FACE_ROW_H));
  if (rows <= 0) return domTiles;
  return Math.max(domTiles, (rows - 1) * cols + 1);
}
