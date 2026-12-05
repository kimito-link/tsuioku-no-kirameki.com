import { describe, it, expect } from 'vitest';
import { computeRecordRate, scoreRecordProgress } from './recordRate.js';

describe('computeRecordRate', () => {
  describe('正常系・基本計算', () => {
    it('例: prev 10件@1000ms → cur 30件@3000ms は 10 を返す', () => {
      expect(
        computeRecordRate({ prevCount: 10, prevAtMs: 1000, curCount: 30, curAtMs: 3000 }),
      ).toBe(10);
    });

    it('例: 文字列数値でも計算できる ("5"@"0" → "15"@"500" は 20)', () => {
      expect(
        computeRecordRate({ prevCount: '5', prevAtMs: '0', curCount: '15', curAtMs: '500' }),
      ).toBe(20);
    });

    it('1件 / 3000ms は約 0.3333... を返す', () => {
      expect(
        computeRecordRate({ prevCount: 0, prevAtMs: 0, curCount: 1, curAtMs: 3000 }),
      ).toBeCloseTo(1 / 3, 10);
    });

    it('小数件数差でも計算できる', () => {
      expect(
        computeRecordRate({ prevCount: 1.5, prevAtMs: 0, curCount: 4.5, curAtMs: 1000 }),
      ).toBe(3);
    });

    it('負の時刻(ms)を基準にしても差分だけで計算できる', () => {
      expect(
        computeRecordRate({ prevCount: 0, prevAtMs: -1000, curCount: 20, curAtMs: 1000 }),
      ).toBe(10);
    });

    it('空白を含む文字列数値は Number 化できる (" 10 " など)', () => {
      expect(
        computeRecordRate({ prevCount: ' 10 ', prevAtMs: ' 0 ', curCount: ' 30 ', curAtMs: ' 1000 ' }),
      ).toBe(20);
    });

    it('真偽値は Number 化される (true は 1)', () => {
      expect(
        computeRecordRate({ prevCount: true, prevAtMs: 0, curCount: 11, curAtMs: 1000 }),
      ).toBe(10);
    });
  });

  describe('件数が増えていない場合', () => {
    it('件数が同じなら 0 を返す', () => {
      expect(
        computeRecordRate({ prevCount: 10, prevAtMs: 1000, curCount: 10, curAtMs: 2000 }),
      ).toBe(0);
    });

    it('件数が減ったら負にせず 0 を返す', () => {
      expect(
        computeRecordRate({ prevCount: 30, prevAtMs: 1000, curCount: 10, curAtMs: 2000 }),
      ).toBe(0);
    });

    it('件数が大きく減っても 0 を返す', () => {
      expect(
        computeRecordRate({ prevCount: 1000000, prevAtMs: 0, curCount: 0, curAtMs: 1000 }),
      ).toBe(0);
    });
  });

  describe('時刻の差が 0 以下なら null', () => {
    it('同時刻なら null を返す', () => {
      expect(
        computeRecordRate({ prevCount: 10, prevAtMs: 1000, curCount: 30, curAtMs: 1000 }),
      ).toBeNull();
    });

    it('時刻が逆行したら null を返す', () => {
      expect(
        computeRecordRate({ prevCount: 10, prevAtMs: 3000, curCount: 30, curAtMs: 1000 }),
      ).toBeNull();
    });

    it('時刻が 1ms だけ進めば計算できる', () => {
      expect(
        computeRecordRate({ prevCount: 0, prevAtMs: 1000, curCount: 1, curAtMs: 1001 }),
      ).toBe(1000);
    });
  });

  describe('null の扱い (Number(null) は 0 で有限扱い)', () => {
    it('prevCount と prevAtMs が null なら 0 として計算できる', () => {
      expect(
        computeRecordRate({ prevCount: null, prevAtMs: null, curCount: 10, curAtMs: 1000 }),
      ).toBe(10);
    });

    it('curCount が null なら 0 として扱われ、件数減で 0 を返す', () => {
      expect(
        computeRecordRate({ prevCount: 10, prevAtMs: 0, curCount: null, curAtMs: 1000 }),
      ).toBe(0);
    });

    it('すべて null なら時刻差 0 になるため null を返す', () => {
      expect(
        computeRecordRate({ prevCount: null, prevAtMs: null, curCount: null, curAtMs: null }),
      ).toBeNull();
    });
  });

  describe('空文字の扱い (Number("") は 0 で有限扱い)', () => {
    it('空文字は 0 として計算できる', () => {
      expect(
        computeRecordRate({ prevCount: '', prevAtMs: '', curCount: 10, curAtMs: 1000 }),
      ).toBe(10);
    });

    it('空白だけの文字列も 0 として計算できる', () => {
      expect(
        computeRecordRate({ prevCount: ' ', prevAtMs: ' ', curCount: 5, curAtMs: 500 }),
      ).toBe(10);
    });
  });

  describe('有限でない入力は null', () => {
    it('args 自体が null でも投げず null を返す', () => {
      expect(computeRecordRate(null)).toBeNull();
    });

    it('args 自体が undefined でも投げず null を返す', () => {
      expect(computeRecordRate(undefined)).toBeNull();
    });

    it('引数なしでも投げず null を返す', () => {
      expect(computeRecordRate()).toBeNull();
    });

    it('空オブジェクトは null を返す', () => {
      expect(computeRecordRate({})).toBeNull();
    });

    it('いずれかの項目が undefined なら null を返す', () => {
      expect(
        computeRecordRate({ prevCount: undefined, prevAtMs: 0, curCount: 10, curAtMs: 1000 }),
      ).toBeNull();
      expect(
        computeRecordRate({ prevCount: 0, prevAtMs: undefined, curCount: 10, curAtMs: 1000 }),
      ).toBeNull();
      expect(
        computeRecordRate({ prevCount: 0, prevAtMs: 0, curCount: undefined, curAtMs: 1000 }),
      ).toBeNull();
      expect(
        computeRecordRate({ prevCount: 0, prevAtMs: 0, curCount: 10, curAtMs: undefined }),
      ).toBeNull();
    });

    it('項目が欠けていれば null を返す', () => {
      expect(computeRecordRate({ prevCount: 0, prevAtMs: 0, curCount: 10 })).toBeNull();
      expect(computeRecordRate({ prevAtMs: 0, curAtMs: 1000 })).toBeNull();
    });

    it('NaN が含まれれば null を返す', () => {
      expect(
        computeRecordRate({ prevCount: NaN, prevAtMs: 0, curCount: 10, curAtMs: 1000 }),
      ).toBeNull();
      expect(
        computeRecordRate({ prevCount: 0, prevAtMs: 0, curCount: 10, curAtMs: NaN }),
      ).toBeNull();
    });

    it('Infinity / -Infinity が含まれれば null を返す', () => {
      expect(
        computeRecordRate({ prevCount: 0, prevAtMs: 0, curCount: Infinity, curAtMs: 1000 }),
      ).toBeNull();
      expect(
        computeRecordRate({ prevCount: 0, prevAtMs: -Infinity, curCount: 10, curAtMs: 1000 }),
      ).toBeNull();
      expect(
        computeRecordRate({ prevCount: 0, prevAtMs: 0, curCount: 10, curAtMs: 'Infinity' }),
      ).toBeNull();
    });

    it('数値化できない文字列は null を返す', () => {
      expect(
        computeRecordRate({ prevCount: 'abc', prevAtMs: 0, curCount: 10, curAtMs: 1000 }),
      ).toBeNull();
      expect(
        computeRecordRate({ prevCount: 0, prevAtMs: 0, curCount: '10件', curAtMs: 1000 }),
      ).toBeNull();
      expect(
        computeRecordRate({ prevCount: 0, prevAtMs: '0ms', curCount: 10, curAtMs: 1000 }),
      ).toBeNull();
    });

    it('全角数字は Number 化できず null を返す', () => {
      expect(
        computeRecordRate({ prevCount: '０', prevAtMs: 0, curCount: '１０', curAtMs: 1000 }),
      ).toBeNull();
      expect(
        computeRecordRate({ prevCount: 0, prevAtMs: 0, curCount: '１２３', curAtMs: 1000 }),
      ).toBeNull();
    });

    it('絵文字が含まれれば null を返す', () => {
      expect(
        computeRecordRate({ prevCount: '😀', prevAtMs: 0, curCount: 10, curAtMs: 1000 }),
      ).toBeNull();
      expect(
        computeRecordRate({ prevCount: 0, prevAtMs: 0, curCount: '10😀', curAtMs: 1000 }),
      ).toBeNull();
    });

    it('オブジェクトや配列の値は数値化できなければ null を返す', () => {
      expect(
        computeRecordRate({ prevCount: {}, prevAtMs: 0, curCount: 10, curAtMs: 1000 }),
      ).toBeNull();
      expect(
        computeRecordRate({ prevCount: 0, prevAtMs: 0, curCount: [1, 2], curAtMs: 1000 }),
      ).toBeNull();
    });
  });

  describe('巨大な値', () => {
    it('巨大な件数差でも計算できる', () => {
      expect(
        computeRecordRate({ prevCount: 0, prevAtMs: 0, curCount: 1000000000, curAtMs: 1000 }),
      ).toBe(1000000000);
    });

    it('巨大な時刻差では小さなレートになる', () => {
      expect(
        computeRecordRate({ prevCount: 0, prevAtMs: 0, curCount: 10, curAtMs: 1000000000000000 }),
      ).toBeCloseTo(0.00000000001, 15);
    });

    it('Number.MAX_SAFE_INTEGER 付近でも差分を計算できる', () => {
      expect(
        computeRecordRate({
          prevCount: Number.MAX_SAFE_INTEGER - 10,
          prevAtMs: 0,
          curCount: Number.MAX_SAFE_INTEGER,
          curAtMs: 1000,
        }),
      ).toBe(10);
    });
  });
});

describe('scoreRecordProgress', () => {
  describe('capturePct が 95 以上ならレートに関係なく 5', () => {
    it('capturePct ちょうど 95 は 5', () => {
      expect(scoreRecordProgress({ recordRate: 0, capturePct: 95 })).toBe(5);
    });

    it('capturePct 100 は 5', () => {
      expect(scoreRecordProgress({ recordRate: 0, capturePct: 100 })).toBe(5);
    });

    it('capturePct が巨大な値でも 5', () => {
      expect(scoreRecordProgress({ recordRate: 0, capturePct: 1000 })).toBe(5);
    });

    it('レート未測定でも capturePct 95 以上なら 5', () => {
      expect(scoreRecordProgress({ recordRate: null, capturePct: 95 })).toBe(5);
      expect(scoreRecordProgress({ recordRate: undefined, capturePct: 100 })).toBe(5);
    });

    it('レートが 0 でも capturePct 95 以上なら 5', () => {
      expect(scoreRecordProgress({ recordRate: 0, capturePct: 99.9 })).toBe(5);
    });

    it('文字列 "96" の capturePct も Number で数えられて 5', () => {
      expect(scoreRecordProgress({ recordRate: 0, capturePct: '96' })).toBe(5);
    });

    it('文字列 "95" の capturePct も 5', () => {
      expect(scoreRecordProgress({ recordRate: null, capturePct: '95' })).toBe(5);
    });

    it('capturePct 94.99 は 5 にならない (レート 0.01 では停滞側の 3)', () => {
      expect(scoreRecordProgress({ recordRate: 0.01, capturePct: 94.99 })).toBe(3);
    });

    it('capturePct 94.99 かつレート未測定なら 3', () => {
      expect(scoreRecordProgress({ recordRate: null, capturePct: 94.99 })).toBe(3);
    });
  });

  describe('レート未測定なら 3 (0 にしない)', () => {
    it('recordRate が null なら 3', () => {
      expect(scoreRecordProgress({ recordRate: null, capturePct: 10 })).toBe(3);
    });

    it('recordRate が undefined なら 3', () => {
      expect(scoreRecordProgress({ recordRate: undefined, capturePct: 10 })).toBe(3);
    });

    it('recordRate が欠けていれば 3', () => {
      expect(scoreRecordProgress({ capturePct: 10 })).toBe(3);
    });

    it('両方 null なら 3', () => {
      expect(scoreRecordProgress({ recordRate: null, capturePct: null })).toBe(3);
    });

    it('両方 undefined なら 3', () => {
      expect(scoreRecordProgress({ recordRate: undefined, capturePct: undefined })).toBe(3);
    });

    it('空オブジェクトは 3', () => {
      expect(scoreRecordProgress({})).toBe(3);
    });

    it('args 自体が null / undefined / 引数なしでも投げず 3', () => {
      expect(scoreRecordProgress(null)).toBe(3);
      expect(scoreRecordProgress(undefined)).toBe(3);
      expect(scoreRecordProgress()).toBe(3);
    });

    it('recordRate が NaN なら 3', () => {
      expect(scoreRecordProgress({ recordRate: NaN, capturePct: 10 })).toBe(3);
    });

    it('recordRate が Infinity なら有限でないため 3', () => {
      expect(scoreRecordProgress({ recordRate: Infinity, capturePct: 10 })).toBe(3);
    });

    it('recordRate が数値化できない文字列なら 3', () => {
      expect(scoreRecordProgress({ recordRate: 'abc', capturePct: 10 })).toBe(3);
    });

    it('recordRate が全角数字なら数値化できず 3', () => {
      expect(scoreRecordProgress({ recordRate: '２０', capturePct: 10 })).toBe(3);
    });

    it('recordRate が絵文字なら 3', () => {
      expect(scoreRecordProgress({ recordRate: '😀', capturePct: 10 })).toBe(3);
    });
  });

  describe('レートが 0.05 以下の停滞判定と capturePct のしきい値', () => {
    it('レートちょうど 0.05 は停滞扱い (capturePct 80 以上で 3)', () => {
      expect(scoreRecordProgress({ recordRate: 0.05, capturePct: 80 })).toBe(3);
    });

    it('レートちょうど 0.05 かつ capturePct ちょうど 80 は 3', () => {
      expect(scoreRecordProgress({ recordRate: 0.05, capturePct: 80 })).toBe(3);
    });

    it('レート 0.05 かつ capturePct 79.99 は 2', () => {
      expect(scoreRecordProgress({ recordRate: 0.05, capturePct: 79.99 })).toBe(2);
    });

    it('レート 0 かつ capturePct ちょうど 80 は 3', () => {
      expect(scoreRecordProgress({ recordRate: 0, capturePct: 80 })).toBe(3);
    });

    it('レート 0 かつ capturePct 79.99 は 2', () => {
      expect(scoreRecordProgress({ recordRate: 0, capturePct: 79.99 })).toBe(2);
    });

    it('レート 0 かつ capturePct ちょうど 50 は 2', () => {
      expect(scoreRecordProgress({ recordRate: 0, capturePct: 50 })).toBe(2);
    });

    it('レート 0 かつ capturePct 49.99 は 0', () => {
      expect(scoreRecordProgress({ recordRate: 0, capturePct: 49.99 })).toBe(0);
    });

    it('レート 0 かつ capturePct 0 は 0', () => {
      expect(scoreRecordProgress({ recordRate: 0, capturePct: 0 })).toBe(0);
    });

    it('レート 0 かつ capturePct が負なら 0', () => {
      expect(scoreRecordProgress({ recordRate: 0, capturePct: -10 })).toBe(0);
    });

    it('レート 0 かつ capturePct 未測定 (null) なら 0', () => {
      expect(scoreRecordProgress({ recordRate: 0, capturePct: null })).toBe(0);
    });

    it('レート 0 かつ capturePct 未測定 (undefined) なら 0', () => {
      expect(scoreRecordProgress({ recordRate: 0, capturePct: undefined })).toBe(0);
    });

    it('レート 0 かつ capturePct が NaN なら 0', () => {
      expect(scoreRecordProgress({ recordRate: 0, capturePct: NaN })).toBe(0);
    });

    it('レート 0 かつ capturePct が数値化できない文字列なら 0', () => {
      expect(scoreRecordProgress({ recordRate: 0, capturePct: 'abc' })).toBe(0);
    });

    it('レート 0 かつ capturePct が全角数字なら数値化できず 0', () => {
      expect(scoreRecordProgress({ recordRate: 0, capturePct: '８０' })).toBe(0);
    });

    it('レート 0 かつ capturePct が絵文字なら 0', () => {
      expect(scoreRecordProgress({ recordRate: 0, capturePct: '😀' })).toBe(0);
    });

    it('負のレートも 0.05 以下として停滞扱いになる', () => {
      expect(scoreRecordProgress({ recordRate: -5, capturePct: 90 })).toBe(3);
      expect(scoreRecordProgress({ recordRate: -5, capturePct: 60 })).toBe(2);
      expect(scoreRecordProgress({ recordRate: -5, capturePct: 10 })).toBe(0);
    });

    it('文字列の capturePct でもしきい値を判定できる', () => {
      expect(scoreRecordProgress({ recordRate: 0, capturePct: '80' })).toBe(3);
      expect(scoreRecordProgress({ recordRate: 0, capturePct: '50' })).toBe(2);
      expect(scoreRecordProgress({ recordRate: 0, capturePct: '49.99' })).toBe(0);
    });

    it('空文字の recordRate は 0 として扱われ未測定にはならない', () => {
      expect(scoreRecordProgress({ recordRate: '', capturePct: 90 })).toBe(3);
      expect(scoreRecordProgress({ recordRate: '', capturePct: 10 })).toBe(0);
    });

    it('空文字の capturePct は 0 として扱われる', () => {
      expect(scoreRecordProgress({ recordRate: 0, capturePct: '' })).toBe(0);
    });

    it('レート 0.0501 は停滞を抜けて 2 になる (capturePct が低くても)', () => {
      expect(scoreRecordProgress({ recordRate: 0.0501, capturePct: 10 })).toBe(2);
      expect(scoreRecordProgress({ recordRate: 0.0501, capturePct: null })).toBe(2);
    });
  });

  describe('レートが出ている場合のしきい値', () => {
    it('レートちょうど 20 は 5', () => {
      expect(scoreRecordProgress({ recordRate: 20, capturePct: 10 })).toBe(5);
    });

    it('レート 20 より大きい値は 5', () => {
      expect(scoreRecordProgress({ recordRate: 100, capturePct: 10 })).toBe(5);
      expect(scoreRecordProgress({ recordRate: 1000000000, capturePct: 10 })).toBe(5);
    });

    it('レート 19.99 は 4', () => {
      expect(scoreRecordProgress({ recordRate: 19.99, capturePct: 10 })).toBe(4);
    });

    it('レートちょうど 8 は 4', () => {
      expect(scoreRecordProgress({ recordRate: 8, capturePct: 10 })).toBe(4);
    });

    it('レート 7.99 は 3', () => {
      expect(scoreRecordProgress({ recordRate: 7.99, capturePct: 10 })).toBe(3);
    });

    it('レートちょうど 2 は 3', () => {
      expect(scoreRecordProgress({ recordRate: 2, capturePct: 10 })).toBe(3);
    });

    it('レート 1.99 は 2', () => {
      expect(scoreRecordProgress({ recordRate: 1.99, capturePct: 10 })).toBe(2);
    });

    it('レート 0.06 は 2 (0.05 を超えた最小側)', () => {
      expect(scoreRecordProgress({ recordRate: 0.06, capturePct: 10 })).toBe(2);
    });

    it('capturePct 未測定でもレートだけで判定できる', () => {
      expect(scoreRecordProgress({ recordRate: 20, capturePct: null })).toBe(5);
      expect(scoreRecordProgress({ recordRate: 8, capturePct: undefined })).toBe(4);
      expect(scoreRecordProgress({ recordRate: 2, capturePct: null })).toBe(3);
      expect(scoreRecordProgress({ recordRate: 1, capturePct: null })).toBe(2);
    });

    it('文字列の recordRate でも判定できる', () => {
      expect(scoreRecordProgress({ recordRate: '20', capturePct: 10 })).toBe(5);
      expect(scoreRecordProgress({ recordRate: '8', capturePct: 10 })).toBe(4);
      expect(scoreRecordProgress({ recordRate: '2', capturePct: 10 })).toBe(3);
      expect(scoreRecordProgress({ recordRate: '1.99', capturePct: 10 })).toBe(2);
      expect(scoreRecordProgress({ recordRate: '0.05', capturePct: 10 })).toBe(0);
    });

    it('capturePct が低くてもレートが高ければ減点されない', () => {
      expect(scoreRecordProgress({ recordRate: 25, capturePct: 0 })).toBe(5);
      expect(scoreRecordProgress({ recordRate: 10, capturePct: -10 })).toBe(4);
    });
  });
});