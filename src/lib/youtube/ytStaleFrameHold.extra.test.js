import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createStaleFrameHold } from './ytStaleFrameHold.js';

function makeDeps(overrides = {}) {
  let current = 1000;
  const now = vi.fn(() => current);
  const sleep = vi.fn(() => Promise.resolve());
  const deps = {
    now,
    sleep,
    ...overrides,
  };
  return {
    deps,
    now,
    sleep,
    setTime(v) {
      current = v;
    },
    advance(d) {
      current += d;
    },
  };
}

describe('createStaleFrameHold', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe('mismatched が false 系のときは待たない', () => {
    it('mismatched=false では false を返し now / sleep を呼ばない', async () => {
      const { deps, now, sleep } = makeDeps();
      const hold = createStaleFrameHold(deps);

      await expect(hold.wait(false)).resolves.toBe(false);
      expect(now).not.toHaveBeenCalled();
      expect(sleep).not.toHaveBeenCalled();
      expect(hold.heldCount()).toBe(0);
    });

    it.each([0, '', null, undefined, NaN])(
      'mismatched が falsy (%s) のときは false で now / sleep を呼ばない',
      async (value) => {
        const { deps, now, sleep } = makeDeps();
        const hold = createStaleFrameHold(deps);

        await expect(hold.wait(value)).resolves.toBe(false);
        expect(now).not.toHaveBeenCalled();
        expect(sleep).not.toHaveBeenCalled();
        expect(hold.heldCount()).toBe(0);
      },
    );

    it('mismatched=true 系の truthy 値は食い違いとして扱う', async () => {
      const { deps, sleep } = makeDeps();
      const hold = createStaleFrameHold(deps);

      await expect(hold.wait(1)).resolves.toBe(true);
      expect(sleep).toHaveBeenCalledTimes(1);
      expect(sleep).toHaveBeenCalledWith(3000);
    });
  });

  describe('既定 graceMs=3000 の基本動作', () => {
    it('最初の食い違いで 3000ms sleep して true を返し heldCount が 1 になる', async () => {
      const { deps, now, sleep } = makeDeps();
      const hold = createStaleFrameHold(deps);

      await expect(hold.wait(true)).resolves.toBe(true);
      expect(now).toHaveBeenCalledTimes(1);
      expect(sleep).toHaveBeenCalledTimes(1);
      expect(sleep).toHaveBeenCalledWith(3000);
      expect(hold.heldCount()).toBe(1);
    });

    it('時刻が進んだ呼び出しでは残り時間だけ sleep する', async () => {
      const { deps, sleep, setTime } = makeDeps();
      const hold = createStaleFrameHold(deps);

      setTime(1000);
      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep).toHaveBeenLastCalledWith(3000);

      setTime(2500);
      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep).toHaveBeenLastCalledWith(1500);

      setTime(3999);
      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep).toHaveBeenLastCalledWith(1);

      expect(sleep).toHaveBeenCalledTimes(3);
      expect(hold.heldCount()).toBe(3);
    });

    it('graceMs をちょうど過ぎたら false で sleep しない', async () => {
      const { deps, sleep, setTime } = makeDeps();
      const hold = createStaleFrameHold(deps);

      setTime(1000);
      await expect(hold.wait(true)).resolves.toBe(true);

      sleep.mockClear();
      setTime(4000);
      await expect(hold.wait(true)).resolves.toBe(false);
      expect(sleep).not.toHaveBeenCalled();
      expect(hold.heldCount()).toBe(1);
    });

    it('graceMs を過ぎたら false で sleep せず heldCount も増えない', async () => {
      const { deps, sleep, setTime } = makeDeps();
      const hold = createStaleFrameHold(deps);

      setTime(1000);
      await expect(hold.wait(true)).resolves.toBe(true);

      sleep.mockClear();
      setTime(4001);
      await expect(hold.wait(true)).resolves.toBe(false);
      setTime(10000);
      await expect(hold.wait(true)).resolves.toBe(false);
      expect(sleep).not.toHaveBeenCalled();
      expect(hold.heldCount()).toBe(1);
    });

    it('間に mismatched=false を挟んでも最初の食い違いの時刻は戻らない', async () => {
      const { deps, now, sleep, setTime } = makeDeps();
      const hold = createStaleFrameHold(deps);

      setTime(1000);
      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep).toHaveBeenLastCalledWith(3000);

      setTime(2000);
      await expect(hold.wait(false)).resolves.toBe(false);

      setTime(2500);
      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep).toHaveBeenLastCalledWith(1500);
      expect(hold.heldCount()).toBe(2);
      // false の呼び出しでは now は増えていない
      expect(now).toHaveBeenCalledTimes(2);
    });

    it('heldCount は待たせた回数だけ増え、待たせなかった回数では増えない', async () => {
      const { deps, setTime } = makeDeps();
      const hold = createStaleFrameHold(deps);

      expect(hold.heldCount()).toBe(0);
      await hold.wait(false);
      expect(hold.heldCount()).toBe(0);

      setTime(1000);
      await hold.wait(true);
      expect(hold.heldCount()).toBe(1);
      await hold.wait(true);
      expect(hold.heldCount()).toBe(2);

      setTime(5000);
      await hold.wait(true);
      expect(hold.heldCount()).toBe(2);
      await hold.wait(false);
      expect(hold.heldCount()).toBe(2);
    });
  });

  describe('graceMs の解釈', () => {
    it('graceMs=0 では false で sleep しないが now は呼ばれる', async () => {
      const { deps, now, sleep } = makeDeps({ graceMs: 0 });
      const hold = createStaleFrameHold(deps);

      await expect(hold.wait(true)).resolves.toBe(false);
      expect(now).toHaveBeenCalledTimes(1);
      expect(sleep).not.toHaveBeenCalled();
      expect(hold.heldCount()).toBe(0);
    });

    it('graceMs が負数では 0 扱いで false で sleep しない', async () => {
      for (const graceMs of [-1, -3000, -999999]) {
        const { deps, sleep } = makeDeps({ graceMs });
        const hold = createStaleFrameHold(deps);
        await expect(hold.wait(true)).resolves.toBe(false);
        expect(sleep).not.toHaveBeenCalled();
        expect(hold.heldCount()).toBe(0);
      }
    });

    it('graceMs=null では既定 3000 になる', async () => {
      const { deps, sleep } = makeDeps({ graceMs: null });
      const hold = createStaleFrameHold(deps);

      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep).toHaveBeenCalledWith(3000);
    });

    it('graceMs=undefined では既定 3000 になる', async () => {
      const { deps, sleep } = makeDeps({ graceMs: undefined });
      const hold = createStaleFrameHold(deps);

      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep).toHaveBeenCalledWith(3000);
    });

    it('graceMs を省略すると既定 3000 になる', async () => {
      const now = vi.fn(() => 500);
      const sleep = vi.fn(() => Promise.resolve());
      const hold = createStaleFrameHold({ now, sleep });

      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep).toHaveBeenCalledWith(3000);
    });

    it('graceMs に文字列数値を渡すと数値として扱う', async () => {
      const { deps, sleep, setTime } = makeDeps({ graceMs: '2000' });
      const hold = createStaleFrameHold(deps);

      setTime(1000);
      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep).toHaveBeenLastCalledWith(2000);

      setTime(2999);
      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep).toHaveBeenLastCalledWith(1);

      setTime(3000);
      await expect(hold.wait(true)).resolves.toBe(false);
      expect(hold.heldCount()).toBe(2);
    });

    it('graceMs に空文字を渡すと Number("")=0 として扱い待たない', async () => {
      const { deps, sleep } = makeDeps({ graceMs: '' });
      const hold = createStaleFrameHold(deps);

      await expect(hold.wait(true)).resolves.toBe(false);
      expect(sleep).not.toHaveBeenCalled();
      expect(hold.heldCount()).toBe(0);
    });

    it('graceMs=NaN では left が NaN になり true で sleep(NaN) する', async () => {
      const { deps, sleep, setTime } = makeDeps({ graceMs: NaN });
      const hold = createStaleFrameHold(deps);

      setTime(1000);
      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep).toHaveBeenCalledTimes(1);
      expect(sleep.mock.calls[0][0]).toBeNaN();
      expect(hold.heldCount()).toBe(1);

      setTime(999999);
      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep).toHaveBeenCalledTimes(2);
      expect(sleep.mock.calls[1][0]).toBeNaN();
      expect(hold.heldCount()).toBe(2);
    });

    it('graceMs に数値化できない文字列を渡すと NaN と同じ挙動になる', async () => {
      const { deps, sleep } = makeDeps({ graceMs: 'abc' });
      const hold = createStaleFrameHold(deps);

      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep.mock.calls[0][0]).toBeNaN();
    });

    it('graceMs に全角数字文字列を渡すと Number では NaN になり sleep(NaN) する', async () => {
      const { deps, sleep } = makeDeps({ graceMs: '３０００' });
      const hold = createStaleFrameHold(deps);

      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep.mock.calls[0][0]).toBeNaN();
    });

    it('graceMs に絵文字文字列を渡すと NaN になり sleep(NaN) する', async () => {
      const { deps, sleep } = makeDeps({ graceMs: '🙂✨' });
      const hold = createStaleFrameHold(deps);

      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep.mock.calls[0][0]).toBeNaN();
    });

    it('graceMs にカスタム値を渡すとその値で残り時間を計算する', async () => {
      const { deps, sleep, setTime } = makeDeps({ graceMs: 500 });
      const hold = createStaleFrameHold(deps);

      setTime(2000);
      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep).toHaveBeenLastCalledWith(500);

      setTime(2400);
      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep).toHaveBeenLastCalledWith(100);

      setTime(2500);
      await expect(hold.wait(true)).resolves.toBe(false);
    });

    it('graceMs が巨大な値では残り時間も巨大になる', async () => {
      const { deps, sleep, setTime } = makeDeps({ graceMs: 1e12 });
      const hold = createStaleFrameHold(deps);

      setTime(1000);
      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep).toHaveBeenCalledWith(1e12);

      setTime(1001);
      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep).toHaveBeenLastCalledWith(1e12 - 1);
      expect(hold.heldCount()).toBe(2);
    });

    it('graceMs=Infinity では常に残り Infinity で待つ', async () => {
      const { deps, sleep, setTime } = makeDeps({ graceMs: Infinity });
      const hold = createStaleFrameHold(deps);

      setTime(1000);
      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep).toHaveBeenCalledWith(Infinity);

      setTime(1e9);
      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep).toHaveBeenLastCalledWith(Infinity);
    });

    it('graceMs が小数では小数そのまま残り時間を計算する', async () => {
      const { deps, sleep, setTime } = makeDeps({ graceMs: 1500.5 });
      const hold = createStaleFrameHold(deps);

      setTime(1000);
      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep).toHaveBeenCalledWith(1500.5);

      setTime(2000);
      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep).toHaveBeenLastCalledWith(500.5);
    });
  });

  describe('時刻の境界と異常な時刻', () => {
    it('now が 0 のときも firstAt=0 として正しく計算する', async () => {
      const { deps, sleep, setTime } = makeDeps();
      const hold = createStaleFrameHold(deps);

      setTime(0);
      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep).toHaveBeenLastCalledWith(3000);

      setTime(3000);
      await expect(hold.wait(true)).resolves.toBe(false);
    });

    it('now が負の時刻でも firstAt として保持し残り時間を計算する', async () => {
      const { deps, sleep, setTime } = makeDeps({ graceMs: 1000 });
      const hold = createStaleFrameHold(deps);

      // firstAt の初期値 -1 と衝突しうる境界: -1 では firstAt<0 のため次の呼び出しで上書きされる
      setTime(-1);
      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep).toHaveBeenLastCalledWith(1000);

      setTime(0);
      await expect(hold.wait(true)).resolves.toBe(true);
      // firstAt が -1 のまま再設定され 0 が新たな起点になる
      expect(sleep).toHaveBeenLastCalledWith(1000);
    });

    it('now が巨大な値でも残り時間を計算する', async () => {
      const { deps, sleep, setTime } = makeDeps({ graceMs: 3000 });
      const hold = createStaleFrameHold(deps);

      setTime(Number.MAX_SAFE_INTEGER - 10000);
      await expect(hold.wait(true)).resolves.toBe(true);
      expect(sleep).toHaveBeenCalledWith(3000);
    });

    it('sleep が解決するまで wait は解決しない', async () => {
      let resolveSleep;
      const now = vi.fn(() => 1000);
      const sleep = vi.fn(
        () =>
          new Promise((resolve) => {
            resolveSleep = resolve;
          }),
      );
      const hold = createStaleFrameHold({ graceMs: 3000, now, sleep });

      let settled = false;
      const p = hold.wait(true).then((v) => {
        settled = true;
        return v;
      });

      await Promise.resolve();
      expect(settled).toBe(false);
      expect(hold.heldCount()).toBe(1);

      resolveSleep();
      await expect(p).resolves.toBe(true);
      expect(settled).toBe(true);
    });
  });

  describe('独立性', () => {
    it('2つ作ったホールドは firstAt と heldCount が互いに独立している', async () => {
      const a = makeDeps({ graceMs: 3000 });
      const b = makeDeps({ graceMs: 3000 });
      const holdA = createStaleFrameHold(a.deps);
      const holdB = createStaleFrameHold(b.deps);

      a.setTime(1000);
      await expect(holdA.wait(true)).resolves.toBe(true);
      expect(a.sleep).toHaveBeenCalledWith(3000);
      expect(holdA.heldCount()).toBe(1);
      expect(holdB.heldCount()).toBe(0);
      expect(b.sleep).not.toHaveBeenCalled();

      b.setTime(5000);
      await expect(holdB.wait(true)).resolves.toBe(true);
      expect(b.sleep).toHaveBeenCalledWith(3000);
      expect(holdB.heldCount()).toBe(1);

      a.setTime(4000);
      await expect(holdA.wait(true)).resolves.toBe(false);
      expect(holdA.heldCount()).toBe(1);

      b.setTime(6000);
      await expect(holdB.wait(true)).resolves.toBe(true);
      expect(b.sleep).toHaveBeenLastCalledWith(2000);
      expect(holdB.heldCount()).toBe(2);
      expect(holdA.heldCount()).toBe(1);
    });

    it('片方で grace を過ぎてももう片方には影響しない', async () => {
      const { deps, sleep, setTime } = makeDeps({ graceMs: 1000 });
      const hold1 = createStaleFrameHold(deps);
      const hold2 = createStaleFrameHold(deps);

      setTime(1000);
      await expect(hold1.wait(true)).resolves.toBe(true);

      setTime(5000);
      await expect(hold1.wait(true)).resolves.toBe(false);
      // hold2 はまだ一度も食い違っていないので、この時刻が起点になる
      await expect(hold2.wait(true)).resolves.toBe(true);
      expect(sleep).toHaveBeenLastCalledWith(1000);
      expect(hold1.heldCount()).toBe(1);
      expect(hold2.heldCount()).toBe(1);
    });
  });
});