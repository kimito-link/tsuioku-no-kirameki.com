import { describe, it, expect, vi } from 'vitest';
import {
  VENUE_TUCK_CLASS,
  VENUE_COMPOSER_PASS_CLASS,
  venueToggleShouldUntuck,
  clearVenueComposerPass,
} from './venueTuckState.js';

function makeRoot(initialClasses = []) {
  const set = new Set(initialClasses);
  return {
    _set: set,
    classList: {
      contains: (name) => set.has(name),
      remove: (name) => {
        set.delete(name);
      },
    },
  };
}

function makeRootWithRemoveSpy(initialClasses = []) {
  const set = new Set(initialClasses);
  const remove = vi.fn((name) => {
    set.delete(name);
  });
  return {
    _set: set,
    classList: {
      contains: (name) => set.has(name),
      remove,
    },
    removeSpy: remove,
  };
}

describe('venueToggleShouldUntuck', () => {
  describe('tuckedFlag が truthy のとき root を見ずに true', () => {
    it('true / root が null でも true', () => {
      expect(venueToggleShouldUntuck(true, null)).toBe(true);
    });

    it('true / root が undefined でも true', () => {
      expect(venueToggleShouldUntuck(true, undefined)).toBe(true);
    });

    it('true / root が classList 無しでも true', () => {
      expect(venueToggleShouldUntuck(true, {})).toBe(true);
    });

    it('true / root がどちらも含まない classList でも true', () => {
      expect(venueToggleShouldUntuck(true, makeRoot([]))).toBe(true);
    });

    it('1 / root が null でも true', () => {
      expect(venueToggleShouldUntuck(1, null)).toBe(true);
    });

    it('-1 / root が null でも true', () => {
      expect(venueToggleShouldUntuck(-1, null)).toBe(true);
    });

    it('Number.MAX_SAFE_INTEGER / root が null でも true', () => {
      expect(venueToggleShouldUntuck(Number.MAX_SAFE_INTEGER, null)).toBe(true);
    });

    it('巨大な数値 Infinity / root が null でも true', () => {
      expect(venueToggleShouldUntuck(Infinity, null)).toBe(true);
    });

    it("'x' / root が null でも true", () => {
      expect(venueToggleShouldUntuck('x', null)).toBe(true);
    });

    it("'false' という文字列は truthy なので true", () => {
      expect(venueToggleShouldUntuck('false', null)).toBe(true);
    });

    it("'0' という文字列は truthy なので true", () => {
      expect(venueToggleShouldUntuck('0', null)).toBe(true);
    });

    it('空白文字列 " " は truthy なので true', () => {
      expect(venueToggleShouldUntuck(' ', null)).toBe(true);
    });

    it('全角文字 "ｘ" は truthy なので true', () => {
      expect(venueToggleShouldUntuck('ｘ', null)).toBe(true);
    });

    it('全角空白 "　" は truthy なので true', () => {
      expect(venueToggleShouldUntuck('　', null)).toBe(true);
    });

    it('絵文字 "🎭" は truthy なので true', () => {
      expect(venueToggleShouldUntuck('🎭', null)).toBe(true);
    });

    it('絵文字のみの長い文字列でも true', () => {
      expect(venueToggleShouldUntuck('🎭'.repeat(1000), null)).toBe(true);
    });

    it('巨大な文字列でも true', () => {
      expect(venueToggleShouldUntuck('a'.repeat(100000), null)).toBe(true);
    });

    it('空でない配列 [] ではなく [0] は truthy なので true', () => {
      expect(venueToggleShouldUntuck([0], null)).toBe(true);
    });

    it('空配列 [] も truthy なので true', () => {
      expect(venueToggleShouldUntuck([], null)).toBe(true);
    });

    it('空オブジェクト {} は truthy なので true', () => {
      expect(venueToggleShouldUntuck({}, null)).toBe(true);
    });

    it('truthy のとき root.classList.contains を呼ばない', () => {
      const contains = vi.fn(() => {
        throw new Error('synthetic contains must not be called');
      });
      const root = { classList: { contains, remove: () => {} } };
      expect(venueToggleShouldUntuck(true, root)).toBe(true);
      expect(contains).not.toHaveBeenCalled();
    });
  });

  describe('tuckedFlag が falsy で root が不正なとき false', () => {
    it('false / root が null なら false', () => {
      expect(venueToggleShouldUntuck(false, null)).toBe(false);
    });

    it('false / root が undefined なら false', () => {
      expect(venueToggleShouldUntuck(false, undefined)).toBe(false);
    });

    it('false / root 省略時は false', () => {
      expect(venueToggleShouldUntuck(false)).toBe(false);
    });

    it('undefined flag / root が null なら false', () => {
      expect(venueToggleShouldUntuck(undefined, null)).toBe(false);
    });

    it('null flag / root が null なら false', () => {
      expect(venueToggleShouldUntuck(null, null)).toBe(false);
    });

    it('0 / root が null なら false', () => {
      expect(venueToggleShouldUntuck(0, null)).toBe(false);
    });

    it('-0 / root が null なら false', () => {
      expect(venueToggleShouldUntuck(-0, null)).toBe(false);
    });

    it('NaN / root が null なら false', () => {
      expect(venueToggleShouldUntuck(NaN, null)).toBe(false);
    });

    it("'' 空文字 / root が null なら false", () => {
      expect(venueToggleShouldUntuck('', null)).toBe(false);
    });

    it('false / root が {} classList 無しなら false', () => {
      expect(venueToggleShouldUntuck(false, {})).toBe(false);
    });

    it('false / root が classList: null なら false', () => {
      expect(venueToggleShouldUntuck(false, { classList: null })).toBe(false);
    });

    it('false / root が classList: undefined なら false', () => {
      expect(venueToggleShouldUntuck(false, { classList: undefined })).toBe(false);
    });

    it('false / root が数値 0 なら false', () => {
      expect(venueToggleShouldUntuck(false, 0)).toBe(false);
    });

    it("false / root が空文字 '' なら false", () => {
      expect(venueToggleShouldUntuck(false, '')).toBe(false);
    });

    it('引数なしで呼んでも false で投げない', () => {
      expect(venueToggleShouldUntuck()).toBe(false);
    });
  });

  describe('tuckedFlag が falsy で classList を見る', () => {
    it('VENUE_TUCK_CLASS だけあれば true', () => {
      expect(venueToggleShouldUntuck(false, makeRoot([VENUE_TUCK_CLASS]))).toBe(true);
    });

    it('VENUE_COMPOSER_PASS_CLASS だけあれば true', () => {
      expect(venueToggleShouldUntuck(false, makeRoot([VENUE_COMPOSER_PASS_CLASS]))).toBe(true);
    });

    it('両方あれば true', () => {
      expect(
        venueToggleShouldUntuck(false, makeRoot([VENUE_TUCK_CLASS, VENUE_COMPOSER_PASS_CLASS])),
      ).toBe(true);
    });

    it('どちらも無ければ false', () => {
      expect(venueToggleShouldUntuck(false, makeRoot([]))).toBe(false);
    });

    it('無関係なクラスだけなら false', () => {
      expect(venueToggleShouldUntuck(false, makeRoot(['synthetic-other', 'nlsb-is-other']))).toBe(false);
    });

    it('似た名前だが異なるクラスは false', () => {
      expect(
        venueToggleShouldUntuck(
          false,
          makeRoot(['nlsb-is-tucked-extra', 'nlsb-is-composer-pass-extra', 'nlsb-is-tucke', 'nlsb-is-composer-pas']),
        ),
      ).toBe(false);
    });

    it('大文字違いのクラスは false', () => {
      expect(
        venueToggleShouldUntuck(false, makeRoot(['NLSB-IS-TUCKED', 'Nlsb-Is-Composer-Pass'])),
      ).toBe(false);
    });

    it('前後に空白を含むクラス名は false', () => {
      expect(
        venueToggleShouldUntuck(false, makeRoot([' nlsb-is-tucked', 'nlsb-is-tucked ', ' nlsb-is-composer-pass '])),
      ).toBe(false);
    });

    it('全角で書いたクラス名は false', () => {
      expect(
        venueToggleShouldUntuck(false, makeRoot(['ｎｌｓｂ-ｉｓ-ｔｕｃｋｅｄ'])),
      ).toBe(false);
    });

    it('絵文字クラスだけなら false', () => {
      expect(venueToggleShouldUntuck(false, makeRoot(['🎭', '✨']))).toBe(false);
    });

    it('巨大なクラス集合の中に目的のクラスがあれば true', () => {
      const many = Array.from({ length: 10000 }, (_, i) => `synthetic-class-${i}`);
      many.push(VENUE_COMPOSER_PASS_CLASS);
      expect(venueToggleShouldUntuck(false, makeRoot(many))).toBe(true);
    });

    it('巨大なクラス集合に目的のクラスが無ければ false', () => {
      const many = Array.from({ length: 10000 }, (_, i) => `synthetic-class-${i}`);
      expect(venueToggleShouldUntuck(false, makeRoot(many))).toBe(false);
    });

    it("falsy バリエーション '' でもクラスがあれば true", () => {
      expect(venueToggleShouldUntuck('', makeRoot([VENUE_TUCK_CLASS]))).toBe(true);
    });

    it('falsy バリエーション 0 でもクラスがあれば true', () => {
      expect(venueToggleShouldUntuck(0, makeRoot([VENUE_COMPOSER_PASS_CLASS]))).toBe(true);
    });

    it('falsy バリエーション NaN でもクラスがあれば true', () => {
      expect(venueToggleShouldUntuck(NaN, makeRoot([VENUE_TUCK_CLASS]))).toBe(true);
    });

    it('falsy バリエーション null でもクラスがあれば true', () => {
      expect(venueToggleShouldUntuck(null, makeRoot([VENUE_COMPOSER_PASS_CLASS]))).toBe(true);
    });

    it('falsy バリエーション undefined でもクラスがあれば true', () => {
      expect(venueToggleShouldUntuck(undefined, makeRoot([VENUE_TUCK_CLASS]))).toBe(true);
    });

    it('定数の値が想定どおりである', () => {
      expect(VENUE_TUCK_CLASS).toBe('nlsb-is-tucked');
      expect(VENUE_COMPOSER_PASS_CLASS).toBe('nlsb-is-composer-pass');
    });
  });
});

describe('clearVenueComposerPass', () => {
  it('VENUE_COMPOSER_PASS_CLASS だけを remove し VENUE_TUCK_CLASS は残す', () => {
    const root = makeRootWithRemoveSpy([VENUE_TUCK_CLASS, VENUE_COMPOSER_PASS_CLASS, 'synthetic-other']);
    clearVenueComposerPass(root);
    expect(root.removeSpy).toHaveBeenCalledTimes(1);
    expect(root.removeSpy).toHaveBeenCalledWith(VENUE_COMPOSER_PASS_CLASS);
    expect(root._set.has(VENUE_COMPOSER_PASS_CLASS)).toBe(false);
    expect(root._set.has(VENUE_TUCK_CLASS)).toBe(true);
    expect(root._set.has('synthetic-other')).toBe(true);
  });

  it('通過印が無くても remove を1回だけ呼び投げない', () => {
    const root = makeRootWithRemoveSpy([VENUE_TUCK_CLASS]);
    expect(() => clearVenueComposerPass(root)).not.toThrow();
    expect(root.removeSpy).toHaveBeenCalledTimes(1);
    expect(root.removeSpy).toHaveBeenCalledWith('nlsb-is-composer-pass');
    expect(root._set.has(VENUE_TUCK_CLASS)).toBe(true);
  });

  it('空の classList でも投げない', () => {
    const root = makeRootWithRemoveSpy([]);
    expect(() => clearVenueComposerPass(root)).not.toThrow();
    expect(root.removeSpy).toHaveBeenCalledTimes(1);
  });

  it('root が null でも投げない', () => {
    expect(() => clearVenueComposerPass(null)).not.toThrow();
  });

  it('root が undefined でも投げない', () => {
    expect(() => clearVenueComposerPass(undefined)).not.toThrow();
  });

  it('root 省略でも投げない', () => {
    expect(() => clearVenueComposerPass()).not.toThrow();
  });

  it('root が classList 無しのオブジェクトでも投げない', () => {
    expect(() => clearVenueComposerPass({})).not.toThrow();
  });

  it('root が classList: null でも投げない', () => {
    expect(() => clearVenueComposerPass({ classList: null })).not.toThrow();
  });

  it('root が classList: undefined でも投げない', () => {
    expect(() => clearVenueComposerPass({ classList: undefined })).not.toThrow();
  });

  it('classList に remove が無くても投げない', () => {
    const root = { classList: { contains: () => true } };
    expect(() => clearVenueComposerPass(root)).not.toThrow();
  });

  it('classList.remove が例外を投げても外へ投げない', () => {
    const root = {
      classList: {
        contains: () => true,
        remove: () => {
          throw new Error('synthetic remove failure');
        },
      },
    };
    expect(() => clearVenueComposerPass(root)).not.toThrow();
  });

  it('classList.remove が文字列を投げても外へ投げない', () => {
    const root = {
      classList: {
        remove: () => {
          throw 'synthetic failure 🎭';
        },
      },
    };
    expect(() => clearVenueComposerPass(root)).not.toThrow();
  });

  it('戻り値は undefined', () => {
    const root = makeRoot([VENUE_COMPOSER_PASS_CLASS]);
    expect(clearVenueComposerPass(root)).toBeUndefined();
    expect(clearVenueComposerPass(null)).toBeUndefined();
  });

  it('クリア後に venueToggleShouldUntuck は通過印だけでは true にならない', () => {
    const root = makeRoot([VENUE_COMPOSER_PASS_CLASS]);
    expect(venueToggleShouldUntuck(false, root)).toBe(true);
    clearVenueComposerPass(root);
    expect(venueToggleShouldUntuck(false, root)).toBe(false);
  });

  it('クリア後も VENUE_TUCK_CLASS があれば venueToggleShouldUntuck は true のまま', () => {
    const root = makeRoot([VENUE_TUCK_CLASS, VENUE_COMPOSER_PASS_CLASS]);
    clearVenueComposerPass(root);
    expect(venueToggleShouldUntuck(false, root)).toBe(true);
  });

  it('2回呼んでも投げず、2回目は無害', () => {
    const root = makeRootWithRemoveSpy([VENUE_COMPOSER_PASS_CLASS]);
    clearVenueComposerPass(root);
    expect(() => clearVenueComposerPass(root)).not.toThrow();
    expect(root.removeSpy).toHaveBeenCalledTimes(2);
    expect(root._set.has(VENUE_COMPOSER_PASS_CLASS)).toBe(false);
  });
});