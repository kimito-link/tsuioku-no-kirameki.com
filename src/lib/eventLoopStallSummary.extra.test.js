import { describe, it, expect } from 'vitest';
import {
  EVENT_LOOP_STALL_MS,
  summarizeEventLoopStall,
} from './eventLoopStallSummary.js';

const UNOBSERVED = {
  observed: 0,
  maxDelayMs: 0,
  maxDelayAtSchedMs: null,
  stalled: false,
  line: 'タイマー遅延 ⚪ 未観測',
};

describe('EVENT_LOOP_STALL_MS', () => {
  it('境目は 1000ms である', () => {
    expect(EVENT_LOOP_STALL_MS).toBe(1000);
  });
});

describe('summarizeEventLoopStall / 未観測', () => {
  it('空配列は未観測', () => {
    expect(summarizeEventLoopStall([])).toEqual(UNOBSERVED);
  });

  it('null / undefined は配列でないので未観測', () => {
    expect(summarizeEventLoopStall(null)).toEqual(UNOBSERVED);
    expect(summarizeEventLoopStall(undefined)).toEqual(UNOBSERVED);
    expect(summarizeEventLoopStall()).toEqual(UNOBSERVED);
  });

  it('配列でない値はすべて未観測として扱う', () => {
    expect(summarizeEventLoopStall({})).toEqual(UNOBSERVED);
    expect(summarizeEventLoopStall({ t: 2000, sched: 1000 })).toEqual(UNOBSERVED);
    expect(summarizeEventLoopStall('test-series')).toEqual(UNOBSERVED);
    expect(summarizeEventLoopStall('')).toEqual(UNOBSERVED);
    expect(summarizeEventLoopStall(123)).toEqual(UNOBSERVED);
    expect(summarizeEventLoopStall(0)).toEqual(UNOBSERVED);
    expect(summarizeEventLoopStall(true)).toEqual(UNOBSERVED);
    expect(summarizeEventLoopStall(NaN)).toEqual(UNOBSERVED);
    expect(summarizeEventLoopStall(Infinity)).toEqual(UNOBSERVED);
  });

  it('sched が null / undefined / 空文字の点は数えない（偽の巨大遅延にしない）', () => {
    expect(
      summarizeEventLoopStall([
        { t: 14778, sched: null },
        { t: 500, sched: '' },
        { t: 100 },
      ]),
    ).toEqual(UNOBSERVED);
    expect(summarizeEventLoopStall([{ t: 99999, sched: undefined }])).toEqual(UNOBSERVED);
  });

  it('null・object でない要素は数えない', () => {
    expect(
      summarizeEventLoopStall([null, undefined, 0, 42, 'sample-a', true, false]),
    ).toEqual(UNOBSERVED);
  });

  it('関数要素は object でないので数えない', () => {
    expect(summarizeEventLoopStall([() => {}])).toEqual(UNOBSERVED);
  });

  it('配列要素は t / sched を持たないので数えない', () => {
    expect(summarizeEventLoopStall([[], [2000, 1000]])).toEqual(UNOBSERVED);
  });

  it('t が欠けた要素は数えない', () => {
    expect(summarizeEventLoopStall([{ sched: 1000 }, { sched: 0 }])).toEqual(UNOBSERVED);
  });
});

describe('summarizeEventLoopStall / 数えない点', () => {
  it('t が有限でない点は数えない', () => {
    expect(
      summarizeEventLoopStall([
        { t: NaN, sched: 0 },
        { t: Infinity, sched: 0 },
        { t: -Infinity, sched: 0 },
        { t: 'abc', sched: 0 },
        { t: 'テスト', sched: 0 },
        { t: '😀', sched: 0 },
        { t: undefined, sched: 0 },
      ]),
    ).toEqual(UNOBSERVED);
  });

  it('sched が有限でない点は数えない', () => {
    expect(
      summarizeEventLoopStall([
        { t: 2000, sched: NaN },
        { t: 2000, sched: Infinity },
        { t: 2000, sched: -Infinity },
        { t: 2000, sched: 'abc' },
        { t: 2000, sched: 'テスト' },
        { t: 2000, sched: '😀' },
      ]),
    ).toEqual(UNOBSERVED);
  });

  it('全角数字の文字列は Number で NaN になるので数えない', () => {
    expect(summarizeEventLoopStall([{ t: '２０００', sched: 1000 }])).toEqual(UNOBSERVED);
    expect(summarizeEventLoopStall([{ t: 2000, sched: '１０００' }])).toEqual(UNOBSERVED);
    expect(summarizeEventLoopStall([{ t: '２０００', sched: '１０００' }])).toEqual(UNOBSERVED);
  });

  it('t が負の点は数えない', () => {
    expect(
      summarizeEventLoopStall([
        { t: -1, sched: 0 },
        { t: -0.5, sched: 0 },
        { t: -100000, sched: 0 },
      ]),
    ).toEqual(UNOBSERVED);
  });

  it('sched が負の点は数えない', () => {
    expect(
      summarizeEventLoopStall([
        { t: 100, sched: -1 },
        { t: 100, sched: -0.5 },
      ]),
    ).toEqual(UNOBSERVED);
  });

  it('不正な点に混ざった有効な点だけを数える', () => {
    const r = summarizeEventLoopStall([
      null,
      'dummy',
      { t: -1, sched: 0 },
      { t: 5000, sched: null },
      { t: 5000, sched: '' },
      { t: NaN, sched: 0 },
      { t: 1100, sched: 1000 },
    ]);
    expect(r.observed).toBe(1);
    expect(r.maxDelayMs).toBe(100);
    expect(r.maxDelayAtSchedMs).toBe(1000);
    expect(r.stalled).toBe(false);
  });
});

describe('summarizeEventLoopStall / 基本の要約', () => {
  it('提示例: 最大遅延の点を取り、文字列 sched と負の t を正しく扱う', () => {
    expect(
      summarizeEventLoopStall([
        { t: 14574, sched: 12000 },
        { t: 100, sched: 0 },
        { t: -1, sched: 0 },
        { t: 5, sched: '10' },
      ]),
    ).toEqual({
      observed: 3,
      maxDelayMs: 2574,
      maxDelayAtSchedMs: 12000,
      stalled: true,
      line: '最大タイマー遅延=2574ms 🔴イベントループ停止(予定t+12000msの点で検知) ★幕/シェードは下流=描画側を直しても消えない。スレッドを止めている処理を探すこと',
    });
  });

  it('遅延 0 の点は数えるが maxDelayAtSchedMs は null のまま', () => {
    expect(summarizeEventLoopStall([{ t: 100, sched: 100 }])).toEqual({
      observed: 1,
      maxDelayMs: 0,
      maxDelayAtSchedMs: null,
      stalled: false,
      line: '最大タイマー遅延=0ms ✅この文書の可視中は健全(観測1点) ※hidden中と子iframeは対象外=配達遅延の無罪証明にはならない',
    });
  });

  it('小さな正の遅延はその点の sched を残す', () => {
    const r = summarizeEventLoopStall([{ t: 101, sched: 100 }]);
    expect(r).toMatchObject({ observed: 1, maxDelayMs: 1, maxDelayAtSchedMs: 100, stalled: false });
  });

  it('全部が早く発火（負の遅延）なら maxDelayMs 0・maxDelayAtSchedMs null・observed は数えた数', () => {
    expect(
      summarizeEventLoopStall([
        { t: 0, sched: 100 },
        { t: 50, sched: 100 },
        { t: 99, sched: 100 },
      ]),
    ).toEqual({
      observed: 3,
      maxDelayMs: 0,
      maxDelayAtSchedMs: null,
      stalled: false,
      line: '最大タイマー遅延=0ms ✅この文書の可視中は健全(観測3点) ※hidden中と子iframeは対象外=配達遅延の無罪証明にはならない',
    });
  });

  it('最大が同点なら先に現れた点の sched を残す（> で更新するため）', () => {
    const r = summarizeEventLoopStall([
      { t: 1500, sched: 1000 },
      { t: 2500, sched: 2000 },
      { t: 500, sched: 0 },
    ]);
    expect(r.observed).toBe(3);
    expect(r.maxDelayMs).toBe(500);
    expect(r.maxDelayAtSchedMs).toBe(1000);
  });

  it('後から来たより大きな遅延が最大を更新する', () => {
    const r = summarizeEventLoopStall([
      { t: 1100, sched: 1000 },
      { t: 3000, sched: 1000 },
      { t: 1200, sched: 1000 },
    ]);
    expect(r.maxDelayMs).toBe(2000);
    expect(r.maxDelayAtSchedMs).toBe(1000);
    expect(r.stalled).toBe(true);
  });

  it('余分なプロパティは無視する', () => {
    const r = summarizeEventLoopStall([
      { t: 1100, sched: 1000, id: 'sample-x1', note: 'テスト用メモ😀', extra: [1, 2, 3] },
    ]);
    expect(r).toMatchObject({ observed: 1, maxDelayMs: 100, maxDelayAtSchedMs: 1000 });
  });

  it('入力配列と要素を変更しない', () => {
    const series = [
      { t: 14574, sched: 12000 },
      { t: 100, sched: 0 },
    ];
    const snapshot = JSON.parse(JSON.stringify(series));
    summarizeEventLoopStall(series);
    expect(series).toEqual(snapshot);
  });
});

describe('summarizeEventLoopStall / 境界値と round', () => {
  it('提示例: 999.4 は round で 999 になり stalled false', () => {
    expect(
      summarizeEventLoopStall([
        { t: 1999.4, sched: 1000 },
        { t: 50, sched: 100 },
      ]),
    ).toEqual({
      observed: 2,
      maxDelayMs: 999,
      maxDelayAtSchedMs: 1000,
      stalled: false,
      line: '最大タイマー遅延=999ms ✅この文書の可視中は健全(観測2点) ※hidden中と子iframeは対象外=配達遅延の無罪証明にはならない',
    });
  });

  it('提示例: 999.6 は round で 1000 になり stalled true（境界）', () => {
    const r = summarizeEventLoopStall([{ t: 1999.6, sched: 1000 }]);
    expect(r.maxDelayMs).toBe(1000);
    expect(r.maxDelayAtSchedMs).toBe(1000);
    expect(r.stalled).toBe(true);
    expect(r.line).toBe(
      '最大タイマー遅延=1000ms 🔴イベントループ停止(予定t+1000msの点で検知) ★幕/シェードは下流=描画側を直しても消えない。スレッドを止めている処理を探すこと',
    );
  });

  it('遅延ちょうど 1000 は stalled true', () => {
    const r = summarizeEventLoopStall([{ t: 2000, sched: 1000 }]);
    expect(r.maxDelayMs).toBe(1000);
    expect(r.stalled).toBe(true);
  });

  it('遅延ちょうど 999 は stalled false', () => {
    const r = summarizeEventLoopStall([{ t: 1999, sched: 1000 }]);
    expect(r.maxDelayMs).toBe(999);
    expect(r.stalled).toBe(false);
  });

  it('遅延 999.5 は round で 1000 になり stalled true', () => {
    const r = summarizeEventLoopStall([{ t: 1999.5, sched: 1000 }]);
    expect(r.maxDelayMs).toBe(1000);
    expect(r.stalled).toBe(true);
  });

  it('遅延 1000.4 は round で 1000、1001 にはならない', () => {
    const r = summarizeEventLoopStall([{ t: 2000.4, sched: 1000 }]);
    expect(r.maxDelayMs).toBe(1000);
    expect(r.stalled).toBe(true);
  });

  it('小数 sched でも遅延を計算し、そのまま maxDelayAtSchedMs に残す', () => {
    const r = summarizeEventLoopStall([{ t: 2500, sched: 1000.5 }]);
    expect(r.maxDelayMs).toBe(1500);
    expect(r.maxDelayAtSchedMs).toBe(1000.5);
    expect(r.line).toContain('予定t+1000.5msの点で検知');
  });

  it('t と sched がともに 0 の点は観測される', () => {
    const r = summarizeEventLoopStall([{ t: 0, sched: 0 }]);
    expect(r.observed).toBe(1);
    expect(r.maxDelayMs).toBe(0);
    expect(r.maxDelayAtSchedMs).toBe(null);
    expect(r.stalled).toBe(false);
  });
});

describe('summarizeEventLoopStall / 型変換の実際', () => {
  it('数値文字列の t / sched は Number 変換されて数える', () => {
    const r = summarizeEventLoopStall([{ t: '2000', sched: '1000' }]);
    expect(r).toMatchObject({ observed: 1, maxDelayMs: 1000, maxDelayAtSchedMs: 1000, stalled: true });
  });

  it('前後に空白のある数値文字列も数える', () => {
    const r = summarizeEventLoopStall([{ t: ' 2000 ', sched: ' 1000 ' }]);
    expect(r).toMatchObject({ observed: 1, maxDelayMs: 1000, maxDelayAtSchedMs: 1000 });
  });

  it("sched の空白文字列 ' ' は空文字ではないので Number(' ') = 0 として数える", () => {
    const r = summarizeEventLoopStall([{ t: 100, sched: ' ' }]);
    expect(r).toMatchObject({ observed: 1, maxDelayMs: 100, maxDelayAtSchedMs: 0 });
  });

  it("t の空文字は Number('') = 0 として数える（落とされるのは sched だけ）", () => {
    const r = summarizeEventLoopStall([{ t: '', sched: 0 }]);
    expect(r).toMatchObject({ observed: 1, maxDelayMs: 0, maxDelayAtSchedMs: null });
  });

  it('t の null は Number(null) = 0 として数える（落とされるのは sched だけ）', () => {
    const r = summarizeEventLoopStall([{ t: null, sched: 100 }]);
    expect(r).toMatchObject({ observed: 1, maxDelayMs: 0, maxDelayAtSchedMs: null });
  });

  it('真偽値も Number 変換される: t=true は 1、sched=false は 0', () => {
    const r1 = summarizeEventLoopStall([{ t: true, sched: 0 }]);
    expect(r1).toMatchObject({ observed: 1, maxDelayMs: 1, maxDelayAtSchedMs: 0 });
    const r2 = summarizeEventLoopStall([{ t: 100, sched: false }]);
    expect(r2).toMatchObject({ observed: 1, maxDelayMs: 100, maxDelayAtSchedMs: 0 });
  });

  it('16進数文字列は Number 変換される', () => {
    const r = summarizeEventLoopStall([{ t: '0x10', sched: 0 }]);
    expect(r).toMatchObject({ observed: 1, maxDelayMs: 16, maxDelayAtSchedMs: 0 });
  });
});

describe('summarizeEventLoopStall / 巨大な値', () => {
  it('巨大な有限の遅延はそのまま最大になる', () => {
    const r = summarizeEventLoopStall([{ t: 1e15, sched: 0 }]);
    expect(r.observed).toBe(1);
    expect(r.maxDelayMs).toBe(1000000000000000);
    expect(r.maxDelayAtSchedMs).toBe(0);
    expect(r.stalled).toBe(true);
    expect(r.line).toBe(
      '最大タイマー遅延=1000000000000000ms 🔴イベントループ停止(予定t+0msの点で検知) ★幕/シェードは下流=描画側を直しても消えない。スレッドを止めている処理を探すこと',
    );
  });

  it('MAX_SAFE_INTEGER でも計算できる', () => {
    const r = summarizeEventLoopStall([{ t: Number.MAX_SAFE_INTEGER, sched: 0 }]);
    expect(r.maxDelayMs).toBe(Number.MAX_SAFE_INTEGER);
    expect(r.stalled).toBe(true);
  });

  it('巨大な sched 同士の差分も正しく取る', () => {
    const r = summarizeEventLoopStall([{ t: 1e15 + 500, sched: 1e15 }]);
    expect(r).toMatchObject({ observed: 1, maxDelayMs: 500, maxDelayAtSchedMs: 1e15, stalled: false });
  });

  it('たくさんの点があっても最大だけを残し observed は全部数える', () => {
    const series = Array.from({ length: 1000 }, (_, i) => ({ t: i + 10, sched: i }));
    series.push({ t: 5000, sched: 1000 });
    const r = summarizeEventLoopStall(series);
    expect(r.observed).toBe(1001);
    expect(r.maxDelayMs).toBe(4000);
    expect(r.maxDelayAtSchedMs).toBe(1000);
    expect(r.stalled).toBe(true);
  });
});

describe('summarizeEventLoopStall / line の文言', () => {
  it('健全な line は観測点数を埋め込む', () => {
    const r = summarizeEventLoopStall([
      { t: 10, sched: 0 },
      { t: 20, sched: 0 },
      { t: 30, sched: 0 },
      { t: -1, sched: 0 },
    ]);
    expect(r.line).toBe(
      '最大タイマー遅延=30ms ✅この文書の可視中は健全(観測3点) ※hidden中と子iframeは対象外=配達遅延の無罪証明にはならない',
    );
  });

  it('停止した line は最大遅延とその sched を埋め込む', () => {
    const r = summarizeEventLoopStall([
      { t: 100, sched: 0 },
      { t: 3500, sched: 2000 },
    ]);
    expect(r.line).toBe(
      '最大タイマー遅延=1500ms 🔴イベントループ停止(予定t+2000msの点で検知) ★幕/シェードは下流=描画側を直しても消えない。スレッドを止めている処理を探すこと',
    );
  });

  it('絵文字を含む不正な文字列の点は line に影響しない', () => {
    const r = summarizeEventLoopStall([
      { t: '😀😀😀', sched: 0 },
      { t: 100, sched: '🔴' },
      { t: 1100, sched: 1000 },
    ]);
    expect(r.observed).toBe(1);
    expect(r.line).toBe(
      '最大タイマー遅延=100ms ✅この文書の可視中は健全(観測1点) ※hidden中と子iframeは対象外=配達遅延の無罪証明にはならない',
    );
  });
});
