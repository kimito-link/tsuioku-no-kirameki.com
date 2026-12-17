import { describe, expect, it } from 'vitest';
import { VENUE_DOCK_LAYOUT_CSS } from '../extension/venueDockLayout.js';

describe('会場の地は後ろのページの文字が透けない', () => {
  it('会場の箱の地を濃くする(全サービス共通の並べ方の CSS)', () => {
    expect(VENUE_DOCK_LAYOUT_CSS).toMatch(/\.nlsb-seating \{\s*background: rgb\(9 13 19 \/ 94%\);/);
  });
});
