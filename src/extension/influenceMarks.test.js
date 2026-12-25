import { describe, expect, it } from 'vitest';
import { createInfluenceMarks } from './influenceMarks.js';

const loadWith = async (cache) => {
  const marks = createInfluenceMarks({
    storage: { get: async () => ({ nls_influence_v1: cache }) },
    onChanged: null,
    now: () => 1_000_000,
  });
  marks.streamerCount();
  await new Promise((r) => setTimeout(r, 0));
  return marks;
};

describe('最近足した人だけの小さい控え', () => {
  it('控えを読んでいる間に足した人が届いても、控えの全員と両方出る', async () => {
    /** @type {(bag: Record<string, unknown>) => void} */
    let answer = () => {};
    const marks = createInfluenceMarks({ storage: { get: () => new Promise((r) => { answer = r; }) }, onChanged: null, now: () => 1_000_000 });
    /** @type {string[][]} */
    const asked = [];
    marks.readUnreadWith((keys) => asked.push(keys));
    marks.streamerCount();
    marks.noteChanges({ nls_influence_new_v1: { newValue: { 'nico:5': { count: 900, at: 999_000 } } } });
    marks.markFor({ userId: '2' });
    expect(asked).toEqual([]);
    answer({ nls_influence_v1: { 'nico:2': { count: 500, at: 999_000 } } });
    await new Promise((r) => setTimeout(r, 0));
    expect(marks.markFor({ userId: '2' })?.label).toBe('500');
    expect(marks.markFor({ userId: '5' })?.label).toBe('900');
  });
});

describe('まだ人数を取りに行っていない顔(2026-12-24)', () => {
  it('控えを読み終える前は聞かない(全員が未読に見えるため)', () => {
    const marks = createInfluenceMarks({ storage: { get: () => new Promise(() => {}) }, onChanged: null, now: () => 1 });
    const asked = [];
    marks.readUnreadWith((keys) => asked.push(keys));
    marks.markFor({ userId: '1' });
    expect(asked).toEqual([]);
  });
  it('控えに無い人だけ、画面の読み手に鍵を渡す', async () => {
    const marks = await loadWith({ 'nico:2': { count: 500, at: 999_000 }, 'nico:3': { count: null, at: 999_000 } });
    /** @type {string[][]} */
    const asked = [];
    marks.readUnreadWith((keys) => asked.push(keys));
    expect(marks.markFor({ userId: '1' })).toBeNull();
    expect(marks.markFor({ userId: '2' })?.label).toBeTruthy();
    expect(marks.markFor({ userId: '3' })).toBeNull();
    marks.stampPeople([{ entry: { userId: '4' } }]);
    expect(asked).toEqual([['nico:1'], ['nico:4']]);
  });
});
