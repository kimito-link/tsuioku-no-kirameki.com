import { describe, expect, it } from 'vitest';
import { viewerRetentionBasisHtml } from './viewerRetentionSectionHtml.js';

function est(patch) {
  return {
    startSource: 'unknown',
    edgeWindowMs: 180_000,
    recordingNote: '',
    ...patch
  };
}

describe('viewerRetentionBasisHtml', () => {
  it('始まりの出どころと、端の窓の長さを文に入れる', () => {
    const program = viewerRetentionBasisHtml(est({ startSource: 'program' }));
    expect(program).toContain('番組の開始時刻');
    expect(program).toContain('3分');
    expect(program).toContain('ニコ生');

    const recording = viewerRetentionBasisHtml(est({
      startSource: 'recording',
      edgeWindowMs: 90 * 60_000,
      recordingNote: 'syn <note>'
    }));
    expect(recording).toContain('途中からの記録');
    expect(recording).toContain('1時間30分');
    expect(recording).toContain('syn &lt;note&gt;');
    expect(recording).not.toContain('syn <note>');
  });

  it('サービスごとの除外文があるときは、ニコ生の定型を出さない', () => {
    const html = viewerRetentionBasisHtml(est({}), { retentionExcludeNote: '  syn-exclude  ' });
    expect(html).toContain('この配信');
    expect(html).toContain('syn-exclude');
    expect(html).toContain('取れなかった');
    expect(html).not.toContain('好きな人が来場しました');
  });
});