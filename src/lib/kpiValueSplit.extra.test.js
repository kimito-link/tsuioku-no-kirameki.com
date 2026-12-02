import { describe, expect, it } from 'vitest';
import { splitKpiText } from './kpiValueSplit.js';

describe('splitKpiText: 空・注記の境界・長い作り物の値', () => {
  it.each([undefined, null])('未取得の値は数字を作らず空にする (%#)', input => {
    expect(splitKpiText(input)).toEqual({ value: '', sub: '' });
  });
  it.each([[0, '0'], [false, 'false'], [{}, '[object Object]']])('文字列以外の入力の実際の変換を固定する (%#)', (input, value) => {
    expect(splitKpiText(input)).toEqual({ value, sub: '' });
  });
  it('4つまでの末尾注記は元の順序で分離する', () => {
    expect(splitKpiText('1（a）（b）（c）（d）')).toEqual({ value: '1', sub: 'a・b・c・d' });
  });
  it('5つ目の注記は反復上限により値側に残る', () => {
    expect(splitKpiText('1（a）（b）（c）（d）（e）')).toEqual({ value: '1（a）', sub: 'b・c・d・e' });
  });
  it.each(['1（outer（inner））', '1（a）suffix', 'items ×2（a）', 'x'.repeat(10_000) + '（memo）'])('入れ子・途中・一覧・長文を誤って分離しない (%#)', value => {
    expect(splitKpiText(value)).toEqual({ value, sub: '' });
  });
  it('桁区切りのカンマは一覧として扱わない', () => {
    expect(splitKpiText('1,234（a）')).toEqual({ value: '1,234', sub: 'a' });
  });
});
