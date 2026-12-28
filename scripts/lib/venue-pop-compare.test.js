import { describe, it, expect } from 'vitest';
import { countOfText, judgeColumnGap, judgeCounts, judgeInfluenceRanking } from './venue-pop-compare.mjs';

describe('会場と POP をくらべる計器', () => {
  it('数だけを読み、時間や「—」は数にしない', () => {
    expect(countOfText('1,234人')).toBe(1234);
    expect(countOfText('約3.4万')).toBe(34000);
    expect(countOfText('2時間36分')).toBeNull();
    expect(countOfText('—')).toBeNull();
  });

  it('毎回大きくずれている見出しだけを食い違いにする', () => {
    const moving = [{ venue: { 記録: '100' }, pop: { 記録: '130' } }, { venue: { 記録: '131' }, pop: { 記録: '131' } }];
    expect(judgeCounts(moving).mark).toBe('○');
    const stuck = [{ venue: { 記録: '10', コメント: '30' }, pop: { 記録: '30', コメント: '30' } }];
    expect(judgeCounts(stuck)).toEqual({ mark: '×', detail: '記録: 会場 10 / POP 30' });
    expect(judgeCounts([{ venue: { 記録: '10' }, pop: { 記録: '—' } }]).mark).toBe('×');
    expect(judgeCounts([{ venue: { 記録: '10' }, pop: {} }]).mark).toBe('—');
  });

  it('人数の分かる人がいるのに、順位が片方にしか無ければ ×', () => {
    const row = [{ name: 'はな', mark: '5.2万' }];
    expect(judgeInfluenceRanking({ influence: row }, { influenceShown: true, influence: row }, 1).mark).toBe('○');
    expect(judgeInfluenceRanking({ influence: row }, { influenceShown: false, influence: row }, 1).mark).toBe('×');
    expect(judgeInfluenceRanking({ influence: null, modes: ['応援', 'いいね'] }, { influenceShown: true, influence: row }, 1).mark).toBe('×');
    expect(judgeInfluenceRanking({ influence: [{ name: 'はな', mark: '' }] }, { influenceShown: true, influence: row }, 1).mark).toBe('×');
    expect(judgeInfluenceRanking({ influence: null }, { influenceShown: false, influence: [] }, 0).mark).toBe('—');
  });

  it('2段以上並んで右に1人ぶんより広い空きが残れば ×', () => {
    const g = { sel: '.x', rows: 3, cells: 9, blank: 170, cellWidth: 160 };
    expect(judgeColumnGap([g]).mark).toBe('×');
    expect(judgeColumnGap([{ ...g, rows: 1 }]).mark).toBe('○');
    expect(judgeColumnGap([{ ...g, blank: 40 }]).mark).toBe('○');
  });
});
