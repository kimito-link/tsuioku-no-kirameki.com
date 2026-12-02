import { describe, expect, it } from 'vitest';
import { resolveBroadcasterCommentCount } from './broadcasterCommentCount.js';

describe('resolveBroadcasterCommentCount: 欠損・全角・巨大値・切り下げ', () => {
  it.each([[null, undefined], [undefined, null], ['１２', '１'], ['😀', ''], [NaN, Infinity], [Infinity, 0]])('非数値・非有限値を実数の件数にしない (%#)', (pre, post) => {
    expect(resolveBroadcasterCommentCount(/** @type {any} */ (pre), /** @type {any} */ (post))).toBe(0);
  });
  it.each([[0.999999999, 0, 0], [1.0000000000001, 0.9999999999, 1], [3.9, 1.9, 2], [-1, 1, 0], [2, 3, 0]])('整数境界と逆転を確認する (%#)', (pre, post, expected) => {
    expect(resolveBroadcasterCommentCount(pre, post)).toBe(expected);
  });
  it('巨大な有限件数でも差分を保持する', () => {
    expect(resolveBroadcasterCommentCount(Number.MAX_SAFE_INTEGER, 1)).toBe(9007199254740990);
    expect(resolveBroadcasterCommentCount(Number.MAX_VALUE, 0)).toBe(Number.MAX_VALUE);
  });
});

// #816 がすでにカバーする「両方とも非数値・非有限 → 0」「Infinity と 0」「全角同士・絵文字同士」は重複させない。
// こちらは混在入力（片方だけ数値）や、#816 に無い型・小数・巨大値の組み合わせだけを残す。

describe('resolveBroadcasterCommentCount (extra) — null / undefined / 引数なし', () => {
  it('片方だけ null のときは、数値側だけを使う', () => {
    expect(resolveBroadcasterCommentCount(null, 5)).toBe(0);
    expect(resolveBroadcasterCommentCount(10, null)).toBe(10);
    expect(resolveBroadcasterCommentCount(null, 0)).toBe(0);
    expect(resolveBroadcasterCommentCount(0, null)).toBe(0);
  });

  it('片方だけ undefined のときは、数値側だけを使う', () => {
    expect(resolveBroadcasterCommentCount(undefined, 5)).toBe(0);
    expect(resolveBroadcasterCommentCount(7, undefined)).toBe(7);
    expect(resolveBroadcasterCommentCount(7)).toBe(7);
  });
});

describe('resolveBroadcasterCommentCount (extra) — 文字列・空文字・全角・絵文字', () => {
  it('数値文字列でも Number.isFinite は変換しないので 0 扱い', () => {
    expect(resolveBroadcasterCommentCount('10', '8')).toBe(0);
    expect(resolveBroadcasterCommentCount('10', 8)).toBe(0);
    expect(resolveBroadcasterCommentCount(10, '8')).toBe(10);
    expect(resolveBroadcasterCommentCount('0', '0')).toBe(0);
    expect(resolveBroadcasterCommentCount(' 10 ', ' 8 ')).toBe(0);
  });

  it('空文字 / 空白文字列は 0 扱い', () => {
    expect(resolveBroadcasterCommentCount('', '')).toBe(0);
    expect(resolveBroadcasterCommentCount('', 3)).toBe(0);
    expect(resolveBroadcasterCommentCount(4, '')).toBe(4);
    expect(resolveBroadcasterCommentCount(' ', ' ')).toBe(0);
    expect(resolveBroadcasterCommentCount('\n', '\t')).toBe(0);
  });

  it('全角が片方だけのときは、数値側だけを使う', () => {
    expect(resolveBroadcasterCommentCount('１０', 8)).toBe(0);
    expect(resolveBroadcasterCommentCount(10, '８')).toBe(10);
    expect(resolveBroadcasterCommentCount('配信者', 0)).toBe(0);
  });

  it('絵文字が片方だけのときは、数値側だけを使う', () => {
    expect(resolveBroadcasterCommentCount('😀', 2)).toBe(0);
    expect(resolveBroadcasterCommentCount(6, '😀')).toBe(6);
  });
});

describe('resolveBroadcasterCommentCount (extra) — 異常な型', () => {
  it('boolean は 0 扱い', () => {
    expect(resolveBroadcasterCommentCount(true, false)).toBe(0);
    expect(resolveBroadcasterCommentCount(true, 0)).toBe(0);
    expect(resolveBroadcasterCommentCount(5, true)).toBe(5);
    expect(resolveBroadcasterCommentCount(false, false)).toBe(0);
  });

  it('オブジェクト / 配列は 0 扱い', () => {
    expect(resolveBroadcasterCommentCount({}, {})).toBe(0);
    expect(resolveBroadcasterCommentCount([], [])).toBe(0);
    expect(resolveBroadcasterCommentCount([10], [8])).toBe(0);
    expect(resolveBroadcasterCommentCount({ valueOf: () => 10 }, 0)).toBe(0);
    expect(resolveBroadcasterCommentCount(9, {})).toBe(9);
    expect(resolveBroadcasterCommentCount(9, [])).toBe(9);
  });

  it('Infinity / -Infinity と数値の混在（#816 の Infinity,0 は重複させない）', () => {
    expect(resolveBroadcasterCommentCount(Infinity, Infinity)).toBe(0);
    expect(resolveBroadcasterCommentCount(10, Infinity)).toBe(10);
    expect(resolveBroadcasterCommentCount(-Infinity, -Infinity)).toBe(0);
    expect(resolveBroadcasterCommentCount(10, -Infinity)).toBe(10);
    expect(resolveBroadcasterCommentCount(-Infinity, 5)).toBe(0);
  });

  it('NaN の組み合わせ', () => {
    expect(resolveBroadcasterCommentCount(NaN, NaN)).toBe(0);
    expect(resolveBroadcasterCommentCount(NaN, 0)).toBe(0);
    expect(resolveBroadcasterCommentCount(0, NaN)).toBe(0);
    expect(resolveBroadcasterCommentCount(3, NaN)).toBe(3);
  });
});

describe('resolveBroadcasterCommentCount (extra) — 負数・-0・小数境界', () => {
  it('負数は 0 にクランプされる', () => {
    expect(resolveBroadcasterCommentCount(-1, 0)).toBe(0);
    expect(resolveBroadcasterCommentCount(-10, -20)).toBe(0);
    expect(resolveBroadcasterCommentCount(-5, 3)).toBe(0);
    expect(resolveBroadcasterCommentCount(10, -5)).toBe(10);
    expect(resolveBroadcasterCommentCount(10, -1)).toBe(10);
    expect(resolveBroadcasterCommentCount(0, -100)).toBe(0);
  });

  it('負の小数は floor 後に 0 にクランプされる', () => {
    expect(resolveBroadcasterCommentCount(-0.1, 0)).toBe(0);
    expect(resolveBroadcasterCommentCount(-0.9, 0)).toBe(0);
    expect(resolveBroadcasterCommentCount(-1.9, -2.1)).toBe(0);
    expect(resolveBroadcasterCommentCount(5, -0.5)).toBe(5);
    expect(resolveBroadcasterCommentCount(5.5, -0.9)).toBe(5);
  });

  it('-0 は 0 と同じ', () => {
    expect(resolveBroadcasterCommentCount(-0, -0)).toBe(0);
    expect(resolveBroadcasterCommentCount(-0, 0)).toBe(0);
    expect(resolveBroadcasterCommentCount(0, -0)).toBe(0);
    expect(resolveBroadcasterCommentCount(3, -0)).toBe(3);
  });

  it('1 未満の小数は floor で 0', () => {
    expect(resolveBroadcasterCommentCount(0.9, 0.1)).toBe(0);
    expect(resolveBroadcasterCommentCount(0.999, 0)).toBe(0);
    expect(resolveBroadcasterCommentCount(0.5, 0.5)).toBe(0);
    expect(resolveBroadcasterCommentCount(1.0, 0.999)).toBe(1);
    expect(resolveBroadcasterCommentCount(1.999, 0.001)).toBe(1);
  });

  it('小数の floor 境界', () => {
    expect(resolveBroadcasterCommentCount(8.999, 0)).toBe(8);
    expect(resolveBroadcasterCommentCount(7.2, 7.9)).toBe(0);
    expect(resolveBroadcasterCommentCount(2.5, 1.5)).toBe(1);
    expect(resolveBroadcasterCommentCount(100, 99.999)).toBe(1);
    expect(resolveBroadcasterCommentCount(99.999, 100)).toBe(0);
    expect(resolveBroadcasterCommentCount(10.1, 9.9)).toBe(1);
    expect(resolveBroadcasterCommentCount(10.9, 10.9)).toBe(0);
  });
});

describe('resolveBroadcasterCommentCount (extra) — 境界値・巨大な値', () => {
  it('最小の差分と等値', () => {
    expect(resolveBroadcasterCommentCount(1, 0)).toBe(1);
    expect(resolveBroadcasterCommentCount(1, 1)).toBe(0);
    expect(resolveBroadcasterCommentCount(2, 1)).toBe(1);
    expect(resolveBroadcasterCommentCount(0, 1)).toBe(0);
    expect(resolveBroadcasterCommentCount(0, 100)).toBe(0);
  });

  it('巨大な値でも pre - post を返す', () => {
    expect(resolveBroadcasterCommentCount(1000000, 999999)).toBe(1);
    expect(resolveBroadcasterCommentCount(1000000, 0)).toBe(1000000);
    expect(resolveBroadcasterCommentCount(1e15, 1)).toBe(999999999999999);
    expect(resolveBroadcasterCommentCount(1e15, 1e15)).toBe(0);
  });

  it('Number.MAX_SAFE_INTEGER 周辺', () => {
    expect(resolveBroadcasterCommentCount(Number.MAX_SAFE_INTEGER, 0)).toBe(Number.MAX_SAFE_INTEGER);
    expect(resolveBroadcasterCommentCount(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER - 1)).toBe(1);
    expect(resolveBroadcasterCommentCount(Number.MAX_SAFE_INTEGER, Number.MAX_SAFE_INTEGER)).toBe(0);
    expect(resolveBroadcasterCommentCount(Number.MAX_SAFE_INTEGER - 1, Number.MAX_SAFE_INTEGER)).toBe(0);
  });

  it('Number.MAX_VALUE / MIN_VALUE', () => {
    expect(resolveBroadcasterCommentCount(Number.MAX_VALUE, Number.MAX_VALUE)).toBe(0);
    expect(resolveBroadcasterCommentCount(Number.MIN_VALUE, 0)).toBe(0);
    expect(resolveBroadcasterCommentCount(Number.MIN_VALUE, Number.MIN_VALUE)).toBe(0);
  });

  it('巨大な値で post > pre なら 0', () => {
    expect(resolveBroadcasterCommentCount(0, Number.MAX_SAFE_INTEGER)).toBe(0);
    expect(resolveBroadcasterCommentCount(100, 1000000)).toBe(0);
  });
});
