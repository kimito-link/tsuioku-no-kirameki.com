import { describe, it, expect } from 'vitest';
import {
  resolveHtmlReportBuildTimeoutMs,
  exportWaitLinesForKind,
  EXPORT_WAIT_LINES_HTML,
  EXPORT_WAIT_LINES_MARKETING
} from './exportWaitNarration.js';

describe('resolveHtmlReportBuildTimeoutMs', () => {
  describe('基本値と件数の境目 2500 / 2501', () => {
    it('0件は 90000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(0)).toBe(90_000);
    });

    it('1件は 90000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(1)).toBe(90_000);
    });

    it('2499件は 90000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(2499)).toBe(90_000);
    });

    it('2500件ちょうどは 90000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(2500)).toBe(90_000);
    });

    it('2501件は 90000 + 1 * 12 = 90012 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(2501)).toBe(90_012);
    });

    it('2502件は 90000 + 2 * 12 = 90024 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(2502)).toBe(90_024);
    });

    it('2600件は 90000 + 100 * 12 = 91200 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(2600)).toBe(91_200);
    });

    it('5000件は 90000 + 2500 * 12 = 120000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(5000)).toBe(120_000);
    });

    it('10000件は 90000 + 7500 * 12 = 180000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(10_000)).toBe(180_000);
    });
  });

  describe('上限 300000 に届く件数と巨大な値', () => {
    it('19999件は 90000 + 17499 * 12 = 299988 で上限未満', () => {
      expect(resolveHtmlReportBuildTimeoutMs(19_999)).toBe(299_988);
    });

    it('20000件は 90000 + 17500 * 12 = 300000 で上限ちょうど', () => {
      expect(resolveHtmlReportBuildTimeoutMs(20_000)).toBe(300_000);
    });

    it('20001件は計算上 300012 になるが上限 300000 に丸められる', () => {
      expect(resolveHtmlReportBuildTimeoutMs(20_001)).toBe(300_000);
    });

    it('100000件は上限 300000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(100_000)).toBe(300_000);
    });

    it('1000000件は上限 300000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(1_000_000)).toBe(300_000);
    });

    it('Number.MAX_SAFE_INTEGER でも上限 300000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(Number.MAX_SAFE_INTEGER)).toBe(300_000);
    });

    it('1e15 でも上限 300000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(1e15)).toBe(300_000);
    });

    it('Infinity は上限 300000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(Infinity)).toBe(300_000);
    });
  });

  describe('負数・小数・特殊な数値', () => {
    it('-1 は 0 に丸められて 90000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(-1)).toBe(90_000);
    });

    it('-2501 は 90000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(-2501)).toBe(90_000);
    });

    it('-Infinity は 90000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(-Infinity)).toBe(90_000);
    });

    it('-0 は 90000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(-0)).toBe(90_000);
    });

    it('0.5 は 2500 以下なので 90000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(0.5)).toBe(90_000);
    });

    it('2500.1 は floor(0.1 * 12) = 1 により 90001 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(2500.1)).toBe(90_001);
    });

    it('2500.9 は floor(0.9 * 12) = 10 により 90010 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(2500.9)).toBe(90_010);
    });

    it('2501.5 は floor(1.5 * 12) = 18 により 90018 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(2501.5)).toBe(90_018);
    });

    it('2501.9 は floor(1.9 * 12) = 22 により 90022 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(2501.9)).toBe(90_022);
    });

    it('NaN は 0 扱いで 90000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(NaN)).toBe(90_000);
    });
  });

  describe('null / undefined / 空文字 / 文字列 / その他の型', () => {
    it('null は 90000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(null)).toBe(90_000);
    });

    it('undefined は 90000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(undefined)).toBe(90_000);
    });

    it('引数なしは 90000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs()).toBe(90_000);
    });

    it("空文字 '' は 90000 を返す", () => {
      expect(resolveHtmlReportBuildTimeoutMs('')).toBe(90_000);
    });

    it("空白だけの文字列 '   ' は 90000 を返す", () => {
      expect(resolveHtmlReportBuildTimeoutMs('   ')).toBe(90_000);
    });

    it("数値文字列 '2500' は 90000 を返す", () => {
      expect(resolveHtmlReportBuildTimeoutMs('2500')).toBe(90_000);
    });

    it("数値文字列 '2501' は 90012 を返す", () => {
      expect(resolveHtmlReportBuildTimeoutMs('2501')).toBe(90_012);
    });

    it("前後に空白のある数値文字列 '  2501  ' は 90012 を返す", () => {
      expect(resolveHtmlReportBuildTimeoutMs('  2501  ')).toBe(90_012);
    });

    it("数値文字列 '20000' は上限 300000 を返す", () => {
      expect(resolveHtmlReportBuildTimeoutMs('20000')).toBe(300_000);
    });

    it("数値文字列 '-100' は 90000 を返す", () => {
      expect(resolveHtmlReportBuildTimeoutMs('-100')).toBe(90_000);
    });

    it("数値でない文字列 'dummy-text-001' は 90000 を返す", () => {
      expect(resolveHtmlReportBuildTimeoutMs('dummy-text-001')).toBe(90_000);
    });

    it('true は 1 扱いで 90000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(true)).toBe(90_000);
    });

    it('false は 0 扱いで 90000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(false)).toBe(90_000);
    });

    it('空配列 [] は 0 扱いで 90000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs([])).toBe(90_000);
    });

    it('要素1つの配列 [2501] は 90012 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs([2501])).toBe(90_012);
    });

    it('空オブジェクト {} は NaN 扱いで 90000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs({})).toBe(90_000);
    });

    it('BigInt 2501n は 90012 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(2501n)).toBe(90_012);
    });

    it('BigInt 20000n は上限 300000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs(20000n)).toBe(300_000);
    });
  });

  describe('全角文字・絵文字を含む入力', () => {
    it("全角数字 '２５０１' は Number 変換で NaN になり 90000 を返す", () => {
      expect(resolveHtmlReportBuildTimeoutMs('２５０１')).toBe(90_000);
    });

    it("全角文字列 'テスト００１' は 90000 を返す", () => {
      expect(resolveHtmlReportBuildTimeoutMs('テスト００１')).toBe(90_000);
    });

    it("絵文字だけの文字列 '🎉🎉🎉' は 90000 を返す", () => {
      expect(resolveHtmlReportBuildTimeoutMs('🎉🎉🎉')).toBe(90_000);
    });

    it("数字と絵文字の混在 '2501🎉' は 90000 を返す", () => {
      expect(resolveHtmlReportBuildTimeoutMs('2501🎉')).toBe(90_000);
    });

    it("絵文字と数字の混在 '🎉2501' は 90000 を返す", () => {
      expect(resolveHtmlReportBuildTimeoutMs('🎉2501')).toBe(90_000);
    });

    it('長い絵文字文字列でも 90000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs('🧪'.repeat(1000))).toBe(90_000);
    });

    it('長い全角文字列でも 90000 を返す', () => {
      expect(resolveHtmlReportBuildTimeoutMs('あ'.repeat(1000))).toBe(90_000);
    });
  });

  describe('返り値の性質', () => {
    it('常に有限の数値を返す（Infinity 入力時も含む）', () => {
      for (const input of [0, 2500, 2501, 20000, Infinity, NaN, null, undefined, '']) {
        const result = resolveHtmlReportBuildTimeoutMs(input);
        expect(typeof result).toBe('number');
        expect(Number.isFinite(result)).toBe(true);
      }
    });

    it('常に 90000 以上 300000 以下を返す', () => {
      for (const input of [-100, 0, 1, 2500, 2501, 5000, 19999, 20000, 999999]) {
        const result = resolveHtmlReportBuildTimeoutMs(input);
        expect(result).toBeGreaterThanOrEqual(90_000);
        expect(result).toBeLessThanOrEqual(300_000);
      }
    });

    it('常に整数を返す', () => {
      for (const input of [2500.1, 2500.9, 2501.5, 3333.33]) {
        expect(Number.isInteger(resolveHtmlReportBuildTimeoutMs(input))).toBe(true);
      }
    });
  });
});

describe('exportWaitLinesForKind', () => {
  describe("kind が 'marketing' のとき", () => {
    it('EXPORT_WAIT_LINES_MARKETING そのものを返す', () => {
      expect(exportWaitLinesForKind('marketing')).toBe(EXPORT_WAIT_LINES_MARKETING);
    });

    it('EXPORT_WAIT_LINES_HTML とは異なる参照を返す', () => {
      expect(exportWaitLinesForKind('marketing')).not.toBe(EXPORT_WAIT_LINES_HTML);
    });

    it('6件のセリフを返す', () => {
      expect(exportWaitLinesForKind('marketing')).toHaveLength(6);
    });
  });

  describe("kind が 'marketing' 以外のときは HTML 用を返す", () => {
    it("'html' は EXPORT_WAIT_LINES_HTML を返す", () => {
      expect(exportWaitLinesForKind('html')).toBe(EXPORT_WAIT_LINES_HTML);
    });

    it('undefined は EXPORT_WAIT_LINES_HTML を返す', () => {
      expect(exportWaitLinesForKind(undefined)).toBe(EXPORT_WAIT_LINES_HTML);
    });

    it('引数なしは EXPORT_WAIT_LINES_HTML を返す', () => {
      expect(exportWaitLinesForKind()).toBe(EXPORT_WAIT_LINES_HTML);
    });

    it('null は EXPORT_WAIT_LINES_HTML を返す', () => {
      expect(exportWaitLinesForKind(null)).toBe(EXPORT_WAIT_LINES_HTML);
    });

    it("空文字 '' は EXPORT_WAIT_LINES_HTML を返す", () => {
      expect(exportWaitLinesForKind('')).toBe(EXPORT_WAIT_LINES_HTML);
    });

    it("大文字 'MARKETING' は厳密一致しないため HTML 用を返す", () => {
      expect(exportWaitLinesForKind('MARKETING')).toBe(EXPORT_WAIT_LINES_HTML);
    });

    it("先頭大文字 'Marketing' は HTML 用を返す", () => {
      expect(exportWaitLinesForKind('Marketing')).toBe(EXPORT_WAIT_LINES_HTML);
    });

    it("前空白付き ' marketing' は HTML 用を返す", () => {
      expect(exportWaitLinesForKind(' marketing')).toBe(EXPORT_WAIT_LINES_HTML);
    });

    it("後空白付き 'marketing ' は HTML 用を返す", () => {
      expect(exportWaitLinesForKind('marketing ')).toBe(EXPORT_WAIT_LINES_HTML);
    });

    it("改行付き 'marketing\\n' は HTML 用を返す", () => {
      expect(exportWaitLinesForKind('marketing\n')).toBe(EXPORT_WAIT_LINES_HTML);
    });

    it("似た文字列 'marketings' は HTML 用を返す", () => {
      expect(exportWaitLinesForKind('marketings')).toBe(EXPORT_WAIT_LINES_HTML);
    });

    it("似た文字列 'marketin' は HTML 用を返す", () => {
      expect(exportWaitLinesForKind('marketin')).toBe(EXPORT_WAIT_LINES_HTML);
    });

    it("全角文字列 'ｍａｒｋｅｔｉｎｇ' は HTML 用を返す", () => {
      expect(exportWaitLinesForKind('ｍａｒｋｅｔｉｎｇ')).toBe(EXPORT_WAIT_LINES_HTML);
    });

    it("日本語文字列 'マーケティング' は HTML 用を返す", () => {
      expect(exportWaitLinesForKind('マーケティング')).toBe(EXPORT_WAIT_LINES_HTML);
    });

    it("絵文字 '🎉' は HTML 用を返す", () => {
      expect(exportWaitLinesForKind('🎉')).toBe(EXPORT_WAIT_LINES_HTML);
    });

    it("絵文字付き 'marketing🎉' は HTML 用を返す", () => {
      expect(exportWaitLinesForKind('marketing🎉')).toBe(EXPORT_WAIT_LINES_HTML);
    });

    it('数値 0 は HTML 用を返す', () => {
      expect(exportWaitLinesForKind(0)).toBe(EXPORT_WAIT_LINES_HTML);
    });

    it('数値 1 は HTML 用を返す', () => {
      expect(exportWaitLinesForKind(1)).toBe(EXPORT_WAIT_LINES_HTML);
    });

    it('true は HTML 用を返す', () => {
      expect(exportWaitLinesForKind(true)).toBe(EXPORT_WAIT_LINES_HTML);
    });

    it('false は HTML 用を返す', () => {
      expect(exportWaitLinesForKind(false)).toBe(EXPORT_WAIT_LINES_HTML);
    });

    it('NaN は HTML 用を返す', () => {
      expect(exportWaitLinesForKind(NaN)).toBe(EXPORT_WAIT_LINES_HTML);
    });

    it("配列 ['marketing'] は文字列ではないため HTML 用を返す", () => {
      expect(exportWaitLinesForKind(['marketing'])).toBe(EXPORT_WAIT_LINES_HTML);
    });

    it("オブジェクト { kind: 'marketing' } は HTML 用を返す", () => {
      expect(exportWaitLinesForKind({ kind: 'marketing' })).toBe(EXPORT_WAIT_LINES_HTML);
    });
  });

  describe('返される配列が凍結されていること', () => {
    it('HTML 用の配列は凍結されている', () => {
      expect(Object.isFrozen(exportWaitLinesForKind('html'))).toBe(true);
      expect(Object.isFrozen(EXPORT_WAIT_LINES_HTML)).toBe(true);
    });

    it('マーケ用の配列は凍結されている', () => {
      expect(Object.isFrozen(exportWaitLinesForKind('marketing'))).toBe(true);
      expect(Object.isFrozen(EXPORT_WAIT_LINES_MARKETING)).toBe(true);
    });

    it('HTML 用の各要素も凍結されている', () => {
      for (const line of exportWaitLinesForKind('html')) {
        expect(Object.isFrozen(line)).toBe(true);
      }
    });

    it('マーケ用の各要素も凍結されている', () => {
      for (const line of exportWaitLinesForKind('marketing')) {
        expect(Object.isFrozen(line)).toBe(true);
      }
    });

    it('凍結された HTML 用配列への push は TypeError になる', () => {
      const lines = exportWaitLinesForKind('html');
      expect(() => {
        lines.push({ who: 'link', name: 'dummy-name-001', text: 'dummy-text-001' });
      }).toThrow(TypeError);
      expect(lines).toHaveLength(6);
    });

    it('凍結されたマーケ用配列への push は TypeError になる', () => {
      const lines = exportWaitLinesForKind('marketing');
      expect(() => {
        lines.push({ who: 'link', name: 'dummy-name-002', text: 'dummy-text-002' });
      }).toThrow(TypeError);
      expect(lines).toHaveLength(6);
    });

    it('凍結された要素への代入は TypeError になる', () => {
      const line = exportWaitLinesForKind('html')[0];
      expect(() => {
        line.text = 'dummy-text-changed';
      }).toThrow(TypeError);
    });
  });

  describe('セリフ配列の構造', () => {
    it('HTML 用は who が link / konta / tanunee の順で繰り返される', () => {
      expect(exportWaitLinesForKind('html').map((line) => line.who)).toEqual([
        'link',
        'konta',
        'tanunee',
        'link',
        'konta',
        'tanunee'
      ]);
    });

    it('マーケ用は who が link / konta / tanunee の順で繰り返される', () => {
      expect(exportWaitLinesForKind('marketing').map((line) => line.who)).toEqual([
        'link',
        'konta',
        'tanunee',
        'link',
        'konta',
        'tanunee'
      ]);
    });

    it('HTML 用は name が who に対応する表示名になっている', () => {
      expect(exportWaitLinesForKind('html').map((line) => line.name)).toEqual([
        'りんく',
        'こん太',
        'たぬ姉',
        'りんく',
        'こん太',
        'たぬ姉'
      ]);
    });

    it('マーケ用は name が who に対応する表示名になっている', () => {
      expect(exportWaitLinesForKind('marketing').map((line) => line.name)).toEqual([
        'りんく',
        'こん太',
        'たぬ姉',
        'りんく',
        'こん太',
        'たぬ姉'
      ]);
    });

    it('全要素が who / name / text の文字列プロパティを持つ', () => {
      for (const kind of ['html', 'marketing']) {
        for (const line of exportWaitLinesForKind(kind)) {
          expect(typeof line.who).toBe('string');
          expect(typeof line.name).toBe('string');
          expect(line.name.length).toBeGreaterThan(0);
          expect(typeof line.text).toBe('string');
          expect(line.text.length).toBeGreaterThan(0);
        }
      }
    });

    it('HTML 用とマーケ用では text の内容が異なる', () => {
      const htmlTexts = exportWaitLinesForKind('html').map((line) => line.text);
      const marketingTexts = exportWaitLinesForKind('marketing').map((line) => line.text);
      expect(marketingTexts).not.toEqual(htmlTexts);
    });

    it('同じ kind では毎回同じ参照を返す', () => {
      expect(exportWaitLinesForKind('html')).toBe(exportWaitLinesForKind('html'));
      expect(exportWaitLinesForKind('marketing')).toBe(exportWaitLinesForKind('marketing'));
      expect(exportWaitLinesForKind('unknown-kind-001')).toBe(exportWaitLinesForKind('html'));
    });
  });
});