/** @vitest-environment happy-dom */
import { describe, it, expect } from 'vitest';
import { ytLeaderboardToKoken } from '../../extension-youtube/src/ytNicoShim.js';
import { officialDomRankingRowsToStripRooms } from './officialDomRankingRowsToStripRooms.js';
import { renderTopSupportRankStripInto } from './paintTopSupportRankStyleIntoElement.js';
import { collectInfluenceFaces } from './personTileDom.js';

/**
 * 2026-12-25: Kick・ツイキャス・ミクチャ・SHOWROOM の貢献ランキングの顔が全員「ID なし」で札が出なかった。
 *   各サービスの順位表の応答には人の ID があるのに、順位表の行が名前・数・顔だけになっていた。
 *   行に札だけに使う身元(id → influenceId)を持たせ、userKey は合成キーのまま(ギフト列・レーンに結びつけない)。
 */
const board = {
  capturedAt: 1,
  rows: [
    { rank: 1, name: 'でかファン', xp: 500, iconUrl: '', id: 'kk:@big-fan' },
    { rank: 2, name: '身元なし', xp: 100, iconUrl: '' },
    { rank: 3, name: '形違い', xp: 50, iconUrl: '', id: 'javascript:alert(1)' },
  ],
};

function paint(el, rooms, influenceOf) {
  renderTopSupportRankStripInto(el, rooms, {
    noteText: '公式の貢献度ランキング',
    unitSuffix: '貢',
    ariaLabel: '貢献度ランキング',
    defaultThumbSrc: 'yukkuri.png',
    anonymousFallbackThumbSrc: 'blank.png',
    influenceOf,
  });
}

describe('公式の順位表の顔に札の身元を通す', () => {
  it('順位表の行の id は influenceId として部屋まで届き、userKey は合成キーのまま', () => {
    const koken = ytLeaderboardToKoken(board, [], 'lv900000000001');
    expect(koken?.rows.map((r) => r.influenceId)).toEqual(['kk:@big-fan', undefined, undefined]);
    const rooms = officialDomRankingRowsToStripRooms(koken?.rows || [], { userKeyKind: 'contrib' });
    expect(rooms[0]).toMatchObject({ userKey: '__contrib_0_でかファン', influenceId: 'kk:@big-fan' });
    expect(rooms[0]).not.toHaveProperty('userPageUrl');
    expect(rooms[1]).not.toHaveProperty('influenceId');
  });

  it('札は身元で引かれ、計器はその顔の鍵を数える(身元の無い顔は鍵なし)', () => {
    const koken = ytLeaderboardToKoken(board, [], 'lv900000000001');
    const rooms = officialDomRankingRowsToStripRooms(koken?.rows || [], { userKeyKind: 'contrib' });
    const el = document.createElement('div');
    el.id = 'northStarLaneBody-contributionRanking';
    document.body.append(el);
    /** @type {Array<[string, string | undefined]>} */
    const asked = [];
    paint(el, rooms, (userKey, influenceId) => {
      asked.push([userKey, influenceId]);
      return influenceId === 'kk:@big-fan' ? { label: '1.2万', gold: true } : null;
    });
    expect(asked[0]).toEqual(['__contrib_0_でかファン', 'kk:@big-fan']);
    expect(el.querySelectorAll('.nl-influence-tag').length).toBe(1);
    const faces = collectInfluenceFaces(el);
    expect(faces.map((f) => f.keys)).toEqual(['kk:@big-fan', '', '']);
    expect(faces[0].hasBadge).toBe(true);
    el.remove();
  });
});
