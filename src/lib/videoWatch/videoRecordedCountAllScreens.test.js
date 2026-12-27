// 動画の「記録」の件数が、横の欄の上の数字・会場の帯・計器で同じになることを、材料の組み合わせ全部で見る。
import { describe, expect, it } from 'vitest';
import { videoTopStatsModel } from './videoTopStats.js';
import { VIDEO_SURFACE_PLATFORMS, videoCardRecordedCount, videoSurfaceSnapshot } from './videoSurfaceRoster.js';
import { videoCardReadComments, videoRecordedCountHint } from '../youtube/ytVideoWatchCard.js';
import { venueItemsForPlatform } from '../platform/platformMetrics.js';
import { buildVodVideoWatchCardModel } from './videoWatchCard.js';

const VID = 'v1';
const person = (/** @type {number} */ i, /** @type {number} */ n) => ({ id: `u${i}`, name: `応援${i}`, commentCount: n });

/** @param {any} card 画面ごとの「記録」 */
function recordedOnScreens(card) {
  const wrap = { videoId: VID, card };
  return {
    top: videoTopStatsModel(card)?.recorded ?? null,
    venue: videoCardReadComments(wrap, VID),
    // まとめの件数(itemCount)が無いときの、会場の数字
    hint: videoRecordedCountHint({}, wrap, VID),
    gauge: videoSurfaceSnapshot(card).recorded,
  };
}

const cards = [];
for (const readComments of [undefined, null, 0, 5, 100]) {
  for (const loaded of [undefined, 0, 4, 100]) {
    for (const official of [undefined, null, 0, 3, 100]) {
      for (const people of ['none', 'rows', 'total', 'both', 'empty']) {
        cards.push({
          readComments,
          ...(loaded === undefined ? {} : { commentFeed: { loaded, total: official } }),
          facts: { commentTotal: official },
          behavior: {
            ...(people === 'rows' || people === 'both' ? { rows: [person(1, 2), person(2, 1)] } : {}),
            ...(people === 'total' || people === 'both' ? { commentsTotal: 3 } : {}),
            ...(people === 'empty' ? { rows: [], commentsTotal: 0 } : {}),
          },
        });
      }
    }
  }
}

describe('動画の「記録」は、どの画面でも同じ数', () => {
  it(`読み込んだ行・ためた行・公式・投稿者の合計の ${cards.length} 通りで一致する`, () => {
    for (const card of cards) {
      const n = videoCardRecordedCount(card);
      expect(recordedOnScreens(card), JSON.stringify(card)).toEqual({ top: n, venue: n, hint: n || null, gauge: n ?? 0 });
    }
  });

  it('行の数が無く、公式 100・投稿者の合計 3 なら、どの画面も 3', () => {
    expect(recordedOnScreens({ facts: { commentTotal: 100 }, behavior: { commentsTotal: 3 } })).toEqual({ top: 3, venue: 3, hint: 3, gauge: 3 });
  });

  it('公式の件数を記録として出さない', () => {
    expect(recordedOnScreens({ facts: { commentTotal: 100 }, behavior: { commentsTotal: 100 } })).toEqual({ top: null, venue: null, hint: null, gauge: 0 });
    expect(recordedOnScreens({ facts: { commentTotal: 100 }, commentFeed: { loaded: 0, total: 100 } }).top).toBeNull();
  });

  it('全サービスの録画のカードと会場の帯も同じ数(公式の件数が分かっていても)', () => {
    for (const platform of VIDEO_SURFACE_PLATFORMS.filter((p) => p !== 'youtube' && p !== 'niconico')) {
      const card = buildVodVideoWatchCardModel({
        platform,
        videoId: VID,
        pageKey: `${platform}:${VID}`,
        videoAuthors: [person(1, 2), person(2, 1)].map((p) => ({ ...p, channelId: p.id, userId: p.id })),
        facts: { commentTotal: 100 },
      });
      const s = recordedOnScreens(card);
      expect(s, platform).toEqual({ top: s.top, venue: s.top, hint: s.top, gauge: s.top });
      expect(s.top, platform).toBe(3);
      const items = venueItemsForPlatform(platform, { facts: { contentKind: 'video', readComments: s.venue } });
      expect(items?.find((i) => i.key === 'records')?.text, platform).toBe('3');
    }
  });
});
