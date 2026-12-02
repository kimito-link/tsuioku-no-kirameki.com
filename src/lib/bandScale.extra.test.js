import { describe, it, expect } from 'vitest';
import {
  normalizeBandScale, stepBandScale, applyBandScale, formatBandScale,
  KEY_BAND_SCALE,
  DEFAULT_BAND_SCALE, MIN_BAND_SCALE, MAX_BAND_SCALE, BAND_SCALE_STEPS
} from './bandScale.js';

function fakeDoc() {
  const props = new Map();
  return {
    documentElement: {
      style: {
        setProperty(k, v) { props.set(k, v); },
        removeProperty(k) { props.delete(k); }
      }
    },
    _props: props
  };
}

describe('bandScale.extra（定数）', () => {
  it('storage キーと段階定義が固定されている', () => {
    expect(KEY_BAND_SCALE).toBe('nls_band_scale_v1');
    expect(DEFAULT_BAND_SCALE).toBe(1.6);
    expect(MIN_BAND_SCALE).toBe(1.0);
    expect(MAX_BAND_SCALE).toBe(2.4);
    expect(BAND_SCALE_STEPS).toEqual([1.0, 1.2, 1.4, 1.6, 1.8, 2.0, 2.2, 2.4]);
    expect(BAND_SCALE_STEPS).toHaveLength(8);
    expect(Object.isFrozen(BAND_SCALE_STEPS)).toBe(true);
  });

  it('既定値は段階の1つであり、MIN〜MAX の内側にある', () => {
    expect(BAND_SCALE_STEPS).toContain(DEFAULT_BAND_SCALE);
    expect(DEFAULT_BAND_SCALE).toBeGreaterThan(MIN_BAND_SCALE);
    expect(DEFAULT_BAND_SCALE).toBeLessThan(MAX_BAND_SCALE);
  });
});

describe('bandScale.extra（normalizeBandScale: 未設定・壊れた値）', () => {
  it("空文字 '' は「未設定」として既定へ倒す（0 にならない）", () => {
    expect(normalizeBandScale('')).toBe(1.6);
  });

  it("空白だけの文字列 ' ' は空文字とは別扱いで、Number(' ') === 0 から下限へ", () => {
    expect(normalizeBandScale(' ')).toBe(1.0);
    expect(normalizeBandScale('   ')).toBe(1.0);
  });

  it('NaN / Infinity 系は有限でないので既定へ倒す（上限・下限へ丸めない）', () => {
    expect(normalizeBandScale(NaN)).toBe(1.6);
    expect(normalizeBandScale(Infinity)).toBe(1.6);
    expect(normalizeBandScale(-Infinity)).toBe(1.6);
    expect(normalizeBandScale('Infinity')).toBe(1.6);
    expect(normalizeBandScale('-Infinity')).toBe(1.6);
    expect(normalizeBandScale('NaN')).toBe(1.6);
  });

  it('数値化できないオブジェクト・配列は既定へ、数値化できるものはその値で判定する', () => {
    expect(normalizeBandScale({})).toBe(1.6);
    expect(normalizeBandScale([1, 2])).toBe(1.6);
    expect(normalizeBandScale([1.8])).toBe(1.8);
    expect(normalizeBandScale([])).toBe(1.0);
  });

  it('真偽値は Number 化されて判定される（true → 1.0 / false → 下限）', () => {
    expect(normalizeBandScale(true)).toBe(1.0);
    expect(normalizeBandScale(false)).toBe(1.0);
  });

  it('BigInt は Number 化されて判定される', () => {
    expect(normalizeBandScale(2n)).toBe(2.0);
    expect(normalizeBandScale(0n)).toBe(1.0);
    expect(normalizeBandScale(99n)).toBe(2.4);
  });
});

describe('bandScale.extra（normalizeBandScale: 文字列の数値）', () => {
  it('数値文字列は数値と同じ扱いになる', () => {
    expect(normalizeBandScale('1.0')).toBe(1.0);
    expect(normalizeBandScale('1.8')).toBe(1.8);
    expect(normalizeBandScale('2.4')).toBe(2.4);
    expect(normalizeBandScale('0.5')).toBe(1.0);
    expect(normalizeBandScale('99')).toBe(2.4);
    expect(normalizeBandScale('1e0')).toBe(1.0);
  });

  it('前後に空白のある数値文字列も数値として読まれる', () => {
    expect(normalizeBandScale(' 1.4 ')).toBe(1.4);
    expect(normalizeBandScale('\t2.2\n')).toBe(2.2);
  });
});

describe('bandScale.extra（normalizeBandScale: 範囲と丸め）', () => {
  it('段階ちょうどの値はそのまま返る', () => {
    for (const s of [1.0, 1.2, 1.4, 1.6, 1.8, 2.0, 2.2, 2.4]) {
      expect(normalizeBandScale(s)).toBe(s);
    }
  });

  it('下限のすぐ下・上限のすぐ上は端に張り付く', () => {
    expect(normalizeBandScale(0.99)).toBe(1.0);
    expect(normalizeBandScale(0.999999)).toBe(1.0);
    expect(normalizeBandScale(0)).toBe(1.0);
    expect(normalizeBandScale(-0)).toBe(1.0);
    expect(normalizeBandScale(2.41)).toBe(2.4);
    expect(normalizeBandScale(2.400001)).toBe(2.4);
  });

  it('巨大な有限値は上限・下限へ、無限大相当のリテラルは既定へ', () => {
    expect(normalizeBandScale(1e308)).toBe(2.4);
    expect(normalizeBandScale(Number.MAX_VALUE)).toBe(2.4);
    expect(normalizeBandScale(-1e308)).toBe(1.0);
    expect(normalizeBandScale(Number.MIN_VALUE)).toBe(1.0);
  });

  it('段階の前後では最寄りの段へ丸まる', () => {
    expect(normalizeBandScale(1.09)).toBe(1.0);
    expect(normalizeBandScale(1.11)).toBe(1.2);
    expect(normalizeBandScale(1.15)).toBe(1.2);
    expect(normalizeBandScale(1.25)).toBe(1.2);
    expect(normalizeBandScale(1.29)).toBe(1.2);
    expect(normalizeBandScale(1.31)).toBe(1.4);
    expect(normalizeBandScale(1.35)).toBe(1.4);
    expect(normalizeBandScale(2.29)).toBe(2.2);
    expect(normalizeBandScale(2.31)).toBe(2.4);
    expect(normalizeBandScale(2.35)).toBe(2.4);
    expect(normalizeBandScale(2.39)).toBe(2.4);
  });

  it('段階ちょうど中間の値は浮動小数の差で決まる（現行挙動の固定）', () => {
    // 厳密な同点ではなく Math.abs の差の大小で決まるため、上下が一様ではない
    expect(normalizeBandScale(1.1)).toBe(1.2);
    expect(normalizeBandScale(1.3)).toBe(1.4);
    expect(normalizeBandScale(1.5)).toBe(1.4);
    expect(normalizeBandScale(1.7)).toBe(1.6);
    expect(normalizeBandScale(1.9)).toBe(1.8);
    expect(normalizeBandScale(2.1)).toBe(2.0);
    expect(normalizeBandScale(2.3)).toBe(2.2);
  });

  it('どの入力でも戻り値は必ず段階のいずれかになる', () => {
    const inputs = [undefined, null, '', 'x', NaN, Infinity, -5, 0, 1.03, 1.77, 2.13, 3, '2.2', true, {}];
    for (const v of inputs) {
      expect(BAND_SCALE_STEPS).toContain(normalizeBandScale(v));
    }
  });
});

describe('bandScale.extra（stepBandScale）', () => {
  it('全段階を1つずつ送り・戻しできる', () => {
    expect(stepBandScale(1.0, 1)).toBe(1.2);
    expect(stepBandScale(1.2, 1)).toBe(1.4);
    expect(stepBandScale(1.4, 1)).toBe(1.6);
    expect(stepBandScale(1.8, 1)).toBe(2.0);
    expect(stepBandScale(2.0, 1)).toBe(2.2);
    expect(stepBandScale(2.2, 1)).toBe(2.4);
    expect(stepBandScale(2.2, -1)).toBe(2.0);
    expect(stepBandScale(2.0, -1)).toBe(1.8);
    expect(stepBandScale(1.4, -1)).toBe(1.2);
    expect(stepBandScale(1.2, -1)).toBe(1.0);
  });

  it('壊れた現在値はまず既定（1.6）に正規化されてから送られる', () => {
    expect(stepBandScale(null, 1)).toBe(1.8);
    expect(stepBandScale(null, -1)).toBe(1.4);
    expect(stepBandScale(undefined, 1)).toBe(1.8);
    expect(stepBandScale('こわれた値', 1)).toBe(1.8);
    expect(stepBandScale('こわれた値', -1)).toBe(1.4);
    expect(stepBandScale(NaN, -1)).toBe(1.4);
  });

  it('範囲外の現在値は端に正規化されてから送られる', () => {
    expect(stepBandScale(0.5, 1)).toBe(1.2);
    expect(stepBandScale(0.5, -1)).toBe(1.0);
    expect(stepBandScale(99, 1)).toBe(2.4);
    expect(stepBandScale(99, -1)).toBe(2.2);
  });

  it('中途半端な現在値は最寄り段に正規化されてから送られる', () => {
    expect(stepBandScale(1.27, 1)).toBe(1.4);
    expect(stepBandScale(1.27, -1)).toBe(1.0);
  });

  it('dir は -1 のときだけ戻り、それ以外はすべて進み扱いになる（現行挙動の固定）', () => {
    expect(stepBandScale(1.6, 0)).toBe(1.8);
    expect(stepBandScale(1.6, undefined)).toBe(1.8);
    expect(stepBandScale(1.6, null)).toBe(1.8);
    expect(stepBandScale(1.6, 2)).toBe(1.8);
    expect(stepBandScale(1.6, -2)).toBe(1.8);
    expect(stepBandScale(1.6, '-1')).toBe(1.8);
  });

  it('文字列の現在値も正規化されてから送られる', () => {
    expect(stepBandScale('1.6', 1)).toBe(1.8);
    expect(stepBandScale('2.4', -1)).toBe(2.2);
  });
});

describe('bandScale.extra（applyBandScale）', () => {
  it('正規化された値が文字列で書かれる（2.0 は "2"）', () => {
    const d = fakeDoc();
    expect(applyBandScale(d, 2.0)).toBe(2.0);
    expect(d._props.get('--nl-band-scale')).toBe('2');
  });

  it('壊れた値・範囲外でも、書かれるのは正規化後の値', () => {
    const a = fakeDoc();
    expect(applyBandScale(a, 'こわれた値')).toBe(1.6);
    expect(a._props.get('--nl-band-scale')).toBe('1.6');

    const b = fakeDoc();
    expect(applyBandScale(b, 99)).toBe(2.4);
    expect(b._props.get('--nl-band-scale')).toBe('2.4');

    const c = fakeDoc();
    expect(applyBandScale(c, 0)).toBe(1.0);
    expect(c._props.get('--nl-band-scale')).toBe('1');
  });

  it('doc の形が不完全でも落ちず、倍率だけ返る', () => {
    expect(applyBandScale(undefined, 1.4)).toBe(1.4);
    expect(applyBandScale({}, 1.4)).toBe(1.4);
    expect(applyBandScale({ documentElement: null }, 1.4)).toBe(1.4);
    expect(applyBandScale({ documentElement: {} }, 1.4)).toBe(1.4);
    expect(applyBandScale({ documentElement: { style: {} } }, 1.4)).toBe(1.4);
    expect(applyBandScale({ documentElement: { style: { setProperty: '関数ではない' } } }, 1.4)).toBe(1.4);
  });

  it('setProperty が例外を投げても握りつぶして倍率を返す', () => {
    const d = {
      documentElement: {
        style: { setProperty() { throw new Error('作り物の失敗'); } }
      }
    };
    expect(() => applyBandScale(d, 2.0)).not.toThrow();
    expect(applyBandScale(d, 2.0)).toBe(2.0);
  });

  it('documentElement の取得自体が例外でも落ちない', () => {
    const d = {};
    Object.defineProperty(d, 'documentElement', {
      get() { throw new Error('作り物の失敗'); }
    });
    expect(() => applyBandScale(d, 1.2)).not.toThrow();
    expect(applyBandScale(d, 1.2)).toBe(1.2);
  });

  it('同じ doc へ続けて適用すると最後の値で上書きされる', () => {
    const d = fakeDoc();
    applyBandScale(d, 1.2);
    applyBandScale(d, 2.2);
    expect(d._props.get('--nl-band-scale')).toBe('2.2');
    expect(d._props.size).toBe(1);
  });
});

describe('bandScale.extra（formatBandScale）', () => {
  it('全段階が百分率ラベルになる', () => {
    expect(formatBandScale(1.0)).toBe('100%');
    expect(formatBandScale(1.2)).toBe('120%');
    expect(formatBandScale(1.4)).toBe('140%');
    expect(formatBandScale(1.8)).toBe('180%');
    expect(formatBandScale(2.0)).toBe('200%');
    expect(formatBandScale(2.2)).toBe('220%');
  });

  it('壊れた値・未設定は既定の 160% 、範囲外は端のパーセントになる', () => {
    expect(formatBandScale(null)).toBe('160%');
    expect(formatBandScale(undefined)).toBe('160%');
    expect(formatBandScale('')).toBe('160%');
    expect(formatBandScale('こわれた値')).toBe('160%');
    expect(formatBandScale(NaN)).toBe('160%');
    expect(formatBandScale(Infinity)).toBe('160%');
    expect(formatBandScale(0)).toBe('100%');
    expect(formatBandScale(-3)).toBe('100%');
    expect(formatBandScale(99)).toBe('240%');
  });

  it('ラベルは正規化後の段階で作られる（中途半端な値は丸まった段のパーセント）', () => {
    expect(formatBandScale(1.27)).toBe('120%');
    expect(formatBandScale(1.33)).toBe('140%');
    expect(formatBandScale('1.8')).toBe('180%');
    expect(formatBandScale(2.39)).toBe('240%');
  });
});
