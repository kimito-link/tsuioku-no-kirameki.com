import { describe, it, expect } from 'vitest';
import {
  nicoVideoSupportersFromPickupJson,
  mergeNicoVideoSupportAttr,
  unpackNicoVideoSupport,
  nicoVideoPeopleAndComments,
} from './nicoVideoComments.js';
import { buildNicoVideoWatchCardModel } from './nicoVideoWatchCard.js';
import { collectPageCaptureGaugeInput } from '../pageCaptureGauge.js';

// pickup_supporters の応答の形(nicoVideoComments.test.js と同じ sm9 の人)。
// ニコニ広告をした人が1人だけの動画では、「この動画の貢献1位」と「最近の貢献」の両方に同じ人が入る。
const PICKUP_SAME_AD_PERSON = {
  data: {
    supporters: {
      adTopSupporter: { userId: 36715409, supporterName: '深海' },
      adRecentSupporter: { userId: 36715409, supporterName: '深海' },
      giftRecentSupporter: { userId: 143729831, supporterName: '7728F' },
    },
  },
};

function build() {
  const supporters = nicoVideoSupportersFromPickupJson(PICKUP_SAME_AD_PERSON);
  const support = unpackNicoVideoSupport(mergeNicoVideoSupportAttr('', { supporters }));
  return nicoVideoPeopleAndComments({ rows: [], support, nowMs: Date.parse('2026-12-22T00:00:00Z') });
}

describe('ニコ動: 貢献1位と最近の貢献に同じ人がいるとき、ニコニ広告を1件として数える', () => {
  it('人のギフト数・ニコニ広告の数・広告の行が 1', () => {
    const out = build();
    const ad = out.authors.find((a) => a.userId === '36715409');
    expect(ad).toMatchObject({ name: '深海', giftCount: 1 });
    expect(out.adCount).toBe(1);
    expect(out.comments.filter((c) => c.userId === '36715409' && c.giftName === 'ニコニ広告')).toHaveLength(1);
    // 1位の札は残す
    expect(out.comments.find((c) => c.userId === '36715409')?.commentId).toBe('sup-adTop');
  });

  it('横の欄の「ギフト N 件」・計器のギフト・記録の行も 1 件', () => {
    const out = build();
    const nowMs = Date.parse('2026-12-22T00:00:00Z');
    const card = buildNicoVideoWatchCardModel({ videoId: 'sm9', viewCount: 100, videoAuthors: out.authors, videoComments: out.comments, nowMs });
    const row = card.behavior.rows.find((r) => r.id === '36715409');
    expect(row?.giftCount).toBe(1);
    expect(card.behavior.giftCountTotal).toBe(1);
    const paidRows = card.videoRows.filter((r) => r.channelId === '36715409' && r.paid);
    expect(paidRows).toHaveLength(1);
    const input = collectPageCaptureGaugeInput({ platform: 'niconico', contentKind: 'video', videoId: 'sm9' }, { videoId: 'sm9', card });
    expect(input.gifts.captured).toBe(1);
  });

  it('1位と最近が別の人なら、今までどおり2人とも1件ずつ', () => {
    const supporters = nicoVideoSupportersFromPickupJson({ data: { supporters: {
      adTopSupporter: { userId: 36715409, supporterName: '深海' },
      adRecentSupporter: { userId: 143729831, supporterName: '7728F' },
    } } });
    const out = nicoVideoPeopleAndComments({ rows: [], support: { gifts: [], supporters, totalGiftPoint: null } });
    expect(out.adCount).toBe(2);
    expect(out.authors.find((a) => a.userId === '36715409')?.giftCount).toBe(1);
    expect(out.authors.find((a) => a.userId === '143729831')?.giftCount).toBe(1);
    expect(out.comments.map((c) => c.commentId)).toEqual(['sup-adTop', 'sup-adRecent']);
  });
});
