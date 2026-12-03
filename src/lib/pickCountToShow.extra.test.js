import { describe, it, expect } from 'vitest';
import {
  pickCountToShow,
  recordedCountPaintValue,
  INITIAL_ZERO_SETTLE_GRACE_MS,
} from './pickCountToShow.js';

describe('INITIAL_ZERO_SETTLE_GRACE_MS', () => {
  it('is 4000', () => {
    expect(INITIAL_ZERO_SETTLE_GRACE_MS).toBe(4000);
  });
});

describe('pickCountToShow', () => {
  describe('summary が正のときは summary を優先する', () => {
    it('整数の summary をそのまま返す', () => {
      expect(pickCountToShow(10, 5)).toBe(10);
      expect(pickCountToShow(1, 0)).toBe(1);
      expect(pickCountToShow(100, 999)).toBe(100);
    });

    it('小数の summary は切り捨てる', () => {
      expect(pickCountToShow(10.9, 5)).toBe(10);
      expect(pickCountToShow(10.1, 5)).toBe(10);
      expect(pickCountToShow(1.999, 0)).toBe(1);
      expect(pickCountToShow(0.5 + 0.5, 0)).toBe(1);
    });

    it('0 より大きく 1 未満の summary は切り捨てて 0 になる', () => {
      expect(pickCountToShow(0.9, 5)).toBe(0);
      expect(pickCountToShow(0.1, 5)).toBe(0);
    });

    it('文字列の数値は Number 変換して使う', () => {
      expect(pickCountToShow('12', 0)).toBe(12);
      expect(pickCountToShow('12.8', 0)).toBe(12);
      expect(pickCountToShow('  7  ', 0)).toBe(7);
      expect(pickCountToShow('1e3', 0)).toBe(1000);
      expect(pickCountToShow('0x10', 0)).toBe(16);
      expect(pickCountToShow('+5', 0)).toBe(5);
    });

    it('boolean true は 1 として扱う', () => {
      expect(pickCountToShow(true, 5)).toBe(1);
    });

    it('巨大な値はそのまま返す', () => {
      expect(pickCountToShow(Number.MAX_SAFE_INTEGER, 0)).toBe(Number.MAX_SAFE_INTEGER);
      expect(pickCountToShow(1e21, 0)).toBe(1e21);
      expect(pickCountToShow('9007199254740991', 0)).toBe(9007199254740991);
    });
  });

  describe('summary が不正・0以下なら displayLength へ落とす', () => {
    it('summary が 0 のときは displayLength を使う', () => {
      expect(pickCountToShow(0, 5)).toBe(5);
      expect(pickCountToShow(0, 0)).toBe(0);
      expect(pickCountToShow(-0, 3)).toBe(3);
    });

    it('summary が負数のときは displayLength を使う', () => {
      expect(pickCountToShow(-1, 5)).toBe(5);
      expect(pickCountToShow(-100.5, 2)).toBe(2);
    });

    it('summary が null / undefined のときは displayLength を使う', () => {
      expect(pickCountToShow(null, 3)).toBe(3);
      expect(pickCountToShow(undefined, 3)).toBe(3);
      expect(pickCountToShow(null, 0)).toBe(0);
      expect(pickCountToShow(undefined, 0)).toBe(0);
    });

    it('summary が空文字・空白文字のときは displayLength を使う', () => {
      expect(pickCountToShow('', 4)).toBe(4);
      expect(pickCountToShow('   ', 4)).toBe(4);
      expect(pickCountToShow('\t\n', 4)).toBe(4);
    });

    it('summary が NaN / Infinity のときは displayLength を使う', () => {
      expect(pickCountToShow(NaN, 6)).toBe(6);
      expect(pickCountToShow(Infinity, 6)).toBe(6);
      expect(pickCountToShow(-Infinity, 6)).toBe(6);
      expect(pickCountToShow('Infinity', 6)).toBe(6);
    });

    it('summary が数値でない文字列のときは displayLength を使う', () => {
      expect(pickCountToShow('abc', 7)).toBe(7);
      expect(pickCountToShow('12abc', 7)).toBe(7);
      expect(pickCountToShow('1,000', 7)).toBe(7);
    });

    it('全角数字・全角文字は Number 変換できないため displayLength を使う', () => {
      expect(pickCountToShow('１２', 8)).toBe(8);
      expect(pickCountToShow('１２３', 8)).toBe(8);
      expect(pickCountToShow('あいう', 8)).toBe(8);
    });

    it('絵文字は Number 変換できないため displayLength を使う', () => {
      expect(pickCountToShow('😀', 9)).toBe(9);
      expect(pickCountToShow('🎬10', 9)).toBe(9);
      expect(pickCountToShow('10😀', 9)).toBe(9);
    });

    it('displayLength の小数は切り捨てる', () => {
      expect(pickCountToShow(0, 5.9)).toBe(5);
      expect(pickCountToShow(null, 5.1)).toBe(5);
      expect(pickCountToShow(0, 0.9)).toBe(0);
    });

    it('displayLength が文字列の数値なら変換して使う', () => {
      expect(pickCountToShow(0, '15')).toBe(15);
      expect(pickCountToShow(null, '15.7')).toBe(15);
      expect(pickCountToShow(0, ' 20 ')).toBe(20);
    });

    it('displayLength が巨大な値ならそのまま返す', () => {
      expect(pickCountToShow(0, Number.MAX_SAFE_INTEGER)).toBe(Number.MAX_SAFE_INTEGER);
      expect(pickCountToShow(null, 1e21)).toBe(1e21);
    });
  });

  describe('両方とも不正・0以下なら 0', () => {
    it('両方 0 / 負数', () => {
      expect(pickCountToShow(0, 0)).toBe(0);
      expect(pickCountToShow(-5, -3)).toBe(0);
      expect(pickCountToShow(0, -1)).toBe(0);
    });

    it('両方 null / undefined / 空文字', () => {
      expect(pickCountToShow(null, null)).toBe(0);
      expect(pickCountToShow(undefined, undefined)).toBe(0);
      expect(pickCountToShow('', '')).toBe(0);
      expect(pickCountToShow(null, undefined)).toBe(0);
      expect(pickCountToShow(undefined, null)).toBe(0);
    });

    it('両方 NaN / Infinity', () => {
      expect(pickCountToShow(NaN, NaN)).toBe(0);
      expect(pickCountToShow(Infinity, Infinity)).toBe(0);
      expect(pickCountToShow(NaN, Infinity)).toBe(0);
    });

    it('両方 非数値文字列・全角・絵文字', () => {
      expect(pickCountToShow('abc', 'xyz')).toBe(0);
      expect(pickCountToShow('１２', '３４')).toBe(0);
      expect(pickCountToShow('😀', '🎬')).toBe(0);
      expect(pickCountToShow(false, false)).toBe(0);
    });

    it('引数なしは 0', () => {
      expect(pickCountToShow()).toBe(0);
      expect(pickCountToShow(0)).toBe(0);
    });
  });
});

describe('recordedCountPaintValue', () => {
  const settledState = {
    summaryRecordedCount: null,
    commentReadState: 'storage_ok',
    heavySettled: true,
    knownRecordedCount: null,
    fetchInflight: false,
    settlingGraceActive: false,
    hasSnapshot: true,
    officialCommentCount: null,
  };

  describe('count が正のときは count を優先する', () => {
    it('整数をそのまま返す（state が未確定でも）', () => {
      expect(recordedCountPaintValue(10, settledState)).toBe(10);
      expect(recordedCountPaintValue(10, {})).toBe(10);
      expect(recordedCountPaintValue(10, undefined)).toBe(10);
      expect(recordedCountPaintValue(10, null)).toBe(10);
      expect(recordedCountPaintValue(1, { hasSnapshot: false })).toBe(1);
    });

    it('小数は切り捨てる', () => {
      expect(recordedCountPaintValue(10.9, settledState)).toBe(10);
      expect(recordedCountPaintValue(1.999, settledState)).toBe(1);
      expect(recordedCountPaintValue(0.9, settledState)).toBe(0);
    });

    it('文字列の数値を変換する', () => {
      expect(recordedCountPaintValue('12', settledState)).toBe(12);
      expect(recordedCountPaintValue('12.8', settledState)).toBe(12);
      expect(recordedCountPaintValue(' 7 ', settledState)).toBe(7);
      expect(recordedCountPaintValue('1e3', settledState)).toBe(1000);
    });

    it('巨大な値をそのまま返す', () => {
      expect(recordedCountPaintValue(Number.MAX_SAFE_INTEGER, settledState)).toBe(Number.MAX_SAFE_INTEGER);
      expect(recordedCountPaintValue(1e21, settledState)).toBe(1e21);
    });

    it('known や summary より count が優先される', () => {
      expect(
        recordedCountPaintValue(5, { ...settledState, knownRecordedCount: 99, summaryRecordedCount: 88 }),
      ).toBe(5);
    });
  });

  describe('count が不正・0以下なら knownRecordedCount を使う', () => {
    it('count が 0 のとき known を返す', () => {
      expect(recordedCountPaintValue(0, { ...settledState, knownRecordedCount: 42 })).toBe(42);
      expect(recordedCountPaintValue(0, { ...settledState, knownRecordedCount: 42.9 })).toBe(42);
      expect(recordedCountPaintValue(0, { ...settledState, knownRecordedCount: '30' })).toBe(30);
    });

    it('count が負数・NaN・Infinity・null・空文字でも known を返す', () => {
      const base = { ...settledState, knownRecordedCount: 7 };
      expect(recordedCountPaintValue(-3, base)).toBe(7);
      expect(recordedCountPaintValue(NaN, base)).toBe(7);
      expect(recordedCountPaintValue(Infinity, base)).toBe(7);
      expect(recordedCountPaintValue(null, base)).toBe(7);
      expect(recordedCountPaintValue(undefined, base)).toBe(7);
      expect(recordedCountPaintValue('', base)).toBe(7);
      expect(recordedCountPaintValue('１２', base)).toBe(7);
      expect(recordedCountPaintValue('😀', base)).toBe(7);
    });

    it('known が 0以下・不正なら次へ進む', () => {
      expect(recordedCountPaintValue(0, { ...settledState, knownRecordedCount: 0 })).toBe(0);
      expect(recordedCountPaintValue(0, { ...settledState, knownRecordedCount: -1 })).toBe('読み込み中'.length ? 0 : 0);
      expect(recordedCountPaintValue(0, { ...settledState, knownRecordedCount: NaN, heavySettled: false })).toBe('読み込み中');
      expect(recordedCountPaintValue(0, { ...settledState, knownRecordedCount: Infinity, heavySettled: false })).toBe('読み込み中');
      expect(recordedCountPaintValue(0, { ...settledState, knownRecordedCount: 'abc', heavySettled: false })).toBe('読み込み中');
    });

    it('known の 0.9 は切り捨てて 0 になる（settled 判定へ進まない）', () => {
      // known > 0 を満たすため floor した 0 が即返る
      expect(recordedCountPaintValue(0, { ...settledState, knownRecordedCount: 0.9, heavySettled: false })).toBe(0);
    });

    it('known が summary より優先される', () => {
      expect(
        recordedCountPaintValue(0, { ...settledState, knownRecordedCount: 11, summaryRecordedCount: 22 }),
      ).toBe(11);
    });
  });

  describe('known がなければ summaryRecordedCount を使う', () => {
    it('summary が正なら切り捨てて返す', () => {
      expect(recordedCountPaintValue(0, { ...settledState, summaryRecordedCount: 33 })).toBe(33);
      expect(recordedCountPaintValue(0, { ...settledState, summaryRecordedCount: 33.9 })).toBe(33);
      expect(recordedCountPaintValue(0, { ...settledState, summaryRecordedCount: '44' })).toBe(44);
      expect(recordedCountPaintValue(0, { ...settledState, summaryRecordedCount: 0.9 })).toBe(0);
    });

    it('summary は hasSnapshot:false より優先される', () => {
      expect(
        recordedCountPaintValue(0, { ...settledState, summaryRecordedCount: 5, hasSnapshot: false }),
      ).toBe(5);
    });

    it('summary が null のときは次へ進む（settled なら 0）', () => {
      expect(recordedCountPaintValue(0, { ...settledState, summaryRecordedCount: null })).toBe(0);
    });

    it('summary が undefined のときは次へ進む', () => {
      expect(recordedCountPaintValue(0, { ...settledState, summaryRecordedCount: undefined })).toBe(0);
    });

    it('summary が 0・負数・NaN・Infinity・空文字・非数値なら次へ進む', () => {
      const unsettled = { ...settledState, heavySettled: false };
      expect(recordedCountPaintValue(0, { ...unsettled, summaryRecordedCount: 0 })).toBe('読み込み中');
      expect(recordedCountPaintValue(0, { ...unsettled, summaryRecordedCount: -2 })).toBe('読み込み中');
      expect(recordedCountPaintValue(0, { ...unsettled, summaryRecordedCount: NaN })).toBe('読み込み中');
      expect(recordedCountPaintValue(0, { ...unsettled, summaryRecordedCount: Infinity })).toBe('読み込み中');
      expect(recordedCountPaintValue(0, { ...unsettled, summaryRecordedCount: '' })).toBe('読み込み中');
      expect(recordedCountPaintValue(0, { ...unsettled, summaryRecordedCount: '１２' })).toBe('読み込み中');
      expect(recordedCountPaintValue(0, { ...unsettled, summaryRecordedCount: '😀' })).toBe('読み込み中');
    });
  });

  describe('hasSnapshot / officialCommentCount による読み込み中', () => {
    it('hasSnapshot が false なら settled でも読み込み中', () => {
      expect(recordedCountPaintValue(0, { ...settledState, hasSnapshot: false })).toBe('読み込み中');
    });

    it('hasSnapshot が false なら official がなくても読み込み中', () => {
      expect(
        recordedCountPaintValue(0, { summaryRecordedCount: null, commentReadState: 'storage_ok', heavySettled: true, hasSnapshot: false, officialCommentCount: 0 }),
      ).toBe('読み込み中');
    });

    it('hasSnapshot が true / undefined では settled 判定へ進む', () => {
      expect(recordedCountPaintValue(0, { ...settledState, hasSnapshot: true })).toBe(0);
      expect(recordedCountPaintValue(0, { ...settledState, hasSnapshot: undefined })).toBe(0);
    });

    it('hasSnapshot が false でない truthy/falsy 値では false 扱いにならない', () => {
      expect(recordedCountPaintValue(0, { ...settledState, hasSnapshot: 0 })).toBe(0);
      expect(recordedCountPaintValue(0, { ...settledState, hasSnapshot: 'false' })).toBe(0);
      expect(recordedCountPaintValue(0, { ...settledState, hasSnapshot: null })).toBe(0);
    });

    it('officialCommentCount が正なら settled でも読み込み中', () => {
      expect(recordedCountPaintValue(0, { ...settledState, officialCommentCount: 10 })).toBe('読み込み中');
      expect(recordedCountPaintValue(0, { ...settledState, officialCommentCount: 0.5 })).toBe('読み込み中');
      expect(recordedCountPaintValue(0, { ...settledState, officialCommentCount: '3' })).toBe('読み込み中');
    });

    it('officialCommentCount が 0・負数・null・NaN・Infinity・空文字なら settled 判定へ進む', () => {
      expect(recordedCountPaintValue(0, { ...settledState, officialCommentCount: 0 })).toBe(0);
      expect(recordedCountPaintValue(0, { ...settledState, officialCommentCount: -1 })).toBe(0);
      expect(recordedCountPaintValue(0, { ...settledState, officialCommentCount: null })).toBe(0);
      expect(recordedCountPaintValue(0, { ...settledState, officialCommentCount: NaN })).toBe(0);
      expect(recordedCountPaintValue(0, { ...settledState, officialCommentCount: Infinity })).toBe(0);
      expect(recordedCountPaintValue(0, { ...settledState, officialCommentCount: '' })).toBe(0);
      expect(recordedCountPaintValue(0, { ...settledState, officialCommentCount: '１２' })).toBe(0);
      expect(recordedCountPaintValue(0, { ...settledState, officialCommentCount: '😀' })).toBe(0);
    });
  });

  describe('settledEmpty の組み合わせで 0 と読み込み中が分かれる', () => {
    it('全条件を満たすと 0', () => {
      expect(recordedCountPaintValue(0, settledState)).toBe(0);
      expect(
        recordedCountPaintValue(0, {
          summaryRecordedCount: null,
          commentReadState: 'storage_ok',
          heavySettled: true,
        }),
      ).toBe(0);
    });

    it('heavySettled が true でないと読み込み中', () => {
      expect(recordedCountPaintValue(0, { ...settledState, heavySettled: false })).toBe('読み込み中');
      expect(recordedCountPaintValue(0, { ...settledState, heavySettled: undefined })).toBe('読み込み中');
      expect(recordedCountPaintValue(0, { ...settledState, heavySettled: 1 })).toBe('読み込み中');
      expect(recordedCountPaintValue(0, { ...settledState, heavySettled: 'true' })).toBe('読み込み中');
    });

    it("commentReadState が 'storage_ok' でないと読み込み中", () => {
      expect(recordedCountPaintValue(0, { ...settledState, commentReadState: 'loading' })).toBe('読み込み中');
      expect(recordedCountPaintValue(0, { ...settledState, commentReadState: '' })).toBe('読み込み中');
      expect(recordedCountPaintValue(0, { ...settledState, commentReadState: undefined })).toBe('読み込み中');
      expect(recordedCountPaintValue(0, { ...settledState, commentReadState: 'STORAGE_OK' })).toBe('読み込み中');
      expect(recordedCountPaintValue(0, { ...settledState, commentReadState: 'storage_ok ' })).toBe('読み込み中');
    });

    it('fetchInflight が truthy だと読み込み中', () => {
      expect(recordedCountPaintValue(0, { ...settledState, fetchInflight: true })).toBe('読み込み中');
      expect(recordedCountPaintValue(0, { ...settledState, fetchInflight: 1 })).toBe('読み込み中');
    });

    it('fetchInflight が falsy なら 0 側へ進む', () => {
      expect(recordedCountPaintValue(0, { ...settledState, fetchInflight: false })).toBe(0);
      expect(recordedCountPaintValue(0, { ...settledState, fetchInflight: undefined })).toBe(0);
      expect(recordedCountPaintValue(0, { ...settledState, fetchInflight: null })).toBe(0);
      expect(recordedCountPaintValue(0, { ...settledState, fetchInflight: 0 })).toBe(0);
    });

    it('settlingGraceActive が truthy だと読み込み中', () => {
      expect(recordedCountPaintValue(0, { ...settledState, settlingGraceActive: true })).toBe('読み込み中');
      expect(recordedCountPaintValue(0, { ...settledState, settlingGraceActive: 1 })).toBe('読み込み中');
    });

    it('settlingGraceActive が falsy なら 0 側へ進む', () => {
      expect(recordedCountPaintValue(0, { ...settledState, settlingGraceActive: false })).toBe(0);
      expect(recordedCountPaintValue(0, { ...settledState, settlingGraceActive: undefined })).toBe(0);
      expect(recordedCountPaintValue(0, { ...settledState, settlingGraceActive: null })).toBe(0);
    });

    it('fetchInflight と settlingGraceActive の両方が truthy でも読み込み中', () => {
      expect(
        recordedCountPaintValue(0, { ...settledState, fetchInflight: true, settlingGraceActive: true }),
      ).toBe('読み込み中');
    });
  });

  describe('state がない・空の場合', () => {
    it('count が 0以下で state が undefined / null / 空なら読み込み中', () => {
      expect(recordedCountPaintValue(0, undefined)).toBe('読み込み中');
      expect(recordedCountPaintValue(0, null)).toBe('読み込み中');
      expect(recordedCountPaintValue(0, {})).toBe('読み込み中');
      expect(recordedCountPaintValue(0)).toBe('読み込み中');
    });

    it('count が非数値・全角・絵文字で state が空なら読み込み中', () => {
      expect(recordedCountPaintValue('abc', {})).toBe('読み込み中');
      expect(recordedCountPaintValue('１２', {})).toBe('読み込み中');
      expect(recordedCountPaintValue('😀', {})).toBe('読み込み中');
      expect(recordedCountPaintValue(NaN, {})).toBe('読み込み中');
      expect(recordedCountPaintValue(Infinity, {})).toBe('読み込み中');
      expect(recordedCountPaintValue(-10, {})).toBe('読み込み中');
      expect(recordedCountPaintValue('', {})).toBe('読み込み中');
    });

    it('count が非数値でも settledState なら 0', () => {
      expect(recordedCountPaintValue('abc', settledState)).toBe(0);
      expect(recordedCountPaintValue('１２', settledState)).toBe(0);
      expect(recordedCountPaintValue('😀', settledState)).toBe(0);
      expect(recordedCountPaintValue(NaN, settledState)).toBe(0);
      expect(recordedCountPaintValue(Infinity, settledState)).toBe(0);
      expect(recordedCountPaintValue(null, settledState)).toBe(0);
      expect(recordedCountPaintValue(undefined, settledState)).toBe(0);
    });
  });
});