import { describe, expect, it } from 'vitest';
import { predictTiny, tinyFeatures, unpackTinyModel } from './emotionTinyModel.js';

describe('emotionTinyModel', () => {
  it('読みをそろえてから特徴を取る(カナとひらがな・全角半角は同じ箱)', () => {
    expect(tinyFeatures('カワイイ', 1024)).toEqual(tinyFeatures('かわいい', 1024));
    expect(tinyFeatures('ＡＢ', 1024)).toEqual(tinyFeatures('ab', 1024));
  });

  it('箱の番号は決まった範囲に入る', () => {
    for (const f of tinyFeatures('最高すぎる配信！！', 256)) {
      expect(f).toBeGreaterThanOrEqual(0);
      expect(f).toBeLessThan(256);
    }
  });

  it('保存形から戻して重みどおりに判定する', () => {
    const buckets = 64;
    const w = new Int8Array(buckets * 3);
    for (const f of tinyFeatures('よき', buckets)) w[f * 3] = 100;
    for (const f of tinyFeatures('むり', buckets)) w[f * 3 + 1] = 100;
    const packed = {
      buckets,
      scale: 0.05,
      bias: [0, 0, 0],
      weights: Buffer.from(w.buffer).toString('base64'),
    };
    const model = unpackTinyModel(packed);
    expect(predictTiny(model, 'よき').label).toBe('positive');
    expect(predictTiny(model, 'むり').label).toBe('negative');
  });
});
