import { describe, expect, it } from 'vitest';
import { buildVideoTopSupporters } from './videoTopSupporters.js';

/** @param {string} name @param {Partial<{ count: number, likes: number, isCreator: boolean, giftCount: number }>} [o] */
const person = (name, { count = 1, likes = 0, isCreator = false, giftCount = 0 } = {}) => ({
  id: `@${name}`,
  handle: `@${name}`,
  name,
  commentCount: count,
  giftCount,
  comments: Array.from({ length: count }, (_, i) => ({ id: `${name}-${i}`, text: `${name} ${i}`, likeCount: i ? 0 : likes, isCreator }))
});
/** @param {any[]} rows */
const board = (rows) => ({ contentKind: 'video', rows });
/** @param {any[]} rows */
const order = (rows) => buildVideoTopSupporters(board(rows)).map((x) => x.participant.userId);

describe('buildVideoTopSupporters', () => {
  it('コメントの多い人が先・同じ件数なら、もらった反応の多い人が先(id の文字順にしない)', () => {
    const rows = [person('aoi', { likes: 1 }), person('beni', { likes: 9 }), person('zen', { count: 3 })];
    expect(order(rows)).toEqual(order([rows[2], rows[1], rows[0]]));
    expect(order(rows).map((id) => id.replace(/^@/, ''))).toEqual(['zen', 'beni', 'aoi']);
  });

  it('いいねが「1.3万」と丸めて届いた人も、その数で並べる(0 として数えない)', () => {
    const big = person('big');
    big.comments = [/** @type {any} */ ({ id: 'big-0', text: 'big', likes: '1.3万' })];
    expect(order([person('aoi', { likes: 9000 }), big]).map((id) => id.replace(/^@/, ''))).toEqual(['big', 'aoi']);
  });

  it('投稿者本人は応援者に数えない', () => {
    expect(order([person('owner', { count: 9, isCreator: true }), person('fan')])).toHaveLength(1);
  });

  it('8人まで・順位は1から', () => {
    const top = buildVideoTopSupporters(board(Array.from({ length: 12 }, (_, i) => person(`p${i}`, { likes: i }))));
    expect(top.map((x) => x.rank)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
  });

  it('ギフトの印を席へ渡す', () => {
    const [top] = buildVideoTopSupporters(board([person('aoi'), person('gifter', { giftCount: 2 })]));
    expect(top.participant).toMatchObject({ hasGift: true, giftCount: 2 });
  });

  it('コメントが無ければ空', () => {
    expect(buildVideoTopSupporters(null)).toEqual([]);
  });
});

it('横の欄の影響力の段は、投稿した本人を入れず、コメント数を持つ', async () => {
  const { videoInfluencePeople } = await import('./videoTopSupporters.js');
  const board = { rows: [
    { id: 'ig:owner', name: '本人', comments: [{ text: 'どうも', isCreator: true }] },
    { id: 'ig:hana', name: 'はな', comments: [{ text: 'a' }, { text: 'b' }, { text: 'c' }] },
  ] };
  expect(videoInfluencePeople(board)).toEqual([expect.objectContaining({ userKey: 'ig:hana', nickname: 'はな', count: 3, person: board.rows[1] })]);
  expect(videoInfluencePeople(null)).toEqual([]);
});
