import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (/** @type {string} */ rel) => readFileSync(path.join(here, rel), 'utf8');

describe('マーケ分析の「広告pt」は横の欄と同じ番組の広告pt', () => {
  it('書き出しは watch の値に加えて NDGR の広告pt を持つ視聴スナップショットを渡す(横の欄・状態ページと同じ順で決める)', () => {
    const src = read('marketing-export-entry.js');
    expect(src).toMatch(/buildMarketingDashboardHtmlAsync\(report, \{[\s\S]*?officialPointsSnapshot: snapshot,/);
  });

  it('総合サマリは resolveOfficialPoints(ポップアップの広告ランキング・状態ページの正本)で決める', () => {
    const src = read('../lib/marketingChartsHtml.js');
    expect(src).toContain("import { resolveSnapshotOfficialPoints } from './resolveOfficialPoints.js';");
    expect(src).toContain('nicoOfficialPoints = resolveSnapshotOfficialPoints(opts.officialPointsSnapshot, opts.officialEventDomBundle?.programStats)');
    expect(src).toContain('const programAdPoints = input.officialPoints.adPoints;');
  });
});
