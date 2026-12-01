/**
 * 会場の「場の空気」帯が、保存したレーンの鏡から匿名の割合を数えるとき、
 * 横の欄(メモリ上のセル)と同じ数え方になることを固定する(0.1.2317)。
 * ニコ生の鏡は、名前ありの人(リンク・ギフト・広告の段)が recentTexts: [] を持ち、
 * 以前は会場の帯から消えて「匿名 100%」になっていた。
 */
import { describe, expect, it } from 'vitest';
import { computeAtmosphereBalance, normalizeAtmosphereComments } from './atmosphereBalance.js';
import { buildLaneMirrorSnapshot, restoreLaneMirrorBuckets } from './laneMirror.js';

function mirrorLike() {
  return {
    link: [{ userId: '10689502', nameLine: 'なまえあり', idLine: '広告', recentTexts: [], stats: { a: 4452 } }],
    gift: [{ userId: '3723821', nameLine: '４号たん', idLine: 'ギフト', recentTexts: [], stats: { c: 33, g: 6500 } }],
    ad: [],
    konta: [],
    tanu: [
      { userId: 'a:x1', nameLine: '匿名', recentTexts: ['こんにちは', 'すごい'] },
      { userId: 'a:x2', nameLine: '匿名', recentTexts: ['草'] },
    ],
  };
}

describe('会場の場の空気: 匿名の割合', () => {
  it('鏡の名前ありの人(本文なし)も1人分として数え、匿名 100% にならない', () => {
    const bal = computeAtmosphereBalance(mirrorLike());
    expect(bal.anonymousComments).toBe(3);
    expect(bal.total).toBe(5);
    expect(bal.anonymousRateText).toBe('匿名 60%');
    expect(bal.namedPeople).toBe(2);
  });

  it('保存した鏡と、メモリ上のセル(entry.userId / meta.nameLine)で同じ割合になる', () => {
    const snapCells = mirrorLike();
    const mem = {
      link: [{ entry: { userId: '10689502' }, meta: { nameLine: 'なまえあり', idLine: '広告' }, title: 'なまえあり' }],
      gift: [{ entry: { userId: '3723821' }, meta: { nameLine: '４号たん', idLine: 'ギフト' }, title: '４号たん' }],
      ad: [],
      konta: [],
      tanu: [
        { entry: { userId: 'a:x1' }, meta: { nameLine: '匿名' }, title: '匿名', recentTexts: ['こんにちは', 'すごい'] },
        { entry: { userId: 'a:x2' }, meta: { nameLine: '匿名' }, title: '匿名', recentTexts: ['草'] },
      ],
    };
    const a = computeAtmosphereBalance(snapCells);
    const b = computeAtmosphereBalance(mem);
    expect(b.anonymousRateText).toBe(a.anonymousRateText);
    expect(b.namedPeople).toBe(a.namedPeople);
  });

  it('鏡を作って戻しても、匿名の割合は変わらない', () => {
    const snap = buildLaneMirrorSnapshot({
      liveId: 'lv1',
      buckets: {
        link: [{ entry: { userId: '10689502' }, meta: { nameLine: 'なまえあり', idLine: '広告' }, title: 'なまえあり', displaySrc: '' }],
        gift: [], ad: [], konta: [],
        tanu: [{ entry: { userId: 'a:x1' }, meta: { nameLine: '匿名', idLine: 'a:x1' }, title: '匿名', displaySrc: '', recentTexts: ['こんにちは'] }],
      },
      pickedLength: 2,
      totalCandidates: 2,
    });
    const fromSnap = computeAtmosphereBalance(snap);
    const fromRestored = computeAtmosphereBalance(restoreLaneMirrorBuckets(snap));
    expect(fromSnap.anonymousRateText).toBe('匿名 50%');
    expect(fromRestored.anonymousRateText).toBe(fromSnap.anonymousRateText);
  });

  it('鏡でない行(横の欄のボードの rows)は、本文の無い人を足さない(従来どおり)', () => {
    const rows = normalizeAtmosphereComments({ rows: [{ userId: '123', name: 'なまえ', recentTexts: [] }, { userId: 'a:1', recentTexts: ['こんにちは'] }] });
    expect(rows).toHaveLength(1);
    expect(rows[0].isAnonymous).toBe(true);
  });
});
