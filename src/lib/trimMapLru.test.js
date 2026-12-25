import { describe, expect, it } from 'vitest';
import { getMapEntryLru, setMapEntryLru } from './trimMap.js';

describe('setMapEntryLru / getMapEntryLru — 使った人を新しい側へ移して上限まで削る', () => {
  it('上限を超えると、いちばん長く使われていないキーから消える', () => {
    const m = new Map();
    for (const k of ['a', 'b', 'c']) setMapEntryLru(m, k, k.toUpperCase(), 3);
    setMapEntryLru(m, 'd', 'D', 3);
    expect([...m.keys()]).toEqual(['b', 'c', 'd']);
  });

  it('入れ直したキーは新しい側へ移り、値も新しくなる(Map.set だけでは位置が変わらない)', () => {
    const m = new Map([['a', '1'], ['b', '2'], ['c', '3']]);
    setMapEntryLru(m, 'a', '9', 3);
    setMapEntryLru(m, 'd', '4', 3);
    expect([...m.entries()]).toEqual([['c', '3'], ['a', '9'], ['d', '4']]);
  });

  it('読んだキーも新しい側へ移る。無いキーは undefined で、表は変わらない', () => {
    const m = new Map([['a', '1'], ['b', '2']]);
    expect(getMapEntryLru(m, 'a')).toBe('1');
    expect([...m.keys()]).toEqual(['b', 'a']);
    expect(getMapEntryLru(m, 'z')).toBeUndefined();
    expect([...m.keys()]).toEqual(['b', 'a']);
  });
});
