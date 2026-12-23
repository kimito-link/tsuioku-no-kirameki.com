/**
 * コメビュ: さかのぼって読み足した過去分は、一番下ではなく書かれた時刻の場所に入れる(2026-12-23)。
 */
import { describe, expect, it } from 'vitest';
import { keepLatestByTime, placePastComeviewItems, splitPastComeviewItems } from './comeviewInstantRender.js';

const item = (/** @type {number} */ at, extra = {}) => /** @type {any} */ ({ kind: 'comment', key: `k${at}`, at, ...extra });
const past = (/** @type {number[]} */ ...ats) => ats.map((at) => item(at, { skipVoice: true }));
const places = (/** @type {number[]} */ times, /** @type {any[]} */ rows, limit = 120) =>
  placePastComeviewItems(times, rows, limit).map((p) => [p.item.at, p.before]);

describe('splitPastComeviewItems', () => {
  it('過去分はコメントもギフトも分け、いま来た分は残す', () => {
    const gift = (/** @type {number} */ at, extra = {}) => item(at, { kind: 'gift', ...extra });
    const { live, past: old } = splitPastComeviewItems([...past(1), gift(2, { skipVoice: true }), item(3), gift(4)]);
    expect(live.map((i) => i.at)).toEqual([3, 4]);
    expect(old.map((i) => i.at)).toEqual([1, 2]);
  });
  it('配列でなければ空', () => {
    expect(splitPastComeviewItems(null)).toEqual({ live: [], past: [] });
  });
});

describe('placePastComeviewItems', () => {
  it('時刻の順の場所に入れる(同じ時刻は後ろ)', () => {
    expect(places([10, 20, 30], past(5, 15, 20, 40))).toEqual([[5, 0], [15, 1], [20, 2], [40, 3]]);
  });
  it('一覧が空なら古い順に並ぶ', () => {
    expect(places([], past(1, 2, 3))).toEqual([[1, 0], [2, 0], [3, 0]]);
  });
  it('一覧が埋まっていて、どの行より古い分は返さない', () => {
    expect(places([10, 20, 30], past(1, 2), 3)).toEqual([]);
  });
  it('空きの分だけ、新しい方から入れる', () => {
    expect(places([10, 20, 30], past(1, 2, 25), 5)).toEqual([[2, 0], [25, 2]]);
  });
  it('一覧より多く届いても limit 件まで', () => {
    expect(places([], past(1, 2, 3, 4), 2)).toEqual([[3, 0], [4, 0]]);
  });
});

describe('keepLatestByTime', () => {
  it('過去分が後から届いても、いまのコメントを残す', () => {
    expect(keepLatestByTime([item(10), item(11), ...past(1, 2, 3)], 3).map((i) => i.at)).toEqual([3, 10, 11]);
  });
});
