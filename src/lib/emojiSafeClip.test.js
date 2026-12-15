import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { formatRecentTexts } from './recentTextRing.js';

/** 対になっていないサロゲート(画面では「�」)が残っていないか */
const hasLoneSurrogate = (s) => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);

describe('長い文を「…」で短くするとき、絵文字を途中で切らない', () => {
  it('会場のホバーカードの直近の発言: 切れ目が絵文字の真ん中でも「�」にならない', () => {
    // 5文字目と6文字目が 😀(サロゲート対)。maxChars=5 だと対の前半だけ残っていた
    const [t] = formatRecentTexts(['あいうえ😀おかきくけこ'], { maxChars: 5 });
    expect(hasLoneSurrogate(t)).toBe(false);
    expect(t).toBe('あいうえ…');
  });
  it('絵文字の後ろで切れるときは絵文字を残す', () => {
    const [t] = formatRecentTexts(['あいう😀えおかきく'], { maxChars: 5 });
    expect(t).toBe('あいう😀…');
  });
  it('ほかの短くする箇所も、割らない切り方(safeSlice)を使う', () => {
    const src = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
    expect(src('../extension/popup-entry.js')).toContain('return s.length > max ? `${safeSlice(s, max)}…` : s;');
    expect(src('./platform/supportArrival.js')).toContain('`${safeSlice(t, EXCERPT_MAX)}…`');
    expect(src('./platform/marketingVideoChapter.js')).toContain('`${safeSlice(text, SAMPLE_TEXT_MAX)}…`');
    expect(src('./broadcastNarrativeBuilder.js')).toContain('`${safeSlice(text, 63)}…`');
  });
});
