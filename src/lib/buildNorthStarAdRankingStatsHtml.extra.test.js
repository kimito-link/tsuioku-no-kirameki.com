import { describe, it, expect } from 'vitest';
import { buildNorthStarAdRankingStatsHtml } from './buildNorthStarAdRankingStatsHtml.js';

const DL_OPEN = '<dl class="nl-north-star-ad-stats" aria-label="数値の内訳">';
const ROW_WATCH_OPEN =
  '<div class="nl-north-star-ad-stats__row"><dt>watch の広告pt</dt><dd>';
const ROW_SUM_OPEN =
  '</dd></div><div class="nl-north-star-ad-stats__row"><dt>一覧の「貢」合計</dt><dd>';
const ROW_CLOSE = '</dd></div></dl>';

function expectedHtml({ programTxt, sumTxt, n }) {
  return (
    DL_OPEN +
    ROW_WATCH_OPEN +
    programTxt +
    ROW_SUM_OPEN +
    sumTxt +
    `<span class="nl-north-star-ad-stats__suffix">（${n}件）</span>` +
    ROW_CLOSE
  );
}

describe('buildNorthStarAdRankingStatsHtml', () => {
  describe('完全一致', () => {
    it('rankingRowCount 2・sum 1234567.9・programAdPts 1234.5 で完全一致する', () => {
      const html = buildNorthStarAdRankingStatsHtml({
        rankingRowCount: 2,
        rankingContributionSum: 1234567.9,
        programAdPts: 1234.5,
      });
      expect(html).toBe(
        '<dl class="nl-north-star-ad-stats" aria-label="数値の内訳">' +
          '<div class="nl-north-star-ad-stats__row"><dt>watch の広告pt</dt><dd>1,234.5</dd></div>' +
          '<div class="nl-north-star-ad-stats__row"><dt>一覧の「貢」合計</dt>' +
          '<dd>1,234,567<span class="nl-north-star-ad-stats__suffix">（2件）</span></dd></div></dl>'
      );
    });

    it('programAdPts 0・sum 0・count 1 で完全一致する', () => {
      expect(
        buildNorthStarAdRankingStatsHtml({
          rankingRowCount: 1,
          rankingContributionSum: 0,
          programAdPts: 0,
        })
      ).toBe(expectedHtml({ programTxt: '0', sumTxt: '0', n: 1 }));
    });

    it('programAdPts 未指定・sum 文字列のとき両方 — になる', () => {
      expect(
        buildNorthStarAdRankingStatsHtml({
          rankingRowCount: 3,
          rankingContributionSum: '100',
        })
      ).toBe(expectedHtml({ programTxt: '—', sumTxt: '—', n: 3 }));
    });
  });

  describe('rankingRowCount が 0 以下になる入力は空文字', () => {
    it.each([
      ['opts が null', null],
      ['opts が undefined', undefined],
      ['opts が空オブジェクト', {}],
      ['count が 0', { rankingRowCount: 0, rankingContributionSum: 100, programAdPts: 100 }],
      ['count が -1', { rankingRowCount: -1, rankingContributionSum: 100, programAdPts: 100 }],
      ['count が -100', { rankingRowCount: -100, rankingContributionSum: 100, programAdPts: 100 }],
      ['count が 0.5（floor で 0）', { rankingRowCount: 0.5, rankingContributionSum: 100, programAdPts: 100 }],
      ['count が -0.5', { rankingRowCount: -0.5, rankingContributionSum: 100, programAdPts: 100 }],
      ['count が NaN', { rankingRowCount: NaN, rankingContributionSum: 100, programAdPts: 100 }],
      ['count が "abc"', { rankingRowCount: 'abc', rankingContributionSum: 100, programAdPts: 100 }],
      ['count が空文字', { rankingRowCount: '', rankingContributionSum: 100, programAdPts: 100 }],
      ['count が空白のみ', { rankingRowCount: '   ', rankingContributionSum: 100, programAdPts: 100 }],
      ['count が null', { rankingRowCount: null, rankingContributionSum: 100, programAdPts: 100 }],
      ['count が undefined', { rankingRowCount: undefined, rankingContributionSum: 100, programAdPts: 100 }],
      ['count が Infinity の文字列ではない数値 NaN 化', { rankingRowCount: 'InfinityX', rankingContributionSum: 100, programAdPts: 100 }],
      ['count が全角数字 "１２３"', { rankingRowCount: '１２３', rankingContributionSum: 100, programAdPts: 100 }],
      ['count が絵文字 "😀"', { rankingRowCount: '😀', rankingContributionSum: 100, programAdPts: 100 }],
      ['count が絵文字混じり "2😀"', { rankingRowCount: '2😀', rankingContributionSum: 100, programAdPts: 100 }],
      ['count が false', { rankingRowCount: false, rankingContributionSum: 100, programAdPts: 100 }],
    ])('%s のとき空文字を返す', (_name, opts) => {
      expect(buildNorthStarAdRankingStatsHtml(opts)).toBe('');
    });

    it('opts が数値・文字列・真偽値でも例外なく空文字を返す', () => {
      expect(buildNorthStarAdRankingStatsHtml(0)).toBe('');
      expect(buildNorthStarAdRankingStatsHtml('test-文字列')).toBe('');
      expect(buildNorthStarAdRankingStatsHtml(true)).toBe('');
      expect(buildNorthStarAdRankingStatsHtml([])).toBe('');
    });
  });

  describe('rankingRowCount の正規化', () => {
    it('"3.9" は 3件 扱いになる', () => {
      expect(
        buildNorthStarAdRankingStatsHtml({
          rankingRowCount: '3.9',
          rankingContributionSum: 10,
          programAdPts: 20,
        })
      ).toBe(expectedHtml({ programTxt: '20', sumTxt: '10', n: 3 }));
    });

    it('3.9（数値）は 3件 扱いになる', () => {
      const html = buildNorthStarAdRankingStatsHtml({
        rankingRowCount: 3.9,
        rankingContributionSum: 10,
        programAdPts: 20,
      });
      expect(html).toContain('（3件）');
    });

    it('1.999 は 1件 扱いになる', () => {
      const html = buildNorthStarAdRankingStatsHtml({
        rankingRowCount: 1.999,
        rankingContributionSum: 0,
        programAdPts: 0,
      });
      expect(html).toContain('（1件）');
    });

    it('"2"（文字列）は 2件 扱いになる', () => {
      const html = buildNorthStarAdRankingStatsHtml({
        rankingRowCount: '2',
        rankingContributionSum: 0,
        programAdPts: 0,
      });
      expect(html).toContain('（2件）');
    });

    it('" 2 "（前後空白付き文字列）は 2件 扱いになる', () => {
      const html = buildNorthStarAdRankingStatsHtml({
        rankingRowCount: ' 2 ',
        rankingContributionSum: 0,
        programAdPts: 0,
      });
      expect(html).toContain('（2件）');
    });

    it('true は 1件 扱いになる', () => {
      const html = buildNorthStarAdRankingStatsHtml({
        rankingRowCount: true,
        rankingContributionSum: 0,
        programAdPts: 0,
      });
      expect(html).toContain('（1件）');
    });

    it('巨大な件数 1000000 でもそのまま表示する', () => {
      const html = buildNorthStarAdRankingStatsHtml({
        rankingRowCount: 1000000,
        rankingContributionSum: 0,
        programAdPts: 0,
      });
      expect(html).toContain('（1000000件）');
    });

    it('出力は必ず dl 開始タグで始まり dl 終了タグで終わる', () => {
      const html = buildNorthStarAdRankingStatsHtml({
        rankingRowCount: 1,
        rankingContributionSum: 1,
        programAdPts: 1,
      });
      expect(html.startsWith(DL_OPEN)).toBe(true);
      expect(html.endsWith('</dl>')).toBe(true);
      expect(html).toContain('<dt>watch の広告pt</dt>');
      expect(html).toContain('<dt>一覧の「貢」合計</dt>');
    });
  });

  describe('rankingContributionSum の整形', () => {
    it('1234567.9 は floor して "1,234,567" になる', () => {
      expect(
        buildNorthStarAdRankingStatsHtml({
          rankingRowCount: 1,
          rankingContributionSum: 1234567.9,
          programAdPts: 0,
        })
      ).toBe(expectedHtml({ programTxt: '0', sumTxt: '1,234,567', n: 1 }));
    });

    it('-5 は "0" になる', () => {
      expect(
        buildNorthStarAdRankingStatsHtml({
          rankingRowCount: 1,
          rankingContributionSum: -5,
          programAdPts: 0,
        })
      ).toBe(expectedHtml({ programTxt: '0', sumTxt: '0', n: 1 }));
    });

    it('-0.5 は "0" になる', () => {
      const html = buildNorthStarAdRankingStatsHtml({
        rankingRowCount: 1,
        rankingContributionSum: -0.5,
        programAdPts: 0,
      });
      expect(html).toBe(expectedHtml({ programTxt: '0', sumTxt: '0', n: 1 }));
    });

    it('0.9 は floor して "0" になる', () => {
      const html = buildNorthStarAdRankingStatsHtml({
        rankingRowCount: 1,
        rankingContributionSum: 0.9,
        programAdPts: 0,
      });
      expect(html).toBe(expectedHtml({ programTxt: '0', sumTxt: '0', n: 1 }));
    });

    it('999 は区切りなし "999"、1000 は "1,000" になる', () => {
      expect(
        buildNorthStarAdRankingStatsHtml({
          rankingRowCount: 1,
          rankingContributionSum: 999,
          programAdPts: 0,
        })
      ).toContain('<dd>999<span');
      expect(
        buildNorthStarAdRankingStatsHtml({
          rankingRowCount: 1,
          rankingContributionSum: 1000,
          programAdPts: 0,
        })
      ).toContain('<dd>1,000<span');
    });

    it('巨大な値 1234567890123 は "1,234,567,890,123" になる', () => {
      const html = buildNorthStarAdRankingStatsHtml({
        rankingRowCount: 1,
        rankingContributionSum: 1234567890123,
        programAdPts: 0,
      });
      expect(html).toContain('<dd>1,234,567,890,123<span');
    });

    it.each([
      ['文字列 "100"', '100'],
      ['文字列 "1,000"', '1,000'],
      ['空文字', ''],
      ['全角数字 "１００"', '１００'],
      ['絵文字 "😀"', '😀'],
      ['NaN', NaN],
      ['Infinity', Infinity],
      ['-Infinity', -Infinity],
      ['null', null],
      ['undefined', undefined],
      ['真偽値 true', true],
      ['オブジェクト', { value: 100 }],
      ['配列', [100]],
    ])('sum が %s のとき "—" になる', (_name, sum) => {
      const html = buildNorthStarAdRankingStatsHtml({
        rankingRowCount: 2,
        rankingContributionSum: sum,
        programAdPts: 5,
      });
      expect(html).toBe(expectedHtml({ programTxt: '5', sumTxt: '—', n: 2 }));
    });
  });

  describe('programAdPts の整形', () => {
    it('1234.5 は floor せず "1,234.5" になる', () => {
      expect(
        buildNorthStarAdRankingStatsHtml({
          rankingRowCount: 1,
          rankingContributionSum: 0,
          programAdPts: 1234.5,
        })
      ).toBe(expectedHtml({ programTxt: '1,234.5', sumTxt: '0', n: 1 }));
    });

    it('0 は "0" になる', () => {
      const html = buildNorthStarAdRankingStatsHtml({
        rankingRowCount: 1,
        rankingContributionSum: 0,
        programAdPts: 0,
      });
      expect(html).toBe(expectedHtml({ programTxt: '0', sumTxt: '0', n: 1 }));
    });

    it('0.1 は "0.1" のまま表示される', () => {
      const html = buildNorthStarAdRankingStatsHtml({
        rankingRowCount: 1,
        rankingContributionSum: 0,
        programAdPts: 0.1,
      });
      expect(html).toBe(expectedHtml({ programTxt: '0.1', sumTxt: '0', n: 1 }));
    });

    it('1000000 は "1,000,000" になる', () => {
      const html = buildNorthStarAdRankingStatsHtml({
        rankingRowCount: 1,
        rankingContributionSum: 0,
        programAdPts: 1000000,
      });
      expect(html).toContain('<dd>1,000,000</dd>');
    });

    it('巨大な値 1234567890.25 は "1,234,567,890.25" になる', () => {
      const html = buildNorthStarAdRankingStatsHtml({
        rankingRowCount: 1,
        rankingContributionSum: 0,
        programAdPts: 1234567890.25,
      });
      expect(html).toContain('<dd>1,234,567,890.25</dd>');
    });

    it.each([
      ['負の値 -1', -1],
      ['負の小数 -0.1', -0.1],
      ['文字列 "1234.5"', '1234.5'],
      ['文字列 "0"', '0'],
      ['空文字', ''],
      ['全角数字 "１２３"', '１２３'],
      ['絵文字 "🎉"', '🎉'],
      ['NaN', NaN],
      ['Infinity', Infinity],
      ['-Infinity', -Infinity],
      ['null', null],
      ['undefined（未指定）', undefined],
      ['真偽値 true', true],
      ['オブジェクト', { value: 1 }],
      ['配列', [1]],
    ])('programAdPts が %s のとき "—" になる', (_name, programAdPts) => {
      const html = buildNorthStarAdRankingStatsHtml({
        rankingRowCount: 2,
        rankingContributionSum: 42,
        programAdPts,
      });
      expect(html).toBe(expectedHtml({ programTxt: '—', sumTxt: '42', n: 2 }));
    });

    it('programAdPts プロパティ自体が無いとき "—" になる', () => {
      const html = buildNorthStarAdRankingStatsHtml({
        rankingRowCount: 2,
        rankingContributionSum: 42,
      });
      expect(html).toBe(expectedHtml({ programTxt: '—', sumTxt: '42', n: 2 }));
    });
  });

  describe('組み合わせと不変条件', () => {
    it('sum が — でも programAdPts は独立して表示される', () => {
      expect(
        buildNorthStarAdRankingStatsHtml({
          rankingRowCount: 5,
          rankingContributionSum: NaN,
          programAdPts: 777.5,
        })
      ).toBe(expectedHtml({ programTxt: '777.5', sumTxt: '—', n: 5 }));
    });

    it('programAdPts が — でも sum は独立して表示される', () => {
      expect(
        buildNorthStarAdRankingStatsHtml({
          rankingRowCount: 5,
          rankingContributionSum: 1234,
          programAdPts: -3,
        })
      ).toBe(expectedHtml({ programTxt: '—', sumTxt: '1,234', n: 5 }));
    });

    it('行は常に2つだけ含まれる', () => {
      const html = buildNorthStarAdRankingStatsHtml({
        rankingRowCount: 4,
        rankingContributionSum: 10,
        programAdPts: 10,
      });
      expect(html.match(/nl-north-star-ad-stats__row/g)).toHaveLength(2);
      expect(html.match(/<dt>/g)).toHaveLength(2);
      expect(html.match(/<dd>/g)).toHaveLength(2);
    });

    it('件数サフィックスは全角かっこで1つだけ含まれる', () => {
      const html = buildNorthStarAdRankingStatsHtml({
        rankingRowCount: 7,
        rankingContributionSum: 10,
        programAdPts: 10,
      });
      expect(html).toContain('<span class="nl-north-star-ad-stats__suffix">（7件）</span>');
      expect(html.match(/nl-north-star-ad-stats__suffix/g)).toHaveLength(1);
    });

    it('同じ入力では常に同じ文字列を返す', () => {
      const opts = {
        rankingRowCount: '3.9',
        rankingContributionSum: 999.9,
        programAdPts: 12.5,
      };
      const first = buildNorthStarAdRankingStatsHtml(opts);
      const second = buildNorthStarAdRankingStatsHtml(opts);
      expect(first).toBe(second);
      expect(first).toBe(expectedHtml({ programTxt: '12.5', sumTxt: '999', n: 3 }));
    });
  });
});