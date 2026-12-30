import { afterEach, describe, expect, it, vi } from 'vitest';
import { readStandings } from '../../extension-youtube/src/eventStandingReader.js';

afterEach(() => vi.unstubAllGlobals());

describe('ふわっちの部門ごとの順位', () => {
  it('1つの部門が読めなくても、ほかの部門と前に読めた値を残す。全部読めなければ失敗にする', async () => {
    let broken = '';
    vi.stubGlobal('fetch', async (/** @type {string} */ url) => {
      const u = new URL(url);
      if (u.pathname === '/events/event_info') return Response.json(['A', 'B'].map((t) => ({ event_key: 'e', event_name: 'テスト', group_name: t, buttons: [{ type: 'RANKING', ranking_type: t }] })));
      if (broken.includes(u.pathname.at(-1) || '')) return new Response('', { status: 500 });
      return Response.json([{ rankings: [], publisher_ranking: { rank: 3, point: 10, next_rank: 2, ranking_up_point: 5 } }]);
    });
    const ctx = {};
    const read = async () => (await readStandings('whowatch', 'ww.100.42', ctx))?.map((c) => c.listKey);
    broken = 'a';
    expect(await read()).toEqual(['B']);
    broken = '';
    expect(await read()).toEqual(['A', 'B']);
    broken = 'a';
    expect(await read()).toEqual(['A', 'B']);
    broken = 'ab';
    expect(await readStandings('whowatch', 'ww.100.42', {}).catch((e) => e.message)).toBe('ranking');
  });

  it('部門が3つある配信でも、その後ろに並ぶ日替わりの順位表まで読む', async () => {
    vi.stubGlobal('fetch', async (/** @type {string} */ url) => {
      const u = new URL(url);
      if (u.pathname === '/events/event_info') {
        return Response.json([
          ...['A', 'B', 'C'].map((t) => ({ event_key: 'e', event_name: 'テスト', group_name: t, buttons: [{ type: 'RANKING', ranking_type: t }] })),
          { event_key: 'daily', event_name: '日替わり', buttons: [{ type: 'RANKING_LIMITED_ITEM', ranking_param: 'daily-gold_b-20261227' }] },
        ]);
      }
      if (u.pathname === '/events/limited_item_rankings') return Response.json({ rankings: [], publisher_ranking: { user_name: 'この配信さん', rank: 29, point: 10, next_rank: 28, rank_up_point: 5 } });
      return Response.json([{ rankings: [], publisher_ranking: { rank: 3, point: 10, next_rank: 2, ranking_up_point: 5 } }]);
    });
    const ctx = /** @type {any} */ ({});
    const cards = await readStandings('whowatch', 'ww.100.42', ctx);
    expect(cards?.map((c) => c.standing.rank)).toEqual([3, 3, 3, 29]);
    expect(ctx.who).toBe('この配信さん');
  });
});
