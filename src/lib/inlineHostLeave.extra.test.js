import { describe, it, expect, vi, afterEach } from 'vitest';
import { createInlineHostLeaveClock } from './inlineHostLeave.js';

function makeDeps(overrides = {}) {
  return {
    waitMs: 100,
    isKeepLocation: () => false,
    onFirstCommit: vi.fn(),
    hide: vi.fn(),
    ...overrides,
  };
}

function makeClock(overrides = {}) {
  const deps = makeDeps(overrides);
  const clock = createInlineHostLeaveClock(deps);
  return { clock, deps };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('createInlineHostLeaveClock / due - 基本と境界値', () => {
  it('waitMs 経過前は false、ちょうど経過で true、経過後は true', () => {
    const { clock } = makeClock({ waitMs: 100 });
    expect(clock.due(1000)).toBe(false);
    expect(clock.due(1001)).toBe(false);
    expect(clock.due(1099)).toBe(false);
    expect(clock.due(1100)).toBe(true);
    expect(clock.due(1101)).toBe(true);
    expect(clock.due(100000)).toBe(true);
  });

  it('waitMs=0 では最初の due で即座に true', () => {
    const { clock } = makeClock({ waitMs: 0 });
    expect(clock.due(1000)).toBe(true);
  });

  it('waitMs=1 では 0ms は false、1ms は true', () => {
    const { clock } = makeClock({ waitMs: 1 });
    expect(clock.due(5000)).toBe(false);
    expect(clock.due(5001)).toBe(true);
  });

  it('due の最初の呼び出しで since が固定され、後続の早い時刻では上書きされない', () => {
    const { clock } = makeClock({ waitMs: 100 });
    expect(clock.due(1000)).toBe(false);
    // since は 1000 のままなので 900 では負の経過として false
    expect(clock.due(900)).toBe(false);
    expect(clock.due(1099)).toBe(false);
    expect(clock.due(1100)).toBe(true);
  });

  it('due は hide / onFirstCommit を呼ばない', () => {
    const { clock, deps } = makeClock({ waitMs: 0 });
    expect(clock.due(1000)).toBe(true);
    expect(deps.hide).not.toHaveBeenCalled();
    expect(deps.onFirstCommit).not.toHaveBeenCalled();
  });

  it('引数なし due は Date.now を使う', () => {
    vi.spyOn(Date, 'now').mockReturnValue(2000);
    const { clock } = makeClock({ waitMs: 100 });
    expect(clock.due()).toBe(false);
    vi.spyOn(Date, 'now').mockReturnValue(2099);
    expect(clock.due()).toBe(false);
    vi.spyOn(Date, 'now').mockReturnValue(2100);
    expect(clock.due()).toBe(true);
  });
});

describe('createInlineHostLeaveClock / due - 異常な now', () => {
  it('now=0 は since にならず毎回 not-started 相当で false (waitMs=0 でも)', () => {
    const { clock } = makeClock({ waitMs: 0 });
    expect(clock.due(0)).toBe(false);
    expect(clock.due(0)).toBe(false);
    // 次の正常な時刻で初めて since が入る
    expect(clock.due(1000)).toBe(true);
  });

  it('now が負数では since <= 0 で常に false になり since も固定される', () => {
    const { clock } = makeClock({ waitMs: 0 });
    expect(clock.due(-500)).toBe(false);
    expect(clock.due(1000)).toBe(false);
    expect(clock.due(999999)).toBe(false);
  });

  it('now=NaN は false で、NaN は falsy なので次の正常な時刻で since が入り直す', () => {
    const { clock } = makeClock({ waitMs: 100 });
    expect(clock.due(NaN)).toBe(false);
    expect(clock.due(1000)).toBe(false);
    expect(clock.due(1100)).toBe(true);
  });

  it('now=undefined はデフォルトの Date.now が使われる', () => {
    vi.spyOn(Date, 'now').mockReturnValue(3000);
    const { clock } = makeClock({ waitMs: 0 });
    expect(clock.due(undefined)).toBe(true);
  });

  it('now=null は Number(null)=0 として扱われ false', () => {
    const { clock } = makeClock({ waitMs: 0 });
    expect(clock.due(null)).toBe(false);
  });

  it('now が文字列数字なら Number 変換されて判定される', () => {
    const { clock } = makeClock({ waitMs: 100 });
    expect(clock.due('1000')).toBe(false);
    expect(clock.due('1099')).toBe(false);
    expect(clock.due('1100')).toBe(true);
  });

  it('now が空文字なら 0 として扱われ false', () => {
    const { clock } = makeClock({ waitMs: 0 });
    expect(clock.due('')).toBe(false);
  });

  it('now が全角数字・絵文字なら判定は false', () => {
    const { clock } = makeClock({ waitMs: 0 });
    expect(clock.due('１０００')).toBe(false);
    expect(clock.due('😀')).toBe(false);
  });

  it('最初の now が全角数字や絵文字でも、その後の正常な時刻で due になる', () => {
    for (const invalid of ['１０００', '😀']) {
      const { clock } = makeClock({ waitMs: 100 });
      expect(clock.due(invalid)).toBe(false);
      expect(clock.due(1000)).toBe(false);
      expect(clock.due(1099)).toBe(false);
      expect(clock.due(1100)).toBe(true);
    }
  });

  it.each([NaN, Infinity, -Infinity, 'abc', 'Infinity', 'NaN', {}, [], true, Symbol('clock'), 1000n])(
    '不正な now=%s は開始前も開始後も無視する', (invalid) => {
      const { clock, deps } = makeClock({ waitMs: 100 });
      expect(clock.due(invalid)).toBe(false);
      expect(clock.due(1000)).toBe(false);
      expect(clock.due(invalid)).toBe(false);
      expect(clock.due(1099)).toBe(false);
      expect(clock.due(1100)).toBe(true);
      expect(clock.due(invalid)).toBe(false);
      expect(clock.due(1101)).toBe(true);
      expect(deps.hide).not.toHaveBeenCalled();
      expect(deps.onFirstCommit).not.toHaveBeenCalled();
    },
  );

  it('now=Infinity では now が有限でないため false', () => {
    const { clock } = makeClock({ waitMs: 0 });
    expect(clock.due(1000)).toBe(true);
    const { clock: clock2 } = makeClock({ waitMs: 0 });
    // since を正常に立ててから Infinity を渡す
    expect(clock2.due(1000)).toBe(true);
    expect(clock2.due(Infinity)).toBe(false);
  });

  it('巨大な now でも境界判定は通常どおり', () => {
    const { clock } = makeClock({ waitMs: 100 });
    const base = Number.MAX_SAFE_INTEGER - 1000;
    expect(clock.due(base)).toBe(false);
    expect(clock.due(base + 99)).toBe(false);
    expect(clock.due(base + 100)).toBe(true);
  });
});

describe('createInlineHostLeaveClock / waitMs の変換', () => {
  it.each([
    ['undefined', undefined, 1000],
    ['null', null, 1000],
    ['空文字', '', 1000],
    ['NaN', NaN, 1000],
    ['負数 -100 は 0 に丸められる', -100, 1000],
    ['全角数字文字列は NaN として 0', '１００', 1000],
    ['絵文字文字列は NaN として 0', '😀', 1000],
    ['通常文字列は NaN として 0', 'abc', 1000],
  ])('waitMs=%s の場合は即座に due が true になる', (_label, waitMs, now) => {
    const { clock } = makeClock({ waitMs });
    expect(clock.due(now)).toBe(true);
  });

  it('waitMs が数字文字列 "100" なら 100 として扱われる', () => {
    const { clock } = makeClock({ waitMs: '100' });
    expect(clock.due(1000)).toBe(false);
    expect(clock.due(1099)).toBe(false);
    expect(clock.due(1100)).toBe(true);
  });

  it('waitMs が空白付き文字列 " 100 " なら 100 として扱われる', () => {
    const { clock } = makeClock({ waitMs: ' 100 ' });
    expect(clock.due(1000)).toBe(false);
    expect(clock.due(1100)).toBe(true);
  });

  it('waitMs=Infinity では有限な now では決して due にならない', () => {
    const { clock } = makeClock({ waitMs: Infinity });
    expect(clock.due(1000)).toBe(false);
    expect(clock.due(Number.MAX_SAFE_INTEGER)).toBe(false);
  });

  it('waitMs が巨大値 1e15 ではその分だけ待つ', () => {
    const { clock } = makeClock({ waitMs: 1e15 });
    expect(clock.due(1000)).toBe(false);
    expect(clock.due(1000 + 1e15 - 1)).toBe(false);
    expect(clock.due(1000 + 1e15)).toBe(true);
  });

  it('waitMs が小数 0.5 では 0ms は false、1ms は true', () => {
    const { clock } = makeClock({ waitMs: 0.5 });
    expect(clock.due(1000)).toBe(false);
    expect(clock.due(1001)).toBe(true);
  });
});

describe('createInlineHostLeaveClock / bump と tickCount', () => {
  it('初期 tickCount は 0 で bump のたびに 1 ずつ増えて戻り値も同じ', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1000);
    const { clock } = makeClock();
    expect(clock.tickCount).toBe(0);
    expect(clock.bump()).toBe(1);
    expect(clock.tickCount).toBe(1);
    expect(clock.bump()).toBe(2);
    expect(clock.bump()).toBe(3);
    expect(clock.tickCount).toBe(3);
  });

  it('bump は最初の呼び出しで Date.now を since にする', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1000);
    const { clock } = makeClock({ waitMs: 100 });
    clock.bump();
    expect(clock.due(1099)).toBe(false);
    expect(clock.due(1100)).toBe(true);
  });

  it('due で since が立った後の bump は since を上書きしない', () => {
    vi.spyOn(Date, 'now').mockReturnValue(5000);
    const { clock } = makeClock({ waitMs: 100 });
    expect(clock.due(1000)).toBe(false);
    clock.bump();
    expect(clock.due(1099)).toBe(false);
    expect(clock.due(1100)).toBe(true);
  });

  it('bump を 1000 回呼んでも tickCount は 1000', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1000);
    const { clock } = makeClock();
    let last;
    for (let i = 0; i < 1000; i++) last = clock.bump();
    expect(last).toBe(1000);
    expect(clock.tickCount).toBe(1000);
  });

  it('bump は hide / onFirstCommit を呼ばない', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1000);
    const { clock, deps } = makeClock({ waitMs: 0 });
    clock.bump();
    expect(deps.hide).not.toHaveBeenCalled();
    expect(deps.onFirstCommit).not.toHaveBeenCalled();
  });
});

describe('createInlineHostLeaveClock / commit', () => {
  it('最初の commit だけ onFirstCommit を呼び、hide は毎回 reason 付きで呼ぶ', () => {
    const { clock, deps } = makeClock();
    clock.commit('left_watch_page');
    expect(deps.onFirstCommit).toHaveBeenCalledTimes(1);
    expect(deps.hide).toHaveBeenCalledTimes(1);
    expect(deps.hide).toHaveBeenLastCalledWith('left_watch_page');

    clock.commit('not_watch_url');
    expect(deps.onFirstCommit).toHaveBeenCalledTimes(1);
    expect(deps.hide).toHaveBeenCalledTimes(2);
    expect(deps.hide).toHaveBeenLastCalledWith('not_watch_url');

    clock.commit('left_watch_page');
    expect(deps.onFirstCommit).toHaveBeenCalledTimes(1);
    expect(deps.hide).toHaveBeenCalledTimes(3);
  });

  it('reason は検証されずそのまま hide に渡される（空文字・全角・絵文字・null・undefined）', () => {
    const { clock, deps } = makeClock();
    clock.commit('');
    clock.commit('全角の理由');
    clock.commit('😀');
    clock.commit(null);
    clock.commit(undefined);
    expect(deps.hide.mock.calls).toEqual([[''], ['全角の理由'], ['😀'], [null], [undefined]]);
    expect(deps.onFirstCommit).toHaveBeenCalledTimes(1);
  });

  it('commit は tickCount や due の since に影響しない', () => {
    const { clock } = makeClock({ waitMs: 100 });
    clock.commit('left_watch_page');
    expect(clock.tickCount).toBe(0);
    expect(clock.due(1000)).toBe(false);
    expect(clock.due(1100)).toBe(true);
  });
});

describe('createInlineHostLeaveClock / clear', () => {
  it('clear で tickCount・since・committed がすべてリセットされる', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1000);
    const { clock, deps } = makeClock({ waitMs: 100 });
    clock.bump();
    clock.bump();
    clock.commit('left_watch_page');
    expect(clock.tickCount).toBe(2);

    clock.clear();
    expect(clock.tickCount).toBe(0);
    // since がリセットされているので新しい時刻から数え直す
    expect(clock.due(5000)).toBe(false);
    expect(clock.due(5099)).toBe(false);
    expect(clock.due(5100)).toBe(true);
    // committed がリセットされているので onFirstCommit が再び呼ばれる
    clock.commit('not_watch_url');
    expect(deps.onFirstCommit).toHaveBeenCalledTimes(2);
    expect(clock.bump()).toBe(1);
  });

  it('何もしていない状態で clear を呼んでも安全で状態は初期のまま', () => {
    const { clock } = makeClock({ waitMs: 0 });
    clock.clear();
    clock.clear();
    expect(clock.tickCount).toBe(0);
    expect(clock.due(1000)).toBe(true);
  });

  it('clear 自体は hide / onFirstCommit を呼ばない', () => {
    const { clock, deps } = makeClock();
    clock.clear();
    expect(deps.hide).not.toHaveBeenCalled();
    expect(deps.onFirstCommit).not.toHaveBeenCalled();
  });
});

describe('createInlineHostLeaveClock / blockShow', () => {
  it('isKeepLocation が true なら false を返し何もしない', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1000);
    const { clock, deps } = makeClock({ waitMs: 0, isKeepLocation: () => true });
    expect(clock.blockShow()).toBe(false);
    expect(deps.hide).not.toHaveBeenCalled();
    expect(deps.onFirstCommit).not.toHaveBeenCalled();
  });

  it('isKeepLocation が true の間は since が立たない', () => {
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1000);
    let keep = true;
    const { clock, deps } = makeClock({ waitMs: 100, isKeepLocation: () => keep });
    expect(clock.blockShow()).toBe(false);
    keep = false;
    nowSpy.mockReturnValue(1050);
    // この blockShow の due で初めて since=1050 になるのでまだ閉じない
    expect(clock.blockShow()).toBe(true);
    expect(deps.hide).not.toHaveBeenCalled();
    nowSpy.mockReturnValue(1150);
    expect(clock.blockShow()).toBe(true);
    expect(deps.hide).toHaveBeenCalledTimes(1);
    expect(deps.hide).toHaveBeenCalledWith('not_watch_url');
  });

  it('isKeepLocation が false なら due でなくても true を返すが hide はしない', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1000);
    const { clock, deps } = makeClock({ waitMs: 100, isKeepLocation: () => false });
    expect(clock.blockShow()).toBe(true);
    expect(deps.hide).not.toHaveBeenCalled();
    expect(deps.onFirstCommit).not.toHaveBeenCalled();
  });

  it('isKeepLocation が false で due を過ぎていれば not_watch_url で閉じる', () => {
    const nowSpy = vi.spyOn(Date, 'now').mockReturnValue(1000);
    const { clock, deps } = makeClock({ waitMs: 100, isKeepLocation: () => false });
    expect(clock.due(1000)).toBe(false);
    nowSpy.mockReturnValue(1100);
    expect(clock.blockShow()).toBe(true);
    expect(deps.hide).toHaveBeenCalledTimes(1);
    expect(deps.hide).toHaveBeenCalledWith('not_watch_url');
    expect(deps.onFirstCommit).toHaveBeenCalledTimes(1);
  });

  it('due 後の blockShow を繰り返すと hide は毎回、onFirstCommit は初回だけ', () => {
    vi.spyOn(Date, 'now').mockReturnValue(2000);
    const { clock, deps } = makeClock({ waitMs: 0, isKeepLocation: () => false });
    expect(clock.blockShow()).toBe(true);
    expect(clock.blockShow()).toBe(true);
    expect(clock.blockShow()).toBe(true);
    expect(deps.hide).toHaveBeenCalledTimes(3);
    expect(deps.hide).toHaveBeenCalledWith('not_watch_url');
    expect(deps.onFirstCommit).toHaveBeenCalledTimes(1);
  });

  it('isKeepLocation の truthy / falsy な戻り値でも判定される（文字列・空文字・絵文字）', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1000);
    const truthy = makeClock({ waitMs: 0, isKeepLocation: () => '全角文字列' });
    expect(truthy.clock.blockShow()).toBe(false);
    const emoji = makeClock({ waitMs: 0, isKeepLocation: () => '😀' });
    expect(emoji.clock.blockShow()).toBe(false);
    const falsyEmpty = makeClock({ waitMs: 0, isKeepLocation: () => '' });
    expect(falsyEmpty.clock.blockShow()).toBe(true);
    const falsyNull = makeClock({ waitMs: 0, isKeepLocation: () => null });
    expect(falsyNull.clock.blockShow()).toBe(true);
    const falsyUndefined = makeClock({ waitMs: 0, isKeepLocation: () => undefined });
    expect(falsyUndefined.clock.blockShow()).toBe(true);
  });

  it('先に commit 済みなら blockShow 経由の commit でも onFirstCommit は増えない', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1000);
    const { clock, deps } = makeClock({ waitMs: 0, isKeepLocation: () => false });
    clock.commit('left_watch_page');
    expect(clock.blockShow()).toBe(true);
    expect(deps.onFirstCommit).toHaveBeenCalledTimes(1);
    expect(deps.hide).toHaveBeenCalledTimes(2);
    expect(deps.hide).toHaveBeenLastCalledWith('not_watch_url');
  });

  it('clear 後は blockShow 経由でも onFirstCommit が再び呼ばれる', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1000);
    const { clock, deps } = makeClock({ waitMs: 0, isKeepLocation: () => false });
    expect(clock.blockShow()).toBe(true);
    clock.clear();
    expect(clock.blockShow()).toBe(true);
    expect(deps.onFirstCommit).toHaveBeenCalledTimes(2);
    expect(deps.hide).toHaveBeenCalledTimes(2);
  });
});

describe('createInlineHostLeaveClock / インスタンス独立性', () => {
  it('複数の clock は tickCount・since・committed を共有しない', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1000);
    const a = makeClock({ waitMs: 100 });
    const b = makeClock({ waitMs: 100 });
    a.clock.bump();
    a.clock.commit('left_watch_page');
    expect(a.clock.tickCount).toBe(1);
    expect(b.clock.tickCount).toBe(0);
    expect(a.clock.due(1100)).toBe(true);
    expect(b.clock.due(2000)).toBe(false);
    b.clock.commit('not_watch_url');
    expect(b.deps.onFirstCommit).toHaveBeenCalledTimes(1);
    expect(a.deps.onFirstCommit).toHaveBeenCalledTimes(1);
  });
});
