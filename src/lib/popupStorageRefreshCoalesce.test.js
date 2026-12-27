import { describe, it, expect } from 'vitest';
import { createCoalescedRefreshScheduler } from './popupStorageRefreshCoalesce.js';

/**
 * タイマーと時計をインジェクトする最小モック。
 * - advance(ms) で時間を進め、期限到来した setTimer コールバックを発火順に実行する。
 */
function createClock() {
  let t = 0;
  /** @type {{id:number, at:number, fn:()=>void}[]} */
  const timers = [];
  let seq = 0;
  return {
    now: () => t,
    setTimer: (fn, ms) => {
      const id = ++seq;
      timers.push({ id, at: t + Math.max(0, ms), fn });
      return id;
    },
    clearTimer: (id) => {
      const i = timers.findIndex((x) => x.id === id);
      if (i >= 0) timers.splice(i, 1);
    },
    advance: (ms) => {
      const target = t + ms;
      while (true) {
        timers.sort((a, b) => a.at - b.at);
        const next = timers[0];
        if (!next || next.at > target) break;
        t = next.at;
        timers.shift();
        next.fn();
      }
      t = target;
    }
  };
}

describe('createCoalescedRefreshScheduler', () => {
  it('初回（initialDone=false）は即時 refresh を呼ぶ', () => {
    const clock = createClock();
    const sched = createCoalescedRefreshScheduler({
      throttleMs: 450,
      deps: clock
    });
    let calls = 0;
    sched.schedule({ allHighFreq: true, initialDone: false }, () => calls++);
    expect(calls).toBe(1);
  });

  it('非高頻度キーは常に即時 refresh（ペンディングを吹き飛ばす）', () => {
    const clock = createClock();
    const sched = createCoalescedRefreshScheduler({ deps: clock });
    let calls = 0;
    const run = () => calls++;
    sched.schedule({ allHighFreq: true, initialDone: true }, run); // leading
    expect(calls).toBe(1);
    sched.schedule({ allHighFreq: true, initialDone: true }, run); // suppressed trailing
    sched.schedule({ allHighFreq: false, initialDone: true }, run); // 即時
    expect(calls).toBe(2);
  });

  it('高頻度変更の先行描画: 初回は即時、throttle 直後は抑制', () => {
    const clock = createClock();
    const sched = createCoalescedRefreshScheduler({
      throttleMs: 450,
      deps: clock
    });
    let calls = 0;
    const run = () => calls++;
    sched.schedule({ allHighFreq: true, initialDone: true }, run);
    expect(calls).toBe(1); // leading
    sched.schedule({ allHighFreq: true, initialDone: true }, run);
    expect(calls).toBe(1); // suppressed, trailing scheduled
    clock.advance(449);
    expect(calls).toBe(1); // trailing not yet
    clock.advance(1);
    expect(calls).toBe(2); // trailing fired at t=450
  });

  it('連続バースト下でも throttleMs ごとに一度は refresh が走る', () => {
    const clock = createClock();
    const sched = createCoalescedRefreshScheduler({
      throttleMs: 450,
      deps: clock
    });
    let calls = 0;
    const run = () => calls++;
    // t=0..2000 まで 50ms ごとに change を浴びせる
    for (let t = 0; t <= 2000; t += 50) {
      sched.schedule({ allHighFreq: true, initialDone: true }, run);
      clock.advance(50);
    }
    // 450ms 周期で paint されるはず: t=0, 450, 900, 1350, 1800 の 5 回以上
    expect(calls).toBeGreaterThanOrEqual(5);
    // max-wait 2200ms 間隔より有意に速い
    expect(calls).toBeGreaterThanOrEqual(4);
  });

  it('静かな変更は 1 回の trailing で終わる（余分な refresh を生まない）', () => {
    const clock = createClock();
    const sched = createCoalescedRefreshScheduler({
      throttleMs: 450,
      deps: clock
    });
    let calls = 0;
    const run = () => calls++;
    sched.schedule({ allHighFreq: true, initialDone: true }, run); // leading
    clock.advance(100);
    sched.schedule({ allHighFreq: true, initialDone: true }, run); // trailing scheduled @t=450
    clock.advance(5_000);
    expect(calls).toBe(2); // leading + trailing のみ
  });

  it('trailing は延長されない（デバウンスのようにタイマーが伸びない）', () => {
    const clock = createClock();
    const sched = createCoalescedRefreshScheduler({
      throttleMs: 450,
      deps: clock
    });
    let calls = 0;
    const run = () => calls++;
    sched.schedule({ allHighFreq: true, initialDone: true }, run); // leading @0
    // 50ms ごとに変更を浴びせ続ける（デバウンスならここで永遠にリセットされる）
    for (let step = 0; step < 9; step++) {
      clock.advance(50);
      sched.schedule({ allHighFreq: true, initialDone: true }, run);
    }
    // t=450 の時点で trailing が必ず走っていることを確認
    expect(calls).toBeGreaterThanOrEqual(2);
  });

  it('cancel でペンディングタイマーがクリアされる', () => {
    const clock = createClock();
    const sched = createCoalescedRefreshScheduler({
      throttleMs: 450,
      deps: clock
    });
    let calls = 0;
    const run = () => calls++;
    sched.schedule({ allHighFreq: true, initialDone: true }, run); // leading
    sched.schedule({ allHighFreq: true, initialDone: true }, run); // trailing scheduled
    sched.cancel();
    clock.advance(5_000);
    expect(calls).toBe(1); // trailing は取り消された
  });

  describe('scheduleImmediate(comment-post-speed-DESIGN.md §B-1: 自コメ送信の即時再描画バイパス)', () => {
    it('floorMs 経過していれば即時実行し true を返す', () => {
      const clock = createClock();
      const sched = createCoalescedRefreshScheduler({ throttleMs: 450, deps: clock });
      let calls = 0;
      const ran = sched.scheduleImmediate(() => calls++, { floorMs: 150 });
      expect(ran).toBe(true);
      expect(calls).toBe(1);
    });

    it('floorMs 内の連続呼び出しはスキップし false を返す(新規 fn を呼ばない)', () => {
      const clock = createClock();
      const sched = createCoalescedRefreshScheduler({ throttleMs: 450, deps: clock });
      let calls = 0;
      sched.scheduleImmediate(() => calls++, { floorMs: 150 });
      clock.advance(100);
      const ran = sched.scheduleImmediate(() => calls++, { floorMs: 150 });
      expect(ran).toBe(false);
      expect(calls).toBe(1);
    });

    it('floorMs を超えれば再び即時実行される', () => {
      const clock = createClock();
      const sched = createCoalescedRefreshScheduler({ throttleMs: 450, deps: clock });
      let calls = 0;
      sched.scheduleImmediate(() => calls++, { floorMs: 150 });
      clock.advance(151);
      const ran = sched.scheduleImmediate(() => calls++, { floorMs: 150 });
      expect(ran).toBe(true);
      expect(calls).toBe(2);
    });

    it('即時実行は lastPaintAt を更新し、直後の通常 schedule(高頻度キー)は leading せず trailing に畳まれる', () => {
      const clock = createClock();
      const sched = createCoalescedRefreshScheduler({ throttleMs: 450, deps: clock });
      let calls = 0;
      const run = () => calls++;
      sched.scheduleImmediate(run, { floorMs: 150 });
      expect(calls).toBe(1);
      // 即時実行の直後(throttleMs=450 内)に来た高頻度 schedule は leading せず trailing 予約のみ。
      sched.schedule({ allHighFreq: true, initialDone: true }, run);
      expect(calls).toBe(1); // 2連発しない
      clock.advance(450);
      expect(calls).toBe(2); // trailing で1回だけ追いつく
    });

    it('floorMs 未指定時は既定150msとして扱う', () => {
      const clock = createClock();
      const sched = createCoalescedRefreshScheduler({ throttleMs: 450, deps: clock });
      let calls = 0;
      sched.scheduleImmediate(() => calls++);
      clock.advance(149);
      const ran = sched.scheduleImmediate(() => calls++);
      expect(ran).toBe(false);
      expect(calls).toBe(1);
    });
  });
});

describe('0.1.1957: 描き直しが重いときだけ間隔を広げる', () => {
  it('軽い描き直し(100ms 以下)なら間隔は 450ms のまま', () => {
    const sched = createCoalescedRefreshScheduler({ throttleMs: 450, deps: createClock() });
    sched.notePaintCost(40);
    sched.notePaintCost(100);
    expect(sched.highFreqIntervalMs()).toBe(450);
  });
  it('1回300ms の描き直しが続くと、間隔は約900ms(描き直しの3倍)に広がる', () => {
    const clock = createClock();
    const sched = createCoalescedRefreshScheduler({ throttleMs: 450, deps: clock });
    for (let i = 0; i < 10; i++) sched.notePaintCost(300);
    expect(sched.highFreqIntervalMs()).toBe(900);
    let n = 0;
    sched.schedule({ allHighFreq: true, initialDone: true }, () => n++);
    expect(n).toBe(1);
    sched.schedule({ allHighFreq: true, initialDone: true }, () => n++);
    clock.advance(600);
    expect(n).toBe(1); // 450ms ではまだ描かない
    clock.advance(300);
    expect(n).toBe(2); // 900ms で末尾の1回
  });
  it('どれだけ重くても 1.5秒より空けない', () => {
    const sched = createCoalescedRefreshScheduler({ throttleMs: 450, deps: createClock() });
    for (let i = 0; i < 10; i++) sched.notePaintCost(5000);
    expect(sched.highFreqIntervalMs()).toBe(1500);
  });
  it('設定トグルなど高頻度でない変更は、重くても待たせない', () => {
    const sched = createCoalescedRefreshScheduler({ throttleMs: 450, deps: createClock() });
    for (let i = 0; i < 10; i++) sched.notePaintCost(300);
    let n = 0;
    sched.schedule({ allHighFreq: true, initialDone: true }, () => n++);
    sched.schedule({ allHighFreq: false, initialDone: true }, () => n++);
    expect(n).toBe(2);
  });
});

describe('0.1.1985: 描き直し1回まるごとの時間でも間隔を広げ、終わった時刻から数える', () => {
  it('まるごとが軽い(1秒未満)なら間隔は変わらない', () => {
    const sched = createCoalescedRefreshScheduler({ throttleMs: 450, maxAdaptiveMs: 60_000, deps: createClock() });
    sched.noteCycleCost(400);
    sched.noteCycleCost(999);
    expect(sched.highFreqIntervalMs()).toBe(450);
  });
  it('まるごと 4秒かかる配信は、間隔が 12秒(3倍)になる', () => {
    const sched = createCoalescedRefreshScheduler({ throttleMs: 450, maxAdaptiveMs: 60_000, deps: createClock() });
    sched.notePaintCost(1000);
    sched.noteCycleCost(4000);
    expect(sched.highFreqIntervalMs()).toBe(12_000);
  });
  it('重い1回のあと軽くなったら、間隔は描く時間だけで決まる', () => {
    const sched = createCoalescedRefreshScheduler({ throttleMs: 450, maxAdaptiveMs: 60_000, deps: createClock() });
    sched.noteCycleCost(4000);
    sched.noteCycleCost(300);
    expect(sched.highFreqIntervalMs()).toBe(450);
  });
  it('重い1回が終わった時刻から間隔を数える(終わった直後に次を始めない)', () => {
    const clock = createClock();
    const sched = createCoalescedRefreshScheduler({ throttleMs: 450, maxAdaptiveMs: 60_000, deps: clock });
    let n = 0;
    sched.schedule({ allHighFreq: true, initialDone: true }, () => n++); // 始まり(t=0)
    expect(n).toBe(1);
    clock.advance(4000); // 4秒かかって終わった
    sched.noteCycleCost(4000);
    sched.schedule({ allHighFreq: true, initialDone: true }, () => n++); // 終わった直後の知らせ
    expect(n).toBe(1);
    clock.advance(11_000);
    expect(n).toBe(1); // 終わってから 11秒: まだ
    clock.advance(1_000);
    expect(n).toBe(2); // 終わってから 12秒で1回
  });
  it('待っている間に重い1回が終わって間隔が延びたら、残りを待ち直す', () => {
    const clock = createClock();
    const sched = createCoalescedRefreshScheduler({ throttleMs: 450, maxAdaptiveMs: 60_000, deps: clock });
    let n = 0;
    sched.schedule({ allHighFreq: true, initialDone: true }, () => n++); // t=0
    sched.schedule({ allHighFreq: true, initialDone: true }, () => n++); // 450ms 後に末尾の1回を予約
    clock.advance(200);
    sched.noteCycleCost(2000); // 予約の前に、重い1回が終わった(間隔 6秒・t=200 から数える)
    clock.advance(250); // t=450: 予約の時刻
    expect(n).toBe(1); // まだ描かない
    clock.advance(5700); // t=6150
    expect(n).toBe(1);
    clock.advance(100); // t=6250 (>= 200+6000)
    expect(n).toBe(2);
  });
  it('ranWithin: 描いた直後と予約がある間だけ true。間隔 0(小さい記録)は常に false', () => {
    const clock = createClock();
    clock.advance(60_000);
    const sched = createCoalescedRefreshScheduler({ throttleMs: 450, maxAdaptiveMs: 60_000, deps: clock });
    expect(sched.ranWithin(3000)).toBe(false); // まだ描いていない
    sched.schedule({ allHighFreq: true, initialDone: true }, () => {});
    expect(sched.ranWithin(3000)).toBe(true);
    expect(sched.ranWithin(0)).toBe(false);
    clock.advance(3000);
    expect(sched.ranWithin(3000)).toBe(false);
  });
  it('設定トグルなど高頻度でない変更は、重くても待たせない', () => {
    const sched = createCoalescedRefreshScheduler({ throttleMs: 450, maxAdaptiveMs: 60_000, deps: createClock() });
    let n = 0;
    sched.schedule({ allHighFreq: true, initialDone: true }, () => n++);
    sched.noteCycleCost(8000);
    sched.schedule({ allHighFreq: false, initialDone: true }, () => n++);
    expect(n).toBe(2);
  });
});
