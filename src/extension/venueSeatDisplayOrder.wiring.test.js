/**
 * venueSeatDisplayOrder.wiring — 会場の席の見える並びを固定する配線(v0.1.2299)。
 * 並びの決まり自体は venueViewport.test.js(stabilizeVenueDisplayOrder)が固定済み。
 * ここでは venueBar が (1) サムネ持ち優先の後に固定を通す (2) 配信が替わったら記憶を捨てる、をソース走査で固定する。
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const venueSrc = fs.readFileSync(path.join(here, 'venueBar.js'), 'utf8');

describe('venueSeatDisplayOrder.wiring(会場の席を途中でずらさない)', () => {
  it('見える席はサムネ持ち優先の後に stabilizeVenueDisplayOrder を通す', () => {
    expect(venueSrc).toMatch(/const visibleSeats = stabilizeVenueDisplayOrder\(\s*partitionThumbnailFirst\(visibleSeatsRaw, seatHasRealThumb\),\s*seatDisplayOrder,/);
  });

  it('配信が替わったら並びの記憶を新しくする', () => {
    const idx = venueSrc.indexOf('const resetVenueForLive = (liveId) => {');
    expect(idx).toBeGreaterThan(-1);
    expect(venueSrc.slice(idx, idx + 1200)).toContain('seatDisplayOrder = { seq: 0, pos: new Map() };');
  });
});
