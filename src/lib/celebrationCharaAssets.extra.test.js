import { describe, it, expect } from 'vitest';
import {
  CHARA_IMG_BASE,
  RINKU_IMGS,
  KONTA_IMGS,
  TANUNEE_IMGS,
  DELUGE_CHAR_POOLS,
  supportCelebrationImagePool,
  delugeDropImageSrc,
  celebrationDropImageSrc,
  giftBahamutSquadImageSrcs,
} from './celebrationCharaAssets.js';

const BASE = 'images/yukkuri-charactore-english';

const RINKU_DEFAULT = `${BASE}/link/link-yukkuri-smile-mouth-open.png`;
const RINKU_SMALL = `${BASE}/link/link-yukkuri-smile-mouth-closed.png`;
const RINKU_MEDIUM = `${BASE}/link/link-yukkuri-smile-mouth-open.png`;
const RINKU_BIG = `${BASE}/link/link-yukkuri-blink-mouth-open.png`;

const KONTA_DEFAULT = `${BASE}/konta/kitsune-yukkuri-smile-mouth-open.png`;
const KONTA_SMALL = `${BASE}/konta/kitsune-yukkuri-smile-mouth-closed.png`;
const KONTA_MEDIUM = `${BASE}/konta/kitsune-yukkuri-smile-mouth-open.png`;
const KONTA_BIG = `${BASE}/konta/kitsune-yukkuri-blink-mouth-open.png`;

const TANUNEE_DEFAULT = `${BASE}/tanunee/tanuki-yukkuri-smile-mouth-open.png`;
const TANUNEE_SMALL = `${BASE}/tanunee/tanuki-yukkuri-normal-mouth-open.png`;
const TANUNEE_MEDIUM = `${BASE}/tanunee/tanuki-yukkuri-smile-mouth-open.png`;
const TANUNEE_BIG = `${BASE}/tanunee/tanuki-yukkuri-blink-mouth-open.png`;

const LINK_THUMB = [
  `${BASE}/link/link-yukkuri-smile-mouth-open.thumb128.png`,
  `${BASE}/link/link-yukkuri-normal-mouth-closed.thumb128.png`,
  `${BASE}/link/link-yukkuri-blink-mouth-closed.thumb128.png`,
  `${BASE}/link/link-yukkuri-half-eyes-mouth-closed.thumb128.png`,
];
const KONTA_THUMB = [
  `${BASE}/konta/kitsune-yukkuri-smile-mouth-open.thumb128.png`,
  `${BASE}/konta/kitsune-yukkuri-normal.thumb128.png`,
  `${BASE}/konta/kitsune-yukkuri-blink-mouth-closed.thumb128.png`,
  `${BASE}/konta/kitsune-yukkuri-half-eyes-mouth-closed.thumb128.png`,
];
const TANUNEE_THUMB = [
  `${BASE}/tanunee/tanuki-yukkuri-smile-mouth-open.thumb128.png`,
  `${BASE}/tanunee/tanuki-yukkuri-normal-mouth-open.thumb128.png`,
  `${BASE}/tanunee/tanuki-yukkuri-blink-mouth-closed.thumb128.png`,
  `${BASE}/tanunee/tanuki-yukkuri-half-eyes-mouth-closed.thumb128.png`,
];

const RINKU_POOL = [RINKU_DEFAULT, RINKU_MEDIUM, RINKU_BIG, RINKU_SMALL];
const KONTA_POOL = [KONTA_DEFAULT, KONTA_MEDIUM, KONTA_BIG];
const MIXED_POOL = [
  RINKU_DEFAULT,
  KONTA_DEFAULT,
  TANUNEE_DEFAULT,
  RINKU_MEDIUM,
  KONTA_MEDIUM,
  TANUNEE_MEDIUM,
  RINKU_BIG,
  KONTA_BIG,
  TANUNEE_BIG,
];

describe('CHARA_IMG_BASE', () => {
  it('正確なベースパスを返す', () => {
    expect(CHARA_IMG_BASE).toBe('images/yukkuri-charactore-english');
  });

  it('文字列で空ではない', () => {
    expect(typeof CHARA_IMG_BASE).toBe('string');
    expect(CHARA_IMG_BASE.length).toBeGreaterThan(0);
  });
});

describe('RINKU_IMGS / KONTA_IMGS / TANUNEE_IMGS', () => {
  it('RINKU_IMGS は正確な4件で、default と medium は同じパス', () => {
    expect(RINKU_IMGS).toEqual({
      default: RINKU_DEFAULT,
      small: RINKU_SMALL,
      medium: RINKU_MEDIUM,
      big: RINKU_BIG,
    });
    expect(Object.keys(RINKU_IMGS)).toEqual(['default', 'small', 'medium', 'big']);
    expect(RINKU_IMGS.default).toBe(RINKU_IMGS.medium);
    expect(RINKU_IMGS.small).not.toBe(RINKU_IMGS.default);
    expect(RINKU_IMGS.big).not.toBe(RINKU_IMGS.default);
  });

  it('KONTA_IMGS は正確な4件で、default と medium は同じパス', () => {
    expect(KONTA_IMGS).toEqual({
      default: KONTA_DEFAULT,
      small: KONTA_SMALL,
      medium: KONTA_MEDIUM,
      big: KONTA_BIG,
    });
    expect(Object.keys(KONTA_IMGS)).toEqual(['default', 'small', 'medium', 'big']);
    expect(KONTA_IMGS.default).toBe(KONTA_IMGS.medium);
  });

  it('TANUNEE_IMGS は正確な4件で、default と medium は同じパス、small は normal', () => {
    expect(TANUNEE_IMGS).toEqual({
      default: TANUNEE_DEFAULT,
      small: TANUNEE_SMALL,
      medium: TANUNEE_MEDIUM,
      big: TANUNEE_BIG,
    });
    expect(Object.keys(TANUNEE_IMGS)).toEqual(['default', 'small', 'medium', 'big']);
    expect(TANUNEE_IMGS.default).toBe(TANUNEE_IMGS.medium);
    expect(TANUNEE_IMGS.small).toContain('normal');
  });

  it('全パスがベースから始まり .png で終わる', () => {
    for (const set of [RINKU_IMGS, KONTA_IMGS, TANUNEE_IMGS]) {
      for (const value of Object.values(set)) {
        expect(value.startsWith(`${BASE}/`)).toBe(true);
        expect(value.endsWith('.png')).toBe(true);
      }
    }
  });

  it('キャラごとにディレクトリが異なる (link / konta / tanunee)', () => {
    expect(RINKU_IMGS.default).toContain('/link/');
    expect(KONTA_IMGS.default).toContain('/konta/');
    expect(TANUNEE_IMGS.default).toContain('/tanunee/');
  });

  it('3つの定義オブジェクトはいずれも凍結されている', () => {
    expect(Object.isFrozen(RINKU_IMGS)).toBe(true);
    expect(Object.isFrozen(KONTA_IMGS)).toBe(true);
    expect(Object.isFrozen(TANUNEE_IMGS)).toBe(true);
  });
});

describe('DELUGE_CHAR_POOLS', () => {
  it('3キャラ × 4件の正確な thumb128 プールである', () => {
    expect(DELUGE_CHAR_POOLS).toEqual([LINK_THUMB, KONTA_THUMB, TANUNEE_THUMB]);
    expect(DELUGE_CHAR_POOLS).toHaveLength(3);
    for (const pool of DELUGE_CHAR_POOLS) {
      expect(pool).toHaveLength(4);
    }
  });

  it('全パスが .thumb128.png で終わる', () => {
    for (const pool of DELUGE_CHAR_POOLS) {
      for (const value of pool) {
        expect(value.endsWith('.thumb128.png')).toBe(true);
        expect(value.startsWith(`${BASE}/`)).toBe(true);
      }
    }
  });

  it('外側の配列は凍結されているが、内側の配列は凍結されていない (shallow freeze)', () => {
    expect(Object.isFrozen(DELUGE_CHAR_POOLS)).toBe(true);
    expect(Object.isFrozen(DELUGE_CHAR_POOLS[0])).toBe(false);
    expect(Object.isFrozen(DELUGE_CHAR_POOLS[1])).toBe(false);
    expect(Object.isFrozen(DELUGE_CHAR_POOLS[2])).toBe(false);
  });

  it('プール間に重複したパスはない', () => {
    const flat = DELUGE_CHAR_POOLS.flat();
    expect(new Set(flat).size).toBe(12);
  });
});

describe('supportCelebrationImagePool', () => {
  it("'rinku' はりんくプール [default, medium, big, small] の順で4件", () => {
    expect(supportCelebrationImagePool('rinku')).toEqual(RINKU_POOL);
  });

  it("'konta' はこんたプール [default, medium, big] の3件で small は含まない", () => {
    const pool = supportCelebrationImagePool('konta');
    expect(pool).toEqual(KONTA_POOL);
    expect(pool).toHaveLength(3);
    expect(pool).not.toContain(KONTA_SMALL);
  });

  it("'mixed' は3キャラの default→medium→big の順で9件", () => {
    const pool = supportCelebrationImagePool('mixed');
    expect(pool).toEqual(MIXED_POOL);
    expect(pool).toHaveLength(9);
    expect(pool).not.toContain(RINKU_SMALL);
    expect(pool).not.toContain(KONTA_SMALL);
    expect(pool).not.toContain(TANUNEE_SMALL);
  });

  it.each([
    ['undefined', undefined],
    ['null', null],
    ['空文字', ''],
    ['空白のみ', ' '],
    ['大文字 RINKU', 'RINKU'],
    ['大文字 KONTA', 'KONTA'],
    ['前後空白付き konta', ' konta '],
    ['全角 ｒｉｎｋｕ', 'ｒｉｎｋｕ'],
    ['全角 ｋｏｎｔａ', 'ｋｏｎｔａ'],
    ['全角 ｍｉｘｅｄ', 'ｍｉｘｅｄ'],
    ['ひらがな りんく', 'りんく'],
    ['ひらがな こんた', 'こんた'],
    ['絵文字', '🦊'],
    ['絵文字混じり konta🦊', 'konta🦊'],
    ['tanunee (型にない値)', 'tanunee'],
    ['数値 0', 0],
    ['数値 123', 123],
    ['真値 true', true],
    ['配列', []],
    ['オブジェクト', {}],
  ])('未知の値 (%s) はすべてりんくプールにフォールバックする', (_label, input) => {
    expect(supportCelebrationImagePool(input)).toEqual(RINKU_POOL);
  });

  it('巨大な文字列でもりんくプールにフォールバックする', () => {
    expect(supportCelebrationImagePool('x'.repeat(10000))).toEqual(RINKU_POOL);
    expect(supportCelebrationImagePool('konta'.repeat(2000))).toEqual(RINKU_POOL);
  });

  it('呼び出すたびに新しい配列を返し、返り値を壊しても次回に影響しない', () => {
    const a = supportCelebrationImagePool('rinku');
    const b = supportCelebrationImagePool('rinku');
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
    a.push('作り物の余分なパス.png');
    a[0] = '作り物の差し替え.png';
    expect(supportCelebrationImagePool('rinku')).toEqual(RINKU_POOL);
  });

  it('mixed の返り値を壊しても次回に影響しない', () => {
    const a = supportCelebrationImagePool('mixed');
    a.length = 0;
    expect(supportCelebrationImagePool('mixed')).toEqual(MIXED_POOL);
  });
});

describe('delugeDropImageSrc', () => {
  it.each([
    [0, LINK_THUMB[0]],
    [1, KONTA_THUMB[0]],
    [2, TANUNEE_THUMB[0]],
    [3, LINK_THUMB[1]],
    [4, KONTA_THUMB[1]],
    [5, TANUNEE_THUMB[1]],
    [6, LINK_THUMB[2]],
    [7, KONTA_THUMB[2]],
    [8, TANUNEE_THUMB[2]],
    [9, LINK_THUMB[3]],
    [10, KONTA_THUMB[3]],
    [11, TANUNEE_THUMB[3]],
  ])('index %i はキャラとプール内位置を順に回す', (index, expected) => {
    expect(delugeDropImageSrc(index)).toBe(expected);
  });

  it('プールを一周すると先頭に戻る (12, 13)', () => {
    expect(delugeDropImageSrc(12)).toBe(LINK_THUMB[0]);
    expect(delugeDropImageSrc(13)).toBe(KONTA_THUMB[0]);
  });

  it.each([
    [100, KONTA_THUMB[1]],
    [101, TANUNEE_THUMB[1]],
    [102, LINK_THUMB[2]],
    [999, LINK_THUMB[1]],
    [1000, KONTA_THUMB[1]],
    [Number.MAX_SAFE_INTEGER, KONTA_THUMB[2]],
  ])('大きな index %i でも剰余で決まる', (index, expected) => {
    expect(delugeDropImageSrc(index)).toBe(expected);
  });

  it('null は 0 として扱われ先頭を返す', () => {
    expect(delugeDropImageSrc(null)).toBe(LINK_THUMB[0]);
  });

  it('空文字は 0 として扱われ先頭を返す', () => {
    expect(delugeDropImageSrc('')).toBe(LINK_THUMB[0]);
  });

  it.each([
    ['0', LINK_THUMB[0]],
    ['2', TANUNEE_THUMB[0]],
    ['3', LINK_THUMB[1]],
  ])('数値文字列 %s は数値として扱われる', (index, expected) => {
    expect(delugeDropImageSrc(index)).toBe(expected);
  });

  it('-3 はプール内位置が -1 となり undefined を返す (例外にはならない)', () => {
    expect(delugeDropImageSrc(-3)).toBeUndefined();
  });

  it.each([
    ['-1', -1],
    ['-2', -2],
    ['-4', -4],
    ['NaN', NaN],
    ['undefined', undefined],
    ['小数 1.5', 1.5],
    ['小数 3.9', 3.9],
    ['Infinity', Infinity],
    ['-Infinity', -Infinity],
    ['数値でない文字列', 'abc'],
    ['全角数値 １', '１'],
    ['絵文字', '🎉'],
  ])('%s ではプールが引けず例外を投げる', (_label, index) => {
    expect(() => delugeDropImageSrc(index)).toThrow(TypeError);
  });
});

describe('celebrationDropImageSrc', () => {
  describe("'rinku' (プール長4)", () => {
    it.each([
      [0, RINKU_DEFAULT],
      [1, RINKU_MEDIUM],
      [2, RINKU_BIG],
      [3, RINKU_SMALL],
      [4, RINKU_DEFAULT],
      [5, RINKU_MEDIUM],
      [7, RINKU_SMALL],
      [100, RINKU_DEFAULT],
      [101, RINKU_MEDIUM],
    ])('index %i', (index, expected) => {
      expect(celebrationDropImageSrc(index, 'rinku')).toBe(expected);
    });
  });

  describe("'konta' (プール長3)", () => {
    it.each([
      [0, KONTA_DEFAULT],
      [1, KONTA_MEDIUM],
      [2, KONTA_BIG],
      [3, KONTA_DEFAULT],
      [4, KONTA_MEDIUM],
      [99, KONTA_DEFAULT],
      [100, KONTA_MEDIUM],
    ])('index %i', (index, expected) => {
      expect(celebrationDropImageSrc(index, 'konta')).toBe(expected);
    });
  });

  describe('未知の characterSet はりんくプールを使う', () => {
    it.each([
      ['undefined', undefined],
      ['null', null],
      ['空文字', ''],
      ['大文字 KONTA', 'KONTA'],
      ['全角 ｍｉｘｅｄ 以外の全角', 'ｋｏｎｔａ'],
      ['絵文字', '🎉'],
    ])('%s でも index 0 はりんく default、index 3 はりんく small', (_label, set) => {
      expect(celebrationDropImageSrc(0, set)).toBe(RINKU_DEFAULT);
      expect(celebrationDropImageSrc(3, set)).toBe(RINKU_SMALL);
    });
  });

  describe("'mixed' は delugeDropImageSrc に委譲する", () => {
    it.each([0, 1, 2, 3, 4, 5, 11, 12, 100, 999])(
      'index %i で deluge と一致する',
      (index) => {
        expect(celebrationDropImageSrc(index, 'mixed')).toBe(delugeDropImageSrc(index));
      },
    );

    it('thumb128 のパスを返し、通常プールのパスは返さない', () => {
      expect(celebrationDropImageSrc(0, 'mixed')).toBe(LINK_THUMB[0]);
      expect(celebrationDropImageSrc(0, 'mixed')).not.toBe(RINKU_DEFAULT);
    });

    it('mixed では -1 で例外を投げる (deluge への委譲のため)', () => {
      expect(() => celebrationDropImageSrc(-1, 'mixed')).toThrow(TypeError);
      expect(() => celebrationDropImageSrc(undefined, 'mixed')).toThrow(TypeError);
      expect(() => celebrationDropImageSrc(NaN, 'mixed')).toThrow(TypeError);
    });

    it('mixed でも -3 は undefined を返す', () => {
      expect(celebrationDropImageSrc(-3, 'mixed')).toBeUndefined();
    });
  });

  describe('異常な index (mixed 以外)', () => {
    it('負数は剰余が負となり undefined を返す（ただし割り切れると -0 で先頭要素）', () => {
      expect(celebrationDropImageSrc(-1, 'rinku')).toBeUndefined();
      expect(celebrationDropImageSrc(-1, 'konta')).toBeUndefined();
      // -4 % 4 === -0 なので pool[0]（りんく default）
      expect(celebrationDropImageSrc(-4, 'rinku')).toBe(RINKU_DEFAULT);
    });

    it('NaN / undefined / Infinity は undefined を返す (例外にはならない)', () => {
      expect(celebrationDropImageSrc(NaN, 'rinku')).toBeUndefined();
      expect(celebrationDropImageSrc(undefined, 'rinku')).toBeUndefined();
      expect(celebrationDropImageSrc(undefined, 'konta')).toBeUndefined();
      expect(celebrationDropImageSrc(Infinity, 'rinku')).toBeUndefined();
    });

    it('小数はプールにその添字がなく undefined を返す', () => {
      expect(celebrationDropImageSrc(1.5, 'rinku')).toBeUndefined();
      expect(celebrationDropImageSrc(1.5, 'konta')).toBeUndefined();
    });

    it('null と空文字は 0 として扱われる', () => {
      expect(celebrationDropImageSrc(null, 'rinku')).toBe(RINKU_DEFAULT);
      expect(celebrationDropImageSrc(null, 'konta')).toBe(KONTA_DEFAULT);
      expect(celebrationDropImageSrc('', 'rinku')).toBe(RINKU_DEFAULT);
    });

    it('数値文字列は数値として扱われる', () => {
      expect(celebrationDropImageSrc('2', 'rinku')).toBe(RINKU_BIG);
      expect(celebrationDropImageSrc('2', 'konta')).toBe(KONTA_BIG);
    });

    it('巨大な index でも剰余で決まる', () => {
      // MAX_SAFE_INTEGER % 4 === 3, MAX_SAFE_INTEGER % 3 === 1
      expect(celebrationDropImageSrc(Number.MAX_SAFE_INTEGER, 'rinku')).toBe(RINKU_SMALL);
      expect(celebrationDropImageSrc(Number.MAX_SAFE_INTEGER, 'konta')).toBe(KONTA_MEDIUM);
    });
  });
});

describe('giftBahamutSquadImageSrcs', () => {
  it("'mega' は [こんた big, りんく big, たぬにー big]", () => {
    expect(giftBahamutSquadImageSrcs('mega')).toEqual([KONTA_BIG, RINKU_BIG, TANUNEE_BIG]);
  });

  it("'large' は [こんた big, りんく medium, たぬにー big]", () => {
    expect(giftBahamutSquadImageSrcs('large')).toEqual([KONTA_BIG, RINKU_MEDIUM, TANUNEE_BIG]);
  });

  it('mega と large は先頭と末尾が同じで中央だけが異なる', () => {
    const mega = giftBahamutSquadImageSrcs('mega');
    const large = giftBahamutSquadImageSrcs('large');
    expect(mega[0]).toBe(large[0]);
    expect(mega[2]).toBe(large[2]);
    expect(mega[1]).not.toBe(large[1]);
  });

  it.each([
    ['small', 'small'],
    ['medium', 'medium'],
    ['空文字', ''],
    ['undefined', undefined],
    ['null', null],
    ['大文字 MEGA', 'MEGA'],
    ['大文字 Large', 'Large'],
    ['前後空白付き mega', ' mega '],
    ['全角 ｍｅｇａ', 'ｍｅｇａ'],
    ['全角 ｌａｒｇｅ', 'ｌａｒｇｅ'],
    ['絵文字', '🐉'],
    ['絵文字混じり mega🐉', 'mega🐉'],
    ['数値 0', 0],
    ['数値 999', 999],
    ['真値 true', true],
    ['配列', []],
    ['オブジェクト', {}],
    ['巨大な文字列', 'mega'.repeat(5000)],
  ])('その他の tier (%s) は [こんた medium, りんく default, たぬにー default]', (_label, tier) => {
    expect(giftBahamutSquadImageSrcs(tier)).toEqual([
      KONTA_MEDIUM,
      RINKU_DEFAULT,
      TANUNEE_DEFAULT,
    ]);
  });

  it('常時ちょうど3件のタプルを返し、small 系は含まれない', () => {
    for (const tier of ['mega', 'large', 'small', undefined, null, '']) {
      const srcs = giftBahamutSquadImageSrcs(tier);
      expect(srcs).toHaveLength(3);
      expect(srcs).not.toContain(RINKU_SMALL);
      expect(srcs).not.toContain(KONTA_SMALL);
      expect(srcs).not.toContain(TANUNEE_SMALL);
    }
  });

  it('先頭は常時こんた、中央は常時りんく、末尾は常時たぬにー', () => {
    for (const tier of ['mega', 'large', 'other']) {
      const [lead, body, tail] = giftBahamutSquadImageSrcs(tier);
      expect(lead).toContain('/konta/');
      expect(body).toContain('/link/');
      expect(tail).toContain('/tanunee/');
    }
  });

  it('呼び出すたびに新しい配列を返し、返り値を壊しても次回に影響しない', () => {
    const a = giftBahamutSquadImageSrcs('mega');
    const b = giftBahamutSquadImageSrcs('mega');
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
    a[0] = '作り物の差し替え.png';
    expect(giftBahamutSquadImageSrcs('mega')).toEqual([KONTA_BIG, RINKU_BIG, TANUNEE_BIG]);
  });
});
