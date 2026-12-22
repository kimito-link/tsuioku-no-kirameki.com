import { describe, it, expect } from 'vitest';
import { judgePromotion, seatsOf } from './council-promotion-check.mjs';

describe('judgePromotion（7日以上空けた実会議2回で FAILED ゼロ）', () => {
  it('11/30 と 12/20 の成功で昇格可', () => {
    const r = judgePromotion([{ date: '2026-11-30', failed: false }, { date: '2026-12-20', failed: false }]);
    expect(r.eligible).toBe(true);
    expect(r.pair).toEqual(['2026-11-30', '2026-12-20']);
  });
  it('2日しか空いていなければ不可', () => {
    expect(judgePromotion([{ date: '2026-12-20', failed: false }, { date: '2026-12-22', failed: false }]).eligible).toBe(false);
  });
  it('失敗より前の成功は数えない', () => {
    const r = judgePromotion([
      { date: '2026-11-01', failed: false }, { date: '2026-12-09', failed: true }, { date: '2026-12-12', failed: false },
    ]);
    expect(r.eligible).toBe(false);
    expect(r.lastFail).toBe('2026-12-09');
  });
  it('同じ日に成功と失敗が混ざれば失敗の日として扱う', () => {
    const r = judgePromotion([
      { date: '2026-11-20', failed: false }, { date: '2026-11-20', failed: true }, { date: '2026-11-30', failed: false },
    ]);
    expect(r.okDatesAfterFail).toEqual(['2026-11-30']);
    expect(r.eligible).toBe(false);
  });
  it('出番なしは不可', () => {
    expect(judgePromotion([]).eligible).toBe(false);
  });
});

describe('seatsOf', () => {
  it('統合役を外し、エラーと空の回答を失敗にする', () => {
    const s = seatsOf({ rounds: { a: [
      { label: 'x', answer: 'ok' }, { label: 'y', error: 'boom' }, { label: 'z', answer: '' }, { label: '統合', answer: 'sum' },
    ] } });
    expect(s).toEqual([{ label: 'x', failed: false }, { label: 'y', failed: true }, { label: 'z', failed: true }]);
  });
});
