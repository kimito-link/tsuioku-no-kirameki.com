// 自作300件。実在のコメントは使わない。正解率か悪口の拾いが下がったら赤。
import { describe, expect, it } from 'vitest';
import { classifyCommentEmotion } from './commentEmotionHeatmap.js';
import { ITEMS } from '../../eval/comment-emotion/set.mjs';

/** @param {string} kind */
function threeOf(kind) {
  if (kind === 'cheer' || kind === 'moved' || kind === 'wow' || kind === 'fun') return 'positive';
  if (kind === 'sad' || kind === 'harsh') return 'negative';
  return 'neutral';
}

describe('自作300件の感情（回帰）', () => {
  it('正解率は84%以上、悪口の拾いは75%以上', () => {
    let correct = 0;
    let negative = 0;
    let negativeHit = 0;
    for (let i = 0; i < ITEMS.length; i += 1) {
      const item = ITEMS[i];
      const got = threeOf(classifyCommentEmotion(item.text).kind);
      if (got === item.gold) correct += 1;
      if (item.gold === 'negative') {
        negative += 1;
        if (got === 'negative') negativeHit += 1;
      }
    }
    expect(ITEMS.length).toBe(300);
    expect(negative).toBe(100);
    expect(correct / ITEMS.length).toBeGreaterThanOrEqual(0.84);
    expect(negativeHit / negative).toBeGreaterThanOrEqual(0.75);
  });
});
