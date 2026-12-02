import { describe, expect, it } from 'vitest';
import { buildBroadcastWaveformFingerprint, cosineSimilarity, findSimilarBroadcasts } from './broadcastWaveformFingerprint.js';

describe('buildBroadcastWaveformFingerprint: 時刻の欠損・区間端・大量入力', () => {
  it.each([null, undefined, []].map(value => [value]))('未取得・空の入力に指紋を作らない (%#)', comments => {
    expect(buildBroadcastWaveformFingerprint(comments)).toBeNull();
  });
  it('壊れた行・全角や絵文字の時刻・非有限や非正の時刻を除く', () => {
    const comments = [null, undefined, {}, '😀', { capturedAt: '１' }, { capturedAt: NaN }, { capturedAt: Infinity }, { capturedAt: 0 }, { capturedAt: -1 }];
    expect(buildBroadcastWaveformFingerprint(/** @type {any} */ (comments))).toBeNull();
  });
  it('同時刻の複数行を先頭のbinで正規化する', () => {
    expect(buildBroadcastWaveformFingerprint([{ capturedAt: 1 }, { capturedAt: 1 }], { dimensions: 4 })).toEqual({ vector: [1, 0, 0, 0], totalCount: 2 });
  });
  it('最後の時刻を最終binに含め、入力を変更しない', () => {
    const comments = Object.freeze([Object.freeze({ capturedAt: 1 }), Object.freeze({ capturedAt: 5 })]);
    expect(buildBroadcastWaveformFingerprint(/** @type {any} */ (comments), { dimensions: 4 })).toEqual({ vector: [1, 0, 0, 1], totalCount: 2 });
  });
  it('nullオプションは16次元、1以上の小数次元は切り下げる', () => {
    expect(buildBroadcastWaveformFingerprint([{ capturedAt: 1 }], /** @type {any} */ (null))).toEqual({ vector: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], totalCount: 1 });
    expect(buildBroadcastWaveformFingerprint([{ capturedAt: 1 }, { capturedAt: 2 }], { dimensions: 2.9 })).toEqual({ vector: [1, 1], totalCount: 2 });
  });
  it('巨大な有限時刻の両端を保持する', () => {
    expect(buildBroadcastWaveformFingerprint([{ capturedAt: 1 }, { capturedAt: Number.MAX_VALUE }], { dimensions: 2 })).toEqual({ vector: [1, 1], totalCount: 2 });
  });
  it('5万行を均等な4binへ集約する', () => {
    const comments = Array.from({ length: 50_000 }, (_, i) => ({ capturedAt: i + 1 }));
    expect(buildBroadcastWaveformFingerprint(comments, { dimensions: 4 })).toEqual({ vector: [1, 1, 1, 1], totalCount: 50_000 });
  });
});

describe('cosineSimilarity: 欠損・文字列要素・長いベクトル', () => {
  it.each([[null, undefined], [[], []], [['１２', '😀'], [1, 1]]])('比較材料が無いときは類似度を捏造しない (%#)', (a, b) => {
    expect(cosineSimilarity(/** @type {any} */ (a), /** @type {any} */ (b))).toBeNull();
  });
  it('数値文字列とnull要素を現在の変換規則で比較する', () => {
    expect(cosineSimilarity(/** @type {any} */ (['1', '2']), [1, 2])).toBe(1);
    expect(cosineSimilarity(/** @type {any} */ ([null, 2]), /** @type {any} */ ([null, 2]))).toBe(1);
  });
  it('反対方向のベクトルは負の類似度を返す', () => {
    expect(cosineSimilarity([-1], [1])).toBe(-1);
  });
  it('2万次元でも同じベクトルの類似度を保つ', () => {
    expect(cosineSimilarity(Array(20_000).fill(1), Array(20_000).fill(1))).toBe(1);
  });
});


describe('波形と類似度の異常入力回帰（#816）', () => {
  it.each([Infinity, Number.MAX_SAFE_INTEGER, 0.5, NaN, 0, -1, 1025])('不正な次元 %s は安全な16次元へ戻す', dimensions => {
    expect(buildBroadcastWaveformFingerprint([{ capturedAt: 1 }, { capturedAt: 2 }], { dimensions })).toEqual({ vector: [1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1], totalCount: 2 });
  });
  it('最大1024次元は安全に保持する', () => {
    const result = buildBroadcastWaveformFingerprint([{ capturedAt: 1 }], { dimensions: 1024 });
    expect(result.vector).toHaveLength(1024);
    expect(result.vector[0]).toBe(1);
    expect(result.vector.slice(1).every(x => x === 0)).toBe(true);
  });
  it.each([Number.MAX_VALUE, 1e154, Number.MIN_VALUE])('有限な同一ベクトル %s の類似度は1', value => {
    expect(cosineSimilarity([value], [value])).toBe(1);
  });
  it('巨大な直交・逆向き・斜めのベクトルを正しく比較する', () => {
    const n = Number.MAX_VALUE;
    expect(cosineSimilarity([n, 0], [0, n])).toBe(0);
    expect(cosineSimilarity([-n], [n])).toBe(-1);
    expect(cosineSimilarity([n, n], [n, 0])).toBe(0.707);
  });
  it.each([Infinity, -Infinity])('非有限値 %s の類似度を不明とする', value => {
    expect(cosineSimilarity([value], [1])).toBeNull();
  });
  it('マーケHTMLの類似配信選択は、不明値を順位へ混ぜない', () => {
    expect(findSimilarBroadcasts({ liveId: 'current', vector: [1, 1], totalCount: 2 }, [
      { liveId: 'broken', vector: [Infinity, 1], totalCount: 2 },
      { liveId: 'synthetic', vector: [Number.MAX_VALUE, Number.MAX_VALUE], totalCount: 2 },
    ])).toEqual([{ liveId: 'synthetic', similarity: 1, totalCount: 2 }]);
  });
});
