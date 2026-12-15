import { describe, expect, it } from 'vitest';
import { measureInProcess } from './video-surface-gate.mjs';

describe('video-surface-gate(振る舞い)', () => {
  it('全サービスのライブと動画で、記録・会場が 0 でなく、足すと増え、点滅は 0 回', () => {
    const r = measureInProcess();
    expect(r.videoSurfaceMiss).toBe(0);
    expect(r.videoScrollMiss).toBe(0);
    expect(r.marketingRepaints).toBe(0);
    expect(r.rows.length).toBe(20);
  });
});
