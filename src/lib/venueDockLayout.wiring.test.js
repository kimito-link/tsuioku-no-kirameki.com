import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * 会場はタイトルと応援者トップを先に出し、操作と発言欄は箱の下に置く。
 * 「ほか N件」は .nlsb-header のまま（操作の箱）なので、しまった数字も下に残る。
 */
const src = readFileSync(path.resolve('src/extension/venueBar.js'), 'utf8');
const dock = readFileSync(path.resolve('src/extension/venueDockLayout.js'), 'utf8');
const compose = readFileSync(path.resolve('src/lib/venueComposeBox.js'), 'utf8');

describe('会場の操作は下、席は上', () => {
  it('タイトル、応援者トップ、席、操作、発言欄の順', () => {
    expect(dock).toContain('grid-area: top');
    expect(src).toContain('grid-area: dock');
    expect(src).toContain('"top"\n      "seats"\n      "dock"\n      "compose"');
    expect(dock).toContain('parts.seating.append(toprow, parts.seatsHost, ...parts.scrollBits.filter((n) => !isTopBtn(n)), parts.header, ...(parts.composeBox ? [parts.composeBox] : []));');
    expect(dock).toContain('parts.header.prepend(topBtn);');
    expect(dock).toContain('toprow.append(parts.title, parts.topBar, ...(parts.close ? [parts.close] : []));');
    expect(src).toContain('placeVenueDock({ seating, close, title, topBar, seatsHost, scrollBits: wireVenueKeyScroll(seatsHost), header, composeBox })');
    expect(src).toContain('header.append(headerRight, headerFold.el, statStrip.el)');
    expect(src).not.toContain('order:-1');
    expect(compose).not.toContain('order:-1');
  });

  it('ボタン列は左から並べ、箱の高さの上限は変えない', () => {
    const right = src.slice(src.indexOf('  .nlsb-header-right {'), src.indexOf('\n  }\n', src.indexOf('  .nlsb-header-right {')));
    expect(right).toContain('justify-content: flex-start;');
    expect(right).toContain('flex-wrap: wrap;');
    expect(src).toContain('max-height: var(--nlsb-venue-max-h,');
  });
});
