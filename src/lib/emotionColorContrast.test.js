// 気持ちの色の画面で、文字が地の色に対して読めるか(WCAG のコントラスト比)を CSS の値から確かめる計器。
// 2026-12-09 りんく「いろもみやすくして」: 横の欄の灰色の一行(#7a8191 / 4.3)が暗い地で読みにくかった。
import { describe, it, expect } from 'vitest';
import { NICO_VIDEO_VENUE_CSS } from './niconico/nicoVideoVenueHtml.js';
import { VIDEO_GRID_LEGEND } from './videoVenueGrid.js';
import { applyMoodTint } from './atmosphereBalanceRender.js';

/** @param {string} hex */
function lum(hex) {
  const ch = (/** @type {number} */ i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * ch(1) + 0.7152 * ch(3) + 0.0722 * ch(5);
}
/** @param {string} a @param {string} b */
function ratio(a, b) {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => p - q);
  return (y + 0.05) / (x + 0.05);
}
/** @param {string} selectorTail @returns {string} */
function colorOf(selectorTail) {
  const line = NICO_VIDEO_VENUE_CSS.split('\n').find((l) => l.includes(selectorTail) && /color:#/.test(l));
  const m = line && line.match(/(?:^|[;{])color:(#[0-9a-f]{6})/i);
  if (!m) throw new Error(`色が見つからない: ${selectorTail}`);
  return m[1];
}

const PANEL_BG = '#141d2a'; // .nlsb-nvv の地
const CARD_BG = '#fffdf8'; // 吹き出しの地(色は 8% だけ混ぜる)

describe('気持ちの色の画面の文字は読める', () => {
  it('横の欄の地の色はこの計器の前提どおり', () => {
    expect(NICO_VIDEO_VENUE_CSS).toContain(`.nlsb-nvv{margin:8px 0;padding:8px;border-radius:10px;background:${PANEL_BG}`);
  });
  it('色の付かない席の本文(吹き出しの地の上)は 4.5 以上', () => {
    // 2026-12-13: 灰の席も吹き出しに入れた(暗い地に文字だけ置かない)ので、比べる相手は吹き出しの地
    expect(ratio(colorOf('.nl-emotion-compact .nlsb-nvv__text{'), CARD_BG)).toBeGreaterThanOrEqual(4.5);
  });
  it('吹き出しの本文・名前・時刻といいねは 4.5 以上', () => {
    for (const sel of ['.nlsb-nvv__bubble{', '.nlsb-nvv__name{', '.nlsb-nvv__meta{']) {
      expect(ratio(colorOf(sel), CARD_BG), sel).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('枠は細く(2px)、色はそのままでなく地に寄せる', () => {
    expect(NICO_VIDEO_VENUE_CSS).not.toMatch(/border-width:3px/);
    expect(NICO_VIDEO_VENUE_CSS).toContain('color-mix(in srgb,var(--tone,#f3efe6) 70%,#fffdf8)');
  });
  it('色の説明は今の目盛り(赤・灰・青)で、虹の順を書かない', () => {
    expect(VIDEO_GRID_LEGEND).toContain('灰がふつう');
    expect(VIDEO_GRID_LEGEND).not.toMatch(/水色|緑|黄|橙/);
  });
  it('画面のふちの光は濃くしすぎない(最大 70%)', () => {
    const props = new Map();
    const doc = {
      location: { protocol: 'chrome-extension:', hostname: 'x' },
      documentElement: {
        setAttribute() {}, hasAttribute: () => true, removeAttribute() {},
        style: { setProperty: (/** @type {string} */ k, /** @type {string} */ v) => props.set(k, v), removeProperty() {} },
      },
    };
    applyMoodTint(doc, 1);
    expect(props.get('--nl-mood-edge')).toMatch(/ 70%, transparent\)$/);
  });
});
