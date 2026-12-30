import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('フォロー一覧の控えは、同意がないときはレポートに入れない', () => {
  const src = readFileSync(new URL('./htmlReportDocument.js', import.meta.url), 'utf8');

  it('レポートに控えを付ける直前に、経路によらず同意がなければ控えと名前・アイコンを空にする', () => {
    const assign = src.indexOf('report.commenterFollowingListCache = followingListMap;');
    expect(assign).toBeGreaterThan(0);
    const before = src.slice(Math.max(0, assign - 600), assign);
    expect(before).toMatch(/if \(!\(await hasFollowTasteConsent\(\)\)\) {\s*for \(const uid of Object\.keys\(followingListMap\)\) delete followingListMap\[uid\];\s*report\.commonFolloweeProfiles = \{\};/);
  });
});
