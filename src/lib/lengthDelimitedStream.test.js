import { describe, expect, it } from 'vitest';
import {
  concatUint8Arrays,
  createLengthDelimitedStreamAccumulator,
  splitLengthDelimitedMessages,
  splitLengthDelimitedMessagesWithTail
} from './lengthDelimitedStream.js';

describe('splitLengthDelimitedMessages', () => {
  it('returns empty array for empty input', () => {
    expect(splitLengthDelimitedMessages(new Uint8Array(0))).toEqual([]);
  });

  it('splits two length-delimited messages', () => {
    /** 0x03 "abc" 0x02 "xy" */
    const u8 = new Uint8Array([0x03, 0x61, 0x62, 0x63, 0x02, 0x78, 0x79]);
    const parts = splitLengthDelimitedMessages(u8);
    expect(parts.length).toBe(2);
    expect(new TextDecoder().decode(parts[0])).toBe('abc');
    expect(new TextDecoder().decode(parts[1])).toBe('xy');
  });

  it('handles zero-length message', () => {
    const u8 = new Uint8Array([0x00, 0x02, 0x41, 0x42]);
    const parts = splitLengthDelimitedMessages(u8);
    expect(parts.length).toBe(2);
    expect(parts[0].length).toBe(0);
    expect(new TextDecoder().decode(parts[1])).toBe('AB');
  });

  it('returns nothing when length prefix incomplete', () => {
    const u8 = new Uint8Array([0x80]);
    expect(splitLengthDelimitedMessages(u8)).toEqual([]);
  });

  it('returns completed messages only when payload truncated', () => {
    /** len=5 but only 2 payload bytes */
    const u8 = new Uint8Array([0x05, 0x01, 0x02]);
    expect(splitLengthDelimitedMessages(u8)).toEqual([]);
  });

  it('returns first message when second length incomplete', () => {
    const u8 = new Uint8Array([0x01, 0x41, 0x80]);
    const parts = splitLengthDelimitedMessages(u8);
    expect(parts.length).toBe(1);
    expect(new TextDecoder().decode(parts[0])).toBe('A');
  });

  it('uses multi-byte varint length', () => {
    const payload = new Uint8Array(128).fill(0x7a);
    const len = 128;
    const lenEnc = new Uint8Array([0x80, 0x01]);
    const u8 = new Uint8Array(lenEnc.length + len);
    u8.set(lenEnc, 0);
    u8.set(payload, lenEnc.length);
    const parts = splitLengthDelimitedMessages(u8);
    expect(parts.length).toBe(1);
    expect(parts[0].length).toBe(128);
    expect(parts[0][0]).toBe(0x7a);
  });

});

describe('splitLengthDelimitedMessagesWithTail', () => {
  it('returns tail when payload truncated', () => {
    const u8 = new Uint8Array([0x05, 0x01, 0x02]);
    const { frames, tail } = splitLengthDelimitedMessagesWithTail(u8);
    expect(frames).toEqual([]);
    expect(tail.length).toBeGreaterThan(0);
  });

  it('splits complete frames and tails remainder', () => {
    const u8 = new Uint8Array([0x01, 0x41, 0x80]);
    const { frames, tail } = splitLengthDelimitedMessagesWithTail(u8);
    expect(frames.length).toBe(1);
    expect(new TextDecoder().decode(frames[0])).toBe('A');
    expect(tail.length).toBe(1);
    expect(tail[0]).toBe(0x80);
  });
});

describe('createLengthDelimitedStreamAccumulator', () => {
  it('reassembles one message split across two chunks', () => {
    const msg = new Uint8Array([0x61, 0x62, 0x63]);
    const framed = concatUint8Arrays([new Uint8Array([msg.length]), msg]);
    const splitAt = 2;
    const part1 = framed.subarray(0, splitAt);
    const part2 = framed.subarray(splitAt);
    /** @type {Uint8Array[]} */
    const got = [];
    const acc = createLengthDelimitedStreamAccumulator({ maxPendingBytes: 10000 });
    acc.push(part1, (f) => got.push(f));
    expect(got).toHaveLength(0);
    acc.push(part2, (f) => got.push(f));
    expect(got).toHaveLength(1);
    expect(new TextDecoder().decode(got[0])).toBe('abc');
    expect(acc.getStats().pendingBytes).toBe(0);
  });

  const frame = (/** @type {number} */ i, size = 40) => {
    const body = new Uint8Array(size).fill(i + 1);
    return concatUint8Arrays([new Uint8Array([size]), body]);
  };
  const run = (/** @type {Uint8Array} */ bytes, /** @type {number[]} */ sizes, max = 10000) => {
    const acc = createLengthDelimitedStreamAccumulator({ maxPendingBytes: max });
    /** @type {number[]} */
    const got = [];
    for (let at = 0, i = 0; at < bytes.length; i += 1) {
      const n = sizes[i % sizes.length];
      acc.push(bytes.subarray(at, at + n), (f) => got.push(f.length === 40 && f.every((b) => b === f[0]) ? f[0] - 1 : -1));
      at += n;
    }
    return { got, stats: acc.getStats() };
  };

  it('通信が1〜3バイトの端で切れても、全部の枠が順番どおりに出る', () => {
    const bytes = concatUint8Arrays(Array.from({ length: 20 }, (_, i) => frame(i)));
    for (const sizes of [[1], [2], [3], [1, 57, 2, 90, 3]]) {
      expect(run(bytes, sizes).got).toEqual(Array.from({ length: 20 }, (_, i) => i));
    }
  });

  it('上限より大きい塊でも、そろっている枠は全部出る(上限は残りにだけ掛ける)', () => {
    const bytes = concatUint8Arrays(Array.from({ length: 150 }, (_, i) => frame(i)));
    const { got, stats } = run(bytes, [bytes.length], 4096);
    expect(got).toEqual(Array.from({ length: 150 }, (_, i) => i));
    expect(stats.droppedBytes).toBe(0);
  });

  it('★上限を超えて届き切らない枠はその枠だけ読み飛ばし、次の枠からまた読む', () => {
    const size = 9000;
    const big = concatUint8Arrays([new Uint8Array([(size & 0x7f) | 0x80, size >> 7]), new Uint8Array(size).fill(7)]);
    const bytes = concatUint8Arrays([frame(0), big, frame(1), frame(2)]);
    const { got, stats } = run(bytes, [1000], 4096);
    expect(got).toEqual([0, 1, 2]);
    expect(stats.droppedBytes).toBe(big.length);
  });
});
