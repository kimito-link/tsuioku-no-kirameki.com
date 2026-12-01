import { describe, it, expect } from 'vitest';
import {
  colsForWidth,
  gridMetrics,
  visibleRange,
  laneItemsLookLikeVenue,
  reachableCountFromLaneMetrics,
  VIRTUAL_FACE_MIN_TILES,
  VIRTUAL_FACE_ROW_H,
} from './virtualFaceGrid.js';

describe('virtualFaceGrid — 見える行の計算', () => {
  it('幅から列数を出す（52+6）', () => {
    expect(colsForWidth(0)).toBe(1);
    expect(colsForWidth(52)).toBe(1);
    expect(colsForWidth(109)).toBe(1);
    expect(colsForWidth(110)).toBe(2);
    expect(colsForWidth(360)).toBe(6);
  });

  it('人数が増えても高さは行数×行高で、列は幅だけ', () => {
    const m = gridMetrics(1000, 360);
    expect(m.cols).toBe(6);
    expect(m.rows).toBe(Math.ceil(1000 / 6));
    expect(m.totalHeight).toBe(m.rows * VIRTUAL_FACE_ROW_H);
  });

  it('見える範囲は行の先頭から行の末尾（途中列で切らない）', () => {
    const r = visibleRange({
      scrollTop: 0,
      viewHeight: 220,
      itemCount: 1000,
      cols: 6,
      rowH: 58,
      overscanRows: 3,
    });
    expect(r.startIndex).toBe(0);
    expect(r.startIndex % 6).toBe(0);
    expect(r.endIndex % 6).toBe(0);
    expect(r.endIndex).toBeLessThan(1000);
    expect(r.endIndex).toBeGreaterThan(20);
    expect(r.padTop).toBe(0);
  });

  it('スクロールすると開始行がずれ、余白で高さを保つ', () => {
    const r = visibleRange({
      scrollTop: 58 * 10,
      viewHeight: 220,
      itemCount: 1000,
      cols: 6,
      rowH: 58,
      overscanRows: 3,
    });
    expect(r.startRow).toBe(7); // 10-3
    expect(r.startIndex).toBe(7 * 6);
    expect(r.padTop).toBe(7 * 58);
    expect(r.padTop + r.padBottom + (r.endRow - r.startRow + 1) * 58).toBe(Math.ceil(1000 / 6) * 58);
  });

  it('名簿は減らさない（endIndex は itemCount を超えない・0 人でも壊れない）', () => {
    const z = visibleRange({ scrollTop: 0, viewHeight: 100, itemCount: 0, cols: 6, rowH: 58 });
    expect(z).toEqual({ startRow: 0, endRow: 0, startIndex: 0, endIndex: 0, padTop: 0, padBottom: 0 });
    const r = visibleRange({ scrollTop: 99999, viewHeight: 200, itemCount: 10, cols: 6, rowH: 58, overscanRows: 3 });
    expect(r.endIndex).toBe(10);
    expect(r.startIndex).toBeLessThanOrEqual(r.endIndex);
  });

  it('会場の席番号がある段は対象外', () => {
    expect(laneItemsLookLikeVenue([])).toBe(false);
    expect(laneItemsLookLikeVenue([{ title: 'a' }])).toBe(false);
    expect(laneItemsLookLikeVenue([{ _venueSeatIndex: -1 }, { title: 'a' }])).toBe(false);
    expect(laneItemsLookLikeVenue([{ _venueSeatIndex: 0 }])).toBe(true);
    expect(VIRTUAL_FACE_MIN_TILES).toBe(49);
  });

  it('窓描画中でも、届く人数は DOM 枚数より名簿に近い', () => {
    expect(reachableCountFromLaneMetrics({ width: 360, scrollHeight: 0, domTiles: 40 })).toBe(40);
    const cols = colsForWidth(360);
    const n = 628;
    const { rows, totalHeight } = gridMetrics(n, 360);
    const reach = reachableCountFromLaneMetrics({
      width: 360,
      scrollHeight: totalHeight,
      padTop: 0,
      padBottom: (rows - 8) * VIRTUAL_FACE_ROW_H,
      domTiles: 8 * cols,
    });
    expect(reach).toBeGreaterThanOrEqual(n - (cols - 1));
    expect(reach).toBeLessThanOrEqual(rows * cols);
  });
});
