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
});
