import { describe, it, expect } from 'vitest';
import { createInfoPollGate } from './infoPollGate.js';

describe('createInfoPollGate - 初期状態とページ変更', () => {
  it('初期状態では fails は 0 で、任意の pageId の due は true', () => {
    const gate = createInfoPollGate();
    expect(gate.fails).toBe(0);
    expect(gate.due('page-alpha', 0)).toBe(true);
    expect(gate.due('page-alpha', 1)).toBe(true);
    expect(gate.due('page-beta', 0)).toBe(true);
    expect(gate.due('page-🎤', 123_456)).toBe(true);
  });

  it('初期状態で空文字 pageId の due は waitMs が 0 のため now が 0 以上なら true、負なら false', () => {
    const gate = createInfoPollGate();
    // 初期 id は '' なので pageId '' は「同じページ」扱いだが、waitMs は 0
    expect(gate.due('', 0)).toBe(true);
    expect(gate.due('', 1)).toBe(true);
    expect(gate.due('', -1)).toBe(false);
  });

  it('done したページと違う pageId の due は経過時間に関係なく常に true', () => {
    const gate = createInfoPollGate();
    gate.done('page-alpha', 'live', 10_000);
    expect(gate.due('page-beta', 10_000)).toBe(true);
    expect(gate.due('page-beta', 10_001)).toBe(true);
    expect(gate.due('page-gamma', 0)).toBe(true);
    expect(gate.due('', 10_000)).toBe(true);
  });

  it('due を呼んでも状態は変わらない（id・at・fails を書き換えない）', () => {
    const gate = createInfoPollGate();
    gate.done('page-alpha', 'fail', 0);
    expect(gate.fails).toBe(1);
    expect(gate.due('page-beta', 0)).toBe(true);
    expect(gate.due('page-alpha', 29_999)).toBe(false);
    expect(gate.due('page-alpha', 30_000)).toBe(true);
    expect(gate.due('page-alpha', 30_000)).toBe(true);
    expect(gate.fails).toBe(1);
    // 別ページの due を見た後でも、元のページの境界はそのまま
    expect(gate.due('page-alpha', 29_999)).toBe(false);
  });

  it('複数の gate は互いに独立している', () => {
    const a = createInfoPollGate();
    const b = createInfoPollGate();
    a.done('page-alpha', 'fail', 0);
    a.done('page-alpha', 'fail', 30_000);
    expect(a.fails).toBe(2);
    expect(b.fails).toBe(0);
    expect(b.due('page-alpha', 0)).toBe(true);
    b.done('page-alpha', 'live', 0);
    expect(b.due('page-alpha', 29_999)).toBe(false);
    expect(a.due('page-alpha', 89_999)).toBe(false);
    expect(a.due('page-alpha', 90_000)).toBe(true);
  });
});

describe('createInfoPollGate - live / idle の境界値', () => {
  it("done('live') のあとは 29999ms で false、30000ms で true", () => {
    const gate = createInfoPollGate();
    gate.done('page-alpha', 'live', 1_000);
    expect(gate.fails).toBe(0);
    expect(gate.due('page-alpha', 1_000)).toBe(false);
    expect(gate.due('page-alpha', 30_999)).toBe(false);
    expect(gate.due('page-alpha', 31_000)).toBe(true);
    expect(gate.due('page-alpha', 31_001)).toBe(true);
    expect(gate.due('page-alpha', 1_000_000)).toBe(true);
  });

  it("done('idle') のあとは 59999ms で false、60000ms で true", () => {
    const gate = createInfoPollGate();
    gate.done('page-alpha', 'idle', 5_000);
    expect(gate.fails).toBe(0);
    expect(gate.due('page-alpha', 5_000)).toBe(false);
    expect(gate.due('page-alpha', 64_999)).toBe(false);
    expect(gate.due('page-alpha', 65_000)).toBe(true);
    expect(gate.due('page-alpha', 65_001)).toBe(true);
  });

  it('同じページで done し直すと at と waitMs が上書きされる', () => {
    const gate = createInfoPollGate();
    gate.done('page-alpha', 'live', 0);
    gate.done('page-alpha', 'idle', 10_000);
    expect(gate.due('page-alpha', 39_999)).toBe(false);
    expect(gate.due('page-alpha', 40_000)).toBe(false);
    expect(gate.due('page-alpha', 69_999)).toBe(false);
    expect(gate.due('page-alpha', 70_000)).toBe(true);

    gate.done('page-alpha', 'live', 70_000);
    expect(gate.due('page-alpha', 99_999)).toBe(false);
    expect(gate.due('page-alpha', 100_000)).toBe(true);
  });

  it('now が at より前（時計の巻き戻り）では due は false', () => {
    const gate = createInfoPollGate();
    gate.done('page-alpha', 'live', 10_000);
    expect(gate.due('page-alpha', 9_999)).toBe(false);
    expect(gate.due('page-alpha', 0)).toBe(false);
    expect(gate.due('page-alpha', -30_000)).toBe(false);
    expect(gate.due('page-alpha', 40_000)).toBe(true);
  });
});

describe('createInfoPollGate - fail のバックオフ', () => {
  it("done('fail') を続けると待ちが 30000 → 60000 → 120000 → 240000 → 300000 で上限に止まり fails が増える", () => {
    const gate = createInfoPollGate();
    const steps = [
      { at: 0, wait: 30_000, fails: 1 },
      { at: 30_000, wait: 60_000, fails: 2 },
      { at: 90_000, wait: 120_000, fails: 3 },
      { at: 210_000, wait: 240_000, fails: 4 },
      { at: 450_000, wait: 300_000, fails: 5 },
      { at: 750_000, wait: 300_000, fails: 6 },
      { at: 1_050_000, wait: 300_000, fails: 7 },
    ];
    for (const step of steps) {
      gate.done('page-alpha', 'fail', step.at);
      expect(gate.fails).toBe(step.fails);
      expect(gate.due('page-alpha', step.at + step.wait - 1)).toBe(false);
      expect(gate.due('page-alpha', step.at + step.wait)).toBe(true);
      expect(gate.due('page-alpha', step.at + step.wait + 1)).toBe(true);
    }
  });

  it('成功（live / idle）で fails が 0 に戻り、次の失敗は 30000 から数え直す', () => {
    const gate = createInfoPollGate();
    gate.done('page-alpha', 'fail', 0);
    gate.done('page-alpha', 'fail', 30_000);
    gate.done('page-alpha', 'fail', 90_000);
    expect(gate.fails).toBe(3);

    gate.done('page-alpha', 'live', 210_000);
    expect(gate.fails).toBe(0);
    expect(gate.due('page-alpha', 239_999)).toBe(false);
    expect(gate.due('page-alpha', 240_000)).toBe(true);

    gate.done('page-alpha', 'fail', 240_000);
    expect(gate.fails).toBe(1);
    expect(gate.due('page-alpha', 269_999)).toBe(false);
    expect(gate.due('page-alpha', 270_000)).toBe(true);

    gate.done('page-alpha', 'fail', 270_000);
    expect(gate.fails).toBe(2);
    gate.done('page-alpha', 'idle', 330_000);
    expect(gate.fails).toBe(0);
    expect(gate.due('page-alpha', 389_999)).toBe(false);
    expect(gate.due('page-alpha', 390_000)).toBe(true);
  });

  it('違う pageId で done すると fails が数え直しになり、新しいページの最初の失敗は 30000', () => {
    const gate = createInfoPollGate();
    gate.done('page-alpha', 'fail', 0);
    gate.done('page-alpha', 'fail', 30_000);
    gate.done('page-alpha', 'fail', 90_000);
    expect(gate.fails).toBe(3);

    gate.done('page-beta', 'fail', 100_000);
    expect(gate.fails).toBe(1);
    expect(gate.due('page-beta', 129_999)).toBe(false);
    expect(gate.due('page-beta', 130_000)).toBe(true);
    // 前のページは「違うページ」になったので常に true
    expect(gate.due('page-alpha', 100_000)).toBe(true);

    gate.done('page-beta', 'fail', 130_000);
    expect(gate.fails).toBe(2);
    gate.done('page-gamma', 'live', 130_000);
    expect(gate.fails).toBe(0);
  });

  it('失敗を大量に続けても待ちは failMaxMs を超えず fails だけが増える', () => {
    const gate = createInfoPollGate();
    for (let i = 0; i < 100; i += 1) {
      gate.done('page-alpha', 'fail', 0);
    }
    expect(gate.fails).toBe(100);
    expect(gate.due('page-alpha', 299_999)).toBe(false);
    expect(gate.due('page-alpha', 300_000)).toBe(true);
  });

  it('失敗を 1200 回続けても（2 の累乗が Infinity になっても）待ちは上限のまま', () => {
    const gate = createInfoPollGate();
    for (let i = 0; i < 1200; i += 1) {
      gate.done('page-alpha', 'fail', 0);
    }
    expect(gate.fails).toBe(1200);
    expect(gate.due('page-alpha', 299_999)).toBe(false);
    expect(gate.due('page-alpha', 300_000)).toBe(true);
  });
});

describe('createInfoPollGate - liveOverrideMs', () => {
  it('直前が live のときだけ効き、短いほうを使う（10000 を渡すと 10000ms で true）', () => {
    const gate = createInfoPollGate();
    gate.done('page-alpha', 'live', 2_000);
    expect(gate.due('page-alpha', 2_000, 10_000)).toBe(false);
    expect(gate.due('page-alpha', 11_999, 10_000)).toBe(false);
    expect(gate.due('page-alpha', 12_000, 10_000)).toBe(true);
    expect(gate.due('page-alpha', 12_001, 10_000)).toBe(true);
    // override なしの境界は変わらない
    expect(gate.due('page-alpha', 31_999)).toBe(false);
    expect(gate.due('page-alpha', 32_000)).toBe(true);
  });

  it('liveMs より大きい override（50000）を渡しても 30000 のまま', () => {
    const gate = createInfoPollGate();
    gate.done('page-alpha', 'live', 0);
    expect(gate.due('page-alpha', 29_999, 50_000)).toBe(false);
    expect(gate.due('page-alpha', 30_000, 50_000)).toBe(true);
    expect(gate.due('page-alpha', 30_000, 30_000)).toBe(true);
    expect(gate.due('page-alpha', 29_999, 30_000)).toBe(false);
    expect(gate.due('page-alpha', 30_000, Number.MAX_SAFE_INTEGER)).toBe(true);
    expect(gate.due('page-alpha', 29_999, Number.MAX_SAFE_INTEGER)).toBe(false);
  });

  it('override が 0 ならその場で true、負ならなおさら true', () => {
    const gate = createInfoPollGate();
    gate.done('page-alpha', 'live', 7_000);
    expect(gate.due('page-alpha', 7_000, 0)).toBe(true);
    expect(gate.due('page-alpha', 7_000, -5_000)).toBe(true);
    expect(gate.due('page-alpha', 6_999, -5_000)).toBe(true);
    expect(gate.due('page-alpha', 7_000, 1)).toBe(false);
    expect(gate.due('page-alpha', 7_001, 1)).toBe(true);
  });

  it('override が null / undefined のときは無視されて liveMs が使われる', () => {
    const gate = createInfoPollGate();
    gate.done('page-alpha', 'live', 0);
    expect(gate.due('page-alpha', 29_999, null)).toBe(false);
    expect(gate.due('page-alpha', 30_000, null)).toBe(true);
    expect(gate.due('page-alpha', 29_999, undefined)).toBe(false);
    expect(gate.due('page-alpha', 30_000, undefined)).toBe(true);
  });

  it('override が NaN のときは Math.min が NaN になり、どれだけ経っても false', () => {
    const gate = createInfoPollGate();
    gate.done('page-alpha', 'live', 0);
    expect(gate.due('page-alpha', 30_000, Number.NaN)).toBe(false);
    expect(gate.due('page-alpha', 999_999_999, Number.NaN)).toBe(false);
    // override なしなら通常どおり
    expect(gate.due('page-alpha', 30_000)).toBe(true);
  });

  it('override が Infinity のときは liveMs のほうが短いので 30000 のまま', () => {
    const gate = createInfoPollGate();
    gate.done('page-alpha', 'live', 0);
    expect(gate.due('page-alpha', 29_999, Number.POSITIVE_INFINITY)).toBe(false);
    expect(gate.due('page-alpha', 30_000, Number.POSITIVE_INFINITY)).toBe(true);
  });

  it('idle のあとは override は無視される', () => {
    const gate = createInfoPollGate();
    gate.done('page-alpha', 'idle', 0);
    expect(gate.due('page-alpha', 9_999, 10_000)).toBe(false);
    expect(gate.due('page-alpha', 10_000, 10_000)).toBe(false);
    expect(gate.due('page-alpha', 59_999, 10_000)).toBe(false);
    expect(gate.due('page-alpha', 60_000, 10_000)).toBe(true);
    expect(gate.due('page-alpha', 60_000, 0)).toBe(true);
    expect(gate.due('page-alpha', 59_999, 0)).toBe(false);
  });

  it('fail のあと（待ちが liveMs と異なるとき）は override は無視される', () => {
    const gate = createInfoPollGate();
    gate.done('page-alpha', 'fail', 0);
    gate.done('page-alpha', 'fail', 30_000);
    // この時点で waitMs は 60000
    expect(gate.fails).toBe(2);
    expect(gate.due('page-alpha', 40_000, 10_000)).toBe(false);
    expect(gate.due('page-alpha', 89_999, 10_000)).toBe(false);
    expect(gate.due('page-alpha', 90_000, 10_000)).toBe(true);
    expect(gate.due('page-alpha', 89_999, 0)).toBe(false);
  });

  it('実装上の注意: 1 回目の fail は waitMs が 30000 で liveMs と一致するため override が効く', () => {
    const gate = createInfoPollGate();
    gate.done('page-alpha', 'fail', 0);
    expect(gate.fails).toBe(1);
    // waitMs === liveMs の判定しかしていないため、このケースでは短いほうになる
    expect(gate.due('page-alpha', 9_999, 10_000)).toBe(false);
    expect(gate.due('page-alpha', 10_000, 10_000)).toBe(true);
    expect(gate.due('page-alpha', 29_999)).toBe(false);
    expect(gate.due('page-alpha', 30_000)).toBe(true);
  });

  it('違う pageId では override の有無に関係なく due は true', () => {
    const gate = createInfoPollGate();
    gate.done('page-alpha', 'live', 0);
    expect(gate.due('page-beta', 0, 10_000)).toBe(true);
    expect(gate.due('page-beta', 0, Number.NaN)).toBe(true);
  });
});

describe('createInfoPollGate - reset', () => {
  it('reset() で次の due が true になり fails が 0 に戻る', () => {
    const gate = createInfoPollGate();
    gate.done('page-alpha', 'fail', 0);
    gate.done('page-alpha', 'fail', 30_000);
    expect(gate.fails).toBe(2);
    gate.reset();
    expect(gate.fails).toBe(0);
    expect(gate.due('page-alpha', 30_000)).toBe(true);
    expect(gate.due('page-alpha', 30_001)).toBe(true);
    expect(gate.due('', 0)).toBe(true);
  });

  it('reset() のあとに done すると通常どおり数え直す', () => {
    const gate = createInfoPollGate();
    gate.done('page-alpha', 'live', 0);
    gate.reset();
    gate.done('page-alpha', 'fail', 100_000);
    expect(gate.fails).toBe(1);
    expect(gate.due('page-alpha', 129_999)).toBe(false);
    expect(gate.due('page-alpha', 130_000)).toBe(true);
    gate.reset();
    gate.reset();
    expect(gate.fails).toBe(0);
    expect(gate.due('page-alpha', 130_000)).toBe(true);
  });

  it('未使用の gate に reset() しても壊れない', () => {
    const gate = createInfoPollGate();
    gate.reset();
    expect(gate.fails).toBe(0);
    expect(gate.due('page-alpha', 0)).toBe(true);
  });
});

describe('createInfoPollGate - opts のカスタマイズ', () => {
  it('opts で変えた liveMs / idleMs / failBaseMs / failMaxMs が使われる', () => {
    const gate = createInfoPollGate({
      liveMs: 5_000,
      idleMs: 7_000,
      failBaseMs: 2_000,
      failMaxMs: 5_000,
    });
    gate.done('page-alpha', 'live', 0);
    expect(gate.due('page-alpha', 4_999)).toBe(false);
    expect(gate.due('page-alpha', 5_000)).toBe(true);

    gate.done('page-alpha', 'idle', 10_000);
    expect(gate.due('page-alpha', 16_999)).toBe(false);
    expect(gate.due('page-alpha', 17_000)).toBe(true);

    gate.done('page-alpha', 'fail', 20_000);
    expect(gate.fails).toBe(1);
    expect(gate.due('page-alpha', 21_999)).toBe(false);
    expect(gate.due('page-alpha', 22_000)).toBe(true);

    gate.done('page-alpha', 'fail', 22_000);
    expect(gate.fails).toBe(2);
    expect(gate.due('page-alpha', 25_999)).toBe(false);
    expect(gate.due('page-alpha', 26_000)).toBe(true);

    gate.done('page-alpha', 'fail', 26_000);
    expect(gate.fails).toBe(3);
    // 2000 * 4 = 8000 だが上限 5000 で止まる
    expect(gate.due('page-alpha', 30_999)).toBe(false);
    expect(gate.due('page-alpha', 31_000)).toBe(true);
  });

  it('opts の一部だけ渡すと残りは既定値になる', () => {
    const gate = createInfoPollGate({ liveMs: 1_000 });
    gate.done('page-alpha', 'live', 0);
    expect(gate.due('page-alpha', 999)).toBe(false);
    expect(gate.due('page-alpha', 1_000)).toBe(true);
    gate.done('page-alpha', 'idle', 2_000);
    expect(gate.due('page-alpha', 61_999)).toBe(false);
    expect(gate.due('page-alpha', 62_000)).toBe(true);
    gate.done('page-alpha', 'fail', 62_000);
    expect(gate.due('page-alpha', 91_999)).toBe(false);
    expect(gate.due('page-alpha', 92_000)).toBe(true);
  });

  it('opts が undefined / 空オブジェクトなら既定値になる', () => {
    for (const gate of [createInfoPollGate(), createInfoPollGate(undefined), createInfoPollGate({})]) {
      gate.done('page-alpha', 'live', 0);
      expect(gate.due('page-alpha', 29_999)).toBe(false);
      expect(gate.due('page-alpha', 30_000)).toBe(true);
      gate.done('page-alpha', 'idle', 30_000);
      expect(gate.due('page-alpha', 89_999)).toBe(false);
      expect(gate.due('page-alpha', 90_000)).toBe(true);
    }
  });

  it('opts の各値が null / undefined のときは ?? により既定値になる', () => {
    const gate = createInfoPollGate({
      liveMs: null,
      idleMs: undefined,
      failBaseMs: null,
      failMaxMs: undefined,
    });
    gate.done('page-alpha', 'live', 0);
    expect(gate.due('page-alpha', 29_999)).toBe(false);
    expect(gate.due('page-alpha', 30_000)).toBe(true);
    gate.done('page-alpha', 'fail', 30_000);
    expect(gate.due('page-alpha', 59_999)).toBe(false);
    expect(gate.due('page-alpha', 60_000)).toBe(true);
  });

  it('opts に null を渡すと TypeError になる（既定値は undefined のときだけ効く）', () => {
    expect(() => createInfoPollGate(null)).toThrow(TypeError);
  });

  it('liveMs が 0 の gate では live の直後でも due は true', () => {
    const gate = createInfoPollGate({ liveMs: 0 });
    gate.done('page-alpha', 'live', 5_000);
    expect(gate.due('page-alpha', 5_000)).toBe(true);
    expect(gate.due('page-alpha', 5_001)).toBe(true);
    expect(gate.due('page-alpha', 4_999)).toBe(false);
  });

  it('liveMs が負の gate では live のあとは at より前でも due が true になりうる', () => {
    const gate = createInfoPollGate({ liveMs: -1_000 });
    gate.done('page-alpha', 'live', 5_000);
    expect(gate.due('page-alpha', 5_000)).toBe(true);
    expect(gate.due('page-alpha', 4_000)).toBe(true);
    expect(gate.due('page-alpha', 3_999)).toBe(false);
  });

  it('failBaseMs が failMaxMs より大きいと最初の失敗から上限が使われる', () => {
    const gate = createInfoPollGate({ failBaseMs: 100_000, failMaxMs: 50_000 });
    gate.done('page-alpha', 'fail', 0);
    expect(gate.fails).toBe(1);
    expect(gate.due('page-alpha', 49_999)).toBe(false);
    expect(gate.due('page-alpha', 50_000)).toBe(true);
  });

  it('failBaseMs が 0 の gate では失敗しても待ちは 0', () => {
    const gate = createInfoPollGate({ failBaseMs: 0, failMaxMs: 300_000 });
    gate.done('page-alpha', 'fail', 1_000);
    gate.done('page-alpha', 'fail', 1_000);
    expect(gate.fails).toBe(2);
    expect(gate.due('page-alpha', 1_000)).toBe(true);
  });

  it('カスタム liveMs でも liveOverrideMs は短いほうを使う', () => {
    const gate = createInfoPollGate({ liveMs: 20_000 });
    gate.done('page-alpha', 'live', 0);
    expect(gate.due('page-alpha', 9_999, 10_000)).toBe(false);
    expect(gate.due('page-alpha', 10_000, 10_000)).toBe(true);
    expect(gate.due('page-alpha', 19_999, 99_999)).toBe(false);
    expect(gate.due('page-alpha', 20_000, 99_999)).toBe(true);
  });

  it('実装上の注意: liveMs と idleMs が同値だと idle のあとでも waitMs が liveMs と一致し override が効く', () => {
    const gate = createInfoPollGate({ liveMs: 10_000, idleMs: 10_000 });
    gate.done('page-alpha', 'idle', 0);
    expect(gate.due('page-alpha', 2_999, 3_000)).toBe(false);
    expect(gate.due('page-alpha', 3_000, 3_000)).toBe(true);
    expect(gate.due('page-alpha', 9_999)).toBe(false);
    expect(gate.due('page-alpha', 10_000)).toBe(true);
  });
});

describe('createInfoPollGate - 異常な pageId', () => {
  it('空文字 pageId でも done / due は通常どおり動く（初期 id と同じ文字のため境界が効く）', () => {
    const gate = createInfoPollGate();
    gate.done('', 'live', 1_000);
    expect(gate.fails).toBe(0);
    expect(gate.due('', 30_999)).toBe(false);
    expect(gate.due('', 31_000)).toBe(true);
    expect(gate.due('page-alpha', 1_000)).toBe(true);
    gate.done('', 'fail', 31_000);
    expect(gate.fails).toBe(1);
    expect(gate.due('', 60_999)).toBe(false);
    expect(gate.due('', 61_000)).toBe(true);
  });

  it('pageId が null のときも同一値同士では境界が効き、undefined とは別ページ扱い', () => {
    const gate = createInfoPollGate();
    expect(gate.due(null, 0)).toBe(true);
    gate.done(null, 'live', 100);
    expect(gate.due(null, 30_099)).toBe(false);
    expect(gate.due(null, 30_100)).toBe(true);
    expect(gate.due(undefined, 100)).toBe(true);
    expect(gate.due('', 100)).toBe(true);
    expect(gate.fails).toBe(0);
  });

  it('pageId が undefined のときも同一値同士では境界が効く', () => {
    const gate = createInfoPollGate();
    expect(gate.due(undefined, 0)).toBe(true);
    gate.done(undefined, 'idle', 0);
    expect(gate.due(undefined, 59_999)).toBe(false);
    expect(gate.due(undefined, 60_000)).toBe(true);
    expect(gate.due(null, 0)).toBe(true);
  });

  it('空白だけの pageId は空文字とは別ページとして扱われる', () => {
    const gate = createInfoPollGate();
    gate.done(' ', 'live', 0);
    expect(gate.due(' ', 29_999)).toBe(false);
    expect(gate.due(' ', 30_000)).toBe(true);
    expect(gate.due('', 0)).toBe(true);
    expect(gate.due('  ', 0)).toBe(true);
  });

  it('全角文字の pageId は半角とは別ページとして扱われ、全角同士では境界が効く', () => {
    const gate = createInfoPollGate();
    gate.done('ｐａｇｅ１', 'live', 0);
    expect(gate.due('ｐａｇｅ１', 29_999)).toBe(false);
    expect(gate.due('ｐａｇｅ１', 30_000)).toBe(true);
    expect(gate.due('page1', 0)).toBe(true);
    expect(gate.due('ページ１', 0)).toBe(true);
  });

  it('絵文字を含む pageId も文字列としてそのまま比較される', () => {
    const gate = createInfoPollGate();
    gate.done('📺page-🎤✨', 'live', 0);
    expect(gate.due('📺page-🎤✨', 29_999)).toBe(false);
    expect(gate.due('📺page-🎤✨', 30_000)).toBe(true);
    expect(gate.due('📺page-🎤', 0)).toBe(true);
    expect(gate.due('📺', 0)).toBe(true);
    expect(gate.due('🎤✨', 0)).toBe(true);
  });

  it('巨大な pageId（10000 文字）でも境界と比較が正しく動く', () => {
    const gate = createInfoPollGate();
    const bigId = 'あ'.repeat(10_000);
    const otherId = `${'あ'.repeat(9_999)}い`;
    gate.done(bigId, 'live', 0);
    expect(gate.due(bigId, 29_999)).toBe(false);
    expect(gate.due(bigId, 30_000)).toBe(true);
    expect(gate.due(otherId, 0)).toBe(true);
    expect(gate.due('a'.repeat(10_000), 0)).toBe(true);
  });

  it('数値の pageId もそのまま比較される（文字列とは別扱い）', () => {
    const gate = createInfoPollGate();
    gate.done(123, 'live', 0);
    expect(gate.due(123, 29_999)).toBe(false);
    expect(gate.due(123, 30_000)).toBe(true);
    expect(gate.due('123', 0)).toBe(true);
  });
});

describe('createInfoPollGate - 異常な now / outcome', () => {
  it('now が巨大な値でも境界が正しく動く', () => {
    const gate = createInfoPollGate();
    const base = 1_000_000_000_000_000;
    gate.done('page-alpha', 'live', base);
    expect(gate.due('page-alpha', base + 29_999)).toBe(false);
    expect(gate.due('page-alpha', base + 30_000)).toBe(true);
    expect(gate.due('page-alpha', Number.MAX_SAFE_INTEGER)).toBe(true);
  });

  it('now が Infinity なら due は true、-Infinity なら false', () => {
    const gate = createInfoPollGate();
    gate.done('page-alpha', 'live', 0);
    expect(gate.due('page-alpha', Number.POSITIVE_INFINITY)).toBe(true);
    expect(gate.due('page-alpha', Number.NEGATIVE_INFINITY)).toBe(false);
  });

  it('now が NaN のとき同じページでは false、違うページでは true', () => {
    const gate = createInfoPollGate();
    gate.done('page-alpha', 'live', 0);
    expect(gate.due('page-alpha', Number.NaN)).toBe(false);
    expect(gate.due('page-beta', Number.NaN)).toBe(true);
  });

  it('now が 0 のときの live / idle / fail の境界', () => {
    const gate = createInfoPollGate();
    gate.done('page-alpha', 'live', 0);
    expect(gate.due('page-alpha', 0)).toBe(false);
    gate.done('page-alpha', 'idle', 0);
    expect(gate.due('page-alpha', 0)).toBe(false);
    gate.done('page-alpha', 'fail', 0);
    expect(gate.fails).toBe(1);
    expect(gate.due('page-alpha', 0)).toBe(false);
  });

  it("outcome が 'live' / 'fail' 以外なら idle 扱いになり fails は 0 になる", () => {
    const outcomes = ['idle', 'LIVE', 'Live', 'live ', ' live', 'FAIL', 'fail ', '', 'unknown', '成功', '📺', null, undefined, 0, 1, true, false];
    for (const outcome of outcomes) {
      const gate = createInfoPollGate();
      gate.done('page-alpha', 'fail', 0);
      gate.done('page-alpha', 'fail', 30_000);
      expect(gate.fails).toBe(2);
      gate.done('page-alpha', outcome, 90_000);
      expect(gate.fails).toBe(0);
      expect(gate.due('page-alpha', 149_999)).toBe(false);
      expect(gate.due('page-alpha', 150_000)).toBe(true);
    }
  });

  it("outcome が 'fail' と完全一致するときだけ失敗として数える", () => {
    const gate = createInfoPollGate();
    gate.done('page-alpha', 'fail', 0);
    expect(gate.fails).toBe(1);
    gate.done('page-alpha', 'fail', 30_000);
    expect(gate.fails).toBe(2);
    expect(gate.due('page-alpha', 89_999)).toBe(false);
    expect(gate.due('page-alpha', 90_000)).toBe(true);
  });
});