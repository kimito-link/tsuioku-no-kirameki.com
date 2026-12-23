import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * 会場はタイトルと応援者トップを先に出し、操作と発言欄は箱の下に置く。
 * 並びは venueDockLayout.extra.test.js、窓の幅とメニューは venueMenu.test.js が見る。
 */
const src = readFileSync(path.resolve('src/extension/venueBar.js'), 'utf8');
const dock = readFileSync(path.resolve('src/extension/venueDockLayout.js'), 'utf8');
const compose = readFileSync(path.resolve('src/lib/venueComposeBox.js'), 'utf8');

describe('会場の操作は下、席は上', () => {
  it('会場は並べ方の正本を通し、数字の帯とボタンを自分では並べない', () => {
    expect(dock).toContain('"bar"\n      "top"\n      "seats"\n      "dock"\n      "compose"');
    expect(src).toContain('grid-area: dock');
    expect(src).toContain('scrollBits: wireVenueKeyScroll(seatsHost), header, composeBox, controls })');
    expect(src).not.toContain('order:-1');
    expect(compose).not.toContain('order:-1');
  });

  it('箱の高さの上限は変えない', () => {
    expect(src).toContain('max-height: var(--nlsb-venue-max-h,');
  });
});
