import { describe, it, expect } from 'vitest';
import {
  VIRTUAL_FACE_CELL_W,
  VIRTUAL_FACE_GAP,
  VIRTUAL_FACE_ROW_H,
  VIRTUAL_FACE_OVERSCAN_ROWS,
  VIRTUAL_FACE_MIN_TILES,
  colsForWidth,
  gridMetrics,
  visibleRange,
  laneItemsLookLikeVenue,
  reachableCountFromLaneMetrics,
} from './virtualFaceGrid.js';

describe('constants', () => {
  it('公開定数が実装どおりである', () => {
    expect(VIRTUAL_FACE_CELL_W).toBe(52);
    expect(VIRTUAL_FACE_GAP).toBe(6);
    expect(VIRTUAL_FACE_ROW_H).toBe(58);
    expect(VIRTUAL_FACE_OVERSCAN_ROWS).toBe(3);
    expect(VIRTUAL_FACE_MIN_TILES).toBe(49);
  });
});

describe('colsForWidth', () => {
  it('既定のセル幅 52 / gap 6 で境界を判定する', () => {
    expect(colsForWidth(0)).toBe(1);
    expect(colsForWidth(1)).toBe(1);
    expect(colsForWidth(52)).toBe(1);
    expect(colsForWidth(57)).toBe(1);
    expect(colsForWidth(58)).toBe(1);
    expect(colsForWidth(109)).toBe(1);
    expect(colsForWidth(110)).toBe(2);
    expect(colsForWidth(167)).toBe(2);
    expect(colsForWidth(168)).toBe(3);
    expect(colsForWidth(580)).toBe(10);
    expect(colsForWidth(5800)).toBe(100);
  });

  it('有限で正でない width はすべて 1 になる', () => {
    expect(colsForWidth(-5)).toBe(1);
    expect(colsForWidth(-0.1)).toBe(1);
    expect(colsForWidth(NaN)).toBe(1);
    expect(colsForWidth(Infinity)).toBe(1);
    expect(colsForWidth(-Infinity)).toBe(1);
    expect(colsForWidth(null)).toBe(1);
    expect(colsForWidth(undefined)).toBe(1);
    expect(colsForWidth('')).toBe(1);
    expect(colsForWidth('   ')).toBe(1);
    expect(colsForWidth('abc')).toBe(1);
    expect(colsForWidth(false)).toBe(1);
    expect(colsForWidth(true)).toBe(1);
    expect(colsForWidth([])).toBe(1);
    expect(colsForWidth({})).toBe(1);
  });

  it('数値文字列は Number 化されて判定される', () => {
    expect(colsForWidth('116')).toBe(2);
    expect(colsForWidth('110')).toBe(2);
    expect(colsForWidth('109')).toBe(1);
    expect(colsForWidth(' 110 ')).toBe(2);
    expect(colsForWidth([110])).toBe(2);
  });

  it('全角文字・絵文字の文字列は NaN 扱いで 1 になる', () => {
    expect(colsForWidth('１１６')).toBe(1);
    expect(colsForWidth('😀')).toBe(1);
    expect(colsForWidth('１１０ｐｘ')).toBe(1);
  });

  it('opts で cellW / gap を差し替えられる', () => {
    expect(colsForWidth(100, { cellW: 10, gap: 0 })).toBe(10);
    expect(colsForWidth(99, { cellW: 10, gap: 0 })).toBe(9);
    expect(colsForWidth(110, { gap: 0 })).toBe(2);
    expect(colsForWidth(103, { gap: 0 })).toBe(1);
    expect(colsForWidth(104, { gap: 0 })).toBe(2);
    expect(colsForWidth(110, { cellW: 110, gap: 0 })).toBe(1);
    expect(colsForWidth(220, { cellW: 110, gap: 0 })).toBe(2);
  });

  it('opts が null / undefined / 空でも既定値に落ちる', () => {
    expect(colsForWidth(110, null)).toBe(2);
    expect(colsForWidth(110, undefined)).toBe(2);
    expect(colsForWidth(110, {})).toBe(2);
    expect(colsForWidth(110, { cellW: null, gap: null })).toBe(2);
    expect(colsForWidth(110, { cellW: undefined, gap: undefined })).toBe(2);
  });

  it('巨大な width でも floor で列数を返す', () => {
    expect(colsForWidth(58000)).toBe(1000);
    // floor((width + 6) / 58)。1000 列の境は 57994
    expect(colsForWidth(57994)).toBe(1000);
    expect(colsForWidth(57993)).toBe(999);
  });
});

describe('gridMetrics', () => {
  it('基本ケース', () => {
    expect(gridMetrics(7, 110)).toEqual({
      cols: 2,
      rows: 4,
      rowH: 58,
      totalHeight: 232,
    });
    expect(gridMetrics(1, 52)).toEqual({
      cols: 1,
      rows: 1,
      rowH: 58,
      totalHeight: 58,
    });
    expect(gridMetrics(2, 52)).toEqual({
      cols: 1,
      rows: 2,
      rowH: 58,
      totalHeight: 116,
    });
    expect(gridMetrics(100, 110)).toEqual({
      cols: 2,
      rows: 50,
      rowH: 58,
      totalHeight: 2900,
    });
  });

  it('n が正でない / 有限でない場合は 0 件として扱うが cols は width から出す', () => {
    expect(gridMetrics(-3, 110)).toEqual({
      cols: 2,
      rows: 0,
      rowH: 58,
      totalHeight: 0,
    });
    expect(gridMetrics(0, 110)).toEqual({
      cols: 2,
      rows: 0,
      rowH: 58,
      totalHeight: 0,
    });
    expect(gridMetrics(null, 110)).toEqual({
      cols: 2,
      rows: 0,
      rowH: 58,
      totalHeight: 0,
    });
    expect(gridMetrics(undefined, 110)).toEqual({
      cols: 2,
      rows: 0,
      rowH: 58,
      totalHeight: 0,
    });
    expect(gridMetrics('', 110)).toEqual({
      cols: 2,
      rows: 0,
      rowH: 58,
      totalHeight: 0,
    });
    expect(gridMetrics('abc', 110)).toEqual({
      cols: 2,
      rows: 0,
      rowH: 58,
      totalHeight: 0,
    });
    expect(gridMetrics(NaN, 110)).toEqual({
      cols: 2,
      rows: 0,
      rowH: 58,
      totalHeight: 0,
    });
    expect(gridMetrics(Infinity, 110)).toEqual({
      cols: 2,
      rows: 0,
      rowH: 58,
      totalHeight: 0,
    });
    expect(gridMetrics('😀', 110)).toEqual({
      cols: 2,
      rows: 0,
      rowH: 58,
      totalHeight: 0,
    });
    expect(gridMetrics('７', 110)).toEqual({
      cols: 2,
      rows: 0,
      rowH: 58,
      totalHeight: 0,
    });
  });

  it('n は floor され、0.5 のような 1 未満の正数は 0 件になる', () => {
    expect(gridMetrics(2.9, 52, { rowH: 10 })).toEqual({
      cols: 1,
      rows: 2,
      rowH: 10,
      totalHeight: 20,
    });
    expect(gridMetrics(0.5, 110)).toEqual({
      cols: 2,
      rows: 0,
      rowH: 58,
      totalHeight: 0,
    });
    expect(gridMetrics(0.9, 110)).toEqual({
      cols: 2,
      rows: 0,
      rowH: 58,
      totalHeight: 0,
    });
    expect(gridMetrics(1.1, 110)).toEqual({
      cols: 2,
      rows: 1,
      rowH: 58,
      totalHeight: 58,
    });
  });

  it('n の数値文字列は Number 化される', () => {
    expect(gridMetrics('7', 110)).toEqual({
      cols: 2,
      rows: 4,
      rowH: 58,
      totalHeight: 232,
    });
  });

  it('width が不正なら cols は 1 になる', () => {
    expect(gridMetrics(7, 0)).toEqual({
      cols: 1,
      rows: 7,
      rowH: 58,
      totalHeight: 406,
    });
    expect(gridMetrics(7, null)).toEqual({
      cols: 1,
      rows: 7,
      rowH: 58,
      totalHeight: 406,
    });
    expect(gridMetrics(7, '😀')).toEqual({
      cols: 1,
      rows: 7,
      rowH: 58,
      totalHeight: 406,
    });
  });

  it('rowH は opts で差し替えられ、null のときだけ既定値に落ちる', () => {
    expect(gridMetrics(4, 110, { rowH: 10 })).toEqual({
      cols: 2,
      rows: 2,
      rowH: 10,
      totalHeight: 20,
    });
    expect(gridMetrics(4, 110, { rowH: null })).toEqual({
      cols: 2,
      rows: 2,
      rowH: 58,
      totalHeight: 116,
    });
    expect(gridMetrics(4, 110, { rowH: 0 })).toEqual({
      cols: 2,
      rows: 2,
      rowH: 0,
      totalHeight: 0,
    });
    expect(gridMetrics(4, 110, null)).toEqual({
      cols: 2,
      rows: 2,
      rowH: 58,
      totalHeight: 116,
    });
  });

  it('cellW / gap の opts は cols に伝播する', () => {
    expect(gridMetrics(10, 100, { cellW: 10, gap: 0, rowH: 5 })).toEqual({
      cols: 10,
      rows: 1,
      rowH: 5,
      totalHeight: 5,
    });
  });

  it('巨大な n でも計算できる', () => {
    expect(gridMetrics(1000000, 110)).toEqual({
      cols: 2,
      rows: 500000,
      rowH: 58,
      totalHeight: 29000000,
    });
  });
});

describe('visibleRange', () => {
  it('仕様例: 中ほどをスクロールした範囲', () => {
    expect(
      visibleRange({
        scrollTop: 580,
        viewHeight: 116,
        itemCount: 100,
        cols: 2,
        rowH: 58,
      }),
    ).toEqual({
      startRow: 7,
      endRow: 15,
      startIndex: 14,
      endIndex: 32,
      padTop: 406,
      padBottom: 1972,
    });
  });

  it('仕様例: 末尾を超えてスクロールすると最終行に張り付く', () => {
    expect(
      visibleRange({
        scrollTop: 99999,
        viewHeight: 10,
        itemCount: 5,
        cols: 2,
        rowH: 58,
        overscanRows: 0,
      }),
    ).toEqual({
      startRow: 2,
      endRow: 2,
      startIndex: 4,
      endIndex: 5,
      padTop: 116,
      padBottom: 0,
    });
  });

  it('itemCount が 0 なら入力によらず全部 0', () => {
    const zero = {
      startRow: 0,
      endRow: 0,
      startIndex: 0,
      endIndex: 0,
      padTop: 0,
      padBottom: 0,
    };
    expect(
      visibleRange({ scrollTop: 580, viewHeight: 116, itemCount: 0, cols: 2, rowH: 58 }),
    ).toEqual(zero);
    expect(
      visibleRange({ scrollTop: 0, viewHeight: 0, itemCount: -5, cols: 2, rowH: 58 }),
    ).toEqual(zero);
    expect(visibleRange({})).toEqual(zero);
    expect(visibleRange(null)).toEqual(zero);
    expect(visibleRange(undefined)).toEqual(zero);
    expect(
      visibleRange({ scrollTop: 100, viewHeight: 100, itemCount: '😀', cols: 2, rowH: 58 }),
    ).toEqual(zero);
    expect(
      visibleRange({ scrollTop: 100, viewHeight: 100, itemCount: '', cols: 2, rowH: 58 }),
    ).toEqual(zero);
  });

  it('先頭では overscan が 0 側にクランプされる', () => {
    expect(
      visibleRange({ scrollTop: 0, viewHeight: 58, itemCount: 10, cols: 2, rowH: 58 }),
    ).toEqual({
      startRow: 0,
      endRow: 4,
      startIndex: 0,
      endIndex: 10,
      padTop: 0,
      padBottom: 0,
    });
    expect(
      visibleRange({
        scrollTop: 0,
        viewHeight: 58,
        itemCount: 10,
        cols: 2,
        rowH: 58,
        overscanRows: 0,
      }),
    ).toEqual({
      startRow: 0,
      endRow: 1,
      startIndex: 0,
      endIndex: 4,
      padTop: 0,
      padBottom: 174,
    });
  });

  it('overscanRows: 0 で 1 行ちょうどを見る', () => {
    expect(
      visibleRange({
        scrollTop: 58,
        viewHeight: 58,
        itemCount: 10,
        cols: 2,
        rowH: 58,
        overscanRows: 0,
      }),
    ).toEqual({
      startRow: 1,
      endRow: 2,
      startIndex: 2,
      endIndex: 6,
      padTop: 58,
      padBottom: 116,
    });
  });

  it('負の scrollTop は 0 として扱われる', () => {
    expect(
      visibleRange({
        scrollTop: -100,
        viewHeight: 58,
        itemCount: 10,
        cols: 2,
        rowH: 58,
        overscanRows: 0,
      }),
    ).toEqual({
      startRow: 0,
      endRow: 1,
      startIndex: 0,
      endIndex: 4,
      padTop: 0,
      padBottom: 174,
    });
  });

  it('viewHeight が 0 でも visibleRows は最低 1 行になる', () => {
    expect(
      visibleRange({
        scrollTop: 0,
        viewHeight: 0,
        itemCount: 1,
        cols: 2,
        rowH: 58,
        overscanRows: 0,
      }),
    ).toEqual({
      startRow: 0,
      endRow: 0,
      startIndex: 0,
      endIndex: 1,
      padTop: 0,
      padBottom: 0,
    });
  });

  it('viewHeight が大きいと末尾まで届く', () => {
    expect(
      visibleRange({ scrollTop: 0, viewHeight: 580, itemCount: 10, cols: 2, rowH: 58 }),
    ).toEqual({
      startRow: 0,
      endRow: 4,
      startIndex: 0,
      endIndex: 10,
      padTop: 0,
      padBottom: 0,
    });
  });

  it('overscanRows は floor され、負数は 0、null は既定 3 になる', () => {
    expect(
      visibleRange({
        scrollTop: 580,
        viewHeight: 116,
        itemCount: 100,
        cols: 2,
        rowH: 58,
        overscanRows: 2.9,
      }),
    ).toEqual({
      startRow: 8,
      endRow: 14,
      startIndex: 16,
      endIndex: 30,
      padTop: 464,
      padBottom: 2030,
    });
    expect(
      visibleRange({
        scrollTop: 58,
        viewHeight: 58,
        itemCount: 10,
        cols: 2,
        rowH: 58,
        overscanRows: -2,
      }),
    ).toEqual({
      startRow: 1,
      endRow: 2,
      startIndex: 2,
      endIndex: 6,
      padTop: 58,
      padBottom: 116,
    });
    expect(
      visibleRange({
        scrollTop: 580,
        viewHeight: 116,
        itemCount: 100,
        cols: 2,
        rowH: 58,
        overscanRows: null,
      }),
    ).toEqual({
      startRow: 7,
      endRow: 15,
      startIndex: 14,
      endIndex: 32,
      padTop: 406,
      padBottom: 1972,
    });
    expect(
      visibleRange({
        scrollTop: 580,
        viewHeight: 116,
        itemCount: 100,
        cols: 2,
        rowH: 58,
        overscanRows: '2',
      }),
    ).toEqual({
      startRow: 8,
      endRow: 14,
      startIndex: 16,
      endIndex: 30,
      padTop: 464,
      padBottom: 2030,
    });
  });

  it('cols / rowH / itemCount の異常入力を正規化する', () => {
    // cols 0 は 1 に、rowH 0 は既定 58 に、itemCount 5.9 は 5 に落ちる
    expect(
      visibleRange({
        scrollTop: 0,
        viewHeight: 58,
        itemCount: 5.9,
        cols: 0,
        rowH: 0,
        overscanRows: 0,
      }),
    ).toEqual({
      startRow: 0,
      endRow: 1,
      startIndex: 0,
      endIndex: 2,
      padTop: 0,
      padBottom: 174,
    });
    // cols 2.9 は 2 に floor される
    expect(
      visibleRange({
        scrollTop: 0,
        viewHeight: 58,
        itemCount: 10,
        cols: 2.9,
        rowH: 58,
        overscanRows: 0,
      }),
    ).toEqual({
      startRow: 0,
      endRow: 1,
      startIndex: 0,
      endIndex: 4,
      padTop: 0,
      padBottom: 174,
    });
    // itemCount の数値文字列は使える
    expect(
      visibleRange({
        scrollTop: 0,
        viewHeight: 58,
        itemCount: '10',
        cols: '2',
        rowH: 58,
        overscanRows: 0,
      }),
    ).toEqual({
      startRow: 0,
      endRow: 1,
      startIndex: 0,
      endIndex: 4,
      padTop: 0,
      padBottom: 174,
    });
  });

  it('カスタム rowH / cols でも行単位で計算する', () => {
    expect(
      visibleRange({
        scrollTop: 25,
        viewHeight: 20,
        itemCount: 20,
        cols: 4,
        rowH: 10,
        overscanRows: 1,
      }),
    ).toEqual({
      startRow: 1,
      endRow: 4,
      startIndex: 4,
      endIndex: 20,
      padTop: 10,
      padBottom: 0,
    });
    expect(
      visibleRange({
        scrollTop: 116,
        viewHeight: 58,
        itemCount: 9,
        cols: 3,
        rowH: 58,
        overscanRows: 0,
      }),
    ).toEqual({
      startRow: 2,
      endRow: 2,
      startIndex: 6,
      endIndex: 9,
      padTop: 116,
      padBottom: 0,
    });
  });

  it('巨大な itemCount / scrollTop でも最終行に収まる', () => {
    expect(
      visibleRange({
        scrollTop: 5800000,
        viewHeight: 58,
        itemCount: 1000000,
        cols: 2,
        rowH: 58,
        overscanRows: 0,
      }),
    ).toEqual({
      startRow: 100000,
      endRow: 100001,
      startIndex: 200000,
      endIndex: 200004,
      padTop: 5800000,
      padBottom: 23199884,
    });
  });
});

describe('laneItemsLookLikeVenue', () => {
  it('配列でなければ false', () => {
    expect(laneItemsLookLikeVenue(null)).toBe(false);
    expect(laneItemsLookLikeVenue(undefined)).toBe(false);
    expect(laneItemsLookLikeVenue('dummy')).toBe(false);
    expect(laneItemsLookLikeVenue(123)).toBe(false);
    expect(laneItemsLookLikeVenue({})).toBe(false);
    expect(laneItemsLookLikeVenue({ _venueSeatIndex: 3 })).toBe(false);
    expect(laneItemsLookLikeVenue(true)).toBe(false);
  });

  it('空配列・席番号なしの要素だけなら false', () => {
    expect(laneItemsLookLikeVenue([])).toBe(false);
    expect(laneItemsLookLikeVenue([null, undefined, {}])).toBe(false);
    expect(laneItemsLookLikeVenue([{ id: 'dummy-a' }, { name: 'テスト太郎' }])).toBe(false);
    expect(laneItemsLookLikeVenue(['dummy', 42, '😀'])).toBe(false);
  });

  it('_venueSeatIndex が null / undefined / 空文字の要素は数えない', () => {
    expect(laneItemsLookLikeVenue([{ _venueSeatIndex: null }])).toBe(false);
    expect(laneItemsLookLikeVenue([{ _venueSeatIndex: undefined }])).toBe(false);
    expect(laneItemsLookLikeVenue([{ _venueSeatIndex: '' }])).toBe(false);
    expect(
      laneItemsLookLikeVenue([
        { _venueSeatIndex: null },
        { _venueSeatIndex: '' },
        { _venueSeatIndex: undefined },
      ]),
    ).toBe(false);
  });

  it('整数として解釈できる席番号が 1 つでもあれば true', () => {
    expect(laneItemsLookLikeVenue([{ _venueSeatIndex: 0 }])).toBe(true);
    expect(laneItemsLookLikeVenue([{ _venueSeatIndex: 3 }])).toBe(true);
    expect(laneItemsLookLikeVenue([{ _venueSeatIndex: -1 }])).toBe(true);
    expect(laneItemsLookLikeVenue([{ _venueSeatIndex: '3' }])).toBe(true);
    expect(laneItemsLookLikeVenue([{ _venueSeatIndex: '-1' }])).toBe(true);
    expect(laneItemsLookLikeVenue([{ _venueSeatIndex: ' 3 ' }])).toBe(true);
    expect(laneItemsLookLikeVenue([{ _venueSeatIndex: ' ' }])).toBe(true);
    expect(laneItemsLookLikeVenue([{ _venueSeatIndex: true }])).toBe(true);
    expect(laneItemsLookLikeVenue([{ _venueSeatIndex: false }])).toBe(true);
    expect(laneItemsLookLikeVenue([{ _venueSeatIndex: 1000000 }])).toBe(true);
    expect(
      laneItemsLookLikeVenue([{ id: 'dummy-a' }, { _venueSeatIndex: 7 }, { id: 'dummy-b' }]),
    ).toBe(true);
  });

  it('整数として解釈できない席番号だけなら false', () => {
    expect(laneItemsLookLikeVenue([{ _venueSeatIndex: '1.5' }])).toBe(false);
    expect(laneItemsLookLikeVenue([{ _venueSeatIndex: 1.5 }])).toBe(false);
    expect(laneItemsLookLikeVenue([{ _venueSeatIndex: -0.5 }])).toBe(false);
    expect(laneItemsLookLikeVenue([{ _venueSeatIndex: NaN }])).toBe(false);
    expect(laneItemsLookLikeVenue([{ _venueSeatIndex: Infinity }])).toBe(false);
    expect(laneItemsLookLikeVenue([{ _venueSeatIndex: 'abc' }])).toBe(false);
    expect(laneItemsLookLikeVenue([{ _venueSeatIndex: '😀' }])).toBe(false);
    expect(laneItemsLookLikeVenue([{ _venueSeatIndex: '３' }])).toBe(false);
    expect(
      laneItemsLookLikeVenue([{ _venueSeatIndex: '1.5' }, { _venueSeatIndex: 'x' }]),
    ).toBe(false);
  });

  it('小数要素の後に整数要素があれば true', () => {
    expect(
      laneItemsLookLikeVenue([{ _venueSeatIndex: '1.5' }, { _venueSeatIndex: '3' }]),
    ).toBe(true);
  });
});

describe('reachableCountFromLaneMetrics', () => {
  it('仕様例: pad があり scrollHeight から行数を推定する', () => {
    expect(
      reachableCountFromLaneMetrics({ width: 110, scrollHeight: 580, padTop: 58, domTiles: 4 }),
    ).toBe(19);
    expect(
      reachableCountFromLaneMetrics({ width: 110, scrollHeight: 580, padBottom: 58, domTiles: 4 }),
    ).toBe(19);
    expect(
      reachableCountFromLaneMetrics({
        width: 110,
        scrollHeight: 580,
        padTop: 58,
        padBottom: 58,
        domTiles: 4,
      }),
    ).toBe(19);
  });

  it('pad がどちらも 0 なら domTiles をそのまま返す', () => {
    expect(
      reachableCountFromLaneMetrics({ width: 110, scrollHeight: 580, domTiles: 4 }),
    ).toBe(4);
    expect(
      reachableCountFromLaneMetrics({
        width: 110,
        scrollHeight: 580,
        padTop: 0,
        padBottom: 0,
        domTiles: 4,
      }),
    ).toBe(4);
    expect(
      reachableCountFromLaneMetrics({
        width: 110,
        scrollHeight: 580,
        padTop: -58,
        padBottom: 0,
        domTiles: 4,
      }),
    ).toBe(4);
  });

  it('input がオブジェクトでなければ 0', () => {
    expect(reachableCountFromLaneMetrics(null)).toBe(0);
    expect(reachableCountFromLaneMetrics(undefined)).toBe(0);
    expect(reachableCountFromLaneMetrics('dummy')).toBe(0);
    expect(reachableCountFromLaneMetrics(123)).toBe(0);
    expect(reachableCountFromLaneMetrics(true)).toBe(0);
    expect(reachableCountFromLaneMetrics([])).toBe(0);
    expect(reachableCountFromLaneMetrics({})).toBe(0);
  });

  it('width が有限で正でない場合は domTiles を返す', () => {
    const base = { scrollHeight: 580, padTop: 58, domTiles: 4 };
    expect(reachableCountFromLaneMetrics({ ...base, width: 0 })).toBe(4);
    expect(reachableCountFromLaneMetrics({ ...base, width: -110 })).toBe(4);
    expect(reachableCountFromLaneMetrics({ ...base, width: NaN })).toBe(4);
    expect(reachableCountFromLaneMetrics({ ...base, width: Infinity })).toBe(4);
    expect(reachableCountFromLaneMetrics({ ...base, width: '' })).toBe(4);
    expect(reachableCountFromLaneMetrics({ ...base, width: 'abc' })).toBe(4);
    expect(reachableCountFromLaneMetrics({ ...base, width: '😀' })).toBe(4);
    expect(reachableCountFromLaneMetrics({ ...base, width: null })).toBe(4);
    expect(reachableCountFromLaneMetrics({ ...base, width: undefined })).toBe(4);
  });

  it('width の数値文字列は使える', () => {
    expect(
      reachableCountFromLaneMetrics({
        width: '110',
        scrollHeight: 580,
        padTop: 58,
        domTiles: 4,
      }),
    ).toBe(19);
  });

  it('scrollHeight が 0 以下なら domTiles を返す', () => {
    expect(
      reachableCountFromLaneMetrics({ width: 110, scrollHeight: 0, padTop: 58, domTiles: 4 }),
    ).toBe(4);
    expect(
      reachableCountFromLaneMetrics({ width: 110, scrollHeight: -580, padTop: 58, domTiles: 4 }),
    ).toBe(4);
    expect(
      reachableCountFromLaneMetrics({ width: 110, scrollHeight: '', padTop: 58, domTiles: 4 }),
    ).toBe(4);
  });

  it('rows は round(scrollHeight / 58) で、最終行は 1 人と数える', () => {
    // rows = 1 -> (1 - 1) * cols + 1 = 1
    expect(
      reachableCountFromLaneMetrics({ width: 52, scrollHeight: 29, padTop: 1, domTiles: 0 }),
    ).toBe(1);
    // rows = round(87 / 58) = 2, cols = 2 -> 3
    expect(
      reachableCountFromLaneMetrics({ width: 110, scrollHeight: 87, padTop: 1, domTiles: 0 }),
    ).toBe(3);
    expect(
      reachableCountFromLaneMetrics({ width: 110, scrollHeight: 116, padTop: 1, domTiles: 0 }),
    ).toBe(3);
    // rows = round(115 / 58) = 2 -> 3
    expect(
      reachableCountFromLaneMetrics({ width: 110, scrollHeight: 115, padTop: 1, domTiles: 0 }),
    ).toBe(3);
  });

  it('rows が 0 になる小さな scrollHeight では domTiles を返す', () => {
    expect(
      reachableCountFromLaneMetrics({ width: 110, scrollHeight: 28, padTop: 58, domTiles: 4 }),
    ).toBe(4);
    expect(
      reachableCountFromLaneMetrics({ width: 110, scrollHeight: 1, padTop: 58, domTiles: 0 }),
    ).toBe(0);
  });

  it('domTiles が推定値を上回れば domTiles が勝つ', () => {
    expect(
      reachableCountFromLaneMetrics({
        width: 110,
        scrollHeight: 580,
        padTop: 58,
        domTiles: 100,
      }),
    ).toBe(100);
  });

  it('domTiles は floor され負数は 0 になる', () => {
    expect(
      reachableCountFromLaneMetrics({ width: 110, scrollHeight: 580, domTiles: 4.9 }),
    ).toBe(4);
    expect(
      reachableCountFromLaneMetrics({
        width: 110,
        scrollHeight: 580,
        padTop: 58,
        domTiles: -3,
      }),
    ).toBe(19);
    expect(
      reachableCountFromLaneMetrics({
        width: 110,
        scrollHeight: 580,
        padTop: 58,
        domTiles: '7',
      }),
    ).toBe(19);
    expect(
      reachableCountFromLaneMetrics({ width: 0, scrollHeight: 580, domTiles: '7' }),
    ).toBe(7);
    expect(
      reachableCountFromLaneMetrics({ width: 0, scrollHeight: 580, domTiles: '😀' }),
    ).toBe(0);
  });

  it('pad の数値文字列でも窓描画中と判定される', () => {
    expect(
      reachableCountFromLaneMetrics({
        width: 110,
        scrollHeight: 580,
        padTop: '58',
        domTiles: 4,
      }),
    ).toBe(19);
  });

  it('巨大な値でも計算できる', () => {
    // cols = floor((580 + 6) / 58) = 10, rows = round(5800 / 58) = 100 -> 99 * 10 + 1
    expect(
      reachableCountFromLaneMetrics({
        width: 580,
        scrollHeight: 5800,
        padTop: 58,
        domTiles: 4,
      }),
    ).toBe(991);
  });
});
