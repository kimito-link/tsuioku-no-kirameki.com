import { describe, expect, it } from 'vitest';
import { createLengthDelimitedStreamAccumulator } from './lengthDelimitedStream.js';
import { emptyReceiveDrop, formatReceiveDrop, looksLikeWholeJson, noteReceiveDrop, readReceiveDropCount } from './receiveDropCount.js';

describe('届いたのに読まずに捨てた通信の数', () => {
  it('経路ごとの件数と大きさ、合計を書き、合計を読み戻せる', () => {
    const state = emptyReceiveDrop();
    expect(readReceiveDropCount(formatReceiveDrop(state))).toBe(0);
    noteReceiveDrop(state, 'bin', 2_500_000);
    noteReceiveDrop(state, 'json', 600_000);
    noteReceiveDrop(state, 'json', 500_000);
    const text = formatReceiveDrop(state);
    expect(text).toBe('n=3 bin=1/2500000 str=0/0 blob=0/0 json=2/1100000 ld=0/0');
    expect(readReceiveDropCount(text)).toBe(3);
  });

  it('属性が無い・壊れているのは0件ではなく、測れていない', () => {
    for (const v of [null, undefined, '', 'bin=1/2', 'n=', 'n=x']) expect(readReceiveDropCount(v)).toBeNull();
  });

  it('通信を2本続けて読んでも、1本目で捨てた分が消えない。続けて届く残りは同じ1件', () => {
    const state = emptyReceiveDrop();
    const onDrop = (size, sameDrop) => noteReceiveDrop(state, 'ld', size, sameDrop);
    const first = createLengthDelimitedStreamAccumulator({ maxPendingBytes: 4096, onDrop });
    // 長さ 9000 の枠を 3 回に分けて流す
    const big = new Uint8Array(9002).fill(7);
    big.set([(9000 & 0x7f) | 0x80, 9000 >> 7]);
    for (let i = 0; i < big.length; i += 4500) first.push(big.subarray(i, i + 4500), () => {});
    expect(formatReceiveDrop(state)).toContain('ld=1/9002');
    const second = createLengthDelimitedStreamAccumulator({ maxPendingBytes: 4096, onDrop });
    second.push(new Uint8Array([1, 5]), () => {});
    expect(formatReceiveDrop(state)).toContain('ld=1/9002');
    second.push(big, () => {});
    expect(formatReceiveDrop(state)).toContain('ld=1/9002');
    second.push(big.subarray(0, 5000), () => {});
    second.push(big.subarray(5000), () => {});
    expect(formatReceiveDrop(state)).toContain('ld=2/18004');
  });

  it('1つの JSON だけを JSON とみなす', () => {
    expect(looksLikeWholeJson(' {"a":[1]}\n')).toBe(true);
    expect(looksLikeWholeJson('[1,2]')).toBe(true);
    expect(looksLikeWholeJson('{\u0001\u0002abc')).toBe(false);
    expect(looksLikeWholeJson('\u0012{"a":1}')).toBe(false);
    expect(looksLikeWholeJson('')).toBe(false);
  });
});
