import { describe, it, expect } from 'vitest';
import {
  ARRIVAL_EFFECT_CD_MS,
  ARRIVAL_EMOJI,
  buildArrivalLabel,
  arrivalSoundKindForCount,
  shouldFireArrivalEffect,
  arrivalMeterWeight,
} from './arrivalEffect.js';

describe('constants', () => {
  it('ARRIVAL_EFFECT_CD_MS は 20000', () => {
    expect(ARRIVAL_EFFECT_CD_MS).toBe(20_000);
  });

  it('ARRIVAL_EMOJI はドアの絵文字', () => {
    expect(ARRIVAL_EMOJI).toBe('🚪');
  });
});

describe('buildArrivalLabel', () => {
  it('parsed が null / undefined のときは 来場', () => {
    expect(buildArrivalLabel(null)).toBe('来場');
    expect(buildArrivalLabel(undefined)).toBe('来場');
  });

  it('parsed がオブジェクトでないときは 来場', () => {
    expect(buildArrivalLabel('')).toBe('来場');
    expect(buildArrivalLabel('テスト文字')).toBe('来場');
    expect(buildArrivalLabel(0)).toBe('来場');
    expect(buildArrivalLabel(123)).toBe('来場');
    expect(buildArrivalLabel(true)).toBe('来場');
    expect(buildArrivalLabel([])).toBe('来場');
  });

  it('entries が無い / 配列でない / 空のときは 来場', () => {
    expect(buildArrivalLabel({})).toBe('来場');
    expect(buildArrivalLabel({ entries: null })).toBe('来場');
    expect(buildArrivalLabel({ entries: undefined })).toBe('来場');
    expect(buildArrivalLabel({ entries: [] })).toBe('来場');
    expect(buildArrivalLabel({ entries: '' })).toBe('来場');
    expect(buildArrivalLabel({ entries: 'abc' })).toBe('来場');
    expect(buildArrivalLabel({ entries: 3 })).toBe('来場');
    expect(buildArrivalLabel({ entries: { length: 1 } })).toBe('来場');
  });

  it('1件のときは先頭 keyword を trim して返す', () => {
    expect(buildArrivalLabel({ entries: [{ keyword: 'テスト' }] })).toBe('テスト');
    expect(buildArrivalLabel({ entries: [{ keyword: ' k ' }] })).toBe('k');
    expect(buildArrivalLabel({ entries: [{ keyword: '  a b  ' }] })).toBe('a b');
    expect(buildArrivalLabel({ entries: [{ keyword: '\t\n  x \n' }] })).toBe('x');
    expect(buildArrivalLabel({ entries: [{ keyword: 'ＡＢＣ' }] })).toBe('ＡＢＣ');
  });

  it('1件で keyword が無い / 空のときは空文字', () => {
    expect(buildArrivalLabel({ entries: [{}] })).toBe('');
    expect(buildArrivalLabel({ entries: [{ keyword: '' }] })).toBe('');
    expect(buildArrivalLabel({ entries: [{ keyword: '   ' }] })).toBe('');
    expect(buildArrivalLabel({ entries: [{ keyword: null }] })).toBe('');
    expect(buildArrivalLabel({ entries: [{ keyword: undefined }] })).toBe('');
    expect(buildArrivalLabel({ entries: [{ keyword: 0 }] })).toBe('');
    expect(buildArrivalLabel({ entries: [{ keyword: false }] })).toBe('');
  });

  it('keyword が文字列でないときは String 化される（0 / false を除く）', () => {
    expect(buildArrivalLabel({ entries: [{ keyword: 123 }] })).toBe('123');
    expect(buildArrivalLabel({ entries: [{ keyword: true }] })).toBe('true');
  });

  it('ちょうど14文字のときは省略しない', () => {
    expect(buildArrivalLabel({ entries: [{ keyword: 'あいうえおかきくけこさしす' }] })).toBe(
      'あいうえおかきくけこさしす',
    );
    expect(buildArrivalLabel({ entries: [{ keyword: 'a'.repeat(14) }] })).toBe('a'.repeat(14));
    expect(buildArrivalLabel({ entries: [{ keyword: '🚪'.repeat(14) }] })).toBe('🚪'.repeat(14));
    expect(buildArrivalLabel({ entries: [{ keyword: 'ＡＢＣＤＥＦＧＨＩＪＫＬＭＮ' }] })).toBe(
      'ＡＢＣＤＥＦＧＨＩＪＫＬＭＮ',
    );
  });

  it('15文字以上のときは14文字 + … に切り詰める', () => {
    expect(buildArrivalLabel({ entries: [{ keyword: 'あいうえおかきくけこさしすせそ' }] })).toBe(
      'あいうえおかきくけこさしすせ…',
    );
    expect(buildArrivalLabel({ entries: [{ keyword: 'a'.repeat(15) }] })).toBe(
      `${'a'.repeat(14)}…`,
    );
    expect(buildArrivalLabel({ entries: [{ keyword: 'a'.repeat(100) }] })).toBe(
      `${'a'.repeat(14)}…`,
    );
    expect(buildArrivalLabel({ entries: [{ keyword: 'ＡＢＣＤＥＦＧＨＩＪＫＬＭＮＯ' }] })).toBe(
      'ＡＢＣＤＥＦＧＨＩＪＫＬＭＮ…',
    );
  });

  it('絵文字はコードポイント単位で数え、サロゲートペアを割らない', () => {
    expect(buildArrivalLabel({ entries: [{ keyword: '🚪'.repeat(15) }] })).toBe(
      `${'🚪'.repeat(14)}…`,
    );
    expect(buildArrivalLabel({ entries: [{ keyword: '😀'.repeat(15) }] })).toBe(
      `${'😀'.repeat(14)}…`,
    );
    expect(buildArrivalLabel({ entries: [{ keyword: ` ${'🚪'.repeat(15)} ` }] })).toBe(
      `${'🚪'.repeat(14)}…`,
    );
  });

  it('切り詰めは trim の後に行われる', () => {
    expect(buildArrivalLabel({ entries: [{ keyword: `  ${'b'.repeat(14)}  ` }] })).toBe(
      'b'.repeat(14),
    );
    expect(buildArrivalLabel({ entries: [{ keyword: `  ${'b'.repeat(15)}  ` }] })).toBe(
      `${'b'.repeat(14)}…`,
    );
  });

  it('2件以上のときは「<先頭> ほか<残り件数>件」になる', () => {
    expect(buildArrivalLabel({ entries: [{ keyword: 'k' }, { keyword: 'z' }] })).toBe('k ほか1件');
    expect(buildArrivalLabel({ entries: [{ keyword: ' k ' }, { keyword: 'z' }, {}] })).toBe(
      'k ほか2件',
    );
    expect(
      buildArrivalLabel({
        entries: [{ keyword: '先頭' }, { keyword: '次' }, { keyword: '三' }, { keyword: '四' }],
      }),
    ).toBe('先頭 ほか3件');
  });

  it('残り件数は keyword の有無を問わず entries.length - 1 で数える', () => {
    expect(buildArrivalLabel({ entries: [{ keyword: 'a' }, {}, {}, {}] })).toBe('a ほか3件');
    expect(buildArrivalLabel({ entries: Array.from({ length: 100 }, () => ({})) })).toBe(
      ' ほか99件',
    );
  });

  it('先頭が空でも複数件なら「 ほかN件」形式になる', () => {
    expect(buildArrivalLabel({ entries: [{}, { keyword: 'x' }] })).toBe(' ほか1件');
    expect(buildArrivalLabel({ entries: [{ keyword: '' }, { keyword: 'x' }] })).toBe(' ほか1件');
    expect(buildArrivalLabel({ entries: [{ keyword: '   ' }, { keyword: 'x' }] })).toBe(
      ' ほか1件',
    );
  });

  it('先頭が長い場合は切り詰めた上で ほかN件 を付ける', () => {
    expect(
      buildArrivalLabel({
        entries: [{ keyword: 'あいうえおかきくけこさしすせそ' }, { keyword: 'z' }],
      }),
    ).toBe('あいうえおかきくけこさしすせ… ほか1件');
    expect(
      buildArrivalLabel({ entries: [{ keyword: '🚪'.repeat(15) }, { keyword: 'z' }] }),
    ).toBe(`${'🚪'.repeat(14)}… ほか1件`);
  });
});

describe('arrivalSoundKindForCount', () => {
  it('あらゆる入力で常に hold_lamp を返す', () => {
    expect(arrivalSoundKindForCount(0)).toBe('hold_lamp');
    expect(arrivalSoundKindForCount(1)).toBe('hold_lamp');
    expect(arrivalSoundKindForCount(2)).toBe('hold_lamp');
    expect(arrivalSoundKindForCount(100)).toBe('hold_lamp');
    expect(arrivalSoundKindForCount(1_000_000)).toBe('hold_lamp');
    expect(arrivalSoundKindForCount(Number.MAX_SAFE_INTEGER)).toBe('hold_lamp');
    expect(arrivalSoundKindForCount(Infinity)).toBe('hold_lamp');
    expect(arrivalSoundKindForCount(-1)).toBe('hold_lamp');
    expect(arrivalSoundKindForCount(-Infinity)).toBe('hold_lamp');
    expect(arrivalSoundKindForCount(0.5)).toBe('hold_lamp');
    expect(arrivalSoundKindForCount(NaN)).toBe('hold_lamp');
  });

  it('非数値入力でも hold_lamp を返す', () => {
    expect(arrivalSoundKindForCount(null)).toBe('hold_lamp');
    expect(arrivalSoundKindForCount(undefined)).toBe('hold_lamp');
    expect(arrivalSoundKindForCount()).toBe('hold_lamp');
    expect(arrivalSoundKindForCount('')).toBe('hold_lamp');
    expect(arrivalSoundKindForCount('x')).toBe('hold_lamp');
    expect(arrivalSoundKindForCount('100')).toBe('hold_lamp');
    expect(arrivalSoundKindForCount('🚪')).toBe('hold_lamp');
    expect(arrivalSoundKindForCount('全角テスト')).toBe('hold_lamp');
    expect(arrivalSoundKindForCount(true)).toBe('hold_lamp');
    expect(arrivalSoundKindForCount(false)).toBe('hold_lamp');
    expect(arrivalSoundKindForCount({})).toBe('hold_lamp');
    expect(arrivalSoundKindForCount([])).toBe('hold_lamp');
    expect(arrivalSoundKindForCount([100])).toBe('hold_lamp');
  });
});

describe('shouldFireArrivalEffect', () => {
  it('既定 CD は 20000ms で、ちょうど CD で true、1ms 足りなければ false', () => {
    expect(shouldFireArrivalEffect(0, 20_000)).toBe(true);
    expect(shouldFireArrivalEffect(0, 19_999)).toBe(false);
    expect(shouldFireArrivalEffect(0, 20_001)).toBe(true);
    expect(shouldFireArrivalEffect(1000, 21_000)).toBe(true);
    expect(shouldFireArrivalEffect(1000, 20_999)).toBe(false);
    expect(shouldFireArrivalEffect(0, 0)).toBe(false);
  });

  it('カスタム CD でも境界は >= で判定する', () => {
    expect(shouldFireArrivalEffect(0, 5, 5)).toBe(true);
    expect(shouldFireArrivalEffect(0, 4, 5)).toBe(false);
    expect(shouldFireArrivalEffect(5, 5, 0)).toBe(true);
    expect(shouldFireArrivalEffect(5, 4, 0)).toBe(false);
    expect(shouldFireArrivalEffect(0, 0, -1)).toBe(true);
    expect(shouldFireArrivalEffect(100, 100, 100)).toBe(false);
    expect(shouldFireArrivalEffect(100, 200, 100)).toBe(true);
  });

  it('cdMs に undefined を渡すと既定値 20000 が使われる', () => {
    expect(shouldFireArrivalEffect(0, 20_000, undefined)).toBe(true);
    expect(shouldFireArrivalEffect(0, 19_999, undefined)).toBe(false);
  });

  it('数値化できない入力は Number(x) || 0 で 0 扱いになる', () => {
    expect(shouldFireArrivalEffect('x', 5, 5)).toBe(true);
    expect(shouldFireArrivalEffect('x', 4, 5)).toBe(false);
    expect(shouldFireArrivalEffect(null, 20_000)).toBe(true);
    expect(shouldFireArrivalEffect(undefined, 20_000)).toBe(true);
    expect(shouldFireArrivalEffect('', 20_000)).toBe(true);
    expect(shouldFireArrivalEffect(NaN, 20_000)).toBe(true);
    expect(shouldFireArrivalEffect('🚪', 20_000)).toBe(true);
    expect(shouldFireArrivalEffect(0, 'x')).toBe(false);
    expect(shouldFireArrivalEffect(0, null)).toBe(false);
    expect(shouldFireArrivalEffect(0, undefined)).toBe(false);
    expect(shouldFireArrivalEffect(null, null)).toBe(false);
    expect(shouldFireArrivalEffect(undefined, undefined)).toBe(false);
  });

  it('数値文字列は数値として扱われる', () => {
    expect(shouldFireArrivalEffect('1000', '21000')).toBe(true);
    expect(shouldFireArrivalEffect('1000', '20999')).toBe(false);
    expect(shouldFireArrivalEffect('0', '20000')).toBe(true);
  });

  it('now が last より小さい / 負の差では false（CD 0 の負方向を除く）', () => {
    expect(shouldFireArrivalEffect(20_000, 0)).toBe(false);
    expect(shouldFireArrivalEffect(10, 0)).toBe(false);
    expect(shouldFireArrivalEffect(0, -1)).toBe(false);
  });

  it('負の時刻や巨大な値でも差分で判定する', () => {
    expect(shouldFireArrivalEffect(-10_000, 10_000)).toBe(true);
    expect(shouldFireArrivalEffect(-10_000, 9_999)).toBe(false);
    expect(shouldFireArrivalEffect(0, 1e12)).toBe(true);
    expect(shouldFireArrivalEffect(0, Number.MAX_SAFE_INTEGER)).toBe(true);
    expect(shouldFireArrivalEffect(0, Infinity)).toBe(true);
    expect(shouldFireArrivalEffect(Infinity, Infinity)).toBe(false);
  });
});

describe('arrivalMeterWeight', () => {
  it('既定では人数そのままで上限 5 にクランプする', () => {
    expect(arrivalMeterWeight(0)).toBe(0);
    expect(arrivalMeterWeight(1)).toBe(1);
    expect(arrivalMeterWeight(3)).toBe(3);
    expect(arrivalMeterWeight(5)).toBe(5);
    expect(arrivalMeterWeight(6)).toBe(5);
    expect(arrivalMeterWeight(10)).toBe(5);
    expect(arrivalMeterWeight(1_000_000)).toBe(5);
    expect(arrivalMeterWeight(1e12)).toBe(5);
    expect(arrivalMeterWeight(Infinity)).toBe(5);
  });

  it('0 以下は 0 を返す', () => {
    expect(arrivalMeterWeight(-1)).toBe(0);
    expect(arrivalMeterWeight(-100)).toBe(0);
    expect(arrivalMeterWeight(-Infinity)).toBe(0);
    expect(arrivalMeterWeight(-0.5)).toBe(0);
  });

  it('数値化できない入力は 0 を返す', () => {
    expect(arrivalMeterWeight(null)).toBe(0);
    expect(arrivalMeterWeight(undefined)).toBe(0);
    expect(arrivalMeterWeight()).toBe(0);
    expect(arrivalMeterWeight('')).toBe(0);
    expect(arrivalMeterWeight('x')).toBe(0);
    expect(arrivalMeterWeight('🚪')).toBe(0);
    expect(arrivalMeterWeight('全角テスト')).toBe(0);
    expect(arrivalMeterWeight(NaN)).toBe(0);
    expect(arrivalMeterWeight({})).toBe(0);
    expect(arrivalMeterWeight([])).toBe(0);
    expect(arrivalMeterWeight(false)).toBe(0);
  });

  it('数値文字列や真偽値は Number 化されて扱われる', () => {
    expect(arrivalMeterWeight('3')).toBe(3);
    expect(arrivalMeterWeight('10')).toBe(5);
    expect(arrivalMeterWeight(' 2 ')).toBe(2);
    expect(arrivalMeterWeight(true)).toBe(1);
    expect(arrivalMeterWeight([3])).toBe(3);
  });

  it('小数はそのまま重みになる（上限未満）', () => {
    expect(arrivalMeterWeight(0.5)).toBe(0.5);
    expect(arrivalMeterWeight(2.5)).toBe(2.5);
    expect(arrivalMeterWeight(4.9)).toBe(4.9);
  });

  it('perHead と cap を指定できる', () => {
    expect(arrivalMeterWeight(2, 3, 100)).toBe(6);
    expect(arrivalMeterWeight(2, 3)).toBe(5);
    expect(arrivalMeterWeight(2, 3, 6)).toBe(6);
    expect(arrivalMeterWeight(2, 3, 5)).toBe(5);
    expect(arrivalMeterWeight(4, 0.5, 5)).toBe(2);
    expect(arrivalMeterWeight(3, 1, 0)).toBe(0);
    expect(arrivalMeterWeight(3, 1, 10)).toBe(3);
    expect(arrivalMeterWeight(10, 0)).toBe(0);
    expect(arrivalMeterWeight(10, 0, 100)).toBe(0);
  });

  it('perHead / cap の異常値も Math.min の結果どおりになる', () => {
    expect(arrivalMeterWeight(3, -1)).toBe(-3);
    expect(arrivalMeterWeight(3, 1, -1)).toBe(-1);
    expect(arrivalMeterWeight(0, 3, 100)).toBe(0);
    expect(arrivalMeterWeight(-5, 3, 100)).toBe(0);
  });
});
