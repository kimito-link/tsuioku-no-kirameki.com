import { describe, it, expect } from 'vitest';
import {
  venueRootVisibilityAction,
  VENUE_WATCH_KEY_LOSS_CLOSE_MS,
} from './venueWatchPageVisibility.js';

describe('VENUE_WATCH_KEY_LOSS_CLOSE_MS', () => {
  it('既定値は 2500 である', () => {
    expect(VENUE_WATCH_KEY_LOSS_CLOSE_MS).toBe(2500);
  });
});

describe('venueRootVisibilityAction: shown が厳密に true の場合', () => {
  it('最小入力で hideRoot:false / closeVenue:false を返す', () => {
    expect(venueRootVisibilityAction({ shown: true })).toEqual({
      hideRoot: false,
      closeVenue: false,
    });
  });

  it('venueOpen:true かつ missingMs が巨大でも closeVenue:false のままである', () => {
    expect(
      venueRootVisibilityAction({
        shown: true,
        venueOpen: true,
        missingMs: 999999999,
        closeAfterMs: 0,
      }),
    ).toEqual({ hideRoot: false, closeVenue: false });
  });

  it('missingMs / closeAfterMs が異常値でも shown:true が優先される', () => {
    expect(
      venueRootVisibilityAction({
        shown: true,
        venueOpen: true,
        missingMs: Number.NaN,
        closeAfterMs: Number.NaN,
      }),
    ).toEqual({ hideRoot: false, closeVenue: false });
    expect(
      venueRootVisibilityAction({
        shown: true,
        venueOpen: false,
        missingMs: 'abc',
        closeAfterMs: '😀',
      }),
    ).toEqual({ hideRoot: false, closeVenue: false });
    expect(
      venueRootVisibilityAction({
        shown: true,
        venueOpen: true,
        missingMs: Infinity,
        closeAfterMs: Infinity,
      }),
    ).toEqual({ hideRoot: false, closeVenue: false });
  });

  it('shown:true のとき他のプロパティが無くても投げない', () => {
    expect(venueRootVisibilityAction({ shown: true, venueOpen: undefined, missingMs: undefined })).toEqual({
      hideRoot: false,
      closeVenue: false,
    });
  });
});

describe('venueRootVisibilityAction: shown の厳密な true 判定', () => {
  it.each([
    ['文字列 "true"', 'true'],
    ['数値 1', 1],
    ['文字列 "1"', '1'],
    ['空文字', ''],
    ['全角 "ｔｒｕｅ"', 'ｔｒｕｅ'],
    ['絵文字 "✅"', '✅'],
    ['オブジェクト {}', {}],
    ['配列 [true]', [true]],
    ['null', null],
    ['undefined', undefined],
    ['false', false],
    ['0', 0],
    ['NaN', Number.NaN],
  ])('shown が %s の場合は true 扱いせず hideRoot:true になる', (_label, shown) => {
    expect(
      venueRootVisibilityAction({ shown, venueOpen: false, missingMs: 0 }),
    ).toEqual({ hideRoot: true, closeVenue: false });
  });

  it('shown が "true" でも venueOpen と経過時間が満たされれば closeVenue:true になる（shown として扱われない証拠）', () => {
    expect(
      venueRootVisibilityAction({ shown: 'true', venueOpen: true, missingMs: 2500 }),
    ).toEqual({ hideRoot: true, closeVenue: true });
    expect(
      venueRootVisibilityAction({ shown: 1, venueOpen: true, missingMs: 2500 }),
    ).toEqual({ hideRoot: true, closeVenue: true });
  });
});

describe('venueRootVisibilityAction: args が null / undefined / 異常な場合', () => {
  it.each([
    ['null', null],
    ['undefined', undefined],
    ['空オブジェクト {}', {}],
    ['空文字 ""', ''],
    ['数値 0', 0],
    ['数値 123', 123],
    ['false', false],
    ['文字列 "synthetic"', 'synthetic'],
    ['絵文字 "🎪"', '🎪'],
    ['配列 []', []],
  ])('args が %s でも投げず { hideRoot:true, closeVenue:false } を返す', (_label, args) => {
    expect(() => venueRootVisibilityAction(args)).not.toThrow();
    expect(venueRootVisibilityAction(args)).toEqual({
      hideRoot: true,
      closeVenue: false,
    });
  });

  it('引数なしでも投げない', () => {
    expect(() => venueRootVisibilityAction()).not.toThrow();
    expect(venueRootVisibilityAction()).toEqual({
      hideRoot: true,
      closeVenue: false,
    });
  });
});

describe('venueRootVisibilityAction: 既定の closeAfterMs (2500) と境界値', () => {
  it('missingMs 2499 は false、2500 は true、2501 は true', () => {
    const base = { shown: false, venueOpen: true };
    expect(venueRootVisibilityAction({ ...base, missingMs: 2499 })).toEqual({
      hideRoot: true,
      closeVenue: false,
    });
    expect(venueRootVisibilityAction({ ...base, missingMs: 2500 })).toEqual({
      hideRoot: true,
      closeVenue: true,
    });
    expect(venueRootVisibilityAction({ ...base, missingMs: 2501 })).toEqual({
      hideRoot: true,
      closeVenue: true,
    });
  });

  it('missingMs 2499.999 は false、2500.0 は true', () => {
    const base = { shown: false, venueOpen: true };
    expect(venueRootVisibilityAction({ ...base, missingMs: 2499.999 }).closeVenue).toBe(false);
    expect(venueRootVisibilityAction({ ...base, missingMs: 2500.0 }).closeVenue).toBe(true);
  });

  it('missingMs 0 / 負数 / -0 は既定値では false', () => {
    const base = { shown: false, venueOpen: true };
    expect(venueRootVisibilityAction({ ...base, missingMs: 0 }).closeVenue).toBe(false);
    expect(venueRootVisibilityAction({ ...base, missingMs: -0 }).closeVenue).toBe(false);
    expect(venueRootVisibilityAction({ ...base, missingMs: -1 }).closeVenue).toBe(false);
    expect(venueRootVisibilityAction({ ...base, missingMs: -2500 }).closeVenue).toBe(false);
  });

  it('closeAfterMs を明示的に undefined にしても既定値が使われる', () => {
    const base = { shown: false, venueOpen: true, closeAfterMs: undefined };
    expect(venueRootVisibilityAction({ ...base, missingMs: 2499 }).closeVenue).toBe(false);
    expect(venueRootVisibilityAction({ ...base, missingMs: 2500 }).closeVenue).toBe(true);
  });

  it('shown が false で venueOpen が false ならどれだけ経っても closeVenue:false で hideRoot:true', () => {
    expect(
      venueRootVisibilityAction({ shown: false, venueOpen: false, missingMs: 1000000 }),
    ).toEqual({ hideRoot: true, closeVenue: false });
  });
});

describe('venueRootVisibilityAction: venueOpen の厳密な true 判定', () => {
  it.each([
    ['文字列 "true"', 'true'],
    ['数値 1', 1],
    ['文字列 "1"', '1'],
    ['空文字', ''],
    ['全角 "ｔｒｕｅ"', 'ｔｒｕｅ'],
    ['絵文字 "🚪"', '🚪'],
    ['オブジェクト {}', {}],
    ['配列 [true]', [true]],
    ['null', null],
    ['undefined', undefined],
    ['false', false],
    ['0', 0],
  ])('venueOpen が %s の場合は true 扱いせず closeVenue:false になる', (_label, venueOpen) => {
    expect(
      venueRootVisibilityAction({ shown: false, venueOpen, missingMs: 999999 }),
    ).toEqual({ hideRoot: true, closeVenue: false });
  });
});

describe('venueRootVisibilityAction: missingMs の変換と有限判定', () => {
  const base = { shown: false, venueOpen: true };

  it('missingMs が undefined / "abc" / NaN は NaN として false', () => {
    expect(venueRootVisibilityAction({ ...base, missingMs: undefined }).closeVenue).toBe(false);
    expect(venueRootVisibilityAction({ ...base, missingMs: 'abc' }).closeVenue).toBe(false);
    expect(venueRootVisibilityAction({ ...base, missingMs: Number.NaN }).closeVenue).toBe(false);
  });

  it('missingMs が null は Number(null)=0 として比べられ、既定値では false', () => {
    expect(venueRootVisibilityAction({ ...base, missingMs: null }).closeVenue).toBe(false);
  });

  it('missingMs が null でも closeAfterMs:0 なら 0 >= 0 で true になる（0 として比べられた証拠）', () => {
    expect(
      venueRootVisibilityAction({ ...base, missingMs: null, closeAfterMs: 0 }).closeVenue,
    ).toBe(true);
  });

  it('missingMs が空文字 "" は Number("")=0 として扱われる', () => {
    expect(venueRootVisibilityAction({ ...base, missingMs: '' }).closeVenue).toBe(false);
    expect(
      venueRootVisibilityAction({ ...base, missingMs: '', closeAfterMs: 0 }).closeVenue,
    ).toBe(true);
  });

  it('missingMs が文字列数値 "2500" は 2500 として扱われる', () => {
    expect(venueRootVisibilityAction({ ...base, missingMs: '2500' }).closeVenue).toBe(true);
    expect(venueRootVisibilityAction({ ...base, missingMs: '2499' }).closeVenue).toBe(false);
    expect(venueRootVisibilityAction({ ...base, missingMs: ' 2500 ' }).closeVenue).toBe(true);
  });

  it('missingMs が全角数字 "２５００" は NaN として false', () => {
    expect(venueRootVisibilityAction({ ...base, missingMs: '２５００' }).closeVenue).toBe(false);
  });

  it('missingMs が絵文字 "⏰" / "2500🎉" は NaN として false', () => {
    expect(venueRootVisibilityAction({ ...base, missingMs: '⏰' }).closeVenue).toBe(false);
    expect(venueRootVisibilityAction({ ...base, missingMs: '2500🎉' }).closeVenue).toBe(false);
  });

  it('missingMs が Infinity / -Infinity は有限でないため false', () => {
    expect(venueRootVisibilityAction({ ...base, missingMs: Infinity }).closeVenue).toBe(false);
    expect(venueRootVisibilityAction({ ...base, missingMs: -Infinity }).closeVenue).toBe(false);
    expect(venueRootVisibilityAction({ ...base, missingMs: 'Infinity' }).closeVenue).toBe(false);
  });

  it('missingMs が巨大な有限値は true になる', () => {
    expect(venueRootVisibilityAction({ ...base, missingMs: Number.MAX_SAFE_INTEGER }).closeVenue).toBe(true);
    expect(venueRootVisibilityAction({ ...base, missingMs: Number.MAX_VALUE }).closeVenue).toBe(true);
    expect(venueRootVisibilityAction({ ...base, missingMs: 1e308 }).closeVenue).toBe(true);
  });

  it('missingMs が boolean は Number 変換される（true=1 / false=0）', () => {
    expect(
      venueRootVisibilityAction({ ...base, missingMs: true, closeAfterMs: 1 }).closeVenue,
    ).toBe(true);
    expect(
      venueRootVisibilityAction({ ...base, missingMs: true, closeAfterMs: 2 }).closeVenue,
    ).toBe(false);
    expect(
      venueRootVisibilityAction({ ...base, missingMs: false, closeAfterMs: 0 }).closeVenue,
    ).toBe(true);
  });

  it('missingMs が配列は Number 変換される（[]=0 / [2500]=2500 / [1,2]=NaN）', () => {
    expect(
      venueRootVisibilityAction({ ...base, missingMs: [], closeAfterMs: 0 }).closeVenue,
    ).toBe(true);
    expect(venueRootVisibilityAction({ ...base, missingMs: [2500] }).closeVenue).toBe(true);
    expect(venueRootVisibilityAction({ ...base, missingMs: [1, 2] }).closeVenue).toBe(false);
    expect(venueRootVisibilityAction({ ...base, missingMs: {} }).closeVenue).toBe(false);
  });
});

describe('venueRootVisibilityAction: closeAfterMs の変換と既定値へのフォールバック', () => {
  const base = { shown: false, venueOpen: true };

  it('closeAfterMs が文字列 "1000" は 1000 として使われる', () => {
    expect(
      venueRootVisibilityAction({ ...base, missingMs: 999, closeAfterMs: '1000' }).closeVenue,
    ).toBe(false);
    expect(
      venueRootVisibilityAction({ ...base, missingMs: 1000, closeAfterMs: '1000' }).closeVenue,
    ).toBe(true);
    expect(
      venueRootVisibilityAction({ ...base, missingMs: 1001, closeAfterMs: '1000' }).closeVenue,
    ).toBe(true);
  });

  it('closeAfterMs が null は 0 になり、missingMs 0 で true / -1 で false', () => {
    expect(
      venueRootVisibilityAction({ ...base, missingMs: 0, closeAfterMs: null }).closeVenue,
    ).toBe(true);
    expect(
      venueRootVisibilityAction({ ...base, missingMs: -0, closeAfterMs: null }).closeVenue,
    ).toBe(true);
    expect(
      venueRootVisibilityAction({ ...base, missingMs: -1, closeAfterMs: null }).closeVenue,
    ).toBe(false);
  });

  it('closeAfterMs が空文字 "" / 空白 "   " は 0 になる', () => {
    expect(
      venueRootVisibilityAction({ ...base, missingMs: 0, closeAfterMs: '' }).closeVenue,
    ).toBe(true);
    expect(
      venueRootVisibilityAction({ ...base, missingMs: 0, closeAfterMs: '   ' }).closeVenue,
    ).toBe(true);
    expect(
      venueRootVisibilityAction({ ...base, missingMs: -1, closeAfterMs: '' }).closeVenue,
    ).toBe(false);
  });

  it.each([
    ['undefined', undefined],
    ['NaN', Number.NaN],
    ['文字列 "abc"', 'abc'],
    ['Infinity', Infinity],
    ['-Infinity', -Infinity],
    ['文字列 "Infinity"', 'Infinity'],
    ['全角数字 "１０００"', '１０００'],
    ['絵文字 "🎉"', '🎉'],
    ['オブジェクト {}', {}],
  ])('closeAfterMs が %s の場合は既定値 2500 に戻る', (_label, closeAfterMs) => {
    expect(
      venueRootVisibilityAction({ ...base, missingMs: 2499, closeAfterMs }).closeVenue,
    ).toBe(false);
    expect(
      venueRootVisibilityAction({ ...base, missingMs: 2500, closeAfterMs }).closeVenue,
    ).toBe(true);
  });

  it('closeAfterMs が負数なら missingMs 0 でも true になる', () => {
    expect(
      venueRootVisibilityAction({ ...base, missingMs: 0, closeAfterMs: -100 }).closeVenue,
    ).toBe(true);
    expect(
      venueRootVisibilityAction({ ...base, missingMs: -101, closeAfterMs: -100 }).closeVenue,
    ).toBe(false);
    expect(
      venueRootVisibilityAction({ ...base, missingMs: -100, closeAfterMs: -100 }).closeVenue,
    ).toBe(true);
  });

  it('closeAfterMs が小数 100.5 の境界を確認する', () => {
    expect(
      venueRootVisibilityAction({ ...base, missingMs: 100, closeAfterMs: 100.5 }).closeVenue,
    ).toBe(false);
    expect(
      venueRootVisibilityAction({ ...base, missingMs: 100.5, closeAfterMs: 100.5 }).closeVenue,
    ).toBe(true);
    expect(
      venueRootVisibilityAction({ ...base, missingMs: 101, closeAfterMs: 100.5 }).closeVenue,
    ).toBe(true);
  });

  it('closeAfterMs が巨大値の場合は同値未満は false、同値は true、Infinity の missingMs は有限でないため false', () => {
    const huge = 1e12;
    expect(
      venueRootVisibilityAction({ ...base, missingMs: huge - 1, closeAfterMs: huge }).closeVenue,
    ).toBe(false);
    expect(
      venueRootVisibilityAction({ ...base, missingMs: huge, closeAfterMs: huge }).closeVenue,
    ).toBe(true);
    expect(
      venueRootVisibilityAction({ ...base, missingMs: Infinity, closeAfterMs: huge }).closeVenue,
    ).toBe(false);
    expect(
      venueRootVisibilityAction({
        ...base,
        missingMs: Number.MAX_SAFE_INTEGER,
        closeAfterMs: Number.MAX_SAFE_INTEGER,
      }).closeVenue,
    ).toBe(true);
  });

  it('closeAfterMs が boolean は Number 変換される（true=1 / false=0）', () => {
    expect(
      venueRootVisibilityAction({ ...base, missingMs: 1, closeAfterMs: true }).closeVenue,
    ).toBe(true);
    expect(
      venueRootVisibilityAction({ ...base, missingMs: 0, closeAfterMs: true }).closeVenue,
    ).toBe(false);
    expect(
      venueRootVisibilityAction({ ...base, missingMs: 0, closeAfterMs: false }).closeVenue,
    ).toBe(true);
  });
});

describe('venueRootVisibilityAction: hideRoot の不変条件と戻り値の形', () => {
  it('shown が true でない限り hideRoot は常に true（closeVenue の成否によらない）', () => {
    const cases = [
      { shown: false, venueOpen: true, missingMs: 2500 },
      { shown: false, venueOpen: true, missingMs: 0 },
      { shown: false, venueOpen: false, missingMs: 999999 },
      { shown: undefined, venueOpen: true, missingMs: 'abc' },
      { shown: null, venueOpen: true, missingMs: null, closeAfterMs: null },
      { shown: 'ｔｒｕｅ', venueOpen: true, missingMs: 2500, closeAfterMs: '１０００' },
    ];
    for (const args of cases) {
      expect(venueRootVisibilityAction(args).hideRoot).toBe(true);
    }
  });

  it('戻り値は hideRoot と closeVenue の boolean 2キーだけを持つ', () => {
    const result = venueRootVisibilityAction({
      shown: false,
      venueOpen: true,
      missingMs: 2500,
      closeAfterMs: 2500,
    });
    expect(Object.keys(result).sort()).toEqual(['closeVenue', 'hideRoot']);
    expect(typeof result.hideRoot).toBe('boolean');
    expect(typeof result.closeVenue).toBe('boolean');
  });

  it('余分なプロパティが args にあっても無視される', () => {
    expect(
      venueRootVisibilityAction({
        shown: false,
        venueOpen: true,
        missingMs: 2500,
        closeAfterMs: 2500,
        syntheticExtra: '合成データ🎈',
        another: 12345,
      }),
    ).toEqual({ hideRoot: true, closeVenue: true });
  });
});