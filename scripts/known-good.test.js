import { describe, expect, it } from 'vitest';
import { knownGoodBody, knownGoodVerdict } from './known-good.mjs';

const feel = (over = {}) => ({
  instrument: 'measure-feel/2', throttle: 4, runs: 3, parallel: true,
  summary: {
    newToBadgeMs: { value: 1416, runs: [1333, 1427, 1416] },
    pressToPaintMs: { value: 80, runs: [64, 80, 96] },
    idleChangesPerMin: { value: 0, runs: [0, 0, 0] },
    wrongPeople: { value: 0, runs: [0, 0, 0] },
    videoSurfaceMiss: { value: 0, runs: [0, 0, 0] },
    videoScrollMiss: { value: 0, runs: [0, 0, 0] },
    marketingRepaints: { value: 0, runs: [0, 0, 0] },
    receiveDropped: { value: 0, runs: [0, 0, 0] },
    venueOpenMs: { value: 90, runs: [90, 90, 90] },
    popOpenMs: { value: 1200, runs: [1200, 1200, 1200] },
    ...over,
  },
});

describe('known-good(良い版の条件)', () => {
  it('4つとも測れて線の内側なら良い版。注意の幅(1秒超3秒以下)は通す', () => {
    expect(knownGoodVerdict(feel())).toEqual({ ok: true, unmeasured: false, reasons: [] });
  });

  it('違う人が1人でもいれば付けない。理由に数と線が入る', () => {
    const v = knownGoodVerdict(feel({ wrongPeople: { value: 1, runs: [1, 1, 0] } }));
    expect(v.ok).toBe(false);
    expect(v.unmeasured).toBe(false);
    expect(v.reasons).toEqual(['正解と違う表示が 1人(線は 0人 まで)']);
  });

  it('意味のない変化があれば付けない。時間が悪の線を超えても付けない', () => {
    expect(knownGoodVerdict(feel({ idleChangesPerMin: { value: 2, runs: [2, 2, 2] } })).ok).toBe(false);
    expect(knownGoodVerdict(feel({ newToBadgeMs: { value: 3001, runs: [3001, 3001, 3001] } })).ok).toBe(false);
  });

  it('1つでも未測定なら付けない(良い数で埋まっていないことを条件にする)。結果が無いときも同じ', () => {
    const v = knownGoodVerdict(feel({ pressToPaintMs: { value: null, runs: [72, null, 80] } }));
    expect(v).toMatchObject({ ok: false, unmeasured: true });
    expect(knownGoodVerdict(null)).toMatchObject({ ok: false, unmeasured: true });
  });

  it('届いた通信を1件でも読まずに捨てていれば付けない', () => {
    const v = knownGoodVerdict(feel({ receiveDropped: { value: 1, runs: [1, 1, 1] } }));
    expect(v).toMatchObject({ ok: false, unmeasured: false });
    expect(v.reasons).toEqual(['届いたのに読まずに捨てた通信が 1件(線は 0件 まで)']);
  });

  it('印に添える文に、版・コミット・測り方・数字・戻し方が入る', () => {
    const body = knownGoodBody(feel(), { version: '0.1.2402', sha: 'abc1234' });
    expect(body).toContain('版 0.1.2402(abc1234)');
    expect(body).toContain('measure-feel/2・CPU 4倍遅い条件・3回の中央値(同時)');
    expect(body).toContain('| 新着が札に出るまで | 1416ms | 1333 / 1427 / 1416 |');
    expect(body).toContain('git checkout known-good/0.1.2402');
  });
});
