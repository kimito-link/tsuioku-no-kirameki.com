import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EMOTION_TONE_CSS } from '../lib/commentEmotionHeatmap.js';

const src = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
/** selector で始まる CSS ブロックの中身を全部つなぐ */
const blocks = (css, selector) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, sel]) => sel.replace(/\/\*[\s\S]*?\*\//g, '').trim().endsWith(selector))
    .map(([, , body]) => body)
    .join(';');

// 2027-01-01(りんく「コメントの文章が全部でなことがあるようだ」): 灰の吹き出しが1行の「…」に切れていた
describe('会場の吹き出しはコメントを途中で切らない', () => {
  it('動画・録画の席: 切り捨てず、長い文は吹き出しの中で送れる', () => {
    const css = src('./venueVideoGrid.js');
    for (const sel of ['.nlsb-vgrid-text', '.nlsb-vgrid-bubble.nl-emotion-compact .nlsb-vgrid-text']) {
      expect(blocks(css, sel)).not.toMatch(/line-clamp|nowrap|ellipsis/);
    }
    expect(blocks(css, '.nlsb-vgrid-text')).toContain('overflow-y: auto');
  });
  it('ライブの吹き出し: 灰でも1行にせず、6行まで出す', () => {
    const bar = src('./venueBar.js');
    expect(blocks(bar, '.nlsb-bubble-text')).toContain('-webkit-line-clamp: 6');
    expect(blocks(EMOTION_TONE_CSS, '.nlsb-bubble.nl-emotion-compact .nlsb-bubble-text')).not.toMatch(/nowrap|ellipsis/);
  });
});
