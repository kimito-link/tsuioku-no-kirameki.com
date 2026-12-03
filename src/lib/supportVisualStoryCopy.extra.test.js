import { describe, it, expect } from 'vitest';
import {
  SUPPORT_VISUAL_DEV_MONITOR_SUMMARY_LABEL,
  STORY_SUPPORT_GROWTH_GAUGE_HELP,
  buildStoryUserLaneStackAriaLabel,
  buildStoryGaugeMeterLabelText,
} from './supportVisualStoryCopy.js';

const LANE_PREFIX = '最近の応援ユーザーサムネイル（りんく・こん太・たぬ姉の三段）合計';
const HELP = '記録した応援コメントの件数に応じて、下にアイコンが並びます（ホバーでプレビュー・クリックで詳細）。';
const ESC_HINT = 'Esc・外側クリックで詳細を閉じられます。';
const EMPTY_GAUGE = `応援コメントの記録がまだありません。${HELP}`;

describe('supportVisualStoryCopy constants', () => {
  it('SUPPORT_VISUAL_DEV_MONITOR_SUMMARY_LABEL は固定文言である', () => {
    expect(SUPPORT_VISUAL_DEV_MONITOR_SUMMARY_LABEL).toBe('詳しい状況（開発・切り分け用）');
  });

  it('STORY_SUPPORT_GROWTH_GAUGE_HELP は固定文言である', () => {
    expect(STORY_SUPPORT_GROWTH_GAUGE_HELP).toBe(HELP);
  });

  it('定数は文字列で空ではない', () => {
    expect(typeof SUPPORT_VISUAL_DEV_MONITOR_SUMMARY_LABEL).toBe('string');
    expect(SUPPORT_VISUAL_DEV_MONITOR_SUMMARY_LABEL.length).toBeGreaterThan(0);
    expect(typeof STORY_SUPPORT_GROWTH_GAUGE_HELP).toBe('string');
    expect(STORY_SUPPORT_GROWTH_GAUGE_HELP.length).toBeGreaterThan(0);
  });
});

describe('buildStoryUserLaneStackAriaLabel', () => {
  it('0 件は合計0件になる', () => {
    expect(buildStoryUserLaneStackAriaLabel(0)).toBe(`${LANE_PREFIX}0件`);
  });

  it('1 件は合計1件になる', () => {
    expect(buildStoryUserLaneStackAriaLabel(1)).toBe(`${LANE_PREFIX}1件`);
  });

  it('通常の整数をそのまま入れる', () => {
    expect(buildStoryUserLaneStackAriaLabel(12)).toBe(`${LANE_PREFIX}12件`);
    expect(buildStoryUserLaneStackAriaLabel(60)).toBe(`${LANE_PREFIX}60件`);
  });

  it('小数 7.8 は Math.floor で 7 になる', () => {
    expect(buildStoryUserLaneStackAriaLabel(7.8)).toBe(`${LANE_PREFIX}7件`);
  });

  it("文字列 '7.8' は Number 化して 7 になる", () => {
    expect(buildStoryUserLaneStackAriaLabel('7.8')).toBe(`${LANE_PREFIX}7件`);
  });

  it("数値文字列 '42' は 42 になる", () => {
    expect(buildStoryUserLaneStackAriaLabel('42')).toBe(`${LANE_PREFIX}42件`);
  });

  it('前後に空白のある数値文字列は数値として読まれる', () => {
    expect(buildStoryUserLaneStackAriaLabel('  12  ')).toBe(`${LANE_PREFIX}12件`);
  });

  it('0.9 は切り捨てで 0 になる', () => {
    expect(buildStoryUserLaneStackAriaLabel(0.9)).toBe(`${LANE_PREFIX}0件`);
  });

  it('1.9 は切り捨てで 1 になる', () => {
    expect(buildStoryUserLaneStackAriaLabel(1.9)).toBe(`${LANE_PREFIX}1件`);
  });

  it('負数は 0 に丸められる', () => {
    expect(buildStoryUserLaneStackAriaLabel(-3)).toBe(`${LANE_PREFIX}0件`);
    expect(buildStoryUserLaneStackAriaLabel(-0.5)).toBe(`${LANE_PREFIX}0件`);
    expect(buildStoryUserLaneStackAriaLabel(-100)).toBe(`${LANE_PREFIX}0件`);
  });

  it('NaN は 0 になる', () => {
    expect(buildStoryUserLaneStackAriaLabel(NaN)).toBe(`${LANE_PREFIX}0件`);
  });

  it('null は 0 になる', () => {
    expect(buildStoryUserLaneStackAriaLabel(null)).toBe(`${LANE_PREFIX}0件`);
  });

  it('undefined は 0 になる', () => {
    expect(buildStoryUserLaneStackAriaLabel(undefined)).toBe(`${LANE_PREFIX}0件`);
    expect(buildStoryUserLaneStackAriaLabel()).toBe(`${LANE_PREFIX}0件`);
  });

  it('空文字は 0 になる', () => {
    expect(buildStoryUserLaneStackAriaLabel('')).toBe(`${LANE_PREFIX}0件`);
    expect(buildStoryUserLaneStackAriaLabel('   ')).toBe(`${LANE_PREFIX}0件`);
  });

  it("非数値文字列 'abc' は 0 になる", () => {
    expect(buildStoryUserLaneStackAriaLabel('abc')).toBe(`${LANE_PREFIX}0件`);
    expect(buildStoryUserLaneStackAriaLabel('12abc')).toBe(`${LANE_PREFIX}0件`);
    expect(buildStoryUserLaneStackAriaLabel('件')).toBe(`${LANE_PREFIX}0件`);
  });

  it('全角数字は Number で NaN になるため 0 になる', () => {
    expect(buildStoryUserLaneStackAriaLabel('７')).toBe(`${LANE_PREFIX}0件`);
    expect(buildStoryUserLaneStackAriaLabel('１２３')).toBe(`${LANE_PREFIX}0件`);
    expect(buildStoryUserLaneStackAriaLabel('４２件')).toBe(`${LANE_PREFIX}0件`);
  });

  it('絵文字や記号だけの文字列は 0 になる', () => {
    expect(buildStoryUserLaneStackAriaLabel('😀')).toBe(`${LANE_PREFIX}0件`);
    expect(buildStoryUserLaneStackAriaLabel('😀😀😀')).toBe(`${LANE_PREFIX}0件`);
    expect(buildStoryUserLaneStackAriaLabel('🎉✨')).toBe(`${LANE_PREFIX}0件`);
  });

  it('オブジェクトや配列など異常な入力は 0 または Number 変換結果になる', () => {
    expect(buildStoryUserLaneStackAriaLabel({})).toBe(`${LANE_PREFIX}0件`);
    expect(buildStoryUserLaneStackAriaLabel([])).toBe(`${LANE_PREFIX}0件`);
    expect(buildStoryUserLaneStackAriaLabel([5])).toBe(`${LANE_PREFIX}5件`);
    expect(buildStoryUserLaneStackAriaLabel(false)).toBe(`${LANE_PREFIX}0件`);
    expect(buildStoryUserLaneStackAriaLabel(true)).toBe(`${LANE_PREFIX}1件`);
  });

  it('巨大な値は区切りなしでそのまま入る', () => {
    expect(buildStoryUserLaneStackAriaLabel(1234567)).toBe(`${LANE_PREFIX}1234567件`);
    expect(buildStoryUserLaneStackAriaLabel(1000)).toBe(`${LANE_PREFIX}1000件`);
    expect(buildStoryUserLaneStackAriaLabel(999999999)).toBe(`${LANE_PREFIX}999999999件`);
  });

  it('指数表記の文字列は Number 変換される', () => {
    expect(buildStoryUserLaneStackAriaLabel('1e3')).toBe(`${LANE_PREFIX}1000件`);
  });

  it('16進数文字列は Number 変換される', () => {
    expect(buildStoryUserLaneStackAriaLabel('0x10')).toBe(`${LANE_PREFIX}16件`);
  });

  it('Infinity はそのまま文字列化される', () => {
    expect(buildStoryUserLaneStackAriaLabel(Infinity)).toBe(`${LANE_PREFIX}Infinity件`);
  });

  it('-Infinity は 0 に丸められる', () => {
    expect(buildStoryUserLaneStackAriaLabel(-Infinity)).toBe(`${LANE_PREFIX}0件`);
  });
});

describe('buildStoryGaugeMeterLabelText', () => {
  it('0 件は未記録文言になり Esc 案内は付かない', () => {
    const result = buildStoryGaugeMeterLabelText(0);
    expect(result).toBe(EMPTY_GAUGE);
    expect(result).not.toContain(ESC_HINT);
    expect(result).not.toContain('Esc');
  });

  it('負数は未記録文言になる', () => {
    expect(buildStoryGaugeMeterLabelText(-1)).toBe(EMPTY_GAUGE);
    expect(buildStoryGaugeMeterLabelText(-100)).toBe(EMPTY_GAUGE);
    expect(buildStoryGaugeMeterLabelText(-0.5)).toBe(EMPTY_GAUGE);
  });

  it('NaN は未記録文言になる', () => {
    expect(buildStoryGaugeMeterLabelText(NaN)).toBe(EMPTY_GAUGE);
  });

  it('null は未記録文言になる', () => {
    expect(buildStoryGaugeMeterLabelText(null)).toBe(EMPTY_GAUGE);
  });

  it('undefined は未記録文言になる', () => {
    expect(buildStoryGaugeMeterLabelText(undefined)).toBe(EMPTY_GAUGE);
    expect(buildStoryGaugeMeterLabelText()).toBe(EMPTY_GAUGE);
  });

  it('空文字は未記録文言になる', () => {
    expect(buildStoryGaugeMeterLabelText('')).toBe(EMPTY_GAUGE);
    expect(buildStoryGaugeMeterLabelText('   ')).toBe(EMPTY_GAUGE);
  });

  it("非数値文字列 'abc' は未記録文言になる", () => {
    expect(buildStoryGaugeMeterLabelText('abc')).toBe(EMPTY_GAUGE);
    expect(buildStoryGaugeMeterLabelText('12abc')).toBe(EMPTY_GAUGE);
  });

  it('0.9 は切り捨てで 0 になり未記録文言になる', () => {
    const result = buildStoryGaugeMeterLabelText(0.9);
    expect(result).toBe(EMPTY_GAUGE);
    expect(result).not.toContain(ESC_HINT);
  });

  it('全角数字は NaN として未記録文言になる', () => {
    expect(buildStoryGaugeMeterLabelText('７')).toBe(EMPTY_GAUGE);
    expect(buildStoryGaugeMeterLabelText('１２３４')).toBe(EMPTY_GAUGE);
  });

  it('絵文字だけの文字列は未記録文言になる', () => {
    expect(buildStoryGaugeMeterLabelText('😀')).toBe(EMPTY_GAUGE);
    expect(buildStoryGaugeMeterLabelText('🎉')).toBe(EMPTY_GAUGE);
  });

  it('オブジェクトは未記録文言になる', () => {
    expect(buildStoryGaugeMeterLabelText({})).toBe(EMPTY_GAUGE);
    expect(buildStoryGaugeMeterLabelText([])).toBe(EMPTY_GAUGE);
    expect(buildStoryGaugeMeterLabelText(false)).toBe(EMPTY_GAUGE);
  });

  it('1 件は記録あり文言に HELP と Esc 案内が付く', () => {
    expect(buildStoryGaugeMeterLabelText(1)).toBe(
      `いま 1 件記録しています。${HELP}${ESC_HINT}`,
    );
  });

  it('1.9 は切り捨てで 1 件になる', () => {
    expect(buildStoryGaugeMeterLabelText(1.9)).toBe(
      `いま 1 件記録しています。${HELP}${ESC_HINT}`,
    );
  });

  it("文字列 '7.8' は 7 件になる", () => {
    expect(buildStoryGaugeMeterLabelText('7.8')).toBe(
      `いま 7 件記録しています。${HELP}${ESC_HINT}`,
    );
  });

  it('true は 1 件として扱われる', () => {
    expect(buildStoryGaugeMeterLabelText(true)).toBe(
      `いま 1 件記録しています。${HELP}${ESC_HINT}`,
    );
    expect(buildStoryGaugeMeterLabelText([5])).toBe(
      `いま 5 件記録しています。${HELP}${ESC_HINT}`,
    );
  });

  it('1234.9 は切り捨てて 1,234 とカンマ区切りになる', () => {
    expect(buildStoryGaugeMeterLabelText(1234.9)).toBe(
      `いま 1,234 件記録しています。${HELP}${ESC_HINT}`,
    );
  });

  it('1000 は 1,000 とカンマ区切りになる', () => {
    expect(buildStoryGaugeMeterLabelText(1000)).toBe(
      `いま 1,000 件記録しています。${HELP}${ESC_HINT}`,
    );
  });

  it('999 はカンマなしで表示される', () => {
    expect(buildStoryGaugeMeterLabelText(999)).toBe(
      `いま 999 件記録しています。${HELP}${ESC_HINT}`,
    );
  });

  it('巨大な値は ja-JP のカンマ区切りになる', () => {
    expect(buildStoryGaugeMeterLabelText(1234567)).toBe(
      `いま 1,234,567 件記録しています。${HELP}${ESC_HINT}`,
    );
    expect(buildStoryGaugeMeterLabelText(1234567890)).toBe(
      `いま 1,234,567,890 件記録しています。${HELP}${ESC_HINT}`,
    );
    expect(buildStoryGaugeMeterLabelText(999999999)).toBe(
      `いま 999,999,999 件記録しています。${HELP}${ESC_HINT}`,
    );
  });

  it('記録あり文言には HELP と Esc 案内がこの順で含まれる', () => {
    const result = buildStoryGaugeMeterLabelText(3);
    expect(result).toContain(HELP);
    expect(result).toContain(ESC_HINT);
    expect(result.indexOf(HELP)).toBeLessThan(result.indexOf(ESC_HINT));
    expect(result.endsWith(ESC_HINT)).toBe(true);
  });

  it('未記録文言には HELP は含まれるが Esc 案内は含まれない', () => {
    const result = buildStoryGaugeMeterLabelText(0);
    expect(result).toContain(HELP);
    expect(result.endsWith(HELP)).toBe(true);
  });
});