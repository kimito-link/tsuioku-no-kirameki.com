import { describe, it, expect } from 'vitest';
import { laneCrowdLimit, LANE_CROWD_LIMIT } from './laneCrowdLimit.js';

describe('laneCrowdLimit.extra（定数）', () => {
  it('LANE_CROWD_LIMIT は 2000 で固定されている', () => {
    expect(LANE_CROWD_LIMIT).toBe(2000);
  });
});

describe('laneCrowdLimit.extra（候補人数の境界値）', () => {
  it('上限未満の負数・小数・-0 は baseLimit をそのまま返す', () => {
    expect(laneCrowdLimit(-1, Infinity)).toBe(Infinity);
    expect(laneCrowdLimit(-2000, Infinity)).toBe(Infinity);
    expect(laneCrowdLimit(-2001, Infinity)).toBe(Infinity);
    expect(laneCrowdLimit(-0, Infinity)).toBe(Infinity);
    expect(laneCrowdLimit(1, Infinity)).toBe(Infinity);
    expect(laneCrowdLimit(1999, Infinity)).toBe(Infinity);
    expect(laneCrowdLimit(1999.999, Infinity)).toBe(Infinity);
    expect(laneCrowdLimit(2000.0, Infinity)).toBe(Infinity);
  });

  it('上限をわずかでも超えた小数は LANE_CROWD_LIMIT を返す', () => {
    expect(laneCrowdLimit(2000.0001, Infinity)).toBe(LANE_CROWD_LIMIT);
    expect(laneCrowdLimit(2000.5, Infinity)).toBe(LANE_CROWD_LIMIT);
    expect(laneCrowdLimit(2000.999, Infinity)).toBe(LANE_CROWD_LIMIT);
  });

  it('巨大な有限数は LANE_CROWD_LIMIT を返す', () => {
    expect(laneCrowdLimit(100000, Infinity)).toBe(LANE_CROWD_LIMIT);
    expect(laneCrowdLimit(1e9, Infinity)).toBe(LANE_CROWD_LIMIT);
    expect(laneCrowdLimit(1e308, Infinity)).toBe(LANE_CROWD_LIMIT);
    expect(laneCrowdLimit(Number.MAX_SAFE_INTEGER, Infinity)).toBe(LANE_CROWD_LIMIT);
    expect(laneCrowdLimit(Number.MAX_VALUE, Infinity)).toBe(LANE_CROWD_LIMIT);
  });

  it('Infinity / -Infinity は有限でないため baseLimit を返す（上限を超えても絞らない）', () => {
    expect(laneCrowdLimit(Infinity, Infinity)).toBe(Infinity);
    expect(laneCrowdLimit(Infinity, 123)).toBe(123);
    expect(laneCrowdLimit(-Infinity, Infinity)).toBe(Infinity);
    expect(laneCrowdLimit(-Infinity, 123)).toBe(123);
  });
});

describe('laneCrowdLimit.extra（baseLimit の素通し）', () => {
  it('上限以下のときは baseLimit の値を型を問わずそのまま返す', () => {
    expect(laneCrowdLimit(100, 0)).toBe(0);
    expect(laneCrowdLimit(100, 10)).toBe(10);
    expect(laneCrowdLimit(100, 1999)).toBe(1999);
    expect(laneCrowdLimit(100, -5)).toBe(-5);
    expect(laneCrowdLimit(2000, 42)).toBe(42);
    expect(laneCrowdLimit(100, NaN)).toBeNaN();
    expect(laneCrowdLimit(100, null)).toBeNull();
    expect(laneCrowdLimit(100, undefined)).toBeUndefined();
    expect(laneCrowdLimit(100, 'all')).toBe('all');
  });

  it('上限を超えたときは baseLimit が小さくても・異常でも LANE_CROWD_LIMIT を返す', () => {
    expect(laneCrowdLimit(3000, 100)).toBe(LANE_CROWD_LIMIT);
    expect(laneCrowdLimit(3000, 0)).toBe(LANE_CROWD_LIMIT);
    expect(laneCrowdLimit(3000, -5)).toBe(LANE_CROWD_LIMIT);
    expect(laneCrowdLimit(3000, NaN)).toBe(LANE_CROWD_LIMIT);
    expect(laneCrowdLimit(3000, null)).toBe(LANE_CROWD_LIMIT);
    expect(laneCrowdLimit(3000, undefined)).toBe(LANE_CROWD_LIMIT);
    expect(laneCrowdLimit(2001, 2001)).toBe(LANE_CROWD_LIMIT);
  });

  it('引数を省略すると baseLimit は undefined で、候補が上限以下なら undefined を返す', () => {
    expect(laneCrowdLimit()).toBeUndefined();
    expect(laneCrowdLimit(100)).toBeUndefined();
    expect(laneCrowdLimit(2001)).toBe(LANE_CROWD_LIMIT);
  });
});

describe('laneCrowdLimit.extra（null / undefined / NaN / 空文字）', () => {
  it('Number() で 0 になる入力は上限以下として baseLimit を返す', () => {
    expect(laneCrowdLimit(null, Infinity)).toBe(Infinity);
    expect(laneCrowdLimit(null, 7)).toBe(7);
    expect(laneCrowdLimit('', Infinity)).toBe(Infinity);
    expect(laneCrowdLimit('   ', Infinity)).toBe(Infinity);
    expect(laneCrowdLimit('　', Infinity)).toBe(Infinity);
    expect(laneCrowdLimit(false, Infinity)).toBe(Infinity);
  });

  it('Number() で NaN になる入力は有限でないため baseLimit を返す', () => {
    expect(laneCrowdLimit(undefined, Infinity)).toBe(Infinity);
    expect(laneCrowdLimit(undefined, 7)).toBe(7);
    expect(laneCrowdLimit(NaN, Infinity)).toBe(Infinity);
    expect(laneCrowdLimit(NaN, 7)).toBe(7);
    expect(laneCrowdLimit({}, Infinity)).toBe(Infinity);
    expect(laneCrowdLimit([2001, 2002], Infinity)).toBe(Infinity);
  });
});

describe('laneCrowdLimit.extra（文字列・全角文字・絵文字）', () => {
  it('数値文字列は Number() 変換されて判定される', () => {
    expect(laneCrowdLimit('0', Infinity)).toBe(Infinity);
    expect(laneCrowdLimit('1999', Infinity)).toBe(Infinity);
    expect(laneCrowdLimit('2000', Infinity)).toBe(Infinity);
    expect(laneCrowdLimit('2001', Infinity)).toBe(LANE_CROWD_LIMIT);
    expect(laneCrowdLimit('6500', Infinity)).toBe(LANE_CROWD_LIMIT);
    expect(laneCrowdLimit(' 2001 ', Infinity)).toBe(LANE_CROWD_LIMIT);
    expect(laneCrowdLimit('　2001　', Infinity)).toBe(LANE_CROWD_LIMIT);
    expect(laneCrowdLimit('2e3', Infinity)).toBe(Infinity);
    expect(laneCrowdLimit('2.001e3', Infinity)).toBe(LANE_CROWD_LIMIT);
    expect(laneCrowdLimit('0x7d1', Infinity)).toBe(LANE_CROWD_LIMIT);
    expect(laneCrowdLimit('-2001', Infinity)).toBe(Infinity);
  });

  it('数値として読めない文字列は NaN 扱いで baseLimit を返す', () => {
    expect(laneCrowdLimit('abc', Infinity)).toBe(Infinity);
    expect(laneCrowdLimit('2,001', Infinity)).toBe(Infinity);
    expect(laneCrowdLimit('2001人', Infinity)).toBe(Infinity);
    expect(laneCrowdLimit('Infinity', 7)).toBe(7);
    expect(laneCrowdLimit('-Infinity', 7)).toBe(7);
  });

  it('全角数字は Number() で NaN になるため baseLimit を返す', () => {
    expect(laneCrowdLimit('２０００', Infinity)).toBe(Infinity);
    expect(laneCrowdLimit('２００１', Infinity)).toBe(Infinity);
    expect(laneCrowdLimit('２００１', 7)).toBe(7);
    expect(laneCrowdLimit('６５００', Infinity)).toBe(Infinity);
  });

  it('絵文字を含む文字列は NaN 扱いで baseLimit を返す', () => {
    expect(laneCrowdLimit('👥', Infinity)).toBe(Infinity);
    expect(laneCrowdLimit('👥👥👥', 7)).toBe(7);
    expect(laneCrowdLimit('2001👥', Infinity)).toBe(Infinity);
    expect(laneCrowdLimit('🎉2001', Infinity)).toBe(Infinity);
  });
});

describe('laneCrowdLimit.extra（真偽値・配列などの型変換）', () => {
  it('真偽値と配列は Number() 変換されて判定される', () => {
    expect(laneCrowdLimit(true, Infinity)).toBe(Infinity);
    expect(laneCrowdLimit([], Infinity)).toBe(Infinity);
    expect(laneCrowdLimit([0], Infinity)).toBe(Infinity);
    expect(laneCrowdLimit([2000], Infinity)).toBe(Infinity);
    expect(laneCrowdLimit([2001], Infinity)).toBe(LANE_CROWD_LIMIT);
    expect(laneCrowdLimit(['2001'], Infinity)).toBe(LANE_CROWD_LIMIT);
    expect(laneCrowdLimit([''], Infinity)).toBe(Infinity);
  });
});
