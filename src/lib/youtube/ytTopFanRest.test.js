// @vitest-environment happy-dom
// YouTube のトップファン 11位から下: 順位が同じまま、顔と影響力の札があとから届いても出ること。
import { beforeEach, describe, expect, it } from 'vitest';
import { createYtTopFanRest } from '../../../extension-youtube/src/ytTopFanRest.js';
import { createVenueOfficialBoard } from '../../extension/venueOfficialBoard.js';
import { anonymousIdenticonDataUrl } from '../anonymousIdenticon.js';
import { clearFaceNamesForTest } from '../letterFace.js';

const FACE = 'https://yt3.ggpht.com/a=s88';
/** @param {Record<string, unknown>} [over] */
const rowsWith = (over = {}) => [
  { rank: 11, name: '@shio', contribution: 900, thumbnailUrl: '', ...over },
  { rank: 12, name: '@kon', contribution: 800, thumbnailUrl: '' },
];

describe('トップファン 11位から下', () => {
  /** @type {Record<string, { label: string, gold: boolean }>} */
  let marks;
  let changed = () => {};
  /** @type {ReturnType<typeof createYtTopFanRest>} */
  let list;
  /** @type {HTMLElement} */
  let body;
  beforeEach(() => {
    clearFaceNamesForTest();
    document.body.innerHTML = '<div></div>';
    body = /** @type {HTMLElement} */ (document.body.firstElementChild);
    marks = {};
    list = createYtTopFanRest({ markFor: ({ handle }) => marks[handle] || null, onMarksChange: (fn) => { changed = fn; } });
  });
  const li = (i = 0) => /** @type {HTMLElement} */ (body.querySelectorAll('li')[i]);
  const src = (i = 0) => li(i).querySelector('img')?.getAttribute('src');

  it('順位が同じまま顔が届いたら、行を作り直さずに顔だけ替わる', () => {
    list.paint(body, rowsWith());
    const first = li();
    expect(src()).toBe(anonymousIdenticonDataUrl('name:@shio'));
    list.paint(body, rowsWith({ thumbnailUrl: FACE }));
    expect(li()).toBe(first);
    expect(src()).toBe(FACE);
    // あとの読み直しで顔の URL が空に戻っても、出ている顔を消さない
    list.paint(body, rowsWith());
    expect(src()).toBe(FACE);
  });

  it('人数が後から届いたら札が付き、値が変われば替わり、無くなれば外れる', () => {
    list.paint(body, rowsWith());
    const first = li();
    const badge = () => li().querySelector('a')?.nextElementSibling;
    expect(li().textContent).toBe('11@shio900 XP');
    marks['@shio'] = { label: '2.5万', gold: false };
    changed();
    expect(badge()?.textContent).toBe('2.5万');
    marks['@shio'] = { label: '3万', gold: true };
    list.paint(body, rowsWith());
    expect(badge()?.textContent).toBe('3万');
    delete marks['@shio'];
    changed();
    expect(li().textContent).toBe('11@shio900 XP');
    expect(li()).toBe(first);
  });

  it('顔が読めなければ頭文字の丸に替わり、別の URL が届いたらもう一度読む', () => {
    list.paint(body, rowsWith({ thumbnailUrl: FACE }));
    li().querySelector('img')?.dispatchEvent(new Event('error'));
    expect(src()).toBe(anonymousIdenticonDataUrl('name:@shio'));
    list.paint(body, rowsWith({ thumbnailUrl: FACE }));
    expect(src()).toBe(anonymousIdenticonDataUrl('name:@shio'));
    list.paint(body, rowsWith({ thumbnailUrl: `${FACE}2` }));
    expect(src()).toBe(`${FACE}2`);
  });

  it('XP や順位が変わったら行を作り直し、開いた状態は保つ。行が無くなれば消える', () => {
    list.paint(body, rowsWith());
    const det = /** @type {HTMLDetailsElement} */ (body.querySelector('details'));
    det.open = true;
    list.paint(body, rowsWith({ contribution: 950 }));
    expect(li().textContent).toContain('950 XP');
    expect(/** @type {HTMLDetailsElement} */ (body.querySelector('details')).open).toBe(true);
    list.paint(body, []);
    expect(body.querySelector('details')).toBeNull();
    list.paint(body, rowsWith());
    expect(body.querySelectorAll('details')).toHaveLength(1);
  });

  it('会場の順位表と同じ人なら、顔(届く前・失敗のあと)と札が同じ', async () => {
    marks['@shio'] = { label: '2.5万', gold: false };
    const venue = createVenueOfficialBoard({
      liveKey: () => 'lv1',
      read: async (k) => ({ [k]: { liveId: 'lv1', rows: [{ rank: 11, name: '@shio', contribution: 900, thumbnailUrl: FACE }] } }),
      markFor: ({ userId }) => marks[userId] || null,
    });
    venue.tick(1000);
    await new Promise((r) => setTimeout(r, 0));
    list.paint(body, rowsWith({ thumbnailUrl: FACE }));
    const venueImg = /** @type {HTMLImageElement} */ (venue.el.querySelector('img'));
    expect(src()).toBe(venueImg.getAttribute('src'));
    venueImg.dispatchEvent(new Event('error'));
    li().querySelector('img')?.dispatchEvent(new Event('error'));
    expect(src()).toBe(venueImg.getAttribute('src'));
    expect(li().querySelector('a')?.nextElementSibling?.textContent).toBe(venue.el.querySelector('.nlsb-speech-count')?.textContent);
  });
});
