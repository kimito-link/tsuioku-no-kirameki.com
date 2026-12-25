// ニコ生以外の画面で「匿名1234」が出ないこと(2026-12-25 本物の YouTube 動画で、名前のある人のカードが「匿名7688」だった)
import { afterEach, describe, expect, it } from 'vitest';
import { setNicoAnonymousEnabled } from './nicoAnonymousDisplay.js';
import { anonymousDisplayLabel, NAME_UNKNOWN_LABEL } from './nicoUserPage.js';
import { buildVenueHoverCardModel, venueParticipantDisplayName } from './venueHoverCard.js';
import { resolvePickupSpeaker } from './venuePickupSpeaker.js';
import { venueSeatEntryToLaneItem } from './venueLaneBuckets.js';
import { negativeLeaningPeople } from './moodPeople.js';
import { storyUserLaneMetaLines } from './storyUserLaneMeta.js';
import { comeviewAnonLabel } from './comeviewUserNotes.js';
import { letterOfName } from './letterFace.js';

afterEach(() => setNicoAnonymousEnabled(true));

const NAME = 'きらめき太郎';
const IDS = ['octopusenthusiast', 'hikakin', 'りんく', 'UCabcdefghijklmnopqrstuv', 'tw:12345', '8029709044'];
const RUDE = ['つまらん', '下手', '帰れ', '飽きた', 'へえ'];

/** 人の呼び名を作る所。新しい画面を足したらここにも足す。 @type {Record<string, (id: string, name: string) => unknown>} */
const PLACES = {
  '席のカード': (uid, displayName) => buildVenueHoverCardModel({ uid, displayName, platformId: 'youtube', count: 1 }),
  '席のカード(サービス名なし)': (uid, displayName) => buildVenueHoverCardModel({ uid, displayName, count: 1 }),
  '席の名前': (uid, name) => venueParticipantDisplayName(name, uid, 'youtube'),
  '席と応援者トップ': (userId, name) => venueSeatEntryToLaneItem({ seatIndex: 0, participant: { userId, name } }),
  'PICK UP': (userId, name) => resolvePickupSpeaker({ userId, name }),
  '応援マス': (userId, nickname) => storyUserLaneMetaLines({ userId, nickname }, ''),
  '場の空気の人': (userId, name) => negativeLeaningPeople(RUDE.map((text) => ({ text, userId, name }))),
  'コメント一覧': (userId) => comeviewAnonLabel(userId)
};

describe('ニコ生以外の画面では、だれにも「匿名1234」を付けない', () => {
  it.each(Object.entries(PLACES))('%s', (_place, make) => {
    setNicoAnonymousEnabled(false);
    for (const id of IDS) {
      for (const name of [NAME, '']) expect(JSON.stringify(make(id, name)), `${id} / ${name}`).not.toMatch(/匿名\d/);
    }
  });

  it('名前が分かっていれば名前、分からなければ「名前未取得」', () => {
    setNicoAnonymousEnabled(false);
    expect(resolvePickupSpeaker({ userId: 'hikakin', name: NAME }).name).toBe(NAME);
    expect(buildVenueHoverCardModel({ uid: 'hikakin', displayName: NAME, count: 1 }).idLine).toBe('ID:@hikakin');
    expect(anonymousDisplayLabel('hikakin')).toBe(NAME_UNKNOWN_LABEL);
    expect(letterOfName(NAME_UNKNOWN_LABEL, 'hikakin')).toBe(''); // 丸に「名」と出さない
  });

  it('PICK UP は、画面の中だけの数字の ID もニコニコのページも出さない', () => {
    setNicoAnonymousEnabled(false);
    const { name, idLine, href, avatar } = resolvePickupSpeaker({ userId: '8029709044', name: NAME });
    expect({ name, idLine, href }).toEqual({ name: NAME, idLine: '', href: '' });
    expect(avatar).not.toMatch(/nimg\.jp/);
  });

  it('ニコ生の画面では、匿名の人に今までどおり番号が付く', () => {
    const anon = 'a:AbCdEfGhIjKlMnOp';
    for (const make of [PLACES['席のカード(サービス名なし)'], PLACES['席と応援者トップ'], PLACES['PICK UP'], PLACES['コメント一覧']]) {
      expect(JSON.stringify(make(anon, ''))).toMatch(/匿名\d/);
    }
  });
});

describe('ニコ生・ニコ動の画面でも、匿名でない人には「匿名1234」を付けない', () => {
  const REGISTERED = '19707371';
  const NAME_ONLY = 'gift:ななみ'; // 動画のギフト・広告は ID が無く名前だけで届く
  const NICO_PLACES = {
    ...PLACES,
    '席のカード': (/** @type {string} */ uid, /** @type {string} */ displayName) => buildVenueHoverCardModel({ uid, displayName, platformId: 'niconico', count: 1 }),
    '席の名前': (/** @type {string} */ uid, /** @type {string} */ name) => venueParticipantDisplayName(name, uid, 'niconico'),
    '呼び名の正本': (/** @type {string} */ uid, /** @type {string} */ name) => anonymousDisplayLabel(uid, name)
  };

  it.each(Object.entries(NICO_PLACES))('%s', (_place, make) => {
    for (const id of [REGISTERED, NAME_ONLY]) {
      for (const name of [NAME, '']) expect(JSON.stringify(make(id, name)), `${id} / ${name}`).not.toMatch(/匿名\d/);
    }
  });

  it('名前がまだ届いていない登録ユーザーは ID、名前だけの人は名前', () => {
    expect(anonymousDisplayLabel(REGISTERED)).toBe(`ID ${REGISTERED}`);
    for (const platformId of ['', 'niconico']) expect(venueParticipantDisplayName('', REGISTERED, platformId)).toBe(`ID ${REGISTERED}`);
    expect(venueSeatEntryToLaneItem({ seatIndex: 0, participant: { userId: REGISTERED, name: '' } })?.title).toBe(`ID ${REGISTERED}`);
    expect(resolvePickupSpeaker({ userId: NAME_ONLY, name: 'ななみ' }).name).toBe('ななみ');
    expect(resolvePickupSpeaker({ userId: '', name: 'ななみ' }).name).toBe('ななみ');
    expect(letterOfName(`ID ${REGISTERED}`, REGISTERED)).toBe(''); // 丸に「I」と出さない
  });
});
