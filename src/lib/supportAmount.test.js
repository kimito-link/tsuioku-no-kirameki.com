import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { supportAmountText, supportDeltaText, supportRowText } from './supportAmount.js';

describe('supportAmount', () => {
  it('ギフトは貢献度・広告は pt・コメントは件', () => {
    expect(supportAmountText('gift', 58500)).toBe('貢献度 58,500');
    expect(supportAmountText('ad', 4900)).toBe('4,900pt');
    expect(supportAmountText('comment', 12)).toBe('12件');
    expect(supportRowText('gift', 21500)).toBe('21,500');
  });

  it('増えた分は正のときだけ', () => {
    expect(supportDeltaText('gift', 1200)).toBe('+1,200');
    expect(supportDeltaText('ad', 300)).toBe('+300pt');
    expect(supportDeltaText('comment', 3)).toBe('+3件');
    expect(supportDeltaText('gift', 0)).toBe('');
    expect(supportDeltaText('gift', undefined)).toBe('');
  });

  it('サイトの画面とカードは単位を自分で書かず、この部品を通す', () => {
    for (const f of ['../extension/live-ranking-entry.js', '../extension/live-total-entry.js', './liveMovers.js', './liveOgStats.js']) {
      const src = readFileSync(new URL(f, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '');
      expect(src, f).toContain('supportAmount.js');
      expect(src, f).not.toMatch(/\}pt\b|'pt'(?!\w)|formatPtDelta/);
    }
  });
});
