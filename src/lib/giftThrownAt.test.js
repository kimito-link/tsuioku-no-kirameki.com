import { describe, expect, it } from 'vitest';
import { appendGiftEvents, giftThrowIdentityKey } from './giftEventStore.js';
import { readStoredGiftEvents } from './giftItemlessCollapse.js';
import { buildSupportActivityTimeline } from './supportActivityTimeline.js';
import { selectAppendedComeviewTimelineItems } from './comeviewInstantRender.js';

const DAY = 24 * 3600_000;
const NOW = 1_797_900_000_000;
const THROWN = NOW - 3 * DAY;
const heart = { userId: '1', nickname: 'A', itemId: 'stamp_heart', itemName: 'ハート', point: 50, messageId: 'm1' };
const notice = { userId: '', nickname: 'A', itemName: 'ハート', point: 50, noticeKey: 'n1' };

describe('ギフトは投げられた時刻で出す(タイムシフト・途中から開いた配信)', () => {
  it('3日前に投げられたギフトは、見た時刻ではなく投げられた時刻で読める', () => {
    const { next } = appendGiftEvents([], [{ ...heart, thrownAt: THROWN }], NOW);
    expect(next[0].capturedAt).toBe(NOW); // 組にする・新着かを見る時刻は届いた時刻のまま
    const [read] = readStoredGiftEvents(next);
    expect(read.capturedAt).toBe(THROWN);
    expect(readStoredGiftEvents([read])).toEqual([read]);
  });

  it('時刻を直しても「もう出したか」の鍵は保存のときと同じ=2回出ない', () => {
    const { next } = appendGiftEvents([], [{ ...heart, thrownAt: THROWN }], NOW);
    expect(giftThrowIdentityKey(readStoredGiftEvents(next)[0])).toBe(giftThrowIdentityKey(next[0]));
  });

  it('コメビュの新着の行として足せる', () => {
    const gifts = readStoredGiftEvents(appendGiftEvents([], [{ ...heart, thrownAt: THROWN }], NOW).next);
    const items = selectAppendedComeviewTimelineItems(buildSupportActivityTimeline([], gifts, { order: 'asc' }), [], gifts);
    expect(items.map((i) => i.at)).toEqual([THROWN]);
  });

  it('コメント本文から先に入れた1件にも、あとの NDGR の時刻が付く(届く順が逆でも同じ)', () => {
    const ndgr = { ...heart, thrownAt: THROWN };
    for (const order of [[notice, ndgr], [ndgr, notice]]) {
      const stored = order.reduce((acc, ev, i) => appendGiftEvents(acc, [ev], NOW + i * 1000).next, /** @type {any[]} */ ([]));
      const read = readStoredGiftEvents(stored);
      expect(read).toHaveLength(1);
      expect(read[0].capturedAt).toBe(THROWN);
    }
  });

  it('先の時刻・数でない値は使わず、時刻の分からないギフトは今までどおり届いた時刻', () => {
    for (const thrownAt of [NOW + DAY, NaN, 0, undefined]) {
      const { next } = appendGiftEvents([], [{ ...heart, thrownAt }], NOW);
      expect(next[0]).not.toHaveProperty('thrownAt');
      expect(readStoredGiftEvents(next)[0].capturedAt).toBe(NOW);
    }
  });
});
