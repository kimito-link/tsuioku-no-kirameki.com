import { describe, it, expect } from 'vitest';
import {
  LONGTASK_MIN_MS,
  LONGTASK_TOP_MAX,
  LONGTASK_RECENT_MAX,
  createLongTaskState,
  recordLongTask,
  summarizeLongTasks,
} from './longTaskTracker.js';

describe('constants', () => {
  it('既定値を公開する', () => {
    expect(LONGTASK_MIN_MS).toBe(50);
    expect(LONGTASK_TOP_MAX).toBe(10);
    expect(LONGTASK_RECENT_MAX).toBe(20);
  });
});

describe('createLongTaskState', () => {
  it('空の初期状態を返す', () => {
    expect(createLongTaskState()).toEqual({
      top: [],
      recent: [],
      totalCount: 0,
      maxMs: 0,
    });
  });

  it('毎回新しい object と新しい配列を返す', () => {
    const a = createLongTaskState();
    const b = createLongTaskState();
    expect(a).not.toBe(b);
    expect(a.top).not.toBe(b.top);
    expect(a.recent).not.toBe(b.recent);
    expect(a).toEqual(b);
  });

  it('片方を変更しても他方に影響しない', () => {
    const a = createLongTaskState();
    const b = createLongTaskState();
    a.top.push({ durationMs: 999, atMs: 1, marker: 'x', attribution: '' });
    a.recent.push({ durationMs: 999, atMs: 1, marker: 'x', attribution: '' });
    a.totalCount = 99;
    a.maxMs = 999;
    expect(b).toEqual({ top: [], recent: [], totalCount: 0, maxMs: 0 });
  });
});

describe('recordLongTask / 基本記録', () => {
  it('下限ちょうど 50ms を記録する', () => {
    const s = recordLongTask(createLongTaskState(), { durationMs: 50, atMs: 100, marker: 'a', attribution: 'b' });
    expect(s.totalCount).toBe(1);
    expect(s.maxMs).toBe(50);
    expect(s.top).toEqual([{ durationMs: 50, atMs: 100, marker: 'a', attribution: 'b' }]);
    expect(s.recent).toEqual([{ durationMs: 50, atMs: 100, marker: 'a', attribution: 'b' }]);
  });

  it('marker / attribution が無ければ空文字になる', () => {
    const s = recordLongTask(null, { durationMs: 60 });
    expect(s.recent[0]).toEqual({ durationMs: 60, atMs: 0, marker: '', attribution: '' });
  });

  it('新しい state を返し入力 state を破壊しない', () => {
    const before = recordLongTask(null, { durationMs: 100, atMs: 1, marker: 'first', attribution: '' });
    const topBefore = before.top;
    const recentBefore = before.recent;
    const snapshot = JSON.parse(JSON.stringify(before));
    const after = recordLongTask(before, { durationMs: 200, atMs: 2, marker: 'second', attribution: '' });
    expect(after).not.toBe(before);
    expect(after.top).not.toBe(topBefore);
    expect(after.recent).not.toBe(recentBefore);
    expect(before).toEqual(snapshot);
    expect(before.top).toHaveLength(1);
    expect(before.recent).toHaveLength(1);
    expect(after.totalCount).toBe(2);
    expect(after.maxMs).toBe(200);
  });

  it('maxMs は小さな値では下がらない', () => {
    let s = recordLongTask(null, { durationMs: 300 });
    s = recordLongTask(s, { durationMs: 60 });
    s = recordLongTask(s, { durationMs: 299 });
    expect(s.maxMs).toBe(300);
    expect(s.totalCount).toBe(3);
  });

  it('top は duration 降順、recent は時系列順', () => {
    let s = createLongTaskState();
    s = recordLongTask(s, { durationMs: 80, marker: 'm80' });
    s = recordLongTask(s, { durationMs: 200, marker: 'm200' });
    s = recordLongTask(s, { durationMs: 120, marker: 'm120' });
    expect(s.top.map((r) => r.durationMs)).toEqual([200, 120, 80]);
    expect(s.recent.map((r) => r.durationMs)).toEqual([80, 200, 120]);
  });

  it('同 duration は top で挿入順を保つ（安定ソート）', () => {
    let s = createLongTaskState();
    s = recordLongTask(s, { durationMs: 100, marker: 'first' });
    s = recordLongTask(s, { durationMs: 100, marker: 'second' });
    s = recordLongTask(s, { durationMs: 100, marker: 'third' });
    expect(s.top.map((r) => r.marker)).toEqual(['first', 'second', 'third']);
  });

  it('仕様例: topMax:2 / recentMax:3 で 60,200,80,150', () => {
    const opts = { topMax: 2, recentMax: 3 };
    let s = createLongTaskState();
    for (const d of [60, 200, 80, 150]) s = recordLongTask(s, { durationMs: d }, opts);
    expect(s.top.map((r) => r.durationMs)).toEqual([200, 150]);
    expect(s.recent.map((r) => r.durationMs)).toEqual([200, 80, 150]);
    expect(s.totalCount).toBe(4);
    expect(s.maxMs).toBe(200);
  });
});

describe('recordLongTask / durationMs の丸めと下限', () => {
  it('49.6 は 50 に丸められて記録される', () => {
    const s = recordLongTask(null, { durationMs: 49.6 });
    expect(s.totalCount).toBe(1);
    expect(s.recent[0].durationMs).toBe(50);
  });

  it('49.4 は 49 に丸められて捨てられる', () => {
    const state = createLongTaskState();
    const s = recordLongTask(state, { durationMs: 49.4 });
    expect(s).toBe(state);
  });

  it('49 / 0 / 負数は捨てられ元の参照をそのまま返す', () => {
    const state = createLongTaskState();
    for (const d of [49, 0, -1, -1000, -49.6]) {
      expect(recordLongTask(state, { durationMs: d })).toBe(state);
    }
    expect(state).toEqual({ top: [], recent: [], totalCount: 0, maxMs: 0 });
  });

  it('50.4 は 50、50.5 は 51 になる', () => {
    expect(recordLongTask(null, { durationMs: 50.4 }).recent[0].durationMs).toBe(50);
    expect(recordLongTask(null, { durationMs: 50.5 }).recent[0].durationMs).toBe(51);
    expect(recordLongTask(null, { durationMs: 120.4 }).recent[0].durationMs).toBe(120);
    expect(recordLongTask(null, { durationMs: 120.5 }).recent[0].durationMs).toBe(121);
  });

  it('文字列の数値は Number 変換される', () => {
    const s = recordLongTask(null, { durationMs: '120.4', atMs: '10.6' });
    expect(s.recent[0].durationMs).toBe(120);
    expect(s.recent[0].atMs).toBe(11);
  });

  it('数値でない durationMs は 0 扱いで捨てられる', () => {
    const state = createLongTaskState();
    for (const d of [undefined, null, NaN, Infinity, -Infinity, 'abc', '', '５０', {}, []]) {
      expect(recordLongTask(state, { durationMs: d })).toBe(state);
    }
  });

  it('entry 自体が null / undefined / 空でも捨てられる', () => {
    const state = createLongTaskState();
    expect(recordLongTask(state, null)).toBe(state);
    expect(recordLongTask(state, undefined)).toBe(state);
    expect(recordLongTask(state, {})).toBe(state);
    expect(recordLongTask(state)).toBe(state);
    expect(recordLongTask(state, 'x')).toBe(state);
    expect(recordLongTask(state, 123)).toBe(state);
  });

  it('巨大な durationMs をそのまま記録する', () => {
    const s = recordLongTask(null, { durationMs: 1e9 });
    expect(s.recent[0].durationMs).toBe(1000000000);
    expect(s.maxMs).toBe(1000000000);
    const big = recordLongTask(null, { durationMs: Number.MAX_SAFE_INTEGER });
    expect(big.recent[0].durationMs).toBe(Number.MAX_SAFE_INTEGER);
    expect(big.maxMs).toBe(Number.MAX_SAFE_INTEGER);
  });

  it('true は 1、[60] は 60 として扱われる（Number 変換）', () => {
    const state = createLongTaskState();
    expect(recordLongTask(state, { durationMs: true })).toBe(state);
    expect(recordLongTask(state, { durationMs: false })).toBe(state);
    expect(recordLongTask(null, { durationMs: [60] }).recent[0].durationMs).toBe(60);
  });
});

describe('recordLongTask / state が壊れている場合', () => {
  it('state が null / undefined で記録できれば初期状態から始める', () => {
    for (const st of [null, undefined]) {
      const s = recordLongTask(st, { durationMs: 70 });
      expect(s).toEqual({
        top: [{ durationMs: 70, atMs: 0, marker: '', attribution: '' }],
        recent: [{ durationMs: 70, atMs: 0, marker: '', attribution: '' }],
        totalCount: 1,
        maxMs: 70,
      });
    }
  });

  it('state が null で記録できない場合は新しい初期状態を返す', () => {
    const s = recordLongTask(null, { durationMs: 10 });
    expect(s).toEqual({ top: [], recent: [], totalCount: 0, maxMs: 0 });
    const s2 = recordLongTask(undefined, null);
    expect(s2).toEqual({ top: [], recent: [], totalCount: 0, maxMs: 0 });
    expect(s).not.toBe(s2);
  });

  it('top / recent が配列でない object は初期状態から始める', () => {
    const brokens = [
      {},
      { top: [], recent: null },
      { top: null, recent: [] },
      { top: 'x', recent: [] },
      { top: [], recent: {} },
      { totalCount: 5, maxMs: 500 },
      [],
      'state',
      42,
      true,
    ];
    for (const broken of brokens) {
      const s = recordLongTask(broken, { durationMs: 90 });
      expect(s.totalCount).toBe(1);
      expect(s.maxMs).toBe(90);
      expect(s.top).toHaveLength(1);
      expect(s.recent).toHaveLength(1);
      if (broken && typeof broken === 'object') expect(s).not.toBe(broken);
    }
  });

  it('壊れた state で記録できない場合は元の参照ではなく新しい初期状態を返す', () => {
    const broken = { top: 'no', recent: [] };
    const s = recordLongTask(broken, { durationMs: 1 });
    expect(s).not.toBe(broken);
    expect(s).toEqual({ top: [], recent: [], totalCount: 0, maxMs: 0 });
  });

  it('top / recent が配列なら totalCount / maxMs はそのまま引き継ぐ', () => {
    const state = { top: [], recent: [], totalCount: 7, maxMs: 123 };
    const s = recordLongTask(state, { durationMs: 60 });
    expect(s.totalCount).toBe(8);
    expect(s.maxMs).toBe(123);
  });
});

describe('recordLongTask / opts', () => {
  it('minMs を変更できる（境界ちょうどは記録）', () => {
    const state = createLongTaskState();
    expect(recordLongTask(state, { durationMs: 99 }, { minMs: 100 })).toBe(state);
    const s = recordLongTask(state, { durationMs: 100 }, { minMs: 100 });
    expect(s.totalCount).toBe(1);
    expect(s.recent[0].durationMs).toBe(100);
  });

  it('minMs は丸め後に比較される', () => {
    const s = recordLongTask(null, { durationMs: 99.6 }, { minMs: 100 });
    expect(s.totalCount).toBe(1);
    expect(s.recent[0].durationMs).toBe(100);
    const state = createLongTaskState();
    expect(recordLongTask(state, { durationMs: 99.4 }, { minMs: 100 })).toBe(state);
  });

  it('minMs が 0 なら 0ms も記録される / null は Number(null)=0 扱い', () => {
    expect(recordLongTask(null, { durationMs: 0 }, { minMs: 0 }).totalCount).toBe(1);
    expect(recordLongTask(null, { durationMs: 0 }, { minMs: null }).totalCount).toBe(1);
    expect(recordLongTask(null, { durationMs: 0 }, { minMs: '' }).totalCount).toBe(1);
  });

  it('minMs が数値でない / 無限大なら既定 50 になる', () => {
    const state = createLongTaskState();
    for (const minMs of [NaN, Infinity, -Infinity, 'abc', undefined]) {
      expect(recordLongTask(state, { durationMs: 49 }, { minMs })).toBe(state);
      expect(recordLongTask(null, { durationMs: 50 }, { minMs }).totalCount).toBe(1);
    }
  });

  it('minMs の文字列数値は変換される', () => {
    const state = createLongTaskState();
    expect(recordLongTask(state, { durationMs: 60 }, { minMs: '100' })).toBe(state);
    expect(recordLongTask(state, { durationMs: 100 }, { minMs: '100' }).totalCount).toBe(1);
  });

  it('topMax / recentMax は floor され最小 1 になる', () => {
    let s = createLongTaskState();
    s = recordLongTask(s, { durationMs: 60 }, { topMax: 0, recentMax: 0 });
    s = recordLongTask(s, { durationMs: 70 }, { topMax: 0, recentMax: 0 });
    expect(s.top).toHaveLength(1);
    expect(s.top[0].durationMs).toBe(70);
    expect(s.recent).toHaveLength(1);
    expect(s.recent[0].durationMs).toBe(70);

    let s2 = createLongTaskState();
    for (const d of [60, 70, 80]) s2 = recordLongTask(s2, { durationMs: d }, { topMax: 2.9, recentMax: 2.9 });
    expect(s2.top.map((r) => r.durationMs)).toEqual([80, 70]);
    expect(s2.recent.map((r) => r.durationMs)).toEqual([70, 80]);
  });

  it('topMax / recentMax が負数なら 1 件だけ残る', () => {
    let s = createLongTaskState();
    for (const d of [60, 70]) s = recordLongTask(s, { durationMs: d }, { topMax: -5, recentMax: -5 });
    expect(s.top).toHaveLength(1);
    expect(s.recent).toHaveLength(1);
  });

  it('topMax / recentMax が数値でないなら既定値になる', () => {
    let s = createLongTaskState();
    for (let i = 0; i < 12; i++) s = recordLongTask(s, { durationMs: 100 + i }, { topMax: NaN, recentMax: 'abc' });
    expect(s.top).toHaveLength(10);
    expect(s.recent).toHaveLength(12);
  });

  it('opts 省略 / 空 object / 関係ないキーは既定動作', () => {
    expect(recordLongTask(null, { durationMs: 60 }).totalCount).toBe(1);
    expect(recordLongTask(null, { durationMs: 60 }, {}).totalCount).toBe(1);
    expect(recordLongTask(null, { durationMs: 60 }, { unknown: 1 }).totalCount).toBe(1);
  });

  it('既定上限: top は 10 件、recent は 20 件', () => {
    let s = createLongTaskState();
    for (let i = 1; i <= 25; i++) s = recordLongTask(s, { durationMs: 50 + i });
    expect(s.totalCount).toBe(25);
    expect(s.top).toHaveLength(10);
    expect(s.top.map((r) => r.durationMs)).toEqual([75, 74, 73, 72, 71, 70, 69, 68, 67, 66]);
    expect(s.recent).toHaveLength(20);
    expect(s.recent[0].durationMs).toBe(56);
    expect(s.recent[19].durationMs).toBe(75);
    expect(s.maxMs).toBe(75);
  });

  it('recent は上限を超えたら古い方から落ちる', () => {
    let s = createLongTaskState();
    for (const d of [51, 52, 53, 54]) s = recordLongTask(s, { durationMs: d }, { recentMax: 3 });
    expect(s.recent.map((r) => r.durationMs)).toEqual([52, 53, 54]);
    expect(s.totalCount).toBe(4);
  });
});

describe('recordLongTask / atMs・marker・attribution', () => {
  it('atMs を round する（文字列含む）', () => {
    expect(recordLongTask(null, { durationMs: 60, atMs: 10.6 }).recent[0].atMs).toBe(11);
    expect(recordLongTask(null, { durationMs: 60, atMs: 10.4 }).recent[0].atMs).toBe(10);
    expect(recordLongTask(null, { durationMs: 60, atMs: -10.6 }).recent[0].atMs).toBe(-11);
    expect(recordLongTask(null, { durationMs: 60, atMs: -10.4 }).recent[0].atMs).toBe(-10);
  });

  it('atMs が数値でなければ 0 になる', () => {
    for (const atMs of [undefined, null, NaN, Infinity, 'abc', '', {}]) {
      const v = recordLongTask(null, { durationMs: 60, atMs }).recent[0].atMs;
      expect(v).toBe(0);
    }
    expect(recordLongTask(null, { durationMs: 60, atMs: 0 }).recent[0].atMs).toBe(0);
    expect(recordLongTask(null, { durationMs: 60, atMs: 1e12 }).recent[0].atMs).toBe(1e12);
  });

  it('marker は trim される（半角・全角スペース、タブ、改行）', () => {
    expect(recordLongTask(null, { durationMs: 60, marker: '  hello  ' }).recent[0].marker).toBe('hello');
    expect(recordLongTask(null, { durationMs: 60, marker: '　全角　' }).recent[0].marker).toBe('全角');
    expect(recordLongTask(null, { durationMs: 60, marker: '\t\n x \n' }).recent[0].marker).toBe('x');
    expect(recordLongTask(null, { durationMs: 60, marker: '   ' }).recent[0].marker).toBe('');
    expect(recordLongTask(null, { durationMs: 60, marker: '' }).recent[0].marker).toBe('');
  });

  it('marker は 80 文字、attribution は 120 文字で切られる', () => {
    const s = recordLongTask(null, {
      durationMs: 60,
      marker: 'a'.repeat(81),
      attribution: 'b'.repeat(121),
    });
    expect(s.recent[0].marker).toBe('a'.repeat(80));
    expect(s.recent[0].attribution).toBe('b'.repeat(120));
    const exact = recordLongTask(null, {
      durationMs: 60,
      marker: 'a'.repeat(80),
      attribution: 'b'.repeat(120),
    });
    expect(exact.recent[0].marker).toBe('a'.repeat(80));
    expect(exact.recent[0].attribution).toBe('b'.repeat(120));
  });

  it('切り捨ては trim の後に行われる', () => {
    const s = recordLongTask(null, { durationMs: 60, marker: '  ' + 'c'.repeat(100) + '  ' });
    expect(s.recent[0].marker).toBe('c'.repeat(80));
  });

  it('全角文字・絵文字の marker を保持し長さは JS 文字列長で切る', () => {
    const jp = recordLongTask(null, { durationMs: 60, marker: 'あ'.repeat(81) });
    expect(jp.recent[0].marker).toBe('あ'.repeat(80));
    const emoji = recordLongTask(null, { durationMs: 60, marker: '😀'.repeat(50) });
    // 😀 はサロゲートペアで length 2、80 で切ると 40 個分
    expect(emoji.recent[0].marker).toBe('😀'.repeat(40));
    expect(emoji.recent[0].marker.length).toBe(80);
    const mixed = recordLongTask(null, { durationMs: 60, marker: 'テスト🎉ok', attribution: '理由テスト' });
    expect(mixed.recent[0].marker).toBe('テスト🎉ok');
    expect(mixed.recent[0].attribution).toBe('理由テスト');
  });

  it('巨大な marker / attribution でも上限で切られる', () => {
    const s = recordLongTask(null, {
      durationMs: 60,
      marker: 'x'.repeat(10000),
      attribution: 'y'.repeat(10000),
    });
    expect(s.recent[0].marker).toHaveLength(80);
    expect(s.recent[0].attribution).toHaveLength(120);
  });

  it('marker / attribution の null・undefined は空文字、非文字列は String 化される', () => {
    for (const v of [null, undefined]) {
      const s = recordLongTask(null, { durationMs: 60, marker: v, attribution: v });
      expect(s.recent[0].marker).toBe('');
      expect(s.recent[0].attribution).toBe('');
    }
    const s = recordLongTask(null, { durationMs: 60, marker: 123, attribution: true });
    expect(s.recent[0].marker).toBe('123');
    expect(s.recent[0].attribution).toBe('true');
    const s2 = recordLongTask(null, { durationMs: 60, marker: 0, attribution: false });
    expect(s2.recent[0].marker).toBe('0');
    expect(s2.recent[0].attribution).toBe('false');
    const s3 = recordLongTask(null, { durationMs: 60, marker: {} });
    expect(s3.recent[0].marker).toBe('[object Object]');
  });

  it('内部の空白は保持される', () => {
    const s = recordLongTask(null, { durationMs: 60, marker: 'a  b　c' });
    expect(s.recent[0].marker).toBe('a  b　c');
  });
});

describe('summarizeLongTasks', () => {
  it('空状態ならゼロサマリを返す', () => {
    expect(summarizeLongTasks(createLongTaskState())).toEqual({
      totalCount: 0,
      maxMs: 0,
      top: [],
      recent: [],
    });
    expect(summarizeLongTasks(null)).toEqual({ totalCount: 0, maxMs: 0, top: [], recent: [] });
    expect(summarizeLongTasks(undefined)).toEqual({ totalCount: 0, maxMs: 0, top: [], recent: [] });
    expect(summarizeLongTasks()).toEqual({ totalCount: 0, maxMs: 0, top: [], recent: [] });
  });

  it('壊れた state ならゼロサマリを返す', () => {
    const expected = { totalCount: 0, maxMs: 0, top: [], recent: [] };
    for (const broken of [{}, { top: [] }, { recent: [] }, { top: 'x', recent: [] }, { top: [], recent: null }, [], 'x', 42, true]) {
      expect(summarizeLongTasks(broken)).toEqual(expected);
    }
  });

  it('正常な state は totalCount / maxMs をそのまま返す', () => {
    let s = createLongTaskState();
    s = recordLongTask(s, { durationMs: 80, marker: 'a' });
    s = recordLongTask(s, { durationMs: 200, marker: 'b' });
    const sum = summarizeLongTasks(s);
    expect(sum.totalCount).toBe(2);
    expect(sum.maxMs).toBe(200);
    expect(sum.top.map((r) => r.durationMs)).toEqual([200, 80]);
    expect(sum.recent.map((r) => r.durationMs)).toEqual([80, 200]);
  });

  it('top は先頭 5 件、recent は末尾 8 件だけを返す', () => {
    let s = createLongTaskState();
    // duration 51..75 の 25 件: top 降順 75..66 (10件)、recent 時系列 56..75 (20件)
    for (let i = 1; i <= 25; i++) s = recordLongTask(s, { durationMs: 50 + i });
    const sum = summarizeLongTasks(s);
    expect(sum.totalCount).toBe(25);
    expect(sum.maxMs).toBe(75);
    expect(sum.top).toHaveLength(5);
    expect(sum.top.map((r) => r.durationMs)).toEqual([75, 74, 73, 72, 71]);
    expect(sum.recent).toHaveLength(8);
    expect(sum.recent.map((r) => r.durationMs)).toEqual([68, 69, 70, 71, 72, 73, 74, 75]);
  });

  it('件数が上限以下なら全部返す', () => {
    const state = {
      top: [
        { durationMs: 90, atMs: 1, marker: 't1', attribution: '' },
        { durationMs: 80, atMs: 2, marker: 't2', attribution: '' },
      ],
      recent: [{ durationMs: 80, atMs: 2, marker: 't2', attribution: '' }],
      totalCount: 3,
      maxMs: 90,
    };
    expect(summarizeLongTasks(state)).toEqual({
      totalCount: 3,
      maxMs: 90,
      top: state.top,
      recent: state.recent,
    });
  });

  it('手作り state でも top 5 / recent 8 に切り、値は再計算しない', () => {
    const mk = (d) => ({ durationMs: d, atMs: d, marker: `m${d}`, attribution: '' });
    const state = {
      top: [70, 60, 50, 40, 30, 20, 10].map(mk),
      recent: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(mk),
      totalCount: 999,
      maxMs: 12345,
    };
    const sum = summarizeLongTasks(state);
    expect(sum.totalCount).toBe(999);
    expect(sum.maxMs).toBe(12345);
    expect(sum.top.map((r) => r.durationMs)).toEqual([70, 60, 50, 40, 30]);
    expect(sum.recent.map((r) => r.durationMs)).toEqual([3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('入力を破壊せず、返却配列はコピーである', () => {
    let s = createLongTaskState();
    for (let i = 1; i <= 10; i++) s = recordLongTask(s, { durationMs: 50 + i });
    const snapshot = JSON.parse(JSON.stringify(s));
    const sum = summarizeLongTasks(s);
    expect(s).toEqual(snapshot);
    expect(sum.top).not.toBe(s.top);
    expect(sum.recent).not.toBe(s.recent);
    sum.top.push({ durationMs: 1, atMs: 0, marker: '', attribution: '' });
    sum.recent.push({ durationMs: 1, atMs: 0, marker: '', attribution: '' });
    expect(s.top).toHaveLength(10);
    expect(s.recent).toHaveLength(10);
  });

  it('record した結果を summarize しても record 側は変わらない', () => {
    let s = createLongTaskState();
    s = recordLongTask(s, { durationMs: 60, marker: '🎉テスト', attribution: '全角テスト' });
    const sum = summarizeLongTasks(s);
    expect(sum.recent[0]).toEqual({ durationMs: 60, atMs: 0, marker: '🎉テスト', attribution: '全角テスト' });
    expect(s.totalCount).toBe(1);
  });
});
