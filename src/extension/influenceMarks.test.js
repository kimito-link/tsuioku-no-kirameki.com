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

describe('読んでから24時間たった人(2026-12-27)', () => {
  it('配信の途中で24時間をまたいでも札は消えず、その人を読み直してもらう', async () => {
    const day = 24 * 60 * 60 * 1000;
    let clock = 1_000_000;
    const marks = createInfluenceMarks({
      storage: { get: async () => ({ nls_influence_v1: { 'nico:1': { count: 12_000, at: 1_000_000 } } }) },
      onChanged: null,
      now: () => clock,
    });
    /** @type {string[][]} */
    const asked = [];
    marks.readUnreadWith((keys) => asked.push(keys));
    marks.streamerCount();
    await new Promise((r) => setTimeout(r, 0));
    const before = marks.markFor({ userId: '1' })?.label;
    expect(before).toBeTruthy();
    expect(asked).toEqual([]);
    clock += day;
    expect(marks.markFor({ userId: '1' })?.label).toBe(before);
    expect(asked).toEqual([['nico:1']]);
  });
});

describe('影響力ランキング(横の欄・会場・2026-12-25)', () => {
  it('人数の多い順に並べ、人数の無い人と匿名は入れず、人数は聞きに行かない', async () => {
    const marks = await loadWith({ 'nico:1': { count: 300, at: 999_000 }, 'nico:2': { count: 52_000, at: 999_000 }, 'nico:3': { count: null, at: 999_000 } });
    const asked = [];
    marks.readUnreadWith((keys) => asked.push(keys));
    const people = [{ id: '1', c: 9 }, { id: '2', c: 1 }, { id: '3', c: 5 }, { id: '4', c: 5 }, { id: 'a:xyz', c: 30 }];
    const ranked = marks.rankPeople(people, { personsOf: (p) => [{ userId: p.id }], commentsOf: (p) => p.c });
    expect(ranked.map((r) => [r.item.id, r.rank, r.countLabel])).toEqual([['2', 1, '5.2万'], ['1', 2, '300']]);
    expect(asked).toEqual([]);
  });

  it('先の人に人数が無ければ、次の人(席の本人の行など)で引く', async () => {
    const marks = await loadWith({ 'yt:UCabc': { count: 1_000, at: 999_000 } });
    const ranked = marks.rankPeople([{ userId: '123' }], { personsOf: (p) => [p, { userId: p.userId, channelId: 'yt:UCabc' }], commentsOf: () => 0 });
    expect(ranked.map((r) => r.followerCount)).toEqual([1_000]);
  });

  it('自動応答の bot(Nightbot など)は順位にも顔の札にも出さず、名前で覚えた後は ID だけの顔でも出さない(Twitch で 97.8万の1位)', async () => {
    const marks = await loadWith({ 'tw:@nightbot': { count: 978_000, at: 999_000 }, 'tw:@hana': { count: 963, at: 999_000 } });
    const rows = [{ channelId: 'tw:@nightbot', login: 'nightbot', nickname: 'Nightbot', c: 50 }, { channelId: 'tw:@hana', login: 'hana', nickname: 'はな', c: 3 }];
    const ranked = marks.rankPeople(rows, { personsOf: (p) => [p], commentsOf: (p) => p.c });
    expect(ranked.map((r) => r.item.login)).toEqual(['hana']);
    expect(marks.markFor({ channelId: 'tw:@nightbot' })).toBeNull();
    expect(marks.countOf('tw:@nightbot')).toBeNull();
    expect(marks.markFor({ channelId: 'tw:@hana' })?.label).toBe('963');
    const audited = marks.withBotsUncounted({ 'tw:@nightbot': { count: 978_000, at: 999_000 }, 'tw:@hana': { count: 963, at: 999_000 } });
    expect(audited['tw:@nightbot'].count).toBeNull();
    expect(audited['tw:@hana'].count).toBe(963);
  });
});
