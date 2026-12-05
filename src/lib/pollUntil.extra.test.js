import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { pollUntil } from './pollUntil.js';

describe('pollUntil.extra', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('最初から truthy な場合', () => {
    it('文字列をタイマーを待たずに返し、fn は 1 回だけ呼ばれる', async () => {
      const fn = vi.fn(() => 'sample-ready');
      const promise = pollUntil(fn);
      expect(fn).toHaveBeenCalledTimes(1);
      await expect(promise).resolves.toBe('sample-ready');
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('数値 1 をそのまま返す', async () => {
      const fn = vi.fn(() => 1);
      await expect(pollUntil(fn)).resolves.toBe(1);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('オブジェクトは同一参照で解決する', async () => {
      const value = { id: 'room-sample-001', label: 'テスト用データ' };
      const fn = vi.fn(() => value);
      const result = await pollUntil(fn);
      expect(result).toBe(value);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('配列は空でなければ同一参照で返す（空配列も truthy）', async () => {
      const emptyArray = [];
      const fn = vi.fn(() => emptyArray);
      const result = await pollUntil(fn);
      expect(result).toBe(emptyArray);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('空白だけの文字列は truthy として返す', async () => {
      const fn = vi.fn(() => ' ');
      await expect(pollUntil(fn)).resolves.toBe(' ');
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('全角スペースだけの文字列は truthy として返す', async () => {
      const fn = vi.fn(() => '　');
      await expect(pollUntil(fn)).resolves.toBe('　');
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('全角文字の文字列をそのまま返す', async () => {
      const fn = vi.fn(() => 'テストデータＡＢＣ１２３');
      await expect(pollUntil(fn)).resolves.toBe('テストデータＡＢＣ１２３');
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('絵文字だけの文字列をそのまま返す', async () => {
      const fn = vi.fn(() => '😀🎉✨');
      await expect(pollUntil(fn)).resolves.toBe('😀🎉✨');
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('絵文字を含む巨大な文字列をそのまま返す', async () => {
      const huge = '😀'.repeat(5000);
      const fn = vi.fn(() => huge);
      const result = await pollUntil(fn);
      expect(result).toBe(huge);
      expect(result).toHaveLength(10000);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('Number.MAX_SAFE_INTEGER をそのまま返す', async () => {
      const fn = vi.fn(() => Number.MAX_SAFE_INTEGER);
      await expect(pollUntil(fn)).resolves.toBe(Number.MAX_SAFE_INTEGER);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('正の BigInt をそのまま返す', async () => {
      const fn = vi.fn(() => 10n);
      await expect(pollUntil(fn)).resolves.toBe(10n);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('Symbol をそのまま返す', async () => {
      const sym = Symbol('sample-symbol');
      const fn = vi.fn(() => sym);
      await expect(pollUntil(fn)).resolves.toBe(sym);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('true をそのまま返す', async () => {
      const fn = vi.fn(() => true);
      await expect(pollUntil(fn)).resolves.toBe(true);
      expect(fn).toHaveBeenCalledTimes(1);
    });
  });

  describe('falsy が続く間は intervalMs ごとに呼び直す', () => {
    it('0 / 空文字 / false / null / undefined / NaN / 0n の間は再試行し、truthy で解決する', async () => {
      const values = [0, '', false, null, undefined, NaN, 0n, 'sample-found'];
      const fn = vi.fn(() => values.shift());
      const promise = pollUntil(fn, { timeoutMs: 4000, intervalMs: 100 });
      expect(fn).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(700);
      await expect(promise).resolves.toBe('sample-found');
      expect(fn).toHaveBeenCalledTimes(8);
    });

    it('2 回目で truthy になったらそのオブジェクトで解決する', async () => {
      const value = { id: 'room-sample-002' };
      const fn = vi.fn()
        .mockReturnValueOnce(null)
        .mockReturnValueOnce(value);
      const promise = pollUntil(fn, { timeoutMs: 1000, intervalMs: 100 });
      await vi.advanceTimersByTimeAsync(100);
      const result = await promise;
      expect(result).toBe(value);
      expect(fn).toHaveBeenCalledTimes(2);
    });

    it('intervalMs 未満では呼び直されず、ちょうど intervalMs で呼び直される', async () => {
      const fn = vi.fn()
        .mockReturnValueOnce(null)
        .mockReturnValueOnce(null)
        .mockReturnValueOnce('sample-third');
      const promise = pollUntil(fn, { timeoutMs: 1000, intervalMs: 100 });
      expect(fn).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(99);
      expect(fn).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(fn).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(99);
      expect(fn).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(1);
      await expect(promise).resolves.toBe('sample-third');
      expect(fn).toHaveBeenCalledTimes(3);
    });

    it('カスタム intervalMs 250 の間隔で呼び直される', async () => {
      const fn = vi.fn()
        .mockReturnValueOnce(undefined)
        .mockReturnValueOnce(undefined)
        .mockReturnValueOnce('sample-custom-interval');
      const promise = pollUntil(fn, { timeoutMs: 2000, intervalMs: 250 });
      expect(fn).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(249);
      expect(fn).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1);
      expect(fn).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(250);
      await expect(promise).resolves.toBe('sample-custom-interval');
      expect(fn).toHaveBeenCalledTimes(3);
    });

    it('truthy になるまで Promise は解決しない', async () => {
      let resolved = false;
      const fn = vi.fn()
        .mockReturnValueOnce(null)
        .mockReturnValueOnce('sample-late');
      const promise = pollUntil(fn, { timeoutMs: 1000, intervalMs: 100 })
        .then((v) => {
          resolved = true;
          return v;
        });
      await vi.advanceTimersByTimeAsync(99);
      expect(resolved).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await expect(promise).resolves.toBe('sample-late');
      expect(resolved).toBe(true);
    });
  });

  describe('タイムアウト', () => {
    it('既定 timeoutMs 4000 / intervalMs 100 で最後まで falsy なら null になり、fn は 40 回呼ばれる', async () => {
      const fn = vi.fn(() => null);
      const promise = pollUntil(fn);
      await vi.advanceTimersByTimeAsync(4000);
      await expect(promise).resolves.toBeNull();
      expect(fn).toHaveBeenCalledTimes(40);
    });

    it('opts 省略時に空文字が続いても既定値で null になる', async () => {
      const fn = vi.fn(() => '');
      const promise = pollUntil(fn);
      await vi.advanceTimersByTimeAsync(4000);
      await expect(promise).resolves.toBeNull();
      expect(fn).toHaveBeenCalledTimes(40);
    });

    it('opts に空オブジェクトを渡しても既定値で null になる', async () => {
      const fn = vi.fn(() => 0);
      const promise = pollUntil(fn, {});
      await vi.advanceTimersByTimeAsync(4000);
      await expect(promise).resolves.toBeNull();
      expect(fn).toHaveBeenCalledTimes(40);
    });

    it('opts に undefined を明示しても既定値が使われる', async () => {
      const fn = vi.fn(() => false);
      const promise = pollUntil(fn, undefined);
      await vi.advanceTimersByTimeAsync(4000);
      await expect(promise).resolves.toBeNull();
      expect(fn).toHaveBeenCalledTimes(40);
    });

    it('timeoutMs だけ指定すると intervalMs は既定の 100 になる', async () => {
      const fn = vi.fn(() => undefined);
      const promise = pollUntil(fn, { timeoutMs: 300 });
      await vi.advanceTimersByTimeAsync(300);
      await expect(promise).resolves.toBeNull();
      expect(fn).toHaveBeenCalledTimes(3);
    });

    it('intervalMs だけ指定すると timeoutMs は既定の 4000 になる', async () => {
      const fn = vi.fn(() => null);
      const promise = pollUntil(fn, { intervalMs: 1000 });
      await vi.advanceTimersByTimeAsync(4000);
      await expect(promise).resolves.toBeNull();
      expect(fn).toHaveBeenCalledTimes(4);
    });

    it('timeoutMs 250 / intervalMs 100 では fn は 3 回呼ばれて null になる', async () => {
      const fn = vi.fn(() => null);
      const promise = pollUntil(fn, { timeoutMs: 250, intervalMs: 100 });
      await vi.advanceTimersByTimeAsync(300);
      await expect(promise).resolves.toBeNull();
      expect(fn).toHaveBeenCalledTimes(3);
    });

    it('timeoutMs 100 / intervalMs 100 では fn は 1 回だけ呼ばれて null になる', async () => {
      const fn = vi.fn(() => null);
      const promise = pollUntil(fn, { timeoutMs: 100, intervalMs: 100 });
      await vi.advanceTimersByTimeAsync(100);
      await expect(promise).resolves.toBeNull();
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('intervalMs が timeoutMs より大きい場合は fn は 1 回だけ呼ばれて null になる', async () => {
      const fn = vi.fn(() => null);
      const promise = pollUntil(fn, { timeoutMs: 100, intervalMs: 10000 });
      expect(fn).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(10000);
      await expect(promise).resolves.toBeNull();
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('ちょうど timeoutMs の時点で初めて truthy になる値は拾わず null になる', async () => {
      let calls = 0;
      const fn = vi.fn(() => {
        calls += 1;
        return calls >= 41 ? 'sample-too-late' : null;
      });
      const promise = pollUntil(fn);
      await vi.advanceTimersByTimeAsync(4000);
      await expect(promise).resolves.toBeNull();
      expect(fn).toHaveBeenCalledTimes(40);
    });

    it('timeoutMs 直前（3900ms 時点）の呼び出しで truthy になればその値で解決する', async () => {
      let calls = 0;
      const fn = vi.fn(() => {
        calls += 1;
        return calls === 40 ? 'sample-just-in-time' : null;
      });
      const promise = pollUntil(fn);
      await vi.advanceTimersByTimeAsync(3900);
      await expect(promise).resolves.toBe('sample-just-in-time');
      expect(fn).toHaveBeenCalledTimes(40);
    });
  });

  describe('境界値・異常な opts', () => {
    it('timeoutMs 0 のときは fn を一度も呼ばずに null になる', async () => {
      const fn = vi.fn(() => 'sample-never');
      const promise = pollUntil(fn, { timeoutMs: 0, intervalMs: 100 });
      expect(fn).not.toHaveBeenCalled();
      await expect(promise).resolves.toBeNull();
      expect(fn).not.toHaveBeenCalled();
    });

    it('timeoutMs が負数のときは fn を一度も呼ばずに null になる', async () => {
      const fn = vi.fn(() => 'sample-never');
      await expect(pollUntil(fn, { timeoutMs: -100, intervalMs: 100 })).resolves.toBeNull();
      expect(fn).not.toHaveBeenCalled();
    });

    it('timeoutMs が NaN のときは fn を一度も呼ばずに null になる', async () => {
      const fn = vi.fn(() => 'sample-never');
      await expect(pollUntil(fn, { timeoutMs: NaN, intervalMs: 100 })).resolves.toBeNull();
      expect(fn).not.toHaveBeenCalled();
    });

    it('timeoutMs が null のときは nullish 既定値 4000 が使われる', async () => {
      const fn = vi.fn(() => null);
      const promise = pollUntil(fn, { timeoutMs: null, intervalMs: 100 });
      await vi.advanceTimersByTimeAsync(4000);
      await expect(promise).resolves.toBeNull();
      expect(fn).toHaveBeenCalledTimes(40);
    });

    it('intervalMs が null のときは nullish 既定値 100 が使われる', async () => {
      const fn = vi.fn(() => null);
      const promise = pollUntil(fn, { timeoutMs: 300, intervalMs: null });
      await vi.advanceTimersByTimeAsync(300);
      await expect(promise).resolves.toBeNull();
      expect(fn).toHaveBeenCalledTimes(3);
    });

    it('timeoutMs が巨大でも途中で truthy になればすぐに解決する', async () => {
      const fn = vi.fn()
        .mockReturnValueOnce(null)
        .mockReturnValueOnce(null)
        .mockReturnValueOnce('sample-huge-timeout');
      const promise = pollUntil(fn, { timeoutMs: 1_000_000_000, intervalMs: 100 });
      await vi.advanceTimersByTimeAsync(200);
      await expect(promise).resolves.toBe('sample-huge-timeout');
      expect(fn).toHaveBeenCalledTimes(3);
    });

    it('opts が null のときは TypeError で reject され、fn は呼ばれない', async () => {
      const fn = vi.fn(() => 'sample-never');
      await expect(pollUntil(fn, null)).rejects.toThrow(TypeError);
      expect(fn).not.toHaveBeenCalled();
    });
  });

  describe('fn が throw する場合', () => {
    it('初回で throw したらそのエラーで reject され、再試行しない', async () => {
      const error = new Error('sample-error-first');
      const fn = vi.fn(() => {
        throw error;
      });
      await expect(pollUntil(fn, { timeoutMs: 1000, intervalMs: 100 })).rejects.toBe(error);
      expect(fn).toHaveBeenCalledTimes(1);
    });

    it('falsy の後の呼び出しで throw したらそのエラーで reject される', async () => {
      const error = new Error('sample-error-second');
      const fn = vi.fn()
        .mockReturnValueOnce(null)
        .mockImplementationOnce(() => {
          throw error;
        });
      const promise = pollUntil(fn, { timeoutMs: 1000, intervalMs: 100 });
      const assertion = expect(promise).rejects.toBe(error);
      await vi.advanceTimersByTimeAsync(100);
      await assertion;
      expect(fn).toHaveBeenCalledTimes(2);
    });

    it('文字列を throw してもその値で reject される', async () => {
      const fn = vi.fn(() => {
        throw 'sample-thrown-string';
      });
      await expect(pollUntil(fn)).rejects.toBe('sample-thrown-string');
      expect(fn).toHaveBeenCalledTimes(1);
    });
  });

  describe('異常な fn', () => {
    it('fn が null のときは TypeError で reject される', async () => {
      await expect(pollUntil(null)).rejects.toThrow(TypeError);
    });

    it('fn が undefined のときは TypeError で reject される', async () => {
      await expect(pollUntil(undefined)).rejects.toThrow(TypeError);
    });

    it('fn が文字列のときは TypeError で reject される', async () => {
      await expect(pollUntil('sample-not-a-function')).rejects.toThrow(TypeError);
    });

    it('fn が数値のときは TypeError で reject される', async () => {
      await expect(pollUntil(123)).rejects.toThrow(TypeError);
    });
  });
});