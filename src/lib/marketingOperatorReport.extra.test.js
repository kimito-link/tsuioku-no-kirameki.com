import { describe, it, expect } from 'vitest';
import { buildOperatorReportModel } from './marketingOperatorReport.js';
import { renderOperatorReportHtml } from './marketingOperatorReportHtml.js';
const T0 = 1800000000000;
const row = (id, userId, ytKind = '') => ({ id, userId, nickname: `架空${userId}`, text: '架空のテスト文', capturedAt: T0, ytPlatform: 'kick', ytKind });
const model = (comments, extra = {}) => buildOperatorReportModel({ liveId: 'lv900000000001', platformId: 'kick', contentKind: 'live', comments, concurrentPeak: 100, ...extra });
const gift = (m) => m.kpis.find((k) => k.key === 'gifts');

describe('ギフト参加率はコメントした人との共通集合', () => {
  it('ギフトだけの人は割合の分子に入れず、ギフト件数は残す', () => {
    const m = model([row('c1', 'one'), row('g1', 'two', 'superchat'), row('g2', 'three', 'superchat')]);
    expect(gift(m).value).toBe('2件');
    expect(gift(m).hint).toBe('コメントした人の 0%（0人） · このPCの記録');
    expect(m.leadSentence).toContain('コメントした人の 0%');
  });
  it('同じ人の複数ギフトは1人、ギフトだけの人と配信者は除く', () => {
    const m = model([row('c1', 'one'), row('c2', 'two'), row('g1', 'one', 'superchat'), row('g2', 'one', 'membership'), row('g3', 'three', 'superchat'), row('c3', 'caster'), row('g4', 'caster', 'superchat')], { broadcasterUserId: 'caster' });
    expect(m.commenterCount).toBe(2);
    expect(gift(m).value).toBe('3件');
    expect(gift(m).hint).toBe('コメントした人の 50%（1人） · このPCの記録');
    expect(m.leadSentence).toContain('コメントした人の 50%');
    expect(renderOperatorReportHtml(m)).not.toMatch(/NaN|Infinity/);
  });
  it('ギフトしか無いときは分母が0のため割合を出さない', () => {
    const m = model([row('g1', 'one', 'superchat')]);
    expect(m.commenterCount).toBe(0);
    expect(gift(m).hint).toBe('このPCの記録');
    expect(gift(m).value).toBe('1件');
    expect(m.leadSentence).not.toMatch(/NaN|Infinity|コメントした人の/);
  });
  it('通常の計算と表示は変わらない', () => {
    const m = model([row('c1', 'one'), row('c2', 'two'), row('g1', 'one', 'superchat')]);
    expect(m.commentShareSub).toBe('視聴者数の山 100人のうち 2%');
    expect(gift(m).hint).toBe('コメントした人の 50%（1人） · このPCの記録');
  });
  it.each([null, undefined, 0, NaN, Infinity, -1])('分母が %s のときはサマリーに不正な割合を出さない', (value) => {
    const m = model([row('c1', 'one')], { concurrentPeak: value });
    expect(m.commentShareSub).toBe('—');
    expect(m.kpis.find((k) => k.key === 'commenters').hint).not.toContain('%');
    expect(m.leadSentence).not.toMatch(/NaN|Infinity|の —/);
  });
});
