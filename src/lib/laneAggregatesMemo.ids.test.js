import { describe, expect, it } from 'vitest';
import {
  commentRowsAppendIndex,
  commentRowsSameIds,
  createLaneAggregatesMemoDiag
} from './laneAggregatesMemo.js';

describe('commentRowsSameIds', () => {
  it('長さが同じで、id・番号・pk のどれかが全部一致するときだけ真', () => {
    expect(commentRowsSameIds([], [])).toBe(false);
    expect(commentRowsSameIds(null, [{ id: 'a' }])).toBe(false);
    expect(commentRowsSameIds([{ id: 'a' }], [{ id: 'a' }])).toBe(true);
    expect(commentRowsSameIds([{ id: 'a' }], [{ id: 'b' }])).toBe(false);
    expect(commentRowsSameIds([{ id: 'a' }, { id: 'b' }], [{ id: 'a' }])).toBe(false);
    expect(commentRowsSameIds([{ id: '' }], [{ id: '' }])).toBe(false);
    expect(commentRowsSameIds([{ commentNo: 7 }], [{ commentNo: '7' }])).toBe(true);
    expect(commentRowsSameIds([{ pk: 'p-syn' }], [{ pk: 'p-syn' }])).toBe(true);
    expect(commentRowsSameIds([{ id: 'a', commentNo: 'z' }], [{ id: 'a', commentNo: 'y' }])).toBe(true);
    expect(commentRowsSameIds([null], [null])).toBe(false);
  });
});

describe('commentRowsAppendIndex', () => {
  it('うしろに伸びた位置を返し、先頭・境・途中が違えば -1', () => {
    expect(commentRowsAppendIndex([], [{ id: 'a' }])).toBe(-1);
    expect(commentRowsAppendIndex([{ id: 'a' }], [{ id: 'a' }])).toBe(-1);
    expect(commentRowsAppendIndex([{ id: 'a' }], null)).toBe(-1);
    expect(commentRowsAppendIndex(
      [{ id: 'a' }, { id: 'b' }],
      [{ id: 'a' }, { id: 'b' }, { id: 'c' }]
    )).toBe(2);
    expect(commentRowsAppendIndex(
      [{ id: 'a' }, { id: 'b' }],
      [{ id: 'x' }, { id: 'b' }, { id: 'c' }]
    )).toBe(-1);
    expect(commentRowsAppendIndex(
      [{ id: 'a' }, { id: 'b' }],
      [{ id: 'a' }, { id: 'z' }, { id: 'c' }]
    )).toBe(-1);
    expect(commentRowsAppendIndex(
      [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      [{ id: 'a' }, { id: 'x' }, { id: 'c' }, { id: 'd' }]
    )).toBe(-1);
    expect(commentRowsAppendIndex(
      [{ commentNo: 'n1' }],
      [{ commentNo: 'n1' }, { pk: 'p2' }]
    )).toBe(1);
  });
});

describe('createLaneAggregatesMemoDiag', () => {
  it('数え直しの内訳を全部 0 で始める', () => {
    expect(createLaneAggregatesMemoDiag()).toEqual({
      hits: 0,
      misses: 0,
      bypassed: 0,
      folded: 0,
      missBySig: 0,
      missByLen: 0,
      missByRow: 0,
      idFailFirst: 0,
      idFailBoundary: 0,
      idFailMid: 0
    });
  });
});
