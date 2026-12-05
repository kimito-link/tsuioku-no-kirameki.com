import { describe, it, expect } from 'vitest';
import {
  scoreCaptureRate,
  scoreRenderHealth,
  scoreFreshness,
  scoreScrollLightness,
  buildLiveHealth,
  scoreToDots,
} from './liveHealthScore.js';

describe('scoreCaptureRate', () => {
  it('しきい値ちょうどで段階が上がる', () => {
    expect(scoreCaptureRate(95)).toBe(5);
    expect(scoreCaptureRate(80)).toBe(4);
    expect(scoreCaptureRate(60)).toBe(3);
    expect(scoreCaptureRate(40)).toBe(2);
    expect(scoreCaptureRate(20)).toBe(1);
  });

  it('しきい値の少し下では下の段階になる', () => {
    expect(scoreCaptureRate(94.99)).toBe(4);
    expect(scoreCaptureRate(94.999)).toBe(4);
    expect(scoreCaptureRate(79.99)).toBe(3);
    expect(scoreCaptureRate(59.99)).toBe(2);
    expect(scoreCaptureRate(39.99)).toBe(1);
    expect(scoreCaptureRate(19.99)).toBe(0);
    expect(scoreCaptureRate(19.999)).toBe(0);
  });

  it('しきい値の少し上ではその段階になる', () => {
    expect(scoreCaptureRate(95.01)).toBe(5);
    expect(scoreCaptureRate(80.01)).toBe(4);
    expect(scoreCaptureRate(60.01)).toBe(3);
    expect(scoreCaptureRate(40.01)).toBe(2);
    expect(scoreCaptureRate(20.01)).toBe(1);
  });

  it('100以上や巨大な値は 5 に張り付く', () => {
    expect(scoreCaptureRate(100)).toBe(5);
    expect(scoreCaptureRate(101)).toBe(5);
    expect(scoreCaptureRate(1000)).toBe(5);
    expect(scoreCaptureRate(1e9)).toBe(5);
    expect(scoreCaptureRate(Number.MAX_SAFE_INTEGER)).toBe(5);
    expect(scoreCaptureRate(1e308)).toBe(5);
  });

  it('0・負数は 0', () => {
    expect(scoreCaptureRate(0)).toBe(0);
    expect(scoreCaptureRate(-0)).toBe(0);
    expect(scoreCaptureRate(-1)).toBe(0);
    expect(scoreCaptureRate(-20)).toBe(0);
    expect(scoreCaptureRate(-1e9)).toBe(0);
  });

  it('null / undefined / NaN は 0', () => {
    expect(scoreCaptureRate(null)).toBe(0);
    expect(scoreCaptureRate(undefined)).toBe(0);
    expect(scoreCaptureRate(NaN)).toBe(0);
  });

  it('有限でない数値は 0', () => {
    expect(scoreCaptureRate(Infinity)).toBe(0);
    expect(scoreCaptureRate(-Infinity)).toBe(0);
  });

  it('文字列は数値文字列でも 0（Number.isFinite で弾かれる）', () => {
    expect(scoreCaptureRate('90')).toBe(0);
    expect(scoreCaptureRate('95')).toBe(0);
    expect(scoreCaptureRate('100')).toBe(0);
    expect(scoreCaptureRate('')).toBe(0);
    expect(scoreCaptureRate(' ')).toBe(0);
    expect(scoreCaptureRate('９５')).toBe(0);
    expect(scoreCaptureRate('あいうえお')).toBe(0);
    expect(scoreCaptureRate('🎉')).toBe(0);
    expect(scoreCaptureRate('95🎉')).toBe(0);
  });

  it('数値以外の型は 0', () => {
    expect(scoreCaptureRate(true)).toBe(0);
    expect(scoreCaptureRate(false)).toBe(0);
    expect(scoreCaptureRate({})).toBe(0);
    expect(scoreCaptureRate({ rate: 95 })).toBe(0);
    expect(scoreCaptureRate([])).toBe(0);
    expect(scoreCaptureRate([95])).toBe(0);
  });

  it('小数の中間値は属する区間のスコアになる', () => {
    expect(scoreCaptureRate(97.5)).toBe(5);
    expect(scoreCaptureRate(85)).toBe(4);
    expect(scoreCaptureRate(70)).toBe(3);
    expect(scoreCaptureRate(50)).toBe(2);
    expect(scoreCaptureRate(30)).toBe(1);
    expect(scoreCaptureRate(10)).toBe(0);
    expect(scoreCaptureRate(0.01)).toBe(0);
  });
});

describe('scoreRenderHealth', () => {
  it('perfDiag が無ければ 0', () => {
    expect(scoreRenderHealth(null)).toBe(0);
    expect(scoreRenderHealth(undefined)).toBe(0);
    expect(scoreRenderHealth(0)).toBe(0);
    expect(scoreRenderHealth('')).toBe(0);
    expect(scoreRenderHealth(false)).toBe(0);
  });

  it('paintCount が有限な数値に変換できなければ 0', () => {
    expect(scoreRenderHealth({})).toBe(0);
    expect(scoreRenderHealth({ paintCount: undefined, tabVisible: true })).toBe(0);
    expect(scoreRenderHealth({ paintCount: NaN, tabVisible: true })).toBe(0);
    expect(scoreRenderHealth({ paintCount: Infinity, tabVisible: true })).toBe(0);
    expect(scoreRenderHealth({ paintCount: -Infinity, tabVisible: true })).toBe(0);
    expect(scoreRenderHealth({ paintCount: 'abc', tabVisible: true })).toBe(0);
    expect(scoreRenderHealth({ paintCount: '２０', tabVisible: true })).toBe(0);
    expect(scoreRenderHealth({ paintCount: '🎉', tabVisible: true })).toBe(0);
    expect(scoreRenderHealth({ paintCount: {}, tabVisible: true })).toBe(0);
  });

  it('前面（tabVisible === true）は描画回数で段階が決まる', () => {
    expect(scoreRenderHealth({ paintCount: 20, tabVisible: true })).toBe(5);
    expect(scoreRenderHealth({ paintCount: 21, tabVisible: true })).toBe(5);
    expect(scoreRenderHealth({ paintCount: 1000, tabVisible: true })).toBe(5);
    expect(scoreRenderHealth({ paintCount: 1e9, tabVisible: true })).toBe(5);
    expect(scoreRenderHealth({ paintCount: 19.99, tabVisible: true })).toBe(4);
    expect(scoreRenderHealth({ paintCount: 10, tabVisible: true })).toBe(4);
    expect(scoreRenderHealth({ paintCount: 9.99, tabVisible: true })).toBe(3);
    expect(scoreRenderHealth({ paintCount: 5, tabVisible: true })).toBe(3);
    expect(scoreRenderHealth({ paintCount: 4.99, tabVisible: true })).toBe(2);
    expect(scoreRenderHealth({ paintCount: 1, tabVisible: true })).toBe(2);
    expect(scoreRenderHealth({ paintCount: 0.99, tabVisible: true })).toBe(1);
    expect(scoreRenderHealth({ paintCount: 0, tabVisible: true })).toBe(1);
    expect(scoreRenderHealth({ paintCount: -1, tabVisible: true })).toBe(1);
    expect(scoreRenderHealth({ paintCount: -100, tabVisible: true })).toBe(1);
  });

  it('裏タブ（tabVisible === false）は描画があれば 4、無ければ 2', () => {
    expect(scoreRenderHealth({ paintCount: 100, tabVisible: false })).toBe(4);
    expect(scoreRenderHealth({ paintCount: 20, tabVisible: false })).toBe(4);
    expect(scoreRenderHealth({ paintCount: 1, tabVisible: false })).toBe(4);
    expect(scoreRenderHealth({ paintCount: 0.99, tabVisible: false })).toBe(2);
    expect(scoreRenderHealth({ paintCount: 0, tabVisible: false })).toBe(2);
    expect(scoreRenderHealth({ paintCount: -1, tabVisible: false })).toBe(2);
  });

  it('可視状態不明（true/false 以外）は描画があれば 3、無ければ 1', () => {
    expect(scoreRenderHealth({ paintCount: 20 })).toBe(3);
    expect(scoreRenderHealth({ paintCount: 1, tabVisible: undefined })).toBe(3);
    expect(scoreRenderHealth({ paintCount: 1, tabVisible: null })).toBe(3);
    expect(scoreRenderHealth({ paintCount: 1, tabVisible: 'true' })).toBe(3);
    expect(scoreRenderHealth({ paintCount: 1, tabVisible: 'false' })).toBe(3);
    expect(scoreRenderHealth({ paintCount: 1, tabVisible: 1 })).toBe(3);
    expect(scoreRenderHealth({ paintCount: 1, tabVisible: 0 })).toBe(3);
    expect(scoreRenderHealth({ paintCount: 0, tabVisible: undefined })).toBe(1);
    expect(scoreRenderHealth({ paintCount: 0, tabVisible: 'true' })).toBe(1);
    expect(scoreRenderHealth({ paintCount: -5, tabVisible: undefined })).toBe(1);
  });

  it('paintCount は Number 変換される（文字列・null・空文字）', () => {
    expect(scoreRenderHealth({ paintCount: '20', tabVisible: true })).toBe(5);
    expect(scoreRenderHealth({ paintCount: '10', tabVisible: true })).toBe(4);
    expect(scoreRenderHealth({ paintCount: '0', tabVisible: true })).toBe(1);
    expect(scoreRenderHealth({ paintCount: '0', tabVisible: false })).toBe(2);
    expect(scoreRenderHealth({ paintCount: '0' })).toBe(1);
    expect(scoreRenderHealth({ paintCount: '1', tabVisible: false })).toBe(4);
    expect(scoreRenderHealth({ paintCount: '', tabVisible: true })).toBe(1);
    expect(scoreRenderHealth({ paintCount: '', tabVisible: false })).toBe(2);
    expect(scoreRenderHealth({ paintCount: null, tabVisible: true })).toBe(1);
    expect(scoreRenderHealth({ paintCount: null, tabVisible: false })).toBe(2);
    expect(scoreRenderHealth({ paintCount: null })).toBe(1);
    expect(scoreRenderHealth({ paintCount: true, tabVisible: true })).toBe(2);
    expect(scoreRenderHealth({ paintCount: false, tabVisible: true })).toBe(1);
    expect(scoreRenderHealth({ paintCount: [5], tabVisible: true })).toBe(3);
    expect(scoreRenderHealth({ paintCount: [], tabVisible: true })).toBe(1);
  });

  it('perfDiag がオブジェクトでない真値でも paintCount が無ければ 0', () => {
    expect(scoreRenderHealth('test-live-1')).toBe(0);
    expect(scoreRenderHealth(123)).toBe(0);
    expect(scoreRenderHealth(true)).toBe(0);
  });
});

describe('scoreFreshness', () => {
  it('しきい値ちょうどで段階が決まる', () => {
    expect(scoreFreshness(10000)).toBe(5);
    expect(scoreFreshness(30000)).toBe(4);
    expect(scoreFreshness(60000)).toBe(3);
    expect(scoreFreshness(180000)).toBe(2);
    expect(scoreFreshness(600000)).toBe(1);
  });

  it('しきい値の少し外では下の段階になる', () => {
    expect(scoreFreshness(10001)).toBe(4);
    expect(scoreFreshness(30001)).toBe(3);
    expect(scoreFreshness(60001)).toBe(2);
    expect(scoreFreshness(180001)).toBe(1);
    expect(scoreFreshness(600001)).toBe(0);
  });

  it('しきい値の少し内側ではその段階になる', () => {
    expect(scoreFreshness(9999)).toBe(5);
    expect(scoreFreshness(29999)).toBe(4);
    expect(scoreFreshness(59999)).toBe(3);
    expect(scoreFreshness(179999)).toBe(2);
    expect(scoreFreshness(599999)).toBe(1);
  });

  it('0・負数・ごく小さい値は 5', () => {
    expect(scoreFreshness(0)).toBe(5);
    expect(scoreFreshness(1)).toBe(5);
    expect(scoreFreshness(-1)).toBe(5);
    expect(scoreFreshness(-100000)).toBe(5);
  });

  it('巨大な値は 0', () => {
    expect(scoreFreshness(86400000)).toBe(0);
    expect(scoreFreshness(1e12)).toBe(0);
    expect(scoreFreshness(Number.MAX_SAFE_INTEGER)).toBe(0);
  });

  it('null / undefined / NaN / 有限でない値は 0', () => {
    expect(scoreFreshness(null)).toBe(0);
    expect(scoreFreshness(undefined)).toBe(0);
    expect(scoreFreshness(NaN)).toBe(0);
    expect(scoreFreshness(Infinity)).toBe(0);
    expect(scoreFreshness(-Infinity)).toBe(0);
  });

  it('文字列・その他の型は 0', () => {
    expect(scoreFreshness('10000')).toBe(0);
    expect(scoreFreshness('0')).toBe(0);
    expect(scoreFreshness('')).toBe(0);
    expect(scoreFreshness('１００００')).toBe(0);
    expect(scoreFreshness('🎉')).toBe(0);
    expect(scoreFreshness(true)).toBe(0);
    expect(scoreFreshness(false)).toBe(0);
    expect(scoreFreshness({})).toBe(0);
    expect(scoreFreshness([])).toBe(0);
    expect(scoreFreshness([10000])).toBe(0);
  });

  it('小数ミリ秒でも秒換算で判定される', () => {
    expect(scoreFreshness(10500)).toBe(4);
    expect(scoreFreshness(1500)).toBe(5);
    expect(scoreFreshness(60500)).toBe(2);
  });
});

describe('scoreScrollLightness', () => {
  it('perfDiag が無ければ 0', () => {
    expect(scoreScrollLightness(null)).toBe(0);
    expect(scoreScrollLightness(undefined)).toBe(0);
    expect(scoreScrollLightness(0)).toBe(0);
    expect(scoreScrollLightness('')).toBe(0);
    expect(scoreScrollLightness(false)).toBe(0);
  });

  it('しきい値ちょうどで段階が決まる', () => {
    expect(scoreScrollLightness({ lastPaintMs: 20 })).toBe(5);
    expect(scoreScrollLightness({ lastPaintMs: 40 })).toBe(4);
    expect(scoreScrollLightness({ lastPaintMs: 80 })).toBe(3);
    expect(scoreScrollLightness({ lastPaintMs: 150 })).toBe(2);
    expect(scoreScrollLightness({ lastPaintMs: 300 })).toBe(1);
  });

  it('しきい値の少し上では下の段階になる', () => {
    expect(scoreScrollLightness({ lastPaintMs: 20.01 })).toBe(4);
    expect(scoreScrollLightness({ lastPaintMs: 40.01 })).toBe(3);
    expect(scoreScrollLightness({ lastPaintMs: 80.01 })).toBe(2);
    expect(scoreScrollLightness({ lastPaintMs: 150.01 })).toBe(1);
    expect(scoreScrollLightness({ lastPaintMs: 300.01 })).toBe(0);
    expect(scoreScrollLightness({ lastPaintMs: 301 })).toBe(0);
    expect(scoreScrollLightness({ lastPaintMs: 10000 })).toBe(0);
    expect(scoreScrollLightness({ lastPaintMs: 1e9 })).toBe(0);
  });

  it('しきい値の少し下ではその段階になる', () => {
    expect(scoreScrollLightness({ lastPaintMs: 19.99 })).toBe(5);
    expect(scoreScrollLightness({ lastPaintMs: 39.99 })).toBe(4);
    expect(scoreScrollLightness({ lastPaintMs: 79.99 })).toBe(3);
    expect(scoreScrollLightness({ lastPaintMs: 149.99 })).toBe(2);
    expect(scoreScrollLightness({ lastPaintMs: 299.99 })).toBe(1);
  });

  it('0・負数は 5', () => {
    expect(scoreScrollLightness({ lastPaintMs: 0 })).toBe(5);
    expect(scoreScrollLightness({ lastPaintMs: -1 })).toBe(5);
    expect(scoreScrollLightness({ lastPaintMs: -300 })).toBe(5);
  });

  it('lastPaintMs が有限な数値に変換できなければ 0', () => {
    expect(scoreScrollLightness({})).toBe(0);
    expect(scoreScrollLightness({ lastPaintMs: undefined })).toBe(0);
    expect(scoreScrollLightness({ lastPaintMs: NaN })).toBe(0);
    expect(scoreScrollLightness({ lastPaintMs: Infinity })).toBe(0);
    expect(scoreScrollLightness({ lastPaintMs: -Infinity })).toBe(0);
    expect(scoreScrollLightness({ lastPaintMs: 'abc' })).toBe(0);
    expect(scoreScrollLightness({ lastPaintMs: '２０' })).toBe(0);
    expect(scoreScrollLightness({ lastPaintMs: '🎉' })).toBe(0);
    expect(scoreScrollLightness({ lastPaintMs: {} })).toBe(0);
  });

  it('lastPaintMs は Number 変換される（文字列・null・空文字は 0ms 扱いで 5）', () => {
    expect(scoreScrollLightness({ lastPaintMs: '20' })).toBe(5);
    expect(scoreScrollLightness({ lastPaintMs: '40' })).toBe(4);
    expect(scoreScrollLightness({ lastPaintMs: '80' })).toBe(3);
    expect(scoreScrollLightness({ lastPaintMs: '300' })).toBe(1);
    expect(scoreScrollLightness({ lastPaintMs: '301' })).toBe(0);
    expect(scoreScrollLightness({ lastPaintMs: '' })).toBe(5);
    expect(scoreScrollLightness({ lastPaintMs: null })).toBe(5);
    expect(scoreScrollLightness({ lastPaintMs: false })).toBe(5);
    expect(scoreScrollLightness({ lastPaintMs: true })).toBe(5);
    expect(scoreScrollLightness({ lastPaintMs: [] })).toBe(5);
    expect(scoreScrollLightness({ lastPaintMs: [80] })).toBe(3);
  });

  it('perfDiag がオブジェクトでない真値でも lastPaintMs が無ければ 0', () => {
    expect(scoreScrollLightness('test-live-1')).toBe(0);
    expect(scoreScrollLightness(123)).toBe(0);
    expect(scoreScrollLightness(true)).toBe(0);
  });
});

describe('buildLiveHealth', () => {
  const ZERO = { capture: 0, render: 0, freshness: 0, scroll: 0 };

  it('live が null / undefined / オブジェクトでなければ全部 0', () => {
    expect(buildLiveHealth(null)).toEqual(ZERO);
    expect(buildLiveHealth(undefined)).toEqual(ZERO);
    expect(buildLiveHealth('test-live-1')).toEqual(ZERO);
    expect(buildLiveHealth('')).toEqual(ZERO);
    expect(buildLiveHealth(0)).toEqual(ZERO);
    expect(buildLiveHealth(123)).toEqual(ZERO);
    expect(buildLiveHealth(true)).toEqual(ZERO);
    expect(buildLiveHealth(false)).toEqual(ZERO);
    expect(buildLiveHealth(NaN)).toEqual(ZERO);
  });

  it('空オブジェクト・空配列は全部 0', () => {
    expect(buildLiveHealth({})).toEqual(ZERO);
    expect(buildLiveHealth([])).toEqual(ZERO);
  });

  it('全指標が満点のケース', () => {
    expect(
      buildLiveHealth({
        officialRatePct: 100,
        lastIngestAgoMs: 0,
        perfDiag: { paintCount: 20, tabVisible: true, lastPaintMs: 20 },
      }),
    ).toEqual({ capture: 5, render: 5, freshness: 5, scroll: 5 });
  });

  it('仕様例：officialRatePct が文字列だと capture だけ 0', () => {
    expect(
      buildLiveHealth({
        officialRatePct: '99',
        lastIngestAgoMs: 10000,
        perfDiag: { paintCount: 20, tabVisible: true, lastPaintMs: 20 },
      }),
    ).toEqual({ capture: 0, render: 5, freshness: 5, scroll: 5 });
  });

  it('各指標が独立に計算される', () => {
    expect(
      buildLiveHealth({
        officialRatePct: 80,
        lastIngestAgoMs: 30001,
        perfDiag: { paintCount: 1, tabVisible: false, lastPaintMs: 301 },
      }),
    ).toEqual({ capture: 4, render: 4, freshness: 3, scroll: 0 });

    expect(
      buildLiveHealth({
        officialRatePct: 19.99,
        lastIngestAgoMs: 600001,
        perfDiag: { paintCount: 0, tabVisible: true, lastPaintMs: 150 },
      }),
    ).toEqual({ capture: 0, render: 1, freshness: 0, scroll: 2 });
  });

  it('perfDiag がオブジェクトでなければ render / scroll は 0（他は計算される）', () => {
    const base = { officialRatePct: 95, lastIngestAgoMs: 10000 };
    expect(buildLiveHealth({ ...base, perfDiag: null })).toEqual({
      capture: 5,
      render: 0,
      freshness: 5,
      scroll: 0,
    });
    expect(buildLiveHealth({ ...base, perfDiag: undefined })).toEqual({
      capture: 5,
      render: 0,
      freshness: 5,
      scroll: 0,
    });
    expect(buildLiveHealth({ ...base, perfDiag: 'diag' })).toEqual({
      capture: 5,
      render: 0,
      freshness: 5,
      scroll: 0,
    });
    expect(buildLiveHealth({ ...base, perfDiag: 123 })).toEqual({
      capture: 5,
      render: 0,
      freshness: 5,
      scroll: 0,
    });
    expect(buildLiveHealth({ ...base, perfDiag: true })).toEqual({
      capture: 5,
      render: 0,
      freshness: 5,
      scroll: 0,
    });
    expect(buildLiveHealth(base)).toEqual({
      capture: 5,
      render: 0,
      freshness: 5,
      scroll: 0,
    });
  });

  it('perfDiag が空オブジェクトなら render / scroll は 0', () => {
    expect(
      buildLiveHealth({
        officialRatePct: 60,
        lastIngestAgoMs: 60000,
        perfDiag: {},
      }),
    ).toEqual({ capture: 3, render: 0, freshness: 3, scroll: 0 });
  });

  it('perfDiag が配列ならオブジェクト扱いで render / scroll は 0', () => {
    expect(
      buildLiveHealth({
        officialRatePct: 60,
        lastIngestAgoMs: 60000,
        perfDiag: [],
      }),
    ).toEqual({ capture: 3, render: 0, freshness: 3, scroll: 0 });
  });

  it('欠けたフィールドは 0 になる（perfDiag の null lastPaintMs は 5）', () => {
    expect(buildLiveHealth({ officialRatePct: 100 })).toEqual({
      capture: 5,
      render: 0,
      freshness: 0,
      scroll: 0,
    });
    expect(buildLiveHealth({ lastIngestAgoMs: 10000 })).toEqual({
      capture: 0,
      render: 0,
      freshness: 5,
      scroll: 0,
    });
    expect(
      buildLiveHealth({
        perfDiag: { paintCount: null, tabVisible: true, lastPaintMs: null },
      }),
    ).toEqual({ capture: 0, render: 1, freshness: 0, scroll: 5 });
  });

  it('全角文字・絵文字などの異常なフィールドは 0 になる', () => {
    expect(
      buildLiveHealth({
        officialRatePct: '９５',
        lastIngestAgoMs: '🎉',
        perfDiag: { paintCount: '🎉', tabVisible: true, lastPaintMs: '２０' },
      }),
    ).toEqual(ZERO);
    expect(
      buildLiveHealth({
        officialRatePct: NaN,
        lastIngestAgoMs: Infinity,
        perfDiag: { paintCount: Infinity, tabVisible: true, lastPaintMs: NaN },
      }),
    ).toEqual(ZERO);
  });

  it('巨大な値でも各指標は 0〜5 に収まる', () => {
    expect(
      buildLiveHealth({
        officialRatePct: 1e9,
        lastIngestAgoMs: 1e12,
        perfDiag: { paintCount: 1e9, tabVisible: true, lastPaintMs: 1e9 },
      }),
    ).toEqual({ capture: 5, render: 5, freshness: 0, scroll: 0 });
  });

  it('余分なフィールドは無視される', () => {
    expect(
      buildLiveHealth({
        id: 'test-live-1',
        title: 'テスト配信１',
        officialRatePct: 40,
        lastIngestAgoMs: 180000,
        perfDiag: { paintCount: 5, tabVisible: true, lastPaintMs: 40, extra: '🎉' },
      }),
    ).toEqual({ capture: 2, render: 3, freshness: 2, scroll: 4 });
  });

  it('戻り値は capture / render / freshness / scroll の4キーだけ', () => {
    const result = buildLiveHealth({
      officialRatePct: 95,
      lastIngestAgoMs: 10000,
      perfDiag: { paintCount: 20, tabVisible: true, lastPaintMs: 20 },
    });
    expect(Object.keys(result).sort()).toEqual([
      'capture',
      'freshness',
      'render',
      'scroll',
    ]);
  });
});

describe('scoreToDots', () => {
  it('0〜5 の整数を ● と ○ の5文字にする', () => {
    expect(scoreToDots(0)).toBe('○○○○○');
    expect(scoreToDots(1)).toBe('●○○○○');
    expect(scoreToDots(2)).toBe('●●○○○');
    expect(scoreToDots(3)).toBe('●●●○○');
    expect(scoreToDots(4)).toBe('●●●●○');
    expect(scoreToDots(5)).toBe('●●●●●');
  });

  it('四捨五入してから変換する', () => {
    expect(scoreToDots(0.4)).toBe('○○○○○');
    expect(scoreToDots(0.49)).toBe('○○○○○');
    expect(scoreToDots(0.5)).toBe('●○○○○');
    expect(scoreToDots(1.4)).toBe('●○○○○');
    expect(scoreToDots(1.5)).toBe('●●○○○');
    expect(scoreToDots(2.4)).toBe('●●○○○');
    expect(scoreToDots(2.5)).toBe('●●●○○');
    expect(scoreToDots(2.6)).toBe('●●●○○');
    expect(scoreToDots(3.5)).toBe('●●●●○');
    expect(scoreToDots(4.4)).toBe('●●●●○');
    expect(scoreToDots(4.5)).toBe('●●●●●');
    expect(scoreToDots(5.4)).toBe('●●●●●');
    expect(scoreToDots(5.5)).toBe('●●●●●');
  });

  it('範囲外は 0〜5 に収められる', () => {
    expect(scoreToDots(-1)).toBe('○○○○○');
    expect(scoreToDots(-0.4)).toBe('○○○○○');
    expect(scoreToDots(-0.5)).toBe('○○○○○');
    expect(scoreToDots(-100)).toBe('○○○○○');
    expect(scoreToDots(6)).toBe('●●●●●');
    expect(scoreToDots(99)).toBe('●●●●●');
    expect(scoreToDots(1e9)).toBe('●●●●●');
    expect(scoreToDots(1e308)).toBe('●●●●●');
  });

  it('有限でない値・数値でない値は全部 ○', () => {
    expect(scoreToDots(NaN)).toBe('○○○○○');
    expect(scoreToDots(Infinity)).toBe('○○○○○');
    expect(scoreToDots(-Infinity)).toBe('○○○○○');
    expect(scoreToDots(null)).toBe('○○○○○');
    expect(scoreToDots(undefined)).toBe('○○○○○');
    expect(scoreToDots('3')).toBe('○○○○○');
    expect(scoreToDots('5')).toBe('○○○○○');
    expect(scoreToDots('')).toBe('○○○○○');
    expect(scoreToDots('５')).toBe('○○○○○');
    expect(scoreToDots('●●●')).toBe('○○○○○');
    expect(scoreToDots('🎉')).toBe('○○○○○');
    expect(scoreToDots(true)).toBe('○○○○○');
    expect(scoreToDots(false)).toBe('○○○○○');
    expect(scoreToDots({})).toBe('○○○○○');
    expect(scoreToDots([])).toBe('○○○○○');
    expect(scoreToDots([3])).toBe('○○○○○');
  });

  it('常に出力は5文字で ● が先に並ぶ', () => {
    for (const score of [-10, -1, 0, 0.5, 1, 2.5, 3, 4.5, 5, 99, NaN]) {
      const dots = scoreToDots(score);
      expect(dots).toHaveLength(5);
      expect(dots).toMatch(/^●*○*$/);
    }
  });

  it('buildLiveHealth の各スコアと組み合わせても5文字になる', () => {
    const health = buildLiveHealth({
      officialRatePct: 80,
      lastIngestAgoMs: 10000,
      perfDiag: { paintCount: 20, tabVisible: true, lastPaintMs: 20 },
    });
    expect(scoreToDots(health.capture)).toBe('●●●●○');
    expect(scoreToDots(health.render)).toBe('●●●●●');
    expect(scoreToDots(health.freshness)).toBe('●●●●●');
    expect(scoreToDots(health.scroll)).toBe('●●●●●');
  });
});