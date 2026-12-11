import { describe, expect, it } from 'vitest';
import { buildCommenterFollowCsvText } from './commenterFollowAnalytics.js';
import { buildCommenterFollowAnalyticsSectionHtml } from './marketingChartsHtml.js';

const NAMES = ['=HYPERLINK("http://x","押して")', '+1', '-a', '@SUM(A1)'];

describe('応援者 CSV: 表示名が式として動かない', () => {
  it('lib の CSV は「=」「+」「-」「@」で始まる名前の頭に「\'」を足す', () => {
    const csv = buildCommenterFollowCsvText(
      NAMES.map((nickname, i) => ({ userId: String(10 + i), nickname, count: 1 })),
      { includeBom: false }
    );
    const lines = csv.split('\r\n').slice(1);
    expect(lines[0]).toContain(`"'=HYPERLINK(""http://x"",""押して"")"`);
    expect(lines[1]).toContain(",'+1,");
    expect(lines[2]).toContain(",'-a,");
    expect(lines[3]).toContain(",'@SUM(A1),");
  });

  it('ふつうの名前と数字はそのまま', () => {
    const csv = buildCommenterFollowCsvText([{ userId: '10', nickname: 'りんく', count: 3 }], {
      includeBom: false
    });
    expect(csv.split('\r\n')[1].startsWith('10,りんく,3,')).toBe(true);
  });

  it('レポートの「CSV をダウンロード」ボタンも同じように守る', () => {
    const html = buildCommenterFollowAnalyticsSectionHtml(
      { allNumericCommenters: [{ userId: '10', nickname: 'a', count: 1 }] },
      {}
    );
    const m = html.match(/function csvCell\(value\)\{[\s\S]*?\n {2}\}/);
    expect(m).toBeTruthy();
    const csvCell = new Function(`${m[0]}; return csvCell;`)();
    expect(csvCell('=1+1')).toBe("'=1+1");
    expect(csvCell('@x')).toBe("'@x");
    expect(csvCell('-5')).toBe('-5');
    expect(csvCell('りんく')).toBe('りんく');
    expect(csvCell('a,b')).toBe('"a,b"');
  });
});
