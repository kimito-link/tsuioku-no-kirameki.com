import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  runCelebrationCommentIncrementalScan,
  resetCelebrationIncrementalScan,
} from './celebrationCommentIncrementalScan.js';

function makeHooks() {
  return {
    primeEntry: vi.fn(),
    processEntry: vi.fn(),
  };
}

function entriesOf(...values) {
  return values.map((value) => ({ id: `synthetic-${value}`, text: `dummy-${value}` }));
}

describe('runCelebrationCommentIncrementalScan / resetCelebrationIncrementalScan', () => {
  beforeEach(() => {
    resetCelebrationIncrementalScan();
  });

  describe('初回は primeEntry のみ', () => {
    it('初回は全要素を順に primeEntry し、processEntry は呼ばない', () => {
      const hooks = makeHooks();
      const entries = entriesOf('a', 'b', 'c');

      runCelebrationCommentIncrementalScan(entries, 'live-001', hooks);

      expect(hooks.primeEntry).toHaveBeenCalledTimes(3);
      expect(hooks.primeEntry.mock.calls).toEqual([[entries[0]], [entries[1]], [entries[2]]]);
      expect(hooks.processEntry).not.toHaveBeenCalled();
    });

    it('初回が空配列では何も prime せず、次回追加分は processEntry で処理する', () => {
      const hooks = makeHooks();

      runCelebrationCommentIncrementalScan([], 'live-empty-first', hooks);
      expect(hooks.primeEntry).not.toHaveBeenCalled();
      expect(hooks.processEntry).not.toHaveBeenCalled();

      const entries = entriesOf('x', 'y');
      runCelebrationCommentIncrementalScan(entries, 'live-empty-first', hooks);

      // prev は 0 として記録されているため prime ではなく process になる
      expect(hooks.primeEntry).not.toHaveBeenCalled();
      expect(hooks.processEntry).toHaveBeenCalledTimes(2);
      expect(hooks.processEntry.mock.calls).toEqual([[entries[0]], [entries[1]]]);
    });

    it('要素が null / undefined / 空文字 / 0 / false でもそのまま primeEntry に渡す', () => {
      const hooks = makeHooks();
      const entries = [null, undefined, '', 0, false];

      runCelebrationCommentIncrementalScan(entries, 'live-falsy-entries', hooks);

      expect(hooks.primeEntry).toHaveBeenCalledTimes(5);
      expect(hooks.primeEntry.mock.calls).toEqual([[null], [undefined], [''], [0], [false]]);
      expect(hooks.processEntry).not.toHaveBeenCalled();
    });

    it('絵文字・全角文字を含む要素をそのままの参照で primeEntry に渡す', () => {
      const hooks = makeHooks();
      const e1 = { id: 'synthetic-emoji-1', text: '🎉🎊✨' };
      const e2 = { id: 'synthetic-fullwidth-1', text: 'ゼンカク　モジ１２３' };
      const e3 = { id: 'synthetic-mixed-1', text: 'aｂＣ😀d' };
      const entries = [e1, e2, e3];

      runCelebrationCommentIncrementalScan(entries, 'live-unicode-entries', hooks);

      expect(hooks.primeEntry).toHaveBeenCalledTimes(3);
      expect(hooks.primeEntry.mock.calls[0][0]).toBe(e1);
      expect(hooks.primeEntry.mock.calls[1][0]).toBe(e2);
      expect(hooks.primeEntry.mock.calls[2][0]).toBe(e3);
      expect(hooks.processEntry).not.toHaveBeenCalled();
    });
  });

  describe('2回目以降は増えた分だけ processEntry', () => {
    it('増えた分だけを順に processEntry し、primeEntry は追加で呼ばない', () => {
      const hooks = makeHooks();
      const first = entriesOf('a', 'b');
      runCelebrationCommentIncrementalScan(first, 'live-inc', hooks);
      hooks.primeEntry.mockClear();

      const next = [...first, ...entriesOf('c', 'd', 'e')];
      runCelebrationCommentIncrementalScan(next, 'live-inc', hooks);

      expect(hooks.primeEntry).not.toHaveBeenCalled();
      expect(hooks.processEntry).toHaveBeenCalledTimes(3);
      expect(hooks.processEntry.mock.calls).toEqual([[next[2]], [next[3]], [next[4]]]);
    });

    it('3回目も前回からの増分だけを processEntry する', () => {
      const hooks = makeHooks();
      const v1 = entriesOf('1');
      runCelebrationCommentIncrementalScan(v1, 'live-inc3', hooks);

      const v2 = [...v1, ...entriesOf('2')];
      runCelebrationCommentIncrementalScan(v2, 'live-inc3', hooks);
      expect(hooks.processEntry).toHaveBeenCalledTimes(1);
      expect(hooks.processEntry.mock.calls).toEqual([[v2[1]]]);

      hooks.processEntry.mockClear();
      const v3 = [...v2, ...entriesOf('3', '4')];
      runCelebrationCommentIncrementalScan(v3, 'live-inc3', hooks);
      expect(hooks.primeEntry).toHaveBeenCalledTimes(1);
      expect(hooks.processEntry).toHaveBeenCalledTimes(2);
      expect(hooks.processEntry.mock.calls).toEqual([[v3[2]], [v3[3]]]);
    });

    it('同じ長さでは内容が変わっていても何も呼ばない', () => {
      const hooks = makeHooks();
      runCelebrationCommentIncrementalScan(entriesOf('a', 'b', 'c'), 'live-same-len', hooks);
      hooks.primeEntry.mockClear();

      runCelebrationCommentIncrementalScan(entriesOf('x', 'y', 'z'), 'live-same-len', hooks);

      expect(hooks.primeEntry).not.toHaveBeenCalled();
      expect(hooks.processEntry).not.toHaveBeenCalled();
    });

    it('短くなっても何も呼ばず、走査済み件数は下がらない', () => {
      const hooks = makeHooks();
      const first = entriesOf('a', 'b', 'c', 'd', 'e');
      runCelebrationCommentIncrementalScan(first, 'live-shrink', hooks);
      hooks.primeEntry.mockClear();

      // 短縮: 何も呼ばない
      runCelebrationCommentIncrementalScan(first.slice(0, 3), 'live-shrink', hooks);
      expect(hooks.primeEntry).not.toHaveBeenCalled();
      expect(hooks.processEntry).not.toHaveBeenCalled();

      // 元の長さまで戻っても何も呼ばない
      runCelebrationCommentIncrementalScan(first, 'live-shrink', hooks);
      expect(hooks.primeEntry).not.toHaveBeenCalled();
      expect(hooks.processEntry).not.toHaveBeenCalled();

      // 元より伸びた分だけ processEntry する
      const extra = { id: 'synthetic-f', text: 'dummy-f' };
      runCelebrationCommentIncrementalScan([...first, extra], 'live-shrink', hooks);
      expect(hooks.primeEntry).not.toHaveBeenCalled();
      expect(hooks.processEntry).toHaveBeenCalledTimes(1);
      expect(hooks.processEntry.mock.calls).toEqual([[extra]]);
    });

    it('空配列に短縮した後も走査済み件数は下がらない', () => {
      const hooks = makeHooks();
      const first = entriesOf('a', 'b');
      runCelebrationCommentIncrementalScan(first, 'live-shrink-empty', hooks);
      hooks.primeEntry.mockClear();

      runCelebrationCommentIncrementalScan([], 'live-shrink-empty', hooks);
      expect(hooks.primeEntry).not.toHaveBeenCalled();
      expect(hooks.processEntry).not.toHaveBeenCalled();

      runCelebrationCommentIncrementalScan(first, 'live-shrink-empty', hooks);
      expect(hooks.processEntry).not.toHaveBeenCalled();

      const extra = { id: 'synthetic-c2', text: 'dummy-c2' };
      runCelebrationCommentIncrementalScan([...first, extra], 'live-shrink-empty', hooks);
      expect(hooks.processEntry).toHaveBeenCalledTimes(1);
      expect(hooks.processEntry.mock.calls).toEqual([[extra]]);
    });
  });

  describe('liveId の正規化と独立性', () => {
    it('liveId の前後空白と大文字小文字の違いは同じ配信として扱う', () => {
      const hooks = makeHooks();
      const first = entriesOf('a', 'b');
      runCelebrationCommentIncrementalScan(first, '  LiveABC  ', hooks);
      expect(hooks.primeEntry).toHaveBeenCalledTimes(2);
      hooks.primeEntry.mockClear();

      const next = [...first, ...entriesOf('c')];
      runCelebrationCommentIncrementalScan(next, 'liveabc', hooks);
      expect(hooks.primeEntry).not.toHaveBeenCalled();
      expect(hooks.processEntry).toHaveBeenCalledTimes(1);
      expect(hooks.processEntry.mock.calls).toEqual([[next[2]]]);

      hooks.processEntry.mockClear();
      runCelebrationCommentIncrementalScan(next, 'LIVEABC', hooks);
      expect(hooks.primeEntry).not.toHaveBeenCalled();
      expect(hooks.processEntry).not.toHaveBeenCalled();
    });

    it('タブや改行を含む前後空白も trim されて同じ配信になる', () => {
      const hooks = makeHooks();
      const first = entriesOf('a');
      runCelebrationCommentIncrementalScan(first, '\t\n LiveTab \r\n', hooks);
      expect(hooks.primeEntry).toHaveBeenCalledTimes(1);
      hooks.primeEntry.mockClear();

      const next = [...first, ...entriesOf('b')];
      runCelebrationCommentIncrementalScan(next, 'livetab', hooks);
      expect(hooks.primeEntry).not.toHaveBeenCalled();
      expect(hooks.processEntry).toHaveBeenCalledTimes(1);
    });

    it('全角大文字の liveId は全角小文字に正規化されて同じ配信になる', () => {
      const hooks = makeHooks();
      const first = entriesOf('a');
      runCelebrationCommentIncrementalScan(first, ' ＬＩＶＥ１２３ ', hooks);
      expect(hooks.primeEntry).toHaveBeenCalledTimes(1);
      hooks.primeEntry.mockClear();

      const next = [...first, ...entriesOf('b')];
      runCelebrationCommentIncrementalScan(next, 'ｌｉｖｅ１２３', hooks);
      expect(hooks.primeEntry).not.toHaveBeenCalled();
      expect(hooks.processEntry).toHaveBeenCalledTimes(1);
      expect(hooks.processEntry.mock.calls).toEqual([[next[1]]]);
    });

    it('絵文字を含む liveId でも前後空白・英字の大文字小文字は正規化される', () => {
      const hooks = makeHooks();
      const first = entriesOf('a');
      runCelebrationCommentIncrementalScan(first, ' 🎉LiveX ', hooks);
      expect(hooks.primeEntry).toHaveBeenCalledTimes(1);
      hooks.primeEntry.mockClear();

      const next = [...first, ...entriesOf('b')];
      runCelebrationCommentIncrementalScan(next, '🎉livex', hooks);
      expect(hooks.primeEntry).not.toHaveBeenCalled();
      expect(hooks.processEntry).toHaveBeenCalledTimes(1);
    });

    it('別の liveId は独立してそれぞれ初回 prime になる', () => {
      const hooksA = makeHooks();
      const hooksB = makeHooks();
      const entries = entriesOf('a', 'b', 'c');

      runCelebrationCommentIncrementalScan(entries, 'live-a', hooksA);
      runCelebrationCommentIncrementalScan(entries, 'live-b', hooksB);

      expect(hooksA.primeEntry).toHaveBeenCalledTimes(3);
      expect(hooksA.processEntry).not.toHaveBeenCalled();
      expect(hooksB.primeEntry).toHaveBeenCalledTimes(3);
      expect(hooksB.processEntry).not.toHaveBeenCalled();

      // 片方だけ伸ばしても他方に影響しない
      const nextA = [...entries, ...entriesOf('d')];
      runCelebrationCommentIncrementalScan(nextA, 'live-a', hooksA);
      expect(hooksA.processEntry).toHaveBeenCalledTimes(1);

      runCelebrationCommentIncrementalScan(entries, 'live-b', hooksB);
      expect(hooksB.processEntry).not.toHaveBeenCalled();
    });

    it('数値の liveId は文字列化されて扱われ、同じ数値文字列と同一視される', () => {
      const hooks = makeHooks();
      const first = entriesOf('a');
      runCelebrationCommentIncrementalScan(first, 12345, hooks);
      expect(hooks.primeEntry).toHaveBeenCalledTimes(1);
      hooks.primeEntry.mockClear();

      const next = [...first, ...entriesOf('b')];
      runCelebrationCommentIncrementalScan(next, '12345', hooks);
      expect(hooks.primeEntry).not.toHaveBeenCalled();
      expect(hooks.processEntry).toHaveBeenCalledTimes(1);
    });
  });

  describe('異常な入力では何もしない', () => {
    it.each([
      ['空文字', ''],
      ['空白だけ', '   '],
      ['タブ・改行だけ', '\t\n '],
      ['null', null],
      ['undefined', undefined],
    ])('liveId が %s のときは何も呼ばず記録もしない', (_label, liveId) => {
      const hooks = makeHooks();
      const entries = entriesOf('a', 'b');

      runCelebrationCommentIncrementalScan(entries, liveId, hooks);
      expect(hooks.primeEntry).not.toHaveBeenCalled();
      expect(hooks.processEntry).not.toHaveBeenCalled();

      // 記録されていないので、有効な liveId での初回は prime になる
      runCelebrationCommentIncrementalScan(entries, 'live-after-invalid-id', hooks);
      expect(hooks.primeEntry).toHaveBeenCalledTimes(2);
      expect(hooks.processEntry).not.toHaveBeenCalled();
    });

    it('liveId が 0 / false のときも空として扱い何もしない', () => {
      const hooks = makeHooks();
      const entries = entriesOf('a');

      runCelebrationCommentIncrementalScan(entries, 0, hooks);
      runCelebrationCommentIncrementalScan(entries, false, hooks);

      expect(hooks.primeEntry).not.toHaveBeenCalled();
      expect(hooks.processEntry).not.toHaveBeenCalled();
    });

    it.each([
      ['null', null],
      ['undefined', undefined],
      ['文字列', 'not-an-array'],
      ['数値', 42],
      ['真偽値', true],
      ['配列風オブジェクト', { 0: { id: 'synthetic-x' }, length: 1 }],
      ['空オブジェクト', {}],
    ])('entries が %s のときは何も呼ばず記録もしない', (_label, entries) => {
      const hooks = makeHooks();

      runCelebrationCommentIncrementalScan(entries, 'live-invalid-entries', hooks);
      expect(hooks.primeEntry).not.toHaveBeenCalled();
      expect(hooks.processEntry).not.toHaveBeenCalled();

      // 記録されていないので、配列での初回は prime になる
      const valid = entriesOf('a', 'b');
      runCelebrationCommentIncrementalScan(valid, 'live-invalid-entries', hooks);
      expect(hooks.primeEntry).toHaveBeenCalledTimes(2);
      expect(hooks.processEntry).not.toHaveBeenCalled();
    });

    it('既に記録済みの配信に配列でない entries を渡しても走査済み件数は変わらない', () => {
      const hooks = makeHooks();
      const first = entriesOf('a', 'b');
      runCelebrationCommentIncrementalScan(first, 'live-invalid-after', hooks);
      hooks.primeEntry.mockClear();

      runCelebrationCommentIncrementalScan(null, 'live-invalid-after', hooks);
      runCelebrationCommentIncrementalScan('abc', 'live-invalid-after', hooks);
      expect(hooks.primeEntry).not.toHaveBeenCalled();
      expect(hooks.processEntry).not.toHaveBeenCalled();

      const next = [...first, ...entriesOf('c')];
      runCelebrationCommentIncrementalScan(next, 'live-invalid-after', hooks);
      expect(hooks.processEntry).toHaveBeenCalledTimes(1);
      expect(hooks.processEntry.mock.calls).toEqual([[next[2]]]);
    });
  });

  describe('resetCelebrationIncrementalScan', () => {
    it('resetCelebrationIncrementalScan(liveId) はその配信だけを消し、次回は prime に戻る', () => {
      const hooksA = makeHooks();
      const hooksB = makeHooks();
      const entries = entriesOf('a', 'b');

      runCelebrationCommentIncrementalScan(entries, 'live-reset-a', hooksA);
      runCelebrationCommentIncrementalScan(entries, 'live-reset-b', hooksB);
      hooksA.primeEntry.mockClear();
      hooksB.primeEntry.mockClear();

      resetCelebrationIncrementalScan('live-reset-a');

      runCelebrationCommentIncrementalScan(entries, 'live-reset-a', hooksA);
      expect(hooksA.primeEntry).toHaveBeenCalledTimes(2);
      expect(hooksA.processEntry).not.toHaveBeenCalled();

      // 他の配信は記録が残っているので同じ長さでは何も呼ばない
      runCelebrationCommentIncrementalScan(entries, 'live-reset-b', hooksB);
      expect(hooksB.primeEntry).not.toHaveBeenCalled();
      expect(hooksB.processEntry).not.toHaveBeenCalled();
    });

    it('reset の liveId も前後空白・大文字小文字が正規化される', () => {
      const hooks = makeHooks();
      const entries = entriesOf('a', 'b', 'c');
      runCelebrationCommentIncrementalScan(entries, 'LiveReset', hooks);
      expect(hooks.primeEntry).toHaveBeenCalledTimes(3);
      hooks.primeEntry.mockClear();

      resetCelebrationIncrementalScan('  LIVEReset  ');

      runCelebrationCommentIncrementalScan(entries, 'livereset', hooks);
      expect(hooks.primeEntry).toHaveBeenCalledTimes(3);
      expect(hooks.processEntry).not.toHaveBeenCalled();
    });

    it('存在しない liveId を reset しても他の配信に影響しない', () => {
      const hooks = makeHooks();
      const entries = entriesOf('a', 'b');
      runCelebrationCommentIncrementalScan(entries, 'live-keep', hooks);
      hooks.primeEntry.mockClear();

      resetCelebrationIncrementalScan('live-never-seen');

      runCelebrationCommentIncrementalScan(entries, 'live-keep', hooks);
      expect(hooks.primeEntry).not.toHaveBeenCalled();
      expect(hooks.processEntry).not.toHaveBeenCalled();
    });

    it.each([
      ['引数なし', () => resetCelebrationIncrementalScan()],
      ['undefined', () => resetCelebrationIncrementalScan(undefined)],
      ['null', () => resetCelebrationIncrementalScan(null)],
      ['空文字', () => resetCelebrationIncrementalScan('')],
      ['空白だけ', () => resetCelebrationIncrementalScan('  ')],
      ['タブ・改行だけ', () => resetCelebrationIncrementalScan('\t\n')],
    ])('reset が %s のときは全部の配信を消す', (_label, doReset) => {
      const hooksA = makeHooks();
      const hooksB = makeHooks();
      const entries = entriesOf('a', 'b');

      runCelebrationCommentIncrementalScan(entries, 'live-all-a', hooksA);
      runCelebrationCommentIncrementalScan(entries, 'live-all-b', hooksB);
      hooksA.primeEntry.mockClear();
      hooksB.primeEntry.mockClear();

      doReset();

      runCelebrationCommentIncrementalScan(entries, 'live-all-a', hooksA);
      runCelebrationCommentIncrementalScan(entries, 'live-all-b', hooksB);
      expect(hooksA.primeEntry).toHaveBeenCalledTimes(2);
      expect(hooksA.processEntry).not.toHaveBeenCalled();
      expect(hooksB.primeEntry).toHaveBeenCalledTimes(2);
      expect(hooksB.processEntry).not.toHaveBeenCalled();
    });

    it('reset 後は伸びた配列でも全件 prime になり、processEntry は呼ばない', () => {
      const hooks = makeHooks();
      const first = entriesOf('a');
      runCelebrationCommentIncrementalScan(first, 'live-reset-full', hooks);
      hooks.primeEntry.mockClear();

      resetCelebrationIncrementalScan('live-reset-full');

      const longer = [...first, ...entriesOf('b', 'c')];
      runCelebrationCommentIncrementalScan(longer, 'live-reset-full', hooks);
      expect(hooks.primeEntry).toHaveBeenCalledTimes(3);
      expect(hooks.primeEntry.mock.calls).toEqual([[longer[0]], [longer[1]], [longer[2]]]);
      expect(hooks.processEntry).not.toHaveBeenCalled();
    });
  });

  describe('境界値・巨大な値', () => {
    it('要素が1件だけの初回と、1件追加を正しく扱う', () => {
      const hooks = makeHooks();
      const first = entriesOf('only');
      runCelebrationCommentIncrementalScan(first, 'live-single', hooks);
      expect(hooks.primeEntry).toHaveBeenCalledTimes(1);
      expect(hooks.primeEntry.mock.calls).toEqual([[first[0]]]);

      const next = [...first, ...entriesOf('second')];
      runCelebrationCommentIncrementalScan(next, 'live-single', hooks);
      expect(hooks.processEntry).toHaveBeenCalledTimes(1);
      expect(hooks.processEntry.mock.calls).toEqual([[next[1]]]);
    });

    it('巨大な配列でも初回は全件 prime し、追加1件だけ process する', () => {
      const hooks = makeHooks();
      const big = Array.from({ length: 10000 }, (_, i) => ({
        id: `synthetic-big-${i}`,
        text: `dummy-big-${i}`,
      }));

      runCelebrationCommentIncrementalScan(big, 'live-big', hooks);
      expect(hooks.primeEntry).toHaveBeenCalledTimes(10000);
      expect(hooks.primeEntry.mock.calls[0]).toEqual([big[0]]);
      expect(hooks.primeEntry.mock.calls[9999]).toEqual([big[9999]]);
      expect(hooks.processEntry).not.toHaveBeenCalled();

      const extra = { id: 'synthetic-big-extra', text: 'dummy-big-extra' };
      runCelebrationCommentIncrementalScan([...big, extra], 'live-big', hooks);
      expect(hooks.primeEntry).toHaveBeenCalledTimes(10000);
      expect(hooks.processEntry).toHaveBeenCalledTimes(1);
      expect(hooks.processEntry.mock.calls).toEqual([[extra]]);
    });

    it('非常に長い liveId でも動作し、前後空白を除いた同一文字列で同一視される', () => {
      const hooks = makeHooks();
      const longId = `live-${'x'.repeat(10000)}`;
      const first = entriesOf('a');
      runCelebrationCommentIncrementalScan(first, `  ${longId}  `, hooks);
      expect(hooks.primeEntry).toHaveBeenCalledTimes(1);
      hooks.primeEntry.mockClear();

      const next = [...first, ...entriesOf('b')];
      runCelebrationCommentIncrementalScan(next, longId.toUpperCase(), hooks);
      expect(hooks.primeEntry).not.toHaveBeenCalled();
      expect(hooks.processEntry).toHaveBeenCalledTimes(1);
    });

    it('非常に長い文字列要素や絵文字の連続もそのまま渡す', () => {
      const hooks = makeHooks();
      const longText = 'あ'.repeat(5000) + '🎉'.repeat(1000);
      const entry = { id: 'synthetic-long-text', text: longText };

      runCelebrationCommentIncrementalScan([entry], 'live-long-text', hooks);

      expect(hooks.primeEntry).toHaveBeenCalledTimes(1);
      expect(hooks.primeEntry.mock.calls[0][0]).toBe(entry);
      expect(hooks.primeEntry.mock.calls[0][0].text).toBe(longText);
    });
  });
});