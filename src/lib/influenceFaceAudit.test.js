/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { auditInfluenceFaces, influenceFaceKeysValue } from './influenceFaceAudit.js';
import { collectInfluenceFaces, syncPersonTileInfluence } from './personTileDom.js';

const now = 1_000_000_000_000;
const map = {
  'kk:1001': { count: 12345, at: now },
  'tt:@kawa': { count: 300, at: now },
  'tt:none': { count: null, at: now },
};

/** @param {string} id @param {string} where */
function laneTile(id, where) {
  const box = document.createElement('div');
  box.id = where;
  const tile = document.createElement('div');
  const img = document.createElement('img');
  img.className = 'nl-story-userlane-avatar';
  tile.appendChild(img);
  box.appendChild(tile);
  document.body.appendChild(box);
  return tile;
}

describe('控えがあるのに札が出ていない顔を数える', () => {
  it('人数の鍵は行の entry からも人そのものからも引ける', () => {
    expect(influenceFaceKeysValue({ entry: { userId: 'kk:1001' } })).toContain('kk:1001');
    expect(influenceFaceKeysValue({ userId: 'tt:kawa' })).toContain('tt:@kawa');
  });

  it('札の無い顔・人数を取りに行けていない顔・鍵の無い顔を場所ごとに分けて数える', () => {
    const faces = [
      { where: 'lane', keys: 'kk:1001', hasBadge: true },
      { where: 'venue', keys: 'tt:kawa tt:@kawa', hasBadge: false },
      { where: 'venue', keys: 'tt:none', hasBadge: false },
      { where: 'venue', keys: 'tt:unread', hasBadge: false },
      { where: 'venue', keys: '', hasBadge: false },
    ];
    const r = auditInfluenceFaces(faces, map, now);
    expect(r).toMatchObject({ faces: 5, withCount: 2, missing: 1, missingKeys: ['tt:@kawa'], unread: 1, unreadKeys: ['tt:unread'], noKeys: 1 });
    expect(r.byWhere.venue).toEqual({ faces: 4, withCount: 1, missing: 1, unread: 1, noKeys: 1 });
  });

  it('期限切れの控えは、まだ読んでいない顔に数える', () => {
    const old = { 'kk:1001': { count: 5, at: now - 2 * 24 * 60 * 60 * 1000 } };
    expect(auditInfluenceFaces([{ where: 'lane', keys: 'kk:1001', hasBadge: false }], old, now)).toMatchObject({ missing: 0, unread: 1 });
  });

  it('タイルに刻んだ鍵と札を画面から読み、札が付けば抜けは0になる', () => {
    document.body.innerHTML = '';
    const tile = laneTile('kk:1001', 'storyLane');
    const row = { entry: { userId: 'kk:1001' } };
    syncPersonTileInfluence(tile, {}, row);
    expect(auditInfluenceFaces(collectInfluenceFaces(document), map, now)).toMatchObject({ withCount: 1, missing: 1 });
    syncPersonTileInfluence(tile, { influenceLabel: '1.2万' }, row);
    const r = auditInfluenceFaces(collectInfluenceFaces(document), map, now);
    expect(r).toMatchObject({ withCount: 1, missing: 0 });
    expect(Object.keys(r.byWhere)).toEqual(['storyLane']);
  });
});
