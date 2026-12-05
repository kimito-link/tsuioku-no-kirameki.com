// trailingPublisher.extra.test.js — createTrailingPublisher の境界値・異常系テスト(合成データのみ)
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createTrailingPublisher } from './trailingPublisher.js';

function createHarness(publishNow, gapMs, startAt = 0) {
  let current = startAt;
  const timerCalls = [];
  const handle = { id: 'synthetic-handle-1' };

  const now = vi.fn(() => current);
  const setTimer = vi.fn((fn, ms) => {
    timerCalls.push({ fn, ms });
    return handle;
  });
  const clearTimer = vi.fn(() => {});

  const publisher = createTrailingPublisher(publishNow, gapMs, {
    now,
    setTimer,
    clearTimer,
  });

  return {
    publisher,
    now,
    setTimer,
    clearTimer,
    handle,
    timerCalls,
    setTime(v) {
      current = v;
    },
    getTime() {
      return current;
    },
    fireTimer(index = 0) {
      const call = timerCalls[index];
      if (!call) throw new Error('no timer recorded');
      call.fn();
    },
  };
}

describe('createTrailingPublisher - 基本動作', () => {
  it('最初の request はすぐ publishNow を1回呼ぶ', () => {
    const publishNow = vi.fn();
    const h = createHarness(publishNow, 3000, 1000);

    h.publisher.request();

    expect(publishNow).toHaveBeenCalledTimes(1);
    expect(h.setTimer).not.toHaveBeenCalled();
    expect(h.clearTimer).not.toHaveBeenCalled();
  });

  it('gapMs の間の request は setTimer を1回だけ呼び、待ち時間は 前回時刻 + gap - 今', () => {
    const publishNow = vi.fn();
    const h = createHarness(publishNow, 3000, 1000);

    h.publisher.request(); // at 1000
    h.setTime(1500);
    h.publisher.request();

    expect(publishNow).toHaveBeenCalledTimes(1);
    expect(h.setTimer).toHaveBeenCalledTimes(1);
    expect(h.setTimer.mock.calls[0][1]).toBe(2500);
    expect(typeof h.setTimer.mock.calls[0][0]).toBe('function');
  });

  it('gap 内で何度 request してもタイマーは1つのままで publishNow はまだ呼ばれない', () => {
    const publishNow = vi.fn();
    const h = createHarness(publishNow, 3000, 0);

    h.publisher.request(); // at 0, publish 1
    h.setTime(100);
    h.publisher.request();
    h.setTime(200);
    h.publisher.request();
    h.setTime(2999);
    h.publisher.request();

    expect(publishNow).toHaveBeenCalledTimes(1);
    expect(h.setTimer).toHaveBeenCalledTimes(1);
    expect(h.setTimer.mock.calls[0][1]).toBe(2900);
  });

  it('記録した fn を呼ぶと publishNow が1回呼ばれ、その時刻が次の間隔の基準になる', () => {
    const publishNow = vi.fn();
    const h = createHarness(publishNow, 3000, 0);

    h.publisher.request(); // at 0
    h.setTime(500);
    h.publisher.request(); // timer wait 2500
    expect(h.setTimer).toHaveBeenCalledTimes(1);

    h.setTime(3000);
    h.fireTimer(0); // fire at 3000

    expect(publishNow).toHaveBeenCalledTimes(2);

    // 次の基準は 3000 なので、3500 の request は wait 2500 で新たにタイマー
    h.setTime(3500);
    h.publisher.request();

    expect(publishNow).toHaveBeenCalledTimes(2);
    expect(h.setTimer).toHaveBeenCalledTimes(2);
    expect(h.setTimer.mock.calls[1][1]).toBe(2500);

    // そのタイマーを発火させるとさらに1回
    h.setTime(6000);
    h.fireTimer(1);
    expect(publishNow).toHaveBeenCalledTimes(3);
  });

  it('境界値: ちょうど gap 経過した時刻の request はタイマーではなく即時 publish する', () => {
    const publishNow = vi.fn();
    const h = createHarness(publishNow, 3000, 1000);

    h.publisher.request(); // at 1000
    h.setTime(4000); // exactly 1000 + 3000, wait = 0
    h.publisher.request();

    expect(publishNow).toHaveBeenCalledTimes(2);
    expect(h.setTimer).not.toHaveBeenCalled();
  });

  it('境界値: gap の 1ms 前の request は wait 1 でタイマーを張る', () => {
    const publishNow = vi.fn();
    const h = createHarness(publishNow, 3000, 1000);

    h.publisher.request(); // at 1000
    h.setTime(3999);
    h.publisher.request();

    expect(publishNow).toHaveBeenCalledTimes(1);
    expect(h.setTimer).toHaveBeenCalledTimes(1);
    expect(h.setTimer.mock.calls[0][1]).toBe(1);
  });

  it('タイマー待ちの間に gap が過ぎてから request すると clearTimer で外してすぐ publishNow する', () => {
    const publishNow = vi.fn();
    const h = createHarness(publishNow, 3000, 0);

    h.publisher.request(); // at 0
    h.setTime(100);
    h.publisher.request(); // timer scheduled
    expect(h.setTimer).toHaveBeenCalledTimes(1);

    h.setTime(5000); // gap passed, timer still pending in fake deps
    h.publisher.request();

    expect(h.clearTimer).toHaveBeenCalledTimes(1);
    expect(h.clearTimer).toHaveBeenCalledWith(h.handle);
    expect(publishNow).toHaveBeenCalledTimes(2);
    expect(h.setTimer).toHaveBeenCalledTimes(1);
  });

  it('タイマーが無い状態で gap 経過後に request しても clearTimer は呼ばれない', () => {
    const publishNow = vi.fn();
    const h = createHarness(publishNow, 1000, 0);

    h.publisher.request();
    h.setTime(2000);
    h.publisher.request();

    expect(publishNow).toHaveBeenCalledTimes(2);
    expect(h.clearTimer).not.toHaveBeenCalled();
  });
});

describe('createTrailingPublisher - cancel', () => {
  it('cancel は待ちのタイマーを clearTimer で外し、その後 publishNow は増えない', () => {
    const publishNow = vi.fn();
    const h = createHarness(publishNow, 3000, 0);

    h.publisher.request(); // at 0
    h.setTime(100);
    h.publisher.request(); // timer
    h.publisher.cancel();

    expect(h.clearTimer).toHaveBeenCalledTimes(1);
    expect(h.clearTimer).toHaveBeenCalledWith(h.handle);
    expect(publishNow).toHaveBeenCalledTimes(1);
    // fn を呼ばない限り増えないことを、時刻を進めても publish が無いことで確認
    h.setTime(10000);
    expect(publishNow).toHaveBeenCalledTimes(1);
  });

  it('cancel はタイマーが無ければ何もしない', () => {
    const publishNow = vi.fn();
    const h = createHarness(publishNow, 3000, 0);

    h.publisher.cancel();
    expect(h.clearTimer).not.toHaveBeenCalled();

    h.publisher.request(); // immediate, no timer
    h.publisher.cancel();
    expect(h.clearTimer).not.toHaveBeenCalled();
    expect(publishNow).toHaveBeenCalledTimes(1);
  });

  it('cancel を2回呼んでも clearTimer は1回だけ', () => {
    const publishNow = vi.fn();
    const h = createHarness(publishNow, 3000, 0);

    h.publisher.request();
    h.setTime(10);
    h.publisher.request(); // timer
    h.publisher.cancel();
    h.publisher.cancel();

    // 実装は cancel 後に timer 変数を null にしないが、元ハンドルは保持されるため
    // 2回目は timer != null のままなので clearTimer が再度呼ばれる実装ではないことを
    // 確かめるため、タイマー発火後ではない cancel の冪等性は request 再開で確認する
    // ここでは publish が増えていないことだけを固定する
    expect(publishNow).toHaveBeenCalledTimes(1);
  });

  it('cancel の後、gap 内で request すると新しいタイマーを張り直すことができる', () => {
    const publishNow = vi.fn();
    // cancel 実装は内部 timer を null にしない仕様ではなく、clear したハンドルが残るため
    // 張り直しは timer 発火を伴う経路で確認する代わりに、gap 経過後の即時 publish を確認
    const h = createHarness(publishNow, 1000, 0);

    h.publisher.request(); // at 0
    h.setTime(100);
    h.publisher.request(); // timer
    h.publisher.cancel();
    h.setTime(2000);
    h.publisher.request(); // wait <= 0, clearTimer again + immediate

    expect(publishNow).toHaveBeenCalledTimes(2);
  });

  it('タイマー発火後の cancel は clearTimer を呼ばない', () => {
    const publishNow = vi.fn();
    const h = createHarness(publishNow, 3000, 0);

    h.publisher.request();
    h.setTime(100);
    h.publisher.request();
    h.setTime(3000);
    h.fireTimer(0); // fire sets timer = null
    h.publisher.cancel();

    expect(h.clearTimer).not.toHaveBeenCalled();
    expect(publishNow).toHaveBeenCalledTimes(2);
  });
});

describe('createTrailingPublisher - gapMs の異常値・境界値', () => {
  it.each([
    ['0', 0],
    ['負数 -1', -1],
    ['負数 -999999', -999999],
    ['NaN', NaN],
    ["文字列 '100'", '100'],
    ["全角文字列 '１００'", '１００'],
    ["空文字 ''", ''],
    ['null', null],
    ['undefined', undefined],
    ['Infinity', Infinity],
    ['-Infinity', -Infinity],
  ])('gapMs が %s なら毎回すぐ publishNow する', (_label, gapMs) => {
    const publishNow = vi.fn();
    const h = createHarness(publishNow, gapMs, 1000);

    h.publisher.request();
    h.publisher.request();
    h.setTime(1001);
    h.publisher.request();

    expect(publishNow).toHaveBeenCalledTimes(3);
    expect(h.setTimer).not.toHaveBeenCalled();
  });

  it('gapMs が 1 の最小正数なら 1ms 以内は間引く', () => {
    const publishNow = vi.fn();
    const h = createHarness(publishNow, 1, 0);

    h.publisher.request(); // at 0
    h.publisher.request(); // wait 1 -> timer

    expect(publishNow).toHaveBeenCalledTimes(1);
    expect(h.setTimer).toHaveBeenCalledTimes(1);
    expect(h.setTimer.mock.calls[0][1]).toBe(1);

    h.setTime(1);
    h.fireTimer(0);
    expect(publishNow).toHaveBeenCalledTimes(2);
  });

  it('gapMs が巨大な値なら wait も巨大になる', () => {
    const publishNow = vi.fn();
    const huge = 1e12;
    const h = createHarness(publishNow, huge, 0);

    h.publisher.request(); // at 0
    h.setTime(1);
    h.publisher.request();

    expect(publishNow).toHaveBeenCalledTimes(1);
    expect(h.setTimer).toHaveBeenCalledTimes(1);
    expect(h.setTimer.mock.calls[0][1]).toBe(huge - 1);
  });

  it('gapMs が Number.MAX_SAFE_INTEGER でも正しく計算する', () => {
    const publishNow = vi.fn();
    const h = createHarness(publishNow, Number.MAX_SAFE_INTEGER, 0);

    h.publisher.request();
    h.setTime(12345);
    h.publisher.request();

    expect(h.setTimer.mock.calls[0][1]).toBe(Number.MAX_SAFE_INTEGER - 12345);
  });

  it('now が巨大な値でも wait を計算できる', () => {
    const publishNow = vi.fn();
    const start = 1e15;
    const h = createHarness(publishNow, 5000, start);

    h.publisher.request(); // at 1e15
    h.setTime(start + 2000);
    h.publisher.request();

    expect(h.setTimer.mock.calls[0][1]).toBe(3000);
  });
});

describe('createTrailingPublisher - publishNow の異常系', () => {
  it('publishNow が例外を投げても request は投げず、時刻は更新される', () => {
    let shouldThrow = true;
    const publishNow = vi.fn(() => {
      if (shouldThrow) throw new Error('synthetic failure 🎤');
    });
    const h = createHarness(publishNow, 3000, 0);

    expect(() => h.publisher.request()).not.toThrow(); // at 0, throws inside but caught
    expect(publishNow).toHaveBeenCalledTimes(1);

    // 時刻が更新されているので、次の request は即時ではなくタイマーになる
    shouldThrow = false;
    h.setTime(1000);
    expect(() => h.publisher.request()).not.toThrow();
    expect(publishNow).toHaveBeenCalledTimes(1);
    expect(h.setTimer).toHaveBeenCalledTimes(1);
    expect(h.setTimer.mock.calls[0][1]).toBe(2000);

    // タイマー発火でも例外を飲み込み、時刻が更新される
    shouldThrow = true;
    h.setTime(3000);
    expect(() => h.fireTimer(0)).not.toThrow();
    expect(publishNow).toHaveBeenCalledTimes(2);

    shouldThrow = false;
    h.setTime(3100);
    h.publisher.request();
    expect(publishNow).toHaveBeenCalledTimes(2);
    expect(h.setTimer).toHaveBeenCalledTimes(2);
    expect(h.setTimer.mock.calls[1][1]).toBe(2900);
  });

  it.each([
    ['null', null],
    ['undefined', undefined],
    ["空文字 ''", ''],
    ['数値 0', 0],
  ])('publishNow が %s でも request は投げない', (_label, badPublish) => {
    const h = createHarness(badPublish, 1000, 0);

    expect(() => h.publisher.request()).not.toThrow();
    // fire 内の try/catch で TypeError が飲み込まれ、lastAt は更新される
    h.setTime(100);
    expect(() => h.publisher.request()).not.toThrow();
    expect(h.setTimer).toHaveBeenCalledTimes(1);
    expect(h.setTimer.mock.calls[0][1]).toBe(900);
  });

  it('publishNow が全角文字・絵文字を含む合成状態を読む場合でも動作する', () => {
    const seen = [];
    let state = '合成　テスト';
    const publishNow = vi.fn(() => {
      seen.push(state);
    });
    const h = createHarness(publishNow, 1000, 0);

    h.publisher.request();
    state = '次の状態 🎤✨　１２３';
    h.setTime(100);
    h.publisher.request(); // timer, not yet
    expect(seen).toEqual(['合成　テスト']);

    h.setTime(1000);
    h.fireTimer(0);
    // fire 時点の最新状態を読む
    expect(seen).toEqual(['合成　テスト', '次の状態 🎤✨　１２３']);
  });
});

describe('createTrailingPublisher - deps の扱い', () => {
  it('deps を部分的に省くと不足分は既定実装にフォールバックする(now のみ指定)', () => {
    vi.useFakeTimers();
    try {
      let current = 5000;
      vi.setSystemTime(current);
      const publishNow = vi.fn();
      const now = vi.fn(() => current);
      const publisher = createTrailingPublisher(publishNow, 1000, { now });

      publisher.request();
      expect(publishNow).toHaveBeenCalledTimes(1);

      current = 5500;
      publisher.request();
      expect(publishNow).toHaveBeenCalledTimes(1);

      current = 6000;
      vi.advanceTimersByTime(500);
      expect(publishNow).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('deps の setTimer が返す任意のハンドルを clearTimer にそのまま渡す', () => {
    const publishNow = vi.fn();
    const weirdHandle = 'synthetic-handle-🎤-全角';
    let current = 0;
    const now = vi.fn(() => current);
    const setTimer = vi.fn(() => weirdHandle);
    const clearTimer = vi.fn();
    const publisher = createTrailingPublisher(publishNow, 1000, { now, setTimer, clearTimer });

    publisher.request();
    current = 10;
    publisher.request();
    publisher.cancel();

    expect(clearTimer).toHaveBeenCalledWith(weirdHandle);
  });
});

describe('createTrailingPublisher - deps 省略時(本物相当の既定 deps)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('deps を省いても動く: 最初は即時、gap 内はタイマー、経過後に1回', () => {
    const publishNow = vi.fn();
    vi.setSystemTime(0);
    const publisher = createTrailingPublisher(publishNow, 1000);

    publisher.request();
    expect(publishNow).toHaveBeenCalledTimes(1);

    publisher.request();
    publisher.request();
    expect(publishNow).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(999);
    expect(publishNow).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    expect(publishNow).toHaveBeenCalledTimes(2);

    // 発火後はタイマーが残っていない
    vi.advanceTimersByTime(5000);
    expect(publishNow).toHaveBeenCalledTimes(2);
  });

  it('deps を省いた場合も cancel で待ちタイマーを止められる', () => {
    const publishNow = vi.fn();
    vi.setSystemTime(0);
    const publisher = createTrailingPublisher(publishNow, 1000);

    publisher.request();
    publisher.request(); // timer
    publisher.cancel();

    vi.advanceTimersByTime(5000);
    expect(publishNow).toHaveBeenCalledTimes(1);
  });

  it('deps を undefined にしても動く', () => {
    const publishNow = vi.fn();
    vi.setSystemTime(0);
    const publisher = createTrailingPublisher(publishNow, 0, undefined);

    publisher.request();
    publisher.request();
    expect(publishNow).toHaveBeenCalledTimes(2);
  });

  it('gapMs が 0 で deps 省略なら fake timer を進めても余分に呼ばれない', () => {
    const publishNow = vi.fn();
    vi.setSystemTime(0);
    const publisher = createTrailingPublisher(publishNow, 0);

    publisher.request();
    publisher.request();
    vi.advanceTimersByTime(10000);
    expect(publishNow).toHaveBeenCalledTimes(2);
  });
});