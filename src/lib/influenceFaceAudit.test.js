/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { NOT_PERSON_FACE_IMG_CLASSES, PERSON_FACE_IMG_CLASSES, PERSON_FACE_IMG_SELECTOR, auditInfluenceFaces, influenceFaceKeysValue } from './influenceFaceAudit.js';
import { collectInfluenceFaces, collectUnregisteredFaces, influenceFaceAttr, syncPersonTileInfluence } from './personTileDom.js';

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
    expect(r.byWhere.venue).toEqual({ faces: 4, withCount: 1, noCount: 1, missing: 1, unread: 1, noKeys: 1, unregistered: 0 });
  });

  it('一度付いた札が消えたら dropped、控えから人数が消えたら lost(2026-12-25 りんく「また消えてる」)', () => {
    const memory = { badged: new Set(), counted: new Set() };
    const first = auditInfluenceFaces([{ where: 'venue', keys: 'kk:1001', hasBadge: true }, { where: 'venue', keys: 'tt:@kawa', hasBadge: true }], map, now, [], memory);
    expect(first).toMatchObject({ dropped: 0, lost: 0 });
    // 同じ人の顔が描き直されて札が無くなった・控えから人が消えた
    const second = auditInfluenceFaces([{ where: 'venue', keys: 'kk:1001', hasBadge: false }, { where: 'venue', keys: 'tt:@kawa', hasBadge: false }], { 'kk:1001': map['kk:1001'] }, now, [], memory);
    expect(second).toMatchObject({ dropped: 2, lost: 1, droppedAt: ['venue kk:1001', 'venue tt:@kawa'] });
    // 記憶を渡さなければ今までどおり
    expect(auditInfluenceFaces([{ where: 'venue', keys: 'kk:1001', hasBadge: false }], map, now)).toMatchObject({ dropped: 0, lost: 0, missing: 1 });
  });

  it('30日より前の控えは、まだ読んでいない顔に数える', () => {
    const old = { 'kk:1001': { count: 5, at: now - 31 * 24 * 60 * 60 * 1000 } };
    expect(auditInfluenceFaces([{ where: 'lane', keys: 'kk:1001', hasBadge: false }], old, now)).toMatchObject({ missing: 0, unread: 1 });
  });

  it('読んでから24時間たっただけの人の札が無ければ、抜けに数える', () => {
    const day = { 'kk:1001': { count: 5, at: now - 2 * 24 * 60 * 60 * 1000 } };
    expect(auditInfluenceFaces([{ where: 'lane', keys: 'kk:1001', hasBadge: false }], day, now)).toMatchObject({ missing: 1, unread: 0 });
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

describe('札の部品を通っていない顔を数える', () => {
  it('部品を通っていない人の顔の画像は unregistered、通った顔(HTML の印つき)は数えて札を見る', () => {
    document.body.innerHTML = '';
    const box = document.createElement('div');
    box.id = 'venueSpeech';
    box.innerHTML = `<div${influenceFaceAttr({ userId: 'kk:1001' })}><img class="nlsb-roster-avatar" src="a.png"></div>`
      + '<div><img class="nlsb-pickup__face" src="b.png"></div><img class="nl-live-stat-icon" src="c.png"><img class="nlsb-hover-card__avatar">';
    document.body.appendChild(box);
    const r = auditInfluenceFaces(collectInfluenceFaces(document), map, now, collectUnregisteredFaces(document, PERSON_FACE_IMG_SELECTOR));
    expect(r.withCount).toBe(1);
    expect(r.missing).toBe(1);
    expect(r.unregistered).toBe(1);
    expect(r.unregisteredAt).toEqual(['venueSpeech nlsb-pickup__face']);
    expect(r.byWhere.venueSpeech).toMatchObject({ faces: 2, unregistered: 1, missing: 1 });
  });

  it('人数が無いと分かっている顔は noCount', () => {
    document.body.innerHTML = '';
    syncPersonTileInfluence(laneTile('a', 'lane'), {}, { userId: 'tt:none' });
    expect(auditInfluenceFaces(collectInfluenceFaces(document), map, now).noCount).toBe(1);
  });

  it('ソースにある画像の class は、人の顔か人の顔でないかのどちらかに分けてある', () => {
    const files = [...readdirRecursive('src'), ...readdirRecursive('extension-youtube/src')].filter((f) => f.endsWith('.js') && !f.includes('.test.'));
    const classes = new Set();
    for (const f of files) {
      const s = fs.readFileSync(f, 'utf8');
      for (const m of s.matchAll(/<img[^>]*?class="([^"$]+)/g)) classes.add(m[1].split(/\s+/)[0]);
      for (const m of s.matchAll(/createElement\(['"]img['"]\)/g)) {
        const c = /className\s*=\s*['"`]([^'"`$ ]+)/.exec(s.slice(m.index, m.index + 400));
        if (c) classes.add(c[1]);
      }
    }
    const known = new Set([...PERSON_FACE_IMG_CLASSES, ...NOT_PERSON_FACE_IMG_CLASSES]);
    expect([...classes].filter((c) => !known.has(c)).sort()).toEqual([]);
  });
});

/** @param {string} dir @returns {string[]} */
function readdirRecursive(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? readdirRecursive(path.join(dir, d.name)) : [path.join(dir, d.name)]));
}

describe('イベントランキングの配信者の顔', () => {
  it('イベントランキングの配信者の顔は、札を付けない決まりなので部品の抜けに数えない。印の無い同じ顔は数える', () => {
    document.body.innerHTML = '';
    const box = document.createElement('div');
    box.id = 'northStarLaneBody-eventBroadcasters';
    box.innerHTML = '<span class="nl-top-support-rank__thumb-wrap" data-nl-influence-skip="broadcaster"><img class="nl-top-support-rank__thumb" src="a.png"></span>'
      + '<span class="nl-top-support-rank__thumb-wrap"><img class="nl-top-support-rank__thumb" src="b.png"></span>';
    document.body.appendChild(box);
    const got = collectUnregisteredFaces(document, PERSON_FACE_IMG_SELECTOR);
    expect(got).toHaveLength(1);
  });
});
