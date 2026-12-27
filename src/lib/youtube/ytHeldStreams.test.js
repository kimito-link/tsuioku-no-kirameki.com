import { describe, expect, it } from 'vitest';
import { HELD_STREAM_IDLE_MS, pickStreamsToRelease } from './ytHeldStreams.js';

const NOW = 1_800_000_000_000;
const ago = (/** @type {number} */ min) => NOW - min * 60_000;

describe('pickStreamsToRelease', () => {
  const asked = new Map([['a', ago(300)], ['b', ago(200)], ['c', ago(100)], ['d', ago(50)], ['e', ago(1)]]);

  it('行の合計が大きいとき、前に見た配信から、目安に収まるまで手放す', () => {
    expect(pickStreamsToRelease(asked, () => 12_000, NOW)).toEqual(['a']);
    expect(pickStreamsToRelease(asked, () => 40_000, NOW)).toEqual(['a', 'b']); // 最近の3つは大きくても残す
  });

  it('合計が小さい・配信が3つまでなら手放さない', () => {
    expect(pickStreamsToRelease(asked, () => 1000, NOW)).toEqual([]);
    expect(pickStreamsToRelease(new Map([...asked].slice(0, 3)), () => 90_000, NOW)).toEqual([]);
  });

  it('いま聞かれている配信は手放さない', () => {
    const all = new Map(['a', 'b', 'c', 'd', 'e'].map((k) => [k, NOW - HELD_STREAM_IDLE_MS + 1]));
    expect(pickStreamsToRelease(all, () => 90_000, NOW)).toEqual([]);
  });
});
