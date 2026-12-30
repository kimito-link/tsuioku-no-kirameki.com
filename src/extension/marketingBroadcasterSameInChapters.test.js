import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// 同じファイルの中で、マーケの集計・メディアキット・コメント記録の章が同じ配信者を本人として外す。
describe('マーケ分析レポートの章ごとの配信者', () => {
  const src = readFileSync(new URL('./marketing-export-entry.js', import.meta.url), 'utf8');

  it('メディアキットへ、記録の行も見て決めた配信者を渡す', () => {
    const at = src.indexOf('buildMediaKitDocument({');
    expect(at).toBeGreaterThan(0);
    const body = src.slice(at, src.indexOf('}),', at));
    expect(body).toContain("broadcasterUserId: reportBroadcasterUid || String(snapshot?.broadcasterUserId || '').trim()");
  });

  it('コメント記録の章へ、記録の行も見て決めた配信者を渡す', () => {
    const at = src.indexOf('buildHtmlReportDocument(\n');
    expect(at).toBeGreaterThan(0);
    const body = src.slice(at, src.indexOf('resolveHtmlReportBuildTimeoutMs', at));
    expect(body).toContain('snapshotForHtmlReport,');
    expect(body).toContain('buildHtmlReportDeps(snapshotForHtmlReport)');
    expect(src).toMatch(/broadcasterUserId: reportBroadcasterUid \}\n\s*: snapshot;/);
  });
});
