import { describe, it, expect } from 'vitest';
import { buildMarketingGiftThrowLedger } from '../marketingGiftThrowLedger.js';
import { giftAmountCell, giftAmountText, marketingViewFor } from '../platform/marketingPlatformPlan.js';
import { alignGiftSenderIds, exportCommentsFromStoredRows } from './exportStoredComments.js';

// レポートのコメントは公開の ID(tw:1001)、画面用のギフトの記録は数字の ID。同じ人を2行に分けない。
describe('ギフトの送り主をコメントした人と同じ ID にする', () => {
  const rows = [{ id: '1', channelId: 'tw:1001', name: 'a', text: 'hi', kind: 'text', postedAtMs: 1_700_000_000_000 }];

  // 8442285078 = 画面(ytNicoShim)が tw:1001 に割り当てる数字の ID
  it('コメントした人のギフトは、コメントの行と同じ ID', async () => {
    const comments = await exportCommentsFromStoredRows(rows, 'lv900000000001');
    const [gift] = alignGiftSenderIds(comments, [{ userId: '8442285078', points: 500 }]);
    expect(gift.userId).toBe(comments[0].userId);
    expect(gift.points).toBe(500);
  });

  it('コメントしていない人のギフトは、そのまま残す', () => {
    expect(alignGiftSenderIds([], [{ userId: '8000000001' }])).toEqual([{ userId: '8000000001' }]);
    expect(alignGiftSenderIds([], null)).toEqual([]);
  });
});

describe('ギフトの額と、金額の出ない応援', () => {
  it('サービスの単位で書く', () => {
    expect(giftAmountText(1200, null)).toBe('1,200pt');
    expect(giftAmountText(1200, marketingViewFor('twitch'))).toBe('1,200 Bits');
    expect(giftAmountText(1200, marketingViewFor('youtube'))).toBe('1,200円');
    expect(giftAmountCell(0, marketingViewFor('youtube'))).toBe('—');
  });

  it('メンバー加入も1件に数える(ニコ生は今までどおり出さない)', () => {
    const input = { giftSubAppHistory: { history: [
      { senderName: 'a', userId: '1', itemName: 'メンバー加入', points: 0, time: '—', publishedAt: 1_700_000_000, kokenHistoryId: 'x' },
    ] } };
    expect(buildMarketingGiftThrowLedger(input).totalThrows).toBe(0);
    const ledger = buildMarketingGiftThrowLedger(input, { keepNoAmount: true });
    expect([ledger.totalThrows, ledger.totalPoints, ledger.uniqueSenders]).toEqual([1, 0, 1]);
    expect(ledger.rows[0].timeLabel).toBe('07:13:20');
  });
});
