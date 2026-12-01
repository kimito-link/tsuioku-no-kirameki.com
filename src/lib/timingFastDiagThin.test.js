import { describe, expect, it } from 'vitest';
import { INGEST_TIMING } from './timingConstants.js';

describe('診断書き込みの間隔（間引き）', () => {
  it('見えているタブでも 3 秒に1回まで（診断画面の2秒の読みで、最大約3秒前の診断）', () => {
    expect(INGEST_TIMING.aiShareFastDiagVisibleMinIntervalMs).toBe(3000);
  });
  it('裏のタブの間隔より短い（見ているタブの診断の方が新しい）', () => {
    expect(INGEST_TIMING.aiShareFastDiagVisibleMinIntervalMs).toBeLessThan(INGEST_TIMING.aiShareFastDiagHiddenMinIntervalMs);
  });
});
