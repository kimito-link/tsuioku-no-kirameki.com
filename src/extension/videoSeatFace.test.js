/** @vitest-environment happy-dom */
import { beforeEach, expect, it } from 'vitest';
import { avatarFallbackFaceForUrl } from '../lib/avatarFallbackFromUrl.js';
import { clearFaceNamesForTest } from '../lib/letterFace.js';
import { buildPersonTileEl } from '../lib/personTileDom.js';
import { createSupportAvatarLoadGuard } from '../lib/supportGrowthAvatarLoad.js';
import { venueSeatEntryToLaneItem } from '../lib/venueLaneBuckets.js';
import { buildVideoVenueGridModel } from '../lib/videoVenueGrid.js';
import { buildVideoTopSupporters } from '../lib/videoWatch/videoTopSupporters.js';
import { viewerBehaviorLaneFaceSrc } from './viewerBehaviorLiveLayout.js';

const PEOPLE = ['KatuMa-x3g', 'aozora', 'bunko', 'chika', 'daichi', 'emiri'];
const board = (/** @type {string} */ avatarUrl) => ({
  contentKind: 'video',
  platform: 'youtube',
  rows: PEOPLE.map((name, i) => ({
    id: `UC${String(i).repeat(22)}`, name: `@${name}`, handle: `@${name}`, avatarUrl, commentCount: 1, comments: [{ text: 'こんにちは' }]
  }))
});

/** 会場の札の顔。画像の読み込みが終わる前と、読めなかったときに出る絵。 @param {any} participant */
function seatFace(participant) {
  const guard = createSupportAvatarLoadGuard({ fallbackSrc: 'https://example.com/blank.jpg', fallbackSrcFor: avatarFallbackFaceForUrl });
  const item = /** @type {any} */ (venueSeatEntryToLaneItem({ seatIndex: 0, participant }));
  const tile = buildPersonTileEl(item, {
    storyAvatarLoadGuard: { pickDisplaySrc: guard.pickDisplaySrc, noteRemoteAttempt: () => {} },
    isHttpOrHttpsUrl: (u) => /^https?:/.test(String(u)),
    storyTileUsesYukkuriTvStyle: () => false
  });
  return /** @type {HTMLImageElement} */ (tile.querySelector('img')).src;
}

beforeEach(clearFaceNamesForTest);

it.each([['アイコンが無い', ''], ['アイコンが読めない', 'https://yt3.ggpht.com/none=s88']])('%s人は、動画の会場の席と応援者トップでも横の欄と同じ丸になる', (_label, avatarUrl) => {
  const b = board(avatarUrl);
  const want = b.rows.map((r) => viewerBehaviorLaneFaceSrc({ ...r, avatarUrl: '' }, 'youtube'));
  expect(new Set(want).size).toBe(PEOPLE.length);
  const byId = (/** @type {string} */ id) => want[b.rows.findIndex((r) => r.id === id)];

  const seats = /** @type {any} */ (buildVideoVenueGridModel(b)).bands.flatMap((/** @type {any} */ x) => x.seats);
  expect(seats).toHaveLength(PEOPLE.length);
  for (const s of seats) expect(seatFace({ key: s.key, userId: s.tileUserId, faceKey: s.faceKey, name: s.name, avatar: s.avatarUrl })).toBe(byId(s.userId));

  const top = buildVideoTopSupporters(b);
  expect(top).toHaveLength(PEOPLE.length);
  for (const t of top) expect(seatFace(t.participant)).toBe(byId(t.participant.key.slice(2)));
});
