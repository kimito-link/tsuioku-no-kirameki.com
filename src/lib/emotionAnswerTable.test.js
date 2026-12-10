import { describe, expect, it } from 'vitest';
import { directionOfKind, kindWithAnswer } from './emotionAnswerTable.js';

describe('emotionAnswerTable', () => {
  it('種類から向きを出す', () => {
    expect(directionOfKind('fun')).toBe('positive');
    expect(directionOfKind('sad')).toBe('negative');
    expect(directionOfKind('ask')).toBe('neutral');
  });

  it('表に無い文は辞書の種類のまま', () => {
    expect(kindWithAnswer('fun', 'ひょうにないぶん')).toBe('fun');
    expect(kindWithAnswer('ask', 'ひょうにないぶん')).toBe('ask');
  });
});
