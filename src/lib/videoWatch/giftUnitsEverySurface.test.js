// 1 回で 3 個のギフトを、取得 → 人ごと → 全体 → 保存する行 → 会場の席 → 応援者ランキング → レポートの行まで流し、
//   どこでも 3 個のままかを録画のサービスごとに比べる。個数の数え方の正本は giftRowUnits(ytMembershipGift.js)。
import { describe, expect, it } from 'vitest';
import { Window } from 'happy-dom';
import { readVodWatchDom, countTwitchVodPageSignals } from './vodCommentsFromDom.js';
import { buildVodVideoWatchCardModel } from './videoWatchCard.js';
import { buildVideoTopSupporters } from './videoTopSupporters.js';
import { buildVideoVenueGridModel } from '../videoVenueGrid.js';
import { exportCommentFromStoredRow } from '../youtube/exportStoredComments.js';
import { accumulatedVideoCard, mergeVideoRecordedRows, videoRecordedCommentId } from './videoRecordedCard.js';
import { hydrateVideoWatchCardBehavior } from './videoWatchCardStorage.js';
import { giftRowUnits } from '../youtube/ytMembershipGift.js';
import { parseWwArchiveComments } from '../whowatch/wwArchiveSeed.js';

/** @param {string} html @returns {any} */
function docOf(html) {
  const win = new Window();
  win.document.body.innerHTML = html;
  return win.document;
}
const kickLine = (/** @type {number} */ i, /** @type {string} */ name, /** @type {string} */ body) =>
  `<div data-index="${i}"><span class="whitespace-nowrap">00:1${i}</span><button data-prevent-expand title="${name}">${name}</button><span class="font-normal">${body}</span></div>`;
const wwUser = (/** @type {number} */ id, /** @type {string} */ path) => ({ id, user_path: path, name: path, user_profile: {} });

const CASES = [
  {
    platform: 'kick', giver: 'kk:@giver',
    read: () => readVodWatchDom(docOf(`<div id="chatroom-messages">${kickLine(1, 'fan', 'こんにちは')}${kickLine(2, 'giver', 'is gifting 3 Subs')}</div>`), { platform: 'kick' }),
    whole: (/** @type {any} */ read) => read.pageSignals?.gifts,
  },
  {
    platform: 'twitch', giver: 'tw:giver',
    read: () => readVodWatchDom(docOf(''), { platform: 'twitch' }, { twSeedRows: [
      { commentId: 'a', login: 'fan', offsetSec: 1, text: 'こんにちは' },
      { commentId: 'b', login: 'giver', offsetSec: 2, text: "giver is gifting 3 Tier 1 Subs to someone's community!" },
      { commentId: 'c', login: 'giver', offsetSec: 3, text: 'giver gifted a Tier 1 sub to fan!' },
    ] }),
    whole: () => countTwitchVodPageSignals(docOf('<div class="video-chat"></div>')).gifts || null,
  },
  {
    platform: 'whowatch', giver: 'ww:33',
    read: () => readVodWatchDom(docOf(''), { platform: 'whowatch', videoId: '1' }, { wwSeedRows: parseWwArchiveComments({ comments: [
      { id: 2, user: wwUser(33, 'w:giver'), comment_type: 'BY_PLAYITEM', message: '<b>ポンボン</b>を3個プレゼントしました (30点)', not_escaped: true, posted_at: 1791530000000, item_count: 3, play_item_pattern: { name: 'ポンボン' } },
      { id: 1, user: wwUser(11, 'w:fan'), comment_type: 'BY_PUBLIC', message: 'こんにちは', posted_at: 1791520000000 },
    ] }, '1') }),
    whole: () => null,
  },
];

describe('1 回で 3 個のギフトは、どの集計でも 3 個', () => {
  for (const c of CASES) {
    it(c.platform, () => {
      const read = /** @type {any} */ (c.read());
      const person = read.authors.find((/** @type {any} */ a) => a.id === c.giver);
      expect(person?.giftCount).toBe(3);
      expect(person.comments.filter((/** @type {any} */ x) => x.paid)).toHaveLength(1); // 贈った回数は 1 回
      const whole = c.whole(read);
      if (whole != null) expect(whole).toBe(3);

      const card = /** @type {any} */ (buildVodVideoWatchCardModel({ platform: c.platform, videoId: '1', videoAuthors: read.authors }));
      expect(card.behavior.giftCountTotal).toBe(3);
      const saved = card.videoRows.filter((/** @type {any} */ r) => r.paid);
      expect(saved.map(giftRowUnits)).toEqual([3]);
      expect(saved.map((/** @type {any} */ r, /** @type {number} */ i) => giftRowUnits(exportCommentFromStoredRow(r, i, 'v1')))).toEqual([3]);

      // 記録に残してカードを作り直したあと、控えから戻したあと、個数の無い前の版の控えへ読み足したあと
      const observed = card.videoRows.map((/** @type {any} */ r) => ({ ...r, id: videoRecordedCommentId({ officialId: r.id }) }));
      const rows = JSON.parse(JSON.stringify(mergeVideoRecordedRows([], observed)));
      const kept = JSON.parse(JSON.stringify(accumulatedVideoCard(null, { ...card, videoId: '1' }, rows, 'k')));
      const old = rows.map((/** @type {any} */ { giftCount: _, ...r }) => r);
      for (const behavior of [card.behavior, kept.behavior, hydrateVideoWatchCardBehavior(kept, rows), hydrateVideoWatchCardBehavior(kept, mergeVideoRecordedRows(old, rows))]) {
        const seats = buildVideoVenueGridModel(behavior)?.bands.flatMap((b) => b.seats) || [];
        expect(seats.map((s) => s.giftCount).sort()).toEqual([0, 3]);
        const top = buildVideoTopSupporters(behavior).map((x) => x.participant).find((p) => p.giftCount > 0);
        expect(top).toMatchObject({ hasGift: true, giftCount: 3 });
      }
    });
  }
});
