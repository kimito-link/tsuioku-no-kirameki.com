import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { EMOTION_TONE_CSS } from '../lib/commentEmotionHeatmap.js';
import { VENUE_BUBBLE_TEXT_CSS } from '../lib/venueBubbleText.js';

const src = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
/** 本文の3種類(ライブ・動画/録画・返信)を指す CSS ブロックの中身 */
const textRules = (css) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, sel]) => /\.nlsb-(bubble-text|vgrid-text|vgrid-reply-text)\s*(,|$)/.test(sel.replace(/\/\*[\s\S]*?\*\//g, '').trim()))
    .map(([, , body]) => body)
    .join(';');

// 2027-01-01(りんく「コメントの文章が全部でなことがあるようだ」「コンポーネントしてかんがえたほうがいい」)
describe('会場の吹き出し本文は共通部品1つで決める', () => {
  it('共通部品: 1行固定も「…」も無く、ライブは6行まで、動画・録画は中を送れる', () => {
    expect(VENUE_BUBBLE_TEXT_CSS).not.toMatch(/nowrap|ellipsis/);
    expect(VENUE_BUBBLE_TEXT_CSS).toContain('-webkit-line-clamp: 6');
    expect(VENUE_BUBBLE_TEXT_CSS).toMatch(/\.nlsb-vgrid-text \{[^}]*overflow-y: auto/);
    expect(src('./venueBar.js')).toContain('${VENUE_BUBBLE_TEXT_CSS}');
  });
  it('各画面の CSS は本文の切り方を上書きしない', () => {
    for (const css of [src('./venueBar.js'), src('./venueVideoGrid.js'), EMOTION_TONE_CSS]) {
      expect(textRules(css)).not.toMatch(/line-clamp|nowrap|ellipsis|max-height/);
    }
  });
});
