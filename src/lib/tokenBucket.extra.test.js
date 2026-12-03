import { describe, it, expect, vi, afterEach } from 'vitest';
import { createTokenBucket, refillTokenBucket, tryTakeToken } from './tokenBucket.js';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('createTokenBucket', () => {
  it('正常系: 指定どおり満タンで開始する', () => {
    expect(createTokenBucket(2, 1, 0)).toEqual({
      capacity: 2,
      refillPerSec: 1,
      tokens: 2,
      lastRefillMs: 0,
    });
    expect(createTokenBucket(5, 2, 1234)).toEqual({
      capacity: 5,
      refillPerSec: 2,
      tokens: 5,
      lastRefillMs: 1234,
    });
  });

  it('小数 capacity / refillPerSec はそのまま使う', () => {
    expect(createTokenBucket(2.5, 0.5, 100)).toEqual({
      capacity: 2.5,
      refillPerSec: 0.5,
      tokens: 2.5,
      lastRefillMs: 100,
    });
  });

  it('capacity / refillPerSec が 0・負なら 1 にフォールバックする', () => {
    expect(createTokenBucket(0, 0, 0)).toEqual({
      capacity: 1,
      refillPerSec: 1,
      tokens: 1,
      lastRefillMs: 0,
    });
    expect(createTokenBucket(-1, NaN, 5)).toEqual({
      capacity: 1,
      refillPerSec: 1,
      tokens: 1,
      lastRefillMs: 5,
    });
    expect(createTokenBucket(-100, -0.5, 99)).toEqual({
      capacity: 1,
      refillPerSec: 1,
      tokens: 1,
      lastRefillMs: 99,
    });
  });

  it('NaN / Infinity / -Infinity は 1 にフォールバックする', () => {
    expect(createTokenBucket(NaN, NaN, 10)).toEqual({
      capacity: 1,
      refillPerSec: 1,
      tokens: 1,
      lastRefillMs: 10,
    });
    expect(createTokenBucket(Infinity, Infinity, 10).capacity).toBe(1);
    expect(createTokenBucket(Infinity, Infinity, 10).refillPerSec).toBe(1);
    expect(createTokenBucket(-Infinity, -Infinity, 10)).toEqual({
      capacity: 1,
      refillPerSec: 1,
      tokens: 1,
      lastRefillMs: 10,
    });
  });

  it('文字列・null・undefined・空文字・真偽値は number として扱わない', () => {
    expect(createTokenBucket('5', '2', 100)).toEqual({
      capacity: 1,
      refillPerSec: 1,
      tokens: 1,
      lastRefillMs: 100,
    });
    expect(createTokenBucket('', '', 100)).toEqual({
      capacity: 1,
      refillPerSec: 1,
      tokens: 1,
      lastRefillMs: 100,
    });
    expect(createTokenBucket(null, undefined, 100)).toEqual({
      capacity: 1,
      refillPerSec: 1,
      tokens: 1,
      lastRefillMs: 100,
    });
    expect(createTokenBucket(true, false, 100)).toEqual({
      capacity: 1,
      refillPerSec: 1,
      tokens: 1,
      lastRefillMs: 100,
    });
    expect(createTokenBucket()).toMatchObject({ capacity: 1, refillPerSec: 1, tokens: 1 });
  });

  it('全角文字・絵文字は有限な number ではないので 1 になる', () => {
    expect(createTokenBucket('５', '２', 1000)).toEqual({
      capacity: 1,
      refillPerSec: 1,
      tokens: 1,
      lastRefillMs: 1000,
    });
    expect(createTokenBucket('😀', '🚀', 1000)).toEqual({
      capacity: 1,
      refillPerSec: 1,
      tokens: 1,
      lastRefillMs: 1000,
    });
    expect(createTokenBucket('あいう', 'テスト', 1000)).toEqual({
      capacity: 1,
      refillPerSec: 1,
      tokens: 1,
      lastRefillMs: 1000,
    });
  });

  it('巨大な有限値はそのまま使い、tokens も同じになる', () => {
    expect(createTokenBucket(1e9, 1e9, 0)).toEqual({
      capacity: 1e9,
      refillPerSec: 1e9,
      tokens: 1e9,
      lastRefillMs: 0,
    });
    const huge = createTokenBucket(Number.MAX_SAFE_INTEGER, 1, 0);
    expect(huge.capacity).toBe(Number.MAX_SAFE_INTEGER);
    expect(huge.tokens).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('nowMs が有限でないときだけ Date.now() を使う', () => {
    vi.useFakeTimers();
    vi.setSystemTime(1700000000000);
    expect(createTokenBucket(3, 2)).toEqual({
      capacity: 3,
      refillPerSec: 2,
      tokens: 3,
      lastRefillMs: 1700000000000,
    });
    expect(createTokenBucket(3, 2, NaN).lastRefillMs).toBe(1700000000000);
    expect(createTokenBucket(3, 2, '1000').lastRefillMs).toBe(1700000000000);
    expect(createTokenBucket(3, 2, '').lastRefillMs).toBe(1700000000000);
    expect(createTokenBucket(3, 2, Infinity).lastRefillMs).toBe(1700000000000);
    expect(createTokenBucket(3, 2, null).lastRefillMs).toBe(1700000000000);
  });

  it('nowMs が負でも有限ならそのまま使う', () => {
    expect(createTokenBucket(1, 1, -500).lastRefillMs).toBe(-500);
  });
});

describe('refillTokenBucket', () => {
  it('経過時間ぶん補充し capacity で頭打ちになる', () => {
    expect(
      refillTokenBucket({ capacity: 3, refillPerSec: 1, tokens: 0, lastRefillMs: 0 }, 10000),
    ).toEqual({ capacity: 3, refillPerSec: 1, tokens: 3, lastRefillMs: 10000 });
    expect(
      refillTokenBucket({ capacity: 10, refillPerSec: 1, tokens: 1, lastRefillMs: 0 }, 2000),
    ).toEqual({ capacity: 10, refillPerSec: 1, tokens: 3, lastRefillMs: 2000 });
    expect(
      refillTokenBucket({ capacity: 10, refillPerSec: 2, tokens: 0, lastRefillMs: 0 }, 1500),
    ).toEqual({ capacity: 10, refillPerSec: 2, tokens: 3, lastRefillMs: 1500 });
  });

  it('lastRefillMs が 0 でも 0 として扱い now に化けない', () => {
    const result = refillTokenBucket(
      { capacity: 3, refillPerSec: 1, tokens: 0, lastRefillMs: 0 },
      10000,
    );
    expect(result.tokens).toBe(3);
    expect(result.lastRefillMs).toBe(10000);
  });

  it('時刻が戻っても tokens は減らず lastRefillMs は now になる', () => {
    expect(
      refillTokenBucket({ capacity: 3, refillPerSec: 1, tokens: 2, lastRefillMs: 5000 }, 1000),
    ).toEqual({ capacity: 3, refillPerSec: 1, tokens: 2, lastRefillMs: 1000 });
    expect(
      refillTokenBucket({ capacity: 3, refillPerSec: 10, tokens: 1, lastRefillMs: 5000 }, 4999),
    ).toEqual({ capacity: 3, refillPerSec: 10, tokens: 1, lastRefillMs: 4999 });
  });

  it('同時刻では補充されない', () => {
    expect(
      refillTokenBucket({ capacity: 5, refillPerSec: 10, tokens: 1.5, lastRefillMs: 700 }, 700),
    ).toEqual({ capacity: 5, refillPerSec: 10, tokens: 1.5, lastRefillMs: 700 });
  });

  it('state が null・undefined・文字列・数値・真偽値なら createTokenBucket(1,1,now) と同じ', () => {
    const expected = { capacity: 1, refillPerSec: 1, tokens: 1, lastRefillMs: 1234 };
    expect(refillTokenBucket(null, 1234)).toEqual(expected);
    expect(refillTokenBucket(undefined, 1234)).toEqual(expected);
    expect(refillTokenBucket('', 1234)).toEqual(expected);
    expect(refillTokenBucket('テスト', 1234)).toEqual(expected);
    expect(refillTokenBucket('😀', 1234)).toEqual(expected);
    expect(refillTokenBucket(123, 1234)).toEqual(expected);
    expect(refillTokenBucket(true, 1234)).toEqual(expected);
    expect(refillTokenBucket(null, 1234)).toEqual(createTokenBucket(1, 1, 1234));
  });

  it('入力 state を書き換えない', () => {
    const state = { capacity: 3, refillPerSec: 1, tokens: 0, lastRefillMs: 0 };
    const snapshot = { ...state };
    const result = refillTokenBucket(state, 1000);
    expect(state).toEqual(snapshot);
    expect(result).not.toBe(state);
    expect(result.tokens).toBe(1);
  });

  it('余分なプロパティは spread で保持される', () => {
    expect(
      refillTokenBucket(
        { capacity: 10, refillPerSec: 1, tokens: 1.5, lastRefillMs: 0, extra: '😀' },
        500,
      ),
    ).toEqual({ capacity: 10, refillPerSec: 1, tokens: 2, lastRefillMs: 500, extra: '😀' });
  });

  it('lastRefillMs の文字列数値・null・空文字は Number 化して扱う', () => {
    // Number('1000') === 1000
    expect(
      refillTokenBucket({ capacity: 2, refillPerSec: 1, tokens: 1, lastRefillMs: '1000' }, 2000),
    ).toEqual({ capacity: 2, refillPerSec: 1, tokens: 2, lastRefillMs: 2000 });
    // Number(null) === 0 / Number('') === 0 なので 0 として扱う
    expect(
      refillTokenBucket({ capacity: 2, refillPerSec: 1, tokens: 1, lastRefillMs: null }, 1000).tokens,
    ).toBe(2);
    expect(
      refillTokenBucket({ capacity: 2, refillPerSec: 2, tokens: 0, lastRefillMs: '' }, 1000).tokens,
    ).toBe(2);
  });

  it('lastRefillMs が undefined・全角・絵文字なら now として扱い補充されない', () => {
    expect(
      refillTokenBucket({ capacity: 2, refillPerSec: 1, tokens: 0, lastRefillMs: undefined }, 3000),
    ).toEqual({ capacity: 2, refillPerSec: 1, tokens: 0, lastRefillMs: 3000 });
    expect(
      refillTokenBucket({ capacity: 2, refillPerSec: 1, tokens: 0, lastRefillMs: '😀' }, 3000).tokens,
    ).toBe(0);
    expect(
      refillTokenBucket({ capacity: 2, refillPerSec: 1, tokens: 0, lastRefillMs: '５' }, 3000).tokens,
    ).toBe(0);
  });

  it('capacity / tokens / refillPerSec が読めない値は 0 として扱う', () => {
    expect(
      refillTokenBucket({ capacity: 'x', refillPerSec: 1, tokens: '😀', lastRefillMs: 0 }, 1000),
    ).toEqual({ capacity: 'x', refillPerSec: 1, tokens: 0, lastRefillMs: 1000 });
    // refillPerSec が全角文字列なら Number は NaN なので補充は 0
    expect(
      refillTokenBucket({ capacity: 2, refillPerSec: '５', tokens: 1, lastRefillMs: 0 }, 10000),
    ).toEqual({ capacity: 2, refillPerSec: '５', tokens: 1, lastRefillMs: 10000 });
    // refillPerSec が 0 なら補充されない
    expect(
      refillTokenBucket({ capacity: 10, refillPerSec: 0, tokens: 1, lastRefillMs: 0 }, 10000),
    ).toEqual({ capacity: 10, refillPerSec: 0, tokens: 1, lastRefillMs: 10000 });
    // capacity が負なら Math.min の結果として負になる（実装どおり）
    expect(
      refillTokenBucket({ capacity: -5, refillPerSec: 1, tokens: 10, lastRefillMs: 0 }, 0).tokens,
    ).toBe(-5);
  });

  it('配列 state は object なので新規作成されず tokens 0 になる', () => {
    expect(refillTokenBucket([], 5000)).toEqual({ tokens: 0, lastRefillMs: 5000 });
  });

  it('巨大な値でも capacity で頭打ちになる', () => {
    expect(
      refillTokenBucket({ capacity: 1e308, refillPerSec: 1e308, tokens: 0, lastRefillMs: 0 }, 1000).tokens,
    ).toBe(1e308);
    expect(
      refillTokenBucket(
        { capacity: 5, refillPerSec: Number.MAX_SAFE_INTEGER, tokens: 0, lastRefillMs: 0 },
        1000,
      ).tokens,
    ).toBe(5);
  });

  it('nowMs が有限でないときだけ Date.now() を使う', () => {
    vi.useFakeTimers();
    vi.setSystemTime(555000);
    expect(
      refillTokenBucket({ capacity: 2, refillPerSec: 1, tokens: 1, lastRefillMs: 554000 }, NaN),
    ).toEqual({ capacity: 2, refillPerSec: 1, tokens: 2, lastRefillMs: 555000 });
    expect(refillTokenBucket(null, undefined)).toEqual({
      capacity: 1,
      refillPerSec: 1,
      tokens: 1,
      lastRefillMs: 555000,
    });
    expect(refillTokenBucket(null, '😀')).toEqual({
      capacity: 1,
      refillPerSec: 1,
      tokens: 1,
      lastRefillMs: 555000,
    });
  });
});

describe('tryTakeToken', () => {
  it('足りれば allowed true で tokens を減らし waitMs 0', () => {
    const s = createTokenBucket(2, 1, 0);
    const r1 = tryTakeToken(s, 0);
    expect(r1).toEqual({
      allowed: true,
      state: { capacity: 2, refillPerSec: 1, tokens: 1, lastRefillMs: 0 },
      waitMs: 0,
    });
    // 入力 state は書き換えない
    expect(s).toEqual({ capacity: 2, refillPerSec: 1, tokens: 2, lastRefillMs: 0 });
    const r2 = tryTakeToken(r1.state, 0);
    expect(r2.allowed).toBe(true);
    expect(r2.state.tokens).toBe(0);
    expect(r2.waitMs).toBe(0);
  });

  it('仕様例: 容量2・毎秒1を0msで2回取ると空になり3回目は false で waitMs 1000', () => {
    let state = createTokenBucket(2, 1, 0);
    state = tryTakeToken(state, 0).state;
    state = tryTakeToken(state, 0).state;
    expect(state.tokens).toBe(0);
    const third = tryTakeToken(state, 0);
    expect(third.allowed).toBe(false);
    expect(third.waitMs).toBe(1000);
    expect(third.state).toEqual({ capacity: 2, refillPerSec: 1, tokens: 0, lastRefillMs: 0 });
  });

  it('仕様例: 空の後 500ms で cost 0 を渡すと cost は 1 扱いで tokens 0.5・waitMs 500', () => {
    let state = createTokenBucket(2, 1, 0);
    state = tryTakeToken(state, 0).state;
    state = tryTakeToken(state, 0).state;
    const result = tryTakeToken(state, 500, 0);
    expect(result.allowed).toBe(false);
    expect(result.state.tokens).toBe(0.5);
    expect(result.state.lastRefillMs).toBe(500);
    expect(result.waitMs).toBe(500);
  });

  it('取れないとき state は補充後のままで tokens は減らない', () => {
    const result = tryTakeToken(
      { capacity: 2, refillPerSec: 1, tokens: 0, lastRefillMs: 0 },
      250,
    );
    expect(result.allowed).toBe(false);
    expect(result.state.tokens).toBe(0.25);
    expect(result.waitMs).toBe(750);
  });

  it('waitMs は不足分 / refillPerSec × 1000 の切り上げ', () => {
    // deficit 1 / rate 3 * 1000 = 333.33... -> 334
    expect(
      tryTakeToken({ capacity: 1, refillPerSec: 3, tokens: 0, lastRefillMs: 0 }, 0, 1).waitMs,
    ).toBe(334);
    // cost を明示した場合も同じ式
    expect(
      tryTakeToken({ capacity: 5, refillPerSec: 2, tokens: 0, lastRefillMs: 0 }, 0, 2).waitMs,
    ).toBe(1000);
  });

  it('cost が正の有限数ならそのぶん消費する', () => {
    expect(tryTakeToken(createTokenBucket(2, 3, 0), 0, 2)).toEqual({
      allowed: true,
      state: { capacity: 2, refillPerSec: 3, tokens: 0, lastRefillMs: 0 },
      waitMs: 0,
    });
    expect(tryTakeToken(createTokenBucket(3, 2, 0), 0, 0.5).state.tokens).toBe(2.5);
    // ちょうど同量なら allowed
    expect(tryTakeToken(createTokenBucket(3, 2, 0), 0, 3).allowed).toBe(true);
  });

  it('cost が 0・負・NaN・Infinity・文字列・全角・絵文字・null なら 1 として扱う', () => {
    for (const cost of [0, -1, NaN, Infinity, -Infinity, '2', '５', '😀', '', null]) {
      const result = tryTakeToken(createTokenBucket(3, 2, 0), 0, cost);
      expect(result.allowed).toBe(true);
      expect(result.state.tokens).toBe(2);
      expect(result.waitMs).toBe(0);
    }
    // 省略時も 1
    expect(tryTakeToken(createTokenBucket(3, 2, 0), 0).state.tokens).toBe(2);
    expect(tryTakeToken(createTokenBucket(3, 2, 0), 0, undefined).state.tokens).toBe(2);
  });

  it('cost が tokens を超えると false で巨大な場合も式どおり waitMs を返す', () => {
    const result = tryTakeToken(createTokenBucket(5, 1, 0), 0, Number.MAX_SAFE_INTEGER);
    expect(result.allowed).toBe(false);
    expect(result.state.tokens).toBe(5);
    expect(result.waitMs).toBe(9007199254740986000);
  });

  it('state が null・文字列なら満タンの新規バケットから取る', () => {
    expect(tryTakeToken(null, 1000)).toEqual({
      allowed: true,
      state: { capacity: 1, refillPerSec: 1, tokens: 0, lastRefillMs: 1000 },
      waitMs: 0,
    });
    expect(tryTakeToken('テスト', 1000).allowed).toBe(true);
    expect(tryTakeToken(undefined, 1000).state.tokens).toBe(0);
  });

  it('refillPerSec が 0 や読めない値のとき waitMs の rate は 1 にフォールバックする', () => {
    expect(
      tryTakeToken({ capacity: 1, refillPerSec: 0, tokens: 0, lastRefillMs: 0 }, 0, 1),
    ).toEqual({
      allowed: false,
      state: { capacity: 1, refillPerSec: 0, tokens: 0, lastRefillMs: 0 },
      waitMs: 1000,
    });
    expect(
      tryTakeToken({ capacity: 1, refillPerSec: 'x', tokens: 0, lastRefillMs: 0 }, 0, 1).waitMs,
    ).toBe(1000);
    expect(
      tryTakeToken({ capacity: 1, refillPerSec: '😀', tokens: 0, lastRefillMs: 0 }, 0, 1).waitMs,
    ).toBe(1000);
  });

  it('補充で足りるようになれば allowed になる', () => {
    const empty = { capacity: 2, refillPerSec: 1, tokens: 0, lastRefillMs: 0 };
    expect(tryTakeToken(empty, 999).allowed).toBe(false);
    const ok = tryTakeToken(empty, 1000);
    expect(ok.allowed).toBe(true);
    expect(ok.state.tokens).toBe(0);
    expect(ok.waitMs).toBe(0);
    // 入力は書き換えない
    expect(empty).toEqual({ capacity: 2, refillPerSec: 1, tokens: 0, lastRefillMs: 0 });
  });

  it('nowMs が有限でないときは Date.now() で補充判定する', () => {
    vi.useFakeTimers();
    vi.setSystemTime(2000);
    const result = tryTakeToken({ capacity: 2, refillPerSec: 1, tokens: 0, lastRefillMs: 0 }, NaN);
    expect(result.allowed).toBe(true);
    expect(result.state).toEqual({
      capacity: 2,
      refillPerSec: 1,
      tokens: 1,
      lastRefillMs: 2000,
    });
  });
});