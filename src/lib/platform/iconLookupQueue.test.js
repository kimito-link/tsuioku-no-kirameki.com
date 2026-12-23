import { describe, expect, it } from 'vitest';
import { createIconLookupQueue } from './iconLookupQueue.js';

const drain = (/** @type {ReturnType<typeof createIconLookupQueue>} */ q) => {
  const out = [];
  for (let n = q.next(); n; n = q.next()) out.push(n);
  return out;
};

describe('createIconLookupQueue', () => {
  it('いま話した人から聞く。待っている人がまた話したら先へ', () => {
    const q = createIconLookupQueue(10);
    for (const n of ['a', 'b', 'c', 'a']) q.add(n);
    expect(q.size).toBe(3);
    expect(drain(q)).toEqual(['a', 'c', 'b']);
  });

  it('手元に顔がある人は最後に回す', () => {
    const q = createIconLookupQueue(10);
    q.add('a');
    q.add('saved', true);
    q.add('b');
    q.add('saved', true);
    expect(drain(q)).toEqual(['b', 'a', 'saved']);
  });

  it('上限を超えたら、いちばん後に聞く人を捨てて知らせる', () => {
    const q = createIconLookupQueue(2);
    q.add('a');
    q.add('b');
    expect(q.add('c')).toBe('a');
    expect(q.has('a')).toBe(false);
    expect(drain(q)).toEqual(['c', 'b']);
  });
});
