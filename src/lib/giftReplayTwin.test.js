import { describe, expect, it } from 'vitest';
import { appendGiftEvents } from './giftEventStore.js';
import { readStoredGiftEvents } from './giftItemlessCollapse.js';

// 2026-12-22 会社PC の実測(lv351632554): 1回の投げの2件は meta.at が約20ms 違い、拡張には約6秒ずれて届いた。
const NOW = 1_797_900_000_000;
const T = NOW - 3 * 24 * 3600_000;
const sender = { userId: '3982', nickname: '製造' };
const itemless = (/** @type {number} */ at, id = 'a1') => ({ ...sender, itemId: '', itemName: '', point: 500, messageId: id, thrownAt: at });
const full = (/** @type {number} */ at, itemName = 'チェーンソー', id = 'b1') => ({ ...sender, itemId: `item-${itemName}`, itemName, point: 500, messageId: id, thrownAt: at });
const text = (/** @type {string} */ itemName, noticeKey = `n-${itemName}`) => ({ userId: '', nickname: '製造', itemName, point: 500, noticeKey });

/** @param {Array<[any, number]>} steps */
const store = (steps) => steps.reduce((acc, [ev, at]) => appendGiftEvents(acc, [ev], at).next, /** @type {any[]} */ ([]));
const items = (/** @type {any[]} */ events) => events.map((e) => e.itemName).sort();

describe('タイムシフトの1回の投げは1件で残る', () => {
  it('2件が6秒ずれて届いても、投げられた時刻で組にする(届く順が逆でも同じ)', () => {
    for (const steps of [
      [[itemless(T), NOW], [full(T + 20), NOW + 6000]],
      [[full(T + 20), NOW], [itemless(T), NOW + 6000]]
    ]) {
      expect(items(store(/** @type {any} */ (steps)))).toEqual(['チェーンソー']);
    }
  });

  it('組にならずに保存された2件も、読むときに1件にそろう', () => {
    const raw = [
      { ...itemless(T), message: '', contributionRank: null, capturedAt: NOW },
      { ...full(T + 20), message: '', contributionRank: null, capturedAt: NOW + 6000 }
    ];
    expect(readStoredGiftEvents(raw)).toHaveLength(1);
  });

  it('同時に届いても、投げられた時刻が離れていれば別々の投げ', () => {
    const got = store([[itemless(T), NOW], [full(T + 60_000), NOW + 20]]);
    expect(got).toHaveLength(2);
  });

  it('同じ人が1秒おきに投げても、それぞれ自分の片割れと組む', () => {
    const got = store([
      [itemless(T, 'a1'), NOW], [itemless(T + 1000, 'a2'), NOW + 10],
      [full(T + 1020, 'エイ', 'b2'), NOW + 6000], [full(T + 20, 'チェーンソー', 'b1'), NOW + 6010]
    ]);
    expect(got.map((e) => [e.itemName, e.itemlessMessageId])).toEqual([['チェーンソー', 'a1'], ['エイ', 'a2']]);
  });

  it('別の投げの本文と先に組んでいても、本当のアイテムに直り、余分な1件は残らない', () => {
    const got = store([
      [itemless(T, 'a1'), NOW], [text('エイ'), NOW + 1000], [full(T + 20, 'チェーンソー', 'b1'), NOW + 6000],
      [itemless(T + 90_000, 'a2'), NOW + 7000], [full(T + 90_020, 'エイ', 'b2'), NOW + 13_000],
      [text('チェーンソー'), NOW + 14_000]
    ]);
    expect(items(got)).toEqual(['エイ', 'チェーンソー']);
  });

  it('過去の投げは、本文が何十分もあとに出ても同じ1回にまとまる', () => {
    expect(store([[full(T), NOW], [text('チェーンソー'), NOW + 40 * 60_000]])).toHaveLength(1);
  });

  it('放送中の投げは、3分より離れた本文を別の投げとして残す', () => {
    expect(store([[full(NOW), NOW], [text('チェーンソー'), NOW + 5 * 60_000]])).toHaveLength(2);
  });
});
