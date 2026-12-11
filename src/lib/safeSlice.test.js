import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { safeSlice } from './htmlText.js';
import { truncateUiTitle } from './popupContextBarModel.js';
import { detectCommentSilenceZones } from './commentSilenceZones.js';

/** 半分だけの絵文字(ひとりぼっちのサロゲート)が無いか */
const hasLoneSurrogate = (s) => /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/.test(s);

describe('safeSlice: 絵文字の途中で切らない', () => {
  it('ふつうの文字は slice と同じ', () => {
    expect(safeSlice('あいうえお', 3)).toBe('あいう');
    expect(safeSlice('abc', 10)).toBe('abc');
    expect(safeSlice(null, 3)).toBe('');
  });

  it('切れ目が絵文字の真ん中なら、1つ手前で切る', () => {
    const s = `${'a'.repeat(59)}🎉おめでとう`;
    expect(s.slice(0, 60)).not.toBe(safeSlice(s, 60));
    expect(hasLoneSurrogate(safeSlice(s, 60))).toBe(false);
    expect(safeSlice(s, 60)).toBe('a'.repeat(59));
    expect(safeSlice(s, 61)).toBe(`${'a'.repeat(59)}🎉`);
  });
});

describe('画面に出す短い文で、絵文字が化けない', () => {
  it('ポップアップの題名', () => {
    const t = truncateUiTitle(`${'あ'.repeat(40)}🎉🎉🎉`, 42);
    expect(hasLoneSurrogate(t)).toBe(false);
  });
});

describe('沈黙の前後のコメントで、絵文字が化けない', () => {
  it('60文字目が絵文字でも半分にしない', () => {
    const text = `${'あ'.repeat(59)}🎉おわり`;
    const zones = detectCommentSilenceZones([
      { capturedAt: 1_000_000, text },
      { capturedAt: 1_000_000 + 120_000, text },
    ]);
    expect(zones).toHaveLength(1);
    expect(hasLoneSurrogate(zones[0].beforeText)).toBe(false);
    expect(hasLoneSurrogate(zones[0].afterText)).toBe(false);
  });
});

// 利用者に見える短い文を切っているところは、safeSlice を使う(slice(0, n) に戻さない)
const here = dirname(fileURLToPath(import.meta.url));
describe('見える文を切るところは safeSlice を使う', () => {
  const sites = [
    ['userRooms.js', /row\.lastText = .*safeSlice\(text, 60\)/],
    ['venueHoverCard.js', /safeSlice\(rawLastText, HOVER_LAST_TEXT_MAX\)/],
    ['mangaBroadcastSummary.js', /safeSlice\(t, 58\)/],
    ['yukkuriBroadcastSummary.js', /safeSlice\(t, 58\)/],
    ['supportGrowthInsights.js', /safeSlice\(t, 47\)/],
    ['videoVenueGrid.js', /text: safeSlice\(/],
  ];
  for (const [file, re] of sites) {
    it(file, () => {
      expect(readFileSync(join(here, file), 'utf8')).toMatch(re);
    });
  }
});
