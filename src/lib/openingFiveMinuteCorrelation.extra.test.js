import { describe, it, expect } from 'vitest';
import { buildOpeningFiveMinutePoints } from './openingFiveMinuteCorrelation.js';

const commentsOf = (...ats) => ats.map((capturedAt) => ({ capturedAt }));

describe('buildOpeningFiveMinutePoints', () => {
  describe('broadcasts が配列でない入力', () => {
    it('null の場合は空を返す', () => {
      expect(buildOpeningFiveMinutePoints(null)).toEqual({
        points: [],
        correlation: null,
      });
    });

    it('undefined の場合は空を返す', () => {
      expect(buildOpeningFiveMinutePoints(undefined)).toEqual({
        points: [],
        correlation: null,
      });
    });

    it('引数なしの場合は空を返す', () => {
      expect(buildOpeningFiveMinutePoints()).toEqual({
        points: [],
        correlation: null,
      });
    });

    it('オブジェクト・文字列・数値・真偽値の場合は空を返す', () => {
      for (const input of [{}, 'lvA', '', 0, 42, true, false, NaN]) {
        expect(buildOpeningFiveMinutePoints(input)).toEqual({
          points: [],
          correlation: null,
        });
      }
    });

    it('空配列の場合は空を返す', () => {
      expect(buildOpeningFiveMinutePoints([])).toEqual({
        points: [],
        correlation: null,
      });
    });
  });

  describe('broadcasts の要素と liveId の扱い', () => {
    it('null / undefined / プリミティブな要素は捨てる', () => {
      const result = buildOpeningFiveMinutePoints([
        null,
        undefined,
        'lvX',
        42,
        true,
        { liveId: 'lvOk', comments: commentsOf(1000) },
      ]);
      expect(result.points).toEqual([
        { liveId: 'lvOk', openingComments: 1, openingCpm: 0.2, peakCpm: 1 },
      ]);
      expect(result.correlation).toBeNull();
    });

    it('liveId は String 化して trim する', () => {
      const result = buildOpeningFiveMinutePoints([
        { liveId: ' lvA ', comments: commentsOf(1000, 300999, 301000, 0) },
      ]);
      expect(result).toEqual({
        points: [
          { liveId: 'lvA', openingComments: 2, openingCpm: 0.4, peakCpm: 1 },
        ],
        correlation: null,
      });
    });

    it('liveId が数値の場合は文字列化する', () => {
      const result = buildOpeningFiveMinutePoints([
        { liveId: 12345, comments: commentsOf(1000) },
      ]);
      expect(result.points).toEqual([
        { liveId: '12345', openingComments: 1, openingCpm: 0.2, peakCpm: 1 },
      ]);
    });

    it('liveId が空・空白のみ・欠落・0・false の配信は捨てる', () => {
      const result = buildOpeningFiveMinutePoints([
        { liveId: '', comments: commentsOf(1000) },
        { liveId: '   ', comments: commentsOf(1000) },
        { liveId: '\t\n ', comments: commentsOf(1000) },
        { comments: commentsOf(1000) },
        { liveId: null, comments: commentsOf(1000) },
        { liveId: undefined, comments: commentsOf(1000) },
        { liveId: 0, comments: commentsOf(1000) },
        { liveId: false, comments: commentsOf(1000) },
      ]);
      expect(result).toEqual({ points: [], correlation: null });
    });

    it('全角文字を含む liveId は中身をそのまま保持する', () => {
      const result = buildOpeningFiveMinutePoints([
        { liveId: 'ｌｖ全角テスト', comments: commentsOf(1000) },
        { liveId: '　ｌｖ前後全角空白　', comments: commentsOf(2000) },
      ]);
      expect(result.points.map((p) => p.liveId)).toEqual([
        'ｌｖ全角テスト',
        'ｌｖ前後全角空白',
      ]);
    });

    it('絵文字を含む liveId はそのまま保持する', () => {
      const result = buildOpeningFiveMinutePoints([
        { liveId: '🎬lv-emoji-✨', comments: commentsOf(1000) },
      ]);
      expect(result.points).toEqual([
        {
          liveId: '🎬lv-emoji-✨',
          openingComments: 1,
          openingCpm: 0.2,
          peakCpm: 1,
        },
      ]);
    });

    it('巨大な liveId でも切り捨てない', () => {
      const longId = 'x'.repeat(10000);
      const result = buildOpeningFiveMinutePoints([
        { liveId: longId, comments: commentsOf(1000) },
      ]);
      expect(result.points).toHaveLength(1);
      expect(result.points[0].liveId).toBe(longId);
      expect(result.points[0].liveId).toHaveLength(10000);
    });

    it('入力順に points を返す', () => {
      const result = buildOpeningFiveMinutePoints([
        { liveId: 'lvSecond', comments: commentsOf(5000) },
        { liveId: 'lvFirst', comments: commentsOf(1000) },
      ]);
      expect(result.points.map((p) => p.liveId)).toEqual([
        'lvSecond',
        'lvFirst',
      ]);
    });
  });

  describe('comments の扱い', () => {
    it('comments が配列でない・欠落した配信は捨てる', () => {
      const result = buildOpeningFiveMinutePoints([
        { liveId: 'lvNoComments' },
        { liveId: 'lvNullComments', comments: null },
        { liveId: 'lvStringComments', comments: 'not-an-array' },
        { liveId: 'lvObjectComments', comments: { capturedAt: 1000 } },
        { liveId: 'lvEmptyComments', comments: [] },
        { liveId: 'lvOk', comments: commentsOf(1000) },
      ]);
      expect(result.points).toEqual([
        { liveId: 'lvOk', openingComments: 1, openingCpm: 0.2, peakCpm: 1 },
      ]);
    });

    it('capturedAt が number・有限・正でないコメントは数えない', () => {
      const result = buildOpeningFiveMinutePoints([
        {
          liveId: 'lvMixed',
          comments: [
            null,
            undefined,
            'dummy',
            42,
            {},
            { capturedAt: '1000' },
            { capturedAt: '' },
            { capturedAt: null },
            { capturedAt: undefined },
            { capturedAt: true },
            { capturedAt: NaN },
            { capturedAt: Infinity },
            { capturedAt: -Infinity },
            { capturedAt: 0 },
            { capturedAt: -1000 },
            { capturedAt: 1000 },
          ],
        },
      ]);
      expect(result.points).toEqual([
        { liveId: 'lvMixed', openingComments: 1, openingCpm: 0.2, peakCpm: 1 },
      ]);
    });

    it('有効なコメントが1件も無い配信は捨てる', () => {
      const result = buildOpeningFiveMinutePoints([
        {
          liveId: 'lvInvalidOnly',
          comments: commentsOf(0, -1, NaN, Infinity),
        },
        { liveId: 'lvValid', comments: commentsOf(1000) },
      ]);
      expect(result.points.map((p) => p.liveId)).toEqual(['lvValid']);
    });

    it('入力の comments 配列を並べ替えない', () => {
      const comments = [
        { capturedAt: 5000 },
        { capturedAt: 1000 },
        { capturedAt: 3000 },
      ];
      const result = buildOpeningFiveMinutePoints([
        { liveId: 'lvUnsorted', comments },
      ]);
      expect(comments.map((c) => c.capturedAt)).toEqual([5000, 1000, 3000]);
      expect(result.points).toEqual([
        {
          liveId: 'lvUnsorted',
          openingComments: 3,
          openingCpm: 0.6,
          peakCpm: 3,
        },
      ]);
    });

    it('comments 以外のフィールドは結果に影響しない', () => {
      const result = buildOpeningFiveMinutePoints([
        {
          liveId: 'lvExtra',
          comments: [
            { capturedAt: 1000, text: '🎉作り物のコメント' },
            { capturedAt: 2000, text: '全角コメント　テスト' },
          ],
        },
      ]);
      expect(result.points).toEqual([
        { liveId: 'lvExtra', openingComments: 2, openingCpm: 0.4, peakCpm: 2 },
      ]);
    });
  });

  describe('冒頭5分の境界値と peakCpm', () => {
    it('最初のコメントから 300000ms ちょうどは冒頭に入らない', () => {
      const result = buildOpeningFiveMinutePoints([
        {
          liveId: 'lvBoundary',
          comments: commentsOf(10000, 10000 + 299999, 10000 + 300000),
        },
      ]);
      expect(result.points).toEqual([
        {
          liveId: 'lvBoundary',
          openingComments: 2,
          openingCpm: 0.4,
          peakCpm: 1,
        },
      ]);
    });

    it('冒頭外のコメントも peakCpm の集計には入る', () => {
      const result = buildOpeningFiveMinutePoints([
        {
          liveId: 'lvLatePeak',
          comments: commentsOf(
            1000,
            1000 + 300000,
            1000 + 300001,
            1000 + 359999,
          ),
        },
      ]);
      // 冒頭は最初の1件のみ。300000ms 以降は minute bucket 5 に3件入る
      expect(result.points).toEqual([
        {
          liveId: 'lvLatePeak',
          openingComments: 1,
          openingCpm: 0.2,
          peakCpm: 3,
        },
      ]);
    });

    it('peakCpm は経過分の floor ごとの最大件数である', () => {
      const result = buildOpeningFiveMinutePoints([
        {
          liveId: 'lvBuckets',
          comments: commentsOf(
            1000,
            1000 + 30000,
            1000 + 59999,
            1000 + 60000,
            1000 + 61000,
            1000 + 119999,
            1000 + 120000,
          ),
        },
      ]);
      // bucket 0: 3件, bucket 1: 3件, bucket 2: 1件 / 冒頭は全7件
      expect(result.points).toEqual([
        { liveId: 'lvBuckets', openingComments: 7, openingCpm: 1.4, peakCpm: 3 },
      ]);
    });

    it('同時刻のコメントは同じ bucket に集計される', () => {
      const result = buildOpeningFiveMinutePoints([
        { liveId: 'lvSameTime', comments: commentsOf(7777, 7777, 7777) },
      ]);
      expect(result.points).toEqual([
        {
          liveId: 'lvSameTime',
          openingComments: 3,
          openingCpm: 0.6,
          peakCpm: 3,
        },
      ]);
    });

    it('openingCpm は冒頭件数 / 5 を小数2桁に丸めたものになる', () => {
      const cases = [
        [1, 0.2],
        [2, 0.4],
        [3, 0.6],
        [4, 0.8],
        [5, 1],
        [6, 1.2],
      ];
      for (const [count, expectedCpm] of cases) {
        // 1分刻みだと6件目がちょうど5分（未満判定の外）になる。件数そのものの丸めを見る。
        const ats = Array.from({ length: count }, (_, i) => 1000 + i * 1000);
        const result = buildOpeningFiveMinutePoints([
          { liveId: `lvCount${count}`, comments: commentsOf(...ats) },
        ]);
        expect(result.points[0].openingComments).toBe(count);
        expect(result.points[0].openingCpm).toBe(expectedCpm);
      }
    });

    it('巨大な capturedAt でも差分で判定する', () => {
      const base = 1_000_000_000_000_000;
      const result = buildOpeningFiveMinutePoints([
        {
          liveId: 'lvHugeTime',
          comments: commentsOf(base, base + 299999, base + 300000),
        },
      ]);
      expect(result.points).toEqual([
        {
          liveId: 'lvHugeTime',
          openingComments: 2,
          openingCpm: 0.4,
          peakCpm: 1,
        },
      ]);
    });

    it('小さい正の capturedAt（1）も有効である', () => {
      const result = buildOpeningFiveMinutePoints([
        { liveId: 'lvTinyTime', comments: commentsOf(1, 2) },
      ]);
      expect(result.points).toEqual([
        { liveId: 'lvTinyTime', openingComments: 2, openingCpm: 0.4, peakCpm: 2 },
      ]);
    });
  });

  describe('correlation', () => {
    it('1配信だけなら null', () => {
      const result = buildOpeningFiveMinutePoints([
        { liveId: 'lvOnly', comments: commentsOf(1000, 2000) },
      ]);
      expect(result.points).toHaveLength(1);
      expect(result.correlation).toBeNull();
    });

    it('正の相関で 1 になる例（1件と同時2件）', () => {
      const result = buildOpeningFiveMinutePoints([
        { liveId: 'lvA', comments: commentsOf(1000) },
        { liveId: 'lvB', comments: commentsOf(2000, 2000) },
      ]);
      expect(result.points).toEqual([
        { liveId: 'lvA', openingComments: 1, openingCpm: 0.2, peakCpm: 1 },
        { liveId: 'lvB', openingComments: 2, openingCpm: 0.4, peakCpm: 2 },
      ]);
      expect(result.correlation).toBe(1);
    });

    it('負の相関で -1 になる例（冒頭多・ピーク低 と 冒頭少・ピーク高）', () => {
      const result = buildOpeningFiveMinutePoints([
        {
          liveId: 'lvHighOpeningLowPeak',
          comments: commentsOf(10000, 70000, 130000, 190000, 250000),
        },
        {
          liveId: 'lvLowOpeningHighPeak',
          comments: commentsOf(20000, 620000, 620000, 620000, 620000, 620000),
        },
      ]);
      expect(result.points).toEqual([
        {
          liveId: 'lvHighOpeningLowPeak',
          openingComments: 5,
          openingCpm: 1,
          peakCpm: 1,
        },
        {
          liveId: 'lvLowOpeningHighPeak',
          openingComments: 1,
          openingCpm: 0.2,
          peakCpm: 5,
        },
      ]);
      expect(result.correlation).toBe(-1);
    });

    it('openingCpm の分散が0なら null（両方1件）', () => {
      const result = buildOpeningFiveMinutePoints([
        { liveId: 'lvA', comments: commentsOf(1000) },
        { liveId: 'lvB', comments: commentsOf(9000) },
      ]);
      expect(result.points).toHaveLength(2);
      expect(result.correlation).toBeNull();
    });

    it('peakCpm の分散が0なら null', () => {
      const result = buildOpeningFiveMinutePoints([
        { liveId: 'lvA', comments: commentsOf(1000) },
        { liveId: 'lvB', comments: commentsOf(2000, 62000) },
      ]);
      expect(result.points).toEqual([
        { liveId: 'lvA', openingComments: 1, openingCpm: 0.2, peakCpm: 1 },
        { liveId: 'lvB', openingComments: 2, openingCpm: 0.4, peakCpm: 1 },
      ]);
      expect(result.correlation).toBeNull();
    });

    it('Pearson を小数3桁に丸める（3配信の例）', () => {
      const result = buildOpeningFiveMinutePoints([
        { liveId: 'lvP1', comments: commentsOf(1000) },
        { liveId: 'lvP2', comments: commentsOf(2000, 2000) },
        { liveId: 'lvP3', comments: commentsOf(3000, 3000, 63000) },
      ]);
      expect(result.points).toEqual([
        { liveId: 'lvP1', openingComments: 1, openingCpm: 0.2, peakCpm: 1 },
        { liveId: 'lvP2', openingComments: 2, openingCpm: 0.4, peakCpm: 2 },
        { liveId: 'lvP3', openingComments: 3, openingCpm: 0.6, peakCpm: 2 },
      ]);
      expect(result.correlation).toBe(0.866);
    });

    it('捨てられた配信は相関の計算に入らない', () => {
      const result = buildOpeningFiveMinutePoints([
        { liveId: 'lvA', comments: commentsOf(1000) },
        { liveId: ' ', comments: commentsOf(2000, 2000, 2000) },
        { liveId: 'lvEmpty', comments: [] },
        { liveId: 'lvB', comments: commentsOf(3000, 3000) },
      ]);
      expect(result.points.map((p) => p.liveId)).toEqual(['lvA', 'lvB']);
      expect(result.correlation).toBe(1);
    });
  });
});