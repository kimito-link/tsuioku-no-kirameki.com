import { describe, expect, it } from 'vitest';
import { appendGiftEvents, isMessageIdGiftGhost } from './giftEventStore.js';
import { readStoredGiftEvents } from './giftItemlessCollapse.js';

const ghost = { userId: '', nickname: '', itemId: 'EhoKEgkVW7tpNo-bAREyBTk7qzkRuxDl9wU', itemName: '', point: 0, message: '', contributionRank: null, capturedAt: 1000 };
const heart = { ...ghost, itemId: 'stamp_heart', itemName: 'ハート', point: 50, nickname: 'A', userId: '1' };

describe('過去ログの読み違いでできた偽のギフト', () => {
  it('送り主・アイテム名・pt のどれかがあれば本物として残す', () => {
    expect(isMessageIdGiftGhost(ghost)).toBe(true);
    expect(isMessageIdGiftGhost({ ...ghost, point: 10 })).toBe(false);
    expect(isMessageIdGiftGhost({ ...ghost, nickname: 'A' })).toBe(false);
    expect(isMessageIdGiftGhost({ ...ghost, itemId: 'stamp_heart' })).toBe(false);
  });

  it('保存に残っている分は、画面が読むときに落とす', () => {
    expect(readStoredGiftEvents([ghost, heart, ghost])).toEqual([heart]);
  });

  it('新しくは保存せず、次のギフトを書くときに残っている分も消える', () => {
    expect(appendGiftEvents([], [ghost], 2000).next).toEqual([]);
    const { next, added } = appendGiftEvents([ghost, ghost], [heart], 2000);
    expect(next.map((e) => e.itemId)).toEqual(['stamp_heart']);
    expect(added).toHaveLength(1);
  });
});
