import { describe, it, expect } from 'vitest';
import {
  METER_HALF_LIFE_MS,
  COMBO_WINDOW_MS,
  MILESTONE_TIER_LADDER,
  GIFT_TIER_LADDER,
  makeInitialExcitementMeter,
  meterStateFor,
  makeInitialComboState,
  directHit,
} from './effectDirector.js';

describe('constants', () => {
  it('METER_HALF_LIFE_MS は 60000', () => {
    expect(METER_HALF_LIFE_MS).toBe(60_000);
  });

  it('COMBO_WINDOW_MS は 30000', () => {
    expect(COMBO_WINDOW_MS).toBe(30_000);
  });

  it('MILESTONE_TIER_LADDER は弱→強の順で凍結されている', () => {
    expect(MILESTONE_TIER_LADDER).toEqual([
      'milestone_soft',
      'milestone_hard',
      'milestone_jackpot',
    ]);
    expect(Object.isFrozen(MILESTONE_TIER_LADDER)).toBe(true);
  });

  it('GIFT_TIER_LADDER は弱→強の順で凍結されている', () => {
    expect(GIFT_TIER_LADDER).toEqual([
      'gift_small',
      'gift_medium',
      'gift_large',
      'gift_mega',
    ]);
    expect(Object.isFrozen(GIFT_TIER_LADDER)).toBe(true);
  });
});

describe('makeInitialExcitementMeter', () => {
  it('初期値を返す', () => {
    expect(makeInitialExcitementMeter()).toEqual({ value: 0, updatedAt: 0 });
  });

  it('毎回新しい object を返す', () => {
    const a = makeInitialExcitementMeter();
    const b = makeInitialExcitementMeter();
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
    a.value = 999;
    a.updatedAt = 12345;
    expect(b).toEqual({ value: 0, updatedAt: 0 });
    expect(makeInitialExcitementMeter()).toEqual({ value: 0, updatedAt: 0 });
  });
});

describe('makeInitialComboState', () => {
  it('初期値を返す', () => {
    expect(makeInitialComboState()).toEqual({
      lastHitAt: 0,
      comboCount: 0,
      kind: '',
      promotedSteps: 0,
    });
  });

  it('毎回新しい object を返す', () => {
    const a = makeInitialComboState();
    const b = makeInitialComboState();
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
    a.lastHitAt = 999;
    a.comboCount = 42;
    a.kind = 'milestone_jackpot';
    a.promotedSteps = 2;
    expect(b).toEqual({
      lastHitAt: 0,
      comboCount: 0,
      kind: '',
      promotedSteps: 0,
    });
    expect(makeInitialComboState()).toEqual({
      lastHitAt: 0,
      comboCount: 0,
      kind: '',
      promotedSteps: 0,
    });
  });
});

describe('meterStateFor - 基本と仕様例', () => {
  it('(null, 1000, 2) は加算のみで {value:2, updatedAt:1000}', () => {
    expect(meterStateFor(null, 1000, 2)).toEqual({ value: 2, updatedAt: 1000 });
  });

  it('undefined prev でも初期状態から加算する', () => {
    expect(meterStateFor(undefined, 1000, 2)).toEqual({ value: 2, updatedAt: 1000 });
  });

  it('addWeight 省略時は 0', () => {
    expect(meterStateFor(null, 1000)).toEqual({ value: 0, updatedAt: 1000 });
    expect(meterStateFor(null, 1000, undefined)).toEqual({ value: 0, updatedAt: 1000 });
  });

  it('半減期ちょうどで半分になり、そこへ加算される', () => {
    expect(meterStateFor({ value: 8, updatedAt: 1000 }, 61000, 1)).toEqual({
      value: 5,
      updatedAt: 61000,
    });
  });

  it('2半減期で 1/4 になる', () => {
    expect(meterStateFor({ value: 16, updatedAt: 1000 }, 121000, 0)).toEqual({
      value: 4,
      updatedAt: 121000,
    });
  });

  it('半減期の半分では sqrt(0.5) 倍になる', () => {
    const r = meterStateFor({ value: 10, updatedAt: 1000 }, 31000, 0);
    expect(r.updatedAt).toBe(31000);
    expect(r.value).toBeCloseTo(7.0710678118654755, 12);
  });

  it('経過 0 では減衰しない', () => {
    expect(meterStateFor({ value: 8, updatedAt: 1000 }, 1000, 0)).toEqual({
      value: 8,
      updatedAt: 1000,
    });
  });

  it('時計が戻ったら経過 0 として減衰しない', () => {
    expect(meterStateFor({ value: 8, updatedAt: 5000 }, 1000)).toEqual({
      value: 8,
      updatedAt: 1000,
    });
    expect(meterStateFor({ value: 8, updatedAt: 5000 }, 4999, 3)).toEqual({
      value: 11,
      updatedAt: 4999,
    });
  });

  it('updatedAt が 0 なら経過 0（now が大きくても減衰しない）', () => {
    expect(meterStateFor({ value: 16, updatedAt: 0 }, 999999, 0)).toEqual({
      value: 16,
      updatedAt: 999999,
    });
    expect(meterStateFor({ value: 16 }, 999999, 0)).toEqual({
      value: 16,
      updatedAt: 999999,
    });
  });

  it('カスタム halfLifeMs を使う', () => {
    expect(
      meterStateFor({ value: 4, updatedAt: 1000 }, 2000, 0, { halfLifeMs: 1000 })
    ).toEqual({ value: 2, updatedAt: 2000 });
    expect(
      meterStateFor({ value: 4, updatedAt: 1000 }, 3000, 0, { halfLifeMs: 1000 })
    ).toEqual({ value: 1, updatedAt: 3000 });
  });

  it('prev を変更しない', () => {
    const prev = { value: 8, updatedAt: 1000 };
    const r = meterStateFor(prev, 61000, 1);
    expect(prev).toEqual({ value: 8, updatedAt: 1000 });
    expect(r).not.toBe(prev);
  });
});

describe('meterStateFor - 異常な入力・境界値', () => {
  it('({value:-3}, "x", -1) は {value:0, updatedAt:0}', () => {
    expect(meterStateFor({ value: -3 }, 'x', -1)).toEqual({ value: 0, updatedAt: 0 });
  });

  it('prev の value / updatedAt は負数を 0 に丸める', () => {
    expect(meterStateFor({ value: -3, updatedAt: -100 }, 1000, 0)).toEqual({
      value: 0,
      updatedAt: 1000,
    });
    // updatedAt が負 -> 0 扱いなので経過 0、value はそのまま残るケース
    expect(meterStateFor({ value: 6, updatedAt: -100 }, 1000, 0)).toEqual({
      value: 6,
      updatedAt: 1000,
    });
  });

  it('addWeight の負数・NaN・非数値は 0 として扱う', () => {
    expect(meterStateFor(null, 1000, -1)).toEqual({ value: 0, updatedAt: 1000 });
    expect(meterStateFor(null, 1000, NaN)).toEqual({ value: 0, updatedAt: 1000 });
    expect(meterStateFor(null, 1000, null)).toEqual({ value: 0, updatedAt: 1000 });
    expect(meterStateFor(null, 1000, '')).toEqual({ value: 0, updatedAt: 1000 });
    expect(meterStateFor(null, 1000, 'abc')).toEqual({ value: 0, updatedAt: 1000 });
    expect(meterStateFor(null, 1000, '🎉')).toEqual({ value: 0, updatedAt: 1000 });
    expect(meterStateFor(null, 1000, '２')).toEqual({ value: 0, updatedAt: 1000 });
  });

  it('addWeight の数値文字列は数値として扱う', () => {
    expect(meterStateFor(null, 1000, '2')).toEqual({ value: 2, updatedAt: 1000 });
    expect(meterStateFor(null, 1000, '2.5')).toEqual({ value: 2.5, updatedAt: 1000 });
  });

  it('now が有限でなければ 0 になる', () => {
    expect(meterStateFor(null, NaN, 2)).toEqual({ value: 2, updatedAt: 0 });
    expect(meterStateFor(null, Infinity, 2)).toEqual({ value: 2, updatedAt: 0 });
    expect(meterStateFor(null, -Infinity, 2)).toEqual({ value: 2, updatedAt: 0 });
    expect(meterStateFor(null, undefined, 2)).toEqual({ value: 2, updatedAt: 0 });
    expect(meterStateFor(null, 'x', 2)).toEqual({ value: 2, updatedAt: 0 });
    expect(meterStateFor(null, '🎉', 2)).toEqual({ value: 2, updatedAt: 0 });
    expect(meterStateFor(null, '', 2)).toEqual({ value: 2, updatedAt: 0 });
  });

  it('now の数値文字列は数値として扱い、全角数字文字列は 0 になる', () => {
    expect(meterStateFor(null, '1000', 2)).toEqual({ value: 2, updatedAt: 1000 });
    expect(meterStateFor({ value: 8, updatedAt: 1000 }, '６１０００', 0)).toEqual({
      value: 8,
      updatedAt: 0,
    });
  });

  it('now が null のときは 0 になる', () => {
    expect(meterStateFor(null, null, 2)).toEqual({ value: 2, updatedAt: 0 });
  });

  it('now が負数ならそのまま updatedAt になり、減衰はしない', () => {
    expect(meterStateFor({ value: 8, updatedAt: 1000 }, -500, 0)).toEqual({
      value: 8,
      updatedAt: -500,
    });
  });

  it('prev が object でない場合は初期状態として扱う', () => {
    expect(meterStateFor('abc', 1000, 2)).toEqual({ value: 2, updatedAt: 1000 });
    expect(meterStateFor(123, 1000, 2)).toEqual({ value: 2, updatedAt: 1000 });
    expect(meterStateFor(true, 1000, 2)).toEqual({ value: 2, updatedAt: 1000 });
    expect(meterStateFor([], 1000, 2)).toEqual({ value: 2, updatedAt: 1000 });
    expect(meterStateFor({}, 1000, 2)).toEqual({ value: 2, updatedAt: 1000 });
  });

  it('prev の value / updatedAt の数値文字列は数値として扱う', () => {
    expect(meterStateFor({ value: '8', updatedAt: '1000' }, 61000, '2')).toEqual({
      value: 6,
      updatedAt: 61000,
    });
  });

  it('prev の value / updatedAt が非数値・絵文字・全角なら 0 として扱う', () => {
    expect(meterStateFor({ value: 'abc', updatedAt: 'xyz' }, 61000, 1)).toEqual({
      value: 1,
      updatedAt: 61000,
    });
    expect(meterStateFor({ value: '🎉🎉', updatedAt: '🎉' }, 61000, 1)).toEqual({
      value: 1,
      updatedAt: 61000,
    });
    expect(meterStateFor({ value: '８', updatedAt: '１０００' }, 61000, 1)).toEqual({
      value: 1,
      updatedAt: 61000,
    });
    expect(meterStateFor({ value: NaN, updatedAt: NaN }, 61000, 1)).toEqual({
      value: 1,
      updatedAt: 61000,
    });
    expect(meterStateFor({ value: null, updatedAt: null }, 61000, 1)).toEqual({
      value: 1,
      updatedAt: 61000,
    });
    expect(meterStateFor({ value: undefined, updatedAt: undefined }, 61000, 1)).toEqual({
      value: 1,
      updatedAt: 61000,
    });
    expect(meterStateFor({ value: '', updatedAt: '' }, 61000, 1)).toEqual({
      value: 1,
      updatedAt: 61000,
    });
  });

  it('halfLifeMs が正でない / 非数値なら既定 60000 を使う', () => {
    const prev = { value: 8, updatedAt: 1000 };
    expect(meterStateFor(prev, 61000, 0, { halfLifeMs: 0 })).toEqual({ value: 4, updatedAt: 61000 });
    expect(meterStateFor(prev, 61000, 0, { halfLifeMs: -1000 })).toEqual({ value: 4, updatedAt: 61000 });
    expect(meterStateFor(prev, 61000, 0, { halfLifeMs: NaN })).toEqual({ value: 4, updatedAt: 61000 });
    expect(meterStateFor(prev, 61000, 0, { halfLifeMs: null })).toEqual({ value: 4, updatedAt: 61000 });
    expect(meterStateFor(prev, 61000, 0, { halfLifeMs: '' })).toEqual({ value: 4, updatedAt: 61000 });
    expect(meterStateFor(prev, 61000, 0, { halfLifeMs: 'abc' })).toEqual({ value: 4, updatedAt: 61000 });
    expect(meterStateFor(prev, 61000, 0, { halfLifeMs: '🎉' })).toEqual({ value: 4, updatedAt: 61000 });
    expect(meterStateFor(prev, 61000, 0, {})).toEqual({ value: 4, updatedAt: 61000 });
    expect(meterStateFor(prev, 61000, 0)).toEqual({ value: 4, updatedAt: 61000 });
    expect(meterStateFor(prev, 61000, 0, undefined)).toEqual({ value: 4, updatedAt: 61000 });
  });

  it('halfLifeMs の数値文字列は採用される', () => {
    expect(
      meterStateFor({ value: 4, updatedAt: 1000 }, 2000, 0, { halfLifeMs: '1000' })
    ).toEqual({ value: 2, updatedAt: 2000 });
  });

  it('halfLifeMs が極小だと大きく減衰する', () => {
    const r = meterStateFor({ value: 8, updatedAt: 1000 }, 2000, 0, { halfLifeMs: 1 });
    expect(r.value).toBeCloseTo(0, 12);
    expect(r.updatedAt).toBe(2000);
  });

  it('巨大な値でも計算できる', () => {
    expect(meterStateFor(null, 1000, 1e12)).toEqual({ value: 1e12, updatedAt: 1000 });
    expect(meterStateFor({ value: 1e12, updatedAt: 1000 }, 61000, 0)).toEqual({
      value: 5e11,
      updatedAt: 61000,
    });
    const r = meterStateFor({ value: 8, updatedAt: 1000 }, Number.MAX_SAFE_INTEGER, 0);
    expect(r.value).toBe(0);
    expect(r.updatedAt).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('小数値の減衰と加算', () => {
    expect(meterStateFor({ value: 1, updatedAt: 1000 }, 61000, 0.5)).toEqual({
      value: 1,
      updatedAt: 61000,
    });
    expect(meterStateFor(null, 0, 0)).toEqual({ value: 0, updatedAt: 0 });
  });
});

describe('directHit - 基本と仕様例（MILESTONE_TIER_LADDER）', () => {
  it('初 Hit は combo1 で基準ティアのまま', () => {
    expect(directHit(null, 'milestone_soft', 1000)).toEqual({
      lastHitAt: 1000,
      comboCount: 1,
      kind: 'milestone_soft',
      promotedSteps: 0,
    });
    expect(directHit(undefined, 'milestone_soft', 1000)).toEqual({
      lastHitAt: 1000,
      comboCount: 1,
      kind: 'milestone_soft',
      promotedSteps: 0,
    });
    expect(directHit(makeInitialComboState(), 'milestone_soft', 1000)).toEqual({
      lastHitAt: 1000,
      comboCount: 1,
      kind: 'milestone_soft',
      promotedSteps: 0,
    });
  });

  it('連続 Hit で soft → hard → jackpot と昇格し、窓を外れると戻る', () => {
    const s1 = directHit(null, 'milestone_soft', 1000);
    expect(s1).toEqual({
      lastHitAt: 1000,
      comboCount: 1,
      kind: 'milestone_soft',
      promotedSteps: 0,
    });
    const s2 = directHit(s1, 'milestone_soft', 31000);
    expect(s2).toEqual({
      lastHitAt: 31000,
      comboCount: 2,
      kind: 'milestone_hard',
      promotedSteps: 1,
    });
    const s3 = directHit(s2, 'milestone_soft', 41000);
    expect(s3).toEqual({
      lastHitAt: 41000,
      comboCount: 3,
      kind: 'milestone_jackpot',
      promotedSteps: 2,
    });
    const s4 = directHit(s3, 'milestone_soft', 71001);
    expect(s4).toEqual({
      lastHitAt: 71001,
      comboCount: 1,
      kind: 'milestone_soft',
      promotedSteps: 0,
    });
  });

  it('梯子の上限で止まる（4発目以降も jackpot のまま）', () => {
    const prev = { lastHitAt: 1000, comboCount: 3, kind: 'milestone_jackpot', promotedSteps: 2 };
    expect(directHit(prev, 'milestone_soft', 2000)).toEqual({
      lastHitAt: 2000,
      comboCount: 4,
      kind: 'milestone_jackpot',
      promotedSteps: 2,
    });
    const prevMany = { lastHitAt: 1000, comboCount: 100, kind: 'milestone_jackpot', promotedSteps: 2 };
    expect(directHit(prevMany, 'milestone_soft', 2000)).toEqual({
      lastHitAt: 2000,
      comboCount: 101,
      kind: 'milestone_jackpot',
      promotedSteps: 2,
    });
  });

  it('途中のティアから始めても昇格する', () => {
    expect(directHit(null, 'milestone_hard', 1000)).toEqual({
      lastHitAt: 1000,
      comboCount: 1,
      kind: 'milestone_hard',
      promotedSteps: 0,
    });
    expect(
      directHit({ lastHitAt: 1000, comboCount: 1 }, 'milestone_hard', 2000)
    ).toEqual({
      lastHitAt: 2000,
      comboCount: 2,
      kind: 'milestone_jackpot',
      promotedSteps: 1,
    });
    expect(directHit(null, 'milestone_jackpot', 1000)).toEqual({
      lastHitAt: 1000,
      comboCount: 1,
      kind: 'milestone_jackpot',
      promotedSteps: 0,
    });
    expect(
      directHit({ lastHitAt: 1000, comboCount: 5 }, 'milestone_jackpot', 2000)
    ).toEqual({
      lastHitAt: 2000,
      comboCount: 6,
      kind: 'milestone_jackpot',
      promotedSteps: 0,
    });
  });

  it('prev を変更しない', () => {
    const prev = { lastHitAt: 1000, comboCount: 1, kind: 'milestone_soft', promotedSteps: 0 };
    const r = directHit(prev, 'milestone_soft', 2000);
    expect(prev).toEqual({
      lastHitAt: 1000,
      comboCount: 1,
      kind: 'milestone_soft',
      promotedSteps: 0,
    });
    expect(r).not.toBe(prev);
  });
});

describe('directHit - コンボ窓の境界', () => {
  it('窓ちょうど 30000ms は継続、30001ms はリセット', () => {
    const prev = { lastHitAt: 1000, comboCount: 1 };
    expect(directHit(prev, 'milestone_soft', 31000).comboCount).toBe(2);
    expect(directHit(prev, 'milestone_soft', 31001)).toEqual({
      lastHitAt: 31001,
      comboCount: 1,
      kind: 'milestone_soft',
      promotedSteps: 0,
    });
  });

  it('経過 0 は継続する', () => {
    expect(
      directHit({ lastHitAt: 1000, comboCount: 1 }, 'milestone_soft', 1000)
    ).toEqual({
      lastHitAt: 1000,
      comboCount: 2,
      kind: 'milestone_hard',
      promotedSteps: 1,
    });
  });

  it('時計が戻ったらコンボはリセットされる', () => {
    expect(
      directHit({ lastHitAt: 5000, comboCount: 2 }, 'milestone_soft', 1000)
    ).toEqual({
      lastHitAt: 1000,
      comboCount: 1,
      kind: 'milestone_soft',
      promotedSteps: 0,
    });
    expect(
      directHit({ lastHitAt: 5000, comboCount: 2 }, 'milestone_soft', 4999).comboCount
    ).toBe(1);
  });

  it('lastHitAt が 0 なら comboCount が大きくても初 Hit 扱い', () => {
    expect(
      directHit({ lastHitAt: 0, comboCount: 5 }, 'milestone_soft', 1000)
    ).toEqual({
      lastHitAt: 1000,
      comboCount: 1,
      kind: 'milestone_soft',
      promotedSteps: 0,
    });
    expect(
      directHit({ lastHitAt: -100, comboCount: 5 }, 'milestone_soft', 1000).comboCount
    ).toBe(1);
  });

  it('カスタム windowMs を使う（境界は含む）', () => {
    const prev = { lastHitAt: 1000, comboCount: 1 };
    expect(directHit(prev, 'milestone_soft', 2000, { windowMs: 1000 }).comboCount).toBe(2);
    expect(directHit(prev, 'milestone_soft', 2001, { windowMs: 1000 }).comboCount).toBe(1);
    expect(directHit(prev, 'milestone_soft', 2000, { windowMs: '1000' }).comboCount).toBe(2);
  });

  it('windowMs が正でない / 非数値なら既定 30000 を使う', () => {
    const prev = { lastHitAt: 1000, comboCount: 1 };
    for (const windowMs of [0, -1, NaN, null, '', 'abc', '🎉', undefined]) {
      expect(directHit(prev, 'milestone_soft', 31000, { windowMs }).comboCount).toBe(2);
      expect(directHit(prev, 'milestone_soft', 31001, { windowMs }).comboCount).toBe(1);
    }
    expect(directHit(prev, 'milestone_soft', 31000, {}).comboCount).toBe(2);
    expect(directHit(prev, 'milestone_soft', 31000).comboCount).toBe(2);
  });
});

describe('directHit - 梯子外の baseKind', () => {
  it("'gift' のような梯子外は kind そのまま・promotedSteps 0、コンボ数だけ数える", () => {
    expect(directHit({ lastHitAt: 1000, comboCount: 2 }, 'gift', 2000)).toEqual({
      lastHitAt: 2000,
      comboCount: 3,
      kind: 'gift',
      promotedSteps: 0,
    });
    expect(directHit(null, 'gift', 1000)).toEqual({
      lastHitAt: 1000,
      comboCount: 1,
      kind: 'gift',
      promotedSteps: 0,
    });
    expect(directHit({ lastHitAt: 1000, comboCount: 2 }, 'gift', 99999)).toEqual({
      lastHitAt: 99999,
      comboCount: 1,
      kind: 'gift',
      promotedSteps: 0,
    });
  });

  it('空文字・null・undefined・false・0 の baseKind は空文字になる', () => {
    for (const base of ['', null, undefined, false, 0]) {
      expect(directHit(null, base, 1000)).toEqual({
        lastHitAt: 1000,
        comboCount: 1,
        kind: '',
        promotedSteps: 0,
      });
    }
  });

  it('数値の baseKind は文字列化され、梯子外としてそのまま返る', () => {
    expect(directHit(null, 123, 1000)).toEqual({
      lastHitAt: 1000,
      comboCount: 1,
      kind: '123',
      promotedSteps: 0,
    });
  });

  it('全角・絵文字・空白を含む baseKind はそのまま返る', () => {
    expect(directHit(null, 'ｍｉｌｅｓｔｏｎｅ＿ｓｏｆｔ', 1000).kind).toBe('ｍｉｌｅｓｔｏｎｅ＿ｓｏｆｔ');
    expect(directHit(null, '🎉🎉🎉', 1000)).toEqual({
      lastHitAt: 1000,
      comboCount: 1,
      kind: '🎉🎉🎉',
      promotedSteps: 0,
    });
    expect(directHit(null, ' milestone_soft ', 1000).kind).toBe(' milestone_soft ');
    expect(directHit(null, 'MILESTONE_SOFT', 1000).kind).toBe('MILESTONE_SOFT');
    const long = 'x'.repeat(10000);
    expect(directHit(null, long, 1000).kind).toBe(long);
  });
});

describe('directHit - GIFT_TIER_LADDER とカスタム梯子', () => {
  it('gift_large から gift_mega へ昇格する', () => {
    expect(
      directHit({ lastHitAt: 1000, comboCount: 1 }, 'gift_large', 2000, {
        ladder: GIFT_TIER_LADDER,
      })
    ).toEqual({
      lastHitAt: 2000,
      comboCount: 2,
      kind: 'gift_mega',
      promotedSteps: 1,
    });
  });

  it('時計が戻ったら gift_large のまま combo1 に戻る', () => {
    expect(
      directHit({ lastHitAt: 5000, comboCount: 2 }, 'gift_large', 1000, {
        ladder: GIFT_TIER_LADDER,
      })
    ).toEqual({
      lastHitAt: 1000,
      comboCount: 1,
      kind: 'gift_large',
      promotedSteps: 0,
    });
  });

  it('gift_small から連続で昇格し gift_mega で止まる', () => {
    const opts = { ladder: GIFT_TIER_LADDER };
    const s1 = directHit(null, 'gift_small', 1000, opts);
    expect(s1).toEqual({ lastHitAt: 1000, comboCount: 1, kind: 'gift_small', promotedSteps: 0 });
    const s2 = directHit(s1, 'gift_small', 2000, opts);
    expect(s2).toEqual({ lastHitAt: 2000, comboCount: 2, kind: 'gift_medium', promotedSteps: 1 });
    const s3 = directHit(s2, 'gift_small', 3000, opts);
    expect(s3).toEqual({ lastHitAt: 3000, comboCount: 3, kind: 'gift_large', promotedSteps: 2 });
    const s4 = directHit(s3, 'gift_small', 4000, opts);
    expect(s4).toEqual({ lastHitAt: 4000, comboCount: 4, kind: 'gift_mega', promotedSteps: 3 });
    const s5 = directHit(s4, 'gift_small', 5000, opts);
    expect(s5).toEqual({ lastHitAt: 5000, comboCount: 5, kind: 'gift_mega', promotedSteps: 3 });
  });

  it('最上段 gift_mega は昇格しない', () => {
    expect(
      directHit({ lastHitAt: 1000, comboCount: 3 }, 'gift_mega', 2000, {
        ladder: GIFT_TIER_LADDER,
      })
    ).toEqual({
      lastHitAt: 2000,
      comboCount: 4,
      kind: 'gift_mega',
      promotedSteps: 0,
    });
  });

  it('既定梯子では gift 系は梯子外になる', () => {
    expect(directHit({ lastHitAt: 1000, comboCount: 1 }, 'gift_large', 2000)).toEqual({
      lastHitAt: 2000,
      comboCount: 2,
      kind: 'gift_large',
      promotedSteps: 0,
    });
  });

  it('GIFT 梯子では milestone 系は梯子外になる', () => {
    expect(
      directHit({ lastHitAt: 1000, comboCount: 1 }, 'milestone_soft', 2000, {
        ladder: GIFT_TIER_LADDER,
      })
    ).toEqual({
      lastHitAt: 2000,
      comboCount: 2,
      kind: 'milestone_soft',
      promotedSteps: 0,
    });
  });

  it('空の梯子では全て梯子外になる', () => {
    expect(directHit(null, 'milestone_soft', 1000, { ladder: [] })).toEqual({
      lastHitAt: 1000,
      comboCount: 1,
      kind: 'milestone_soft',
      promotedSteps: 0,
    });
  });

  it('1要素の梯子では昇格先が無い', () => {
    expect(
      directHit({ lastHitAt: 1000, comboCount: 4 }, 'only', 2000, { ladder: ['only'] })
    ).toEqual({
      lastHitAt: 2000,
      comboCount: 5,
      kind: 'only',
      promotedSteps: 0,
    });
  });

  it('カスタム梯子でも上限で止まる', () => {
    expect(
      directHit({ lastHitAt: 1000, comboCount: 4 }, 'a', 2000, { ladder: ['a', 'b'] })
    ).toEqual({
      lastHitAt: 2000,
      comboCount: 5,
      kind: 'b',
      promotedSteps: 1,
    });
  });

  it('ladder が配列でなければ既定梯子を使う', () => {
    const prev = { lastHitAt: 1000, comboCount: 1 };
    for (const ladder of [null, undefined, 'milestone_soft', 123, {}, '🎉']) {
      expect(directHit(prev, 'milestone_soft', 2000, { ladder })).toEqual({
        lastHitAt: 2000,
        comboCount: 2,
        kind: 'milestone_hard',
        promotedSteps: 1,
      });
    }
  });
});

describe('directHit - 異常な prev / now', () => {
  it('prev が object でない場合は初 Hit 扱い', () => {
    for (const prev of ['abc', 123, true, []]) {
      expect(directHit(prev, 'milestone_soft', 1000)).toEqual({
        lastHitAt: 1000,
        comboCount: 1,
        kind: 'milestone_soft',
        promotedSteps: 0,
      });
    }
    expect(directHit({}, 'milestone_soft', 1000).comboCount).toBe(1);
  });

  it('prev.comboCount は切り捨て・負数丸め・数値文字列を処理する', () => {
    expect(
      directHit({ lastHitAt: 1000, comboCount: 2.9 }, 'milestone_soft', 2000).comboCount
    ).toBe(3);
    expect(
      directHit({ lastHitAt: 1000, comboCount: '2' }, 'milestone_soft', 2000).comboCount
    ).toBe(3);
    expect(
      directHit({ lastHitAt: 1000, comboCount: -5 }, 'milestone_soft', 2000)
    ).toEqual({
      lastHitAt: 2000,
      comboCount: 1,
      kind: 'milestone_soft',
      promotedSteps: 0,
    });
    expect(
      directHit({ lastHitAt: 1000, comboCount: NaN }, 'milestone_soft', 2000).comboCount
    ).toBe(1);
    expect(
      directHit({ lastHitAt: 1000, comboCount: 'abc' }, 'milestone_soft', 2000).comboCount
    ).toBe(1);
    expect(
      directHit({ lastHitAt: 1000, comboCount: '🎉' }, 'milestone_soft', 2000).comboCount
    ).toBe(1);
    expect(
      directHit({ lastHitAt: 1000 }, 'milestone_soft', 2000).comboCount
    ).toBe(1);
  });

  it('prev.lastHitAt の数値文字列は数値として扱う', () => {
    expect(
      directHit({ lastHitAt: '1000', comboCount: 1 }, 'milestone_soft', 2000).comboCount
    ).toBe(2);
    expect(
      directHit({ lastHitAt: 'abc', comboCount: 5 }, 'milestone_soft', 2000).comboCount
    ).toBe(1);
    expect(
      directHit({ lastHitAt: null, comboCount: 5 }, 'milestone_soft', 2000).comboCount
    ).toBe(1);
  });

  it('now が有限でなければ 0 になりコンボはリセットされる', () => {
    const prev = { lastHitAt: 1000, comboCount: 2 };
    for (const now of [NaN, Infinity, -Infinity, undefined, 'x', '🎉', '']) {
      expect(directHit(prev, 'milestone_soft', now)).toEqual({
        lastHitAt: 0,
        comboCount: 1,
        kind: 'milestone_soft',
        promotedSteps: 0,
      });
    }
    expect(directHit(prev, 'milestone_soft', null)).toEqual({
      lastHitAt: 0,
      comboCount: 1,
      kind: 'milestone_soft',
      promotedSteps: 0,
    });
  });

  it('now の数値文字列は数値として扱い、全角数字文字列は 0 になる', () => {
    expect(
      directHit({ lastHitAt: 1000, comboCount: 1 }, 'milestone_soft', '2000')
    ).toEqual({
      lastHitAt: 2000,
      comboCount: 2,
      kind: 'milestone_hard',
      promotedSteps: 1,
    });
    expect(
      directHit({ lastHitAt: 1000, comboCount: 1 }, 'milestone_soft', '２０００')
    ).toEqual({
      lastHitAt: 0,
      comboCount: 1,
      kind: 'milestone_soft',
      promotedSteps: 0,
    });
  });

  it('巨大な now では窓を外れてリセットされる', () => {
    expect(
      directHit({ lastHitAt: 1000, comboCount: 9 }, 'milestone_soft', Number.MAX_SAFE_INTEGER)
    ).toEqual({
      lastHitAt: Number.MAX_SAFE_INTEGER,
      comboCount: 1,
      kind: 'milestone_soft',
      promotedSteps: 0,
    });
  });

  it('now が 0 の初 Hit は lastHitAt 0 で返る', () => {
    expect(directHit(null, 'milestone_soft', 0)).toEqual({
      lastHitAt: 0,
      comboCount: 1,
      kind: 'milestone_soft',
      promotedSteps: 0,
    });
  });
});
