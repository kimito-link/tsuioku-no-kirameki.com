/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { createVenueHeaderFold, VENUE_HEADER_EXTRAS_OPEN_CLASS } from './venueHeaderFold.js';

// 2026-12-17 りんく: 「ほか」を下の発言欄(または発言欄の無いページの帯)へ移しても、開くと数字の段が出ること
describe('「ほか」が数字の段の外にあっても開け閉めできる', () => {
  for (const where of ['nlsb-compose', 'nlsb-foldbar']) {
    it(where + ' の中から数字の段を開き、件数も数える', () => {
      document.body.innerHTML = '<div class="nlsb-seating"><div class="nlsb-header"><div class="nlsb-stat-strip"><span class="nlsb-stat">a</span><span class="nlsb-stat">b</span></div></div><div class="' + where + '"></div></div>';
      const fold = createVenueHeaderFold(document);
      document.querySelector('.' + where)?.append(fold.el);
      fold.el.click();
      const header = document.querySelector('.nlsb-header');
      const seating = document.querySelector('.nlsb-seating');
      expect(header?.classList.contains(VENUE_HEADER_EXTRAS_OPEN_CLASS)).toBe(true);
      expect(seating?.classList.contains(VENUE_HEADER_EXTRAS_OPEN_CLASS)).toBe(true);
      expect(fold.el.textContent).toContain('2');
      fold.el.click();
      expect(header?.classList.contains(VENUE_HEADER_EXTRAS_OPEN_CLASS)).toBe(false);
    });
  }
});
