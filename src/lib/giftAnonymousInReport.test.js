import { describe, expect, it } from 'vitest';
import { analyzeGiftMomentum } from './giftMomentumAnalytics.js';
import { buildMarketingGiftThrowLedger } from './marketingGiftThrowLedger.js';

const AT = 1_760_000_000_000;
const giftEvents = [
  { userId: '98765432', nickname: '暇人', itemName: 'ホホジロザメ', point: 600, capturedAt: AT },
  { userId: '', nickname: '', itemName: 'れいん思考中…', point: 500, capturedAt: AT + 60_000 }
];

describe('公式のギフト履歴が取れない配信でも、匿名のギフトをレポートに入れる', () => {
  it('ギフト投げ履歴に「名無し」の1回として並び、合計に入る', () => {
    const ledger = buildMarketingGiftThrowLedger({ giftEvents });
    expect(ledger.totalPoints).toBe(1100);
    expect(ledger.rows.map((r) => r.senderLabel)).toEqual(['名無し', '暇人']);
    expect(ledger.uniqueSenders).toBe(2);
  });

  it('公式のギフト履歴があるときは、今までどおり公式だけを数える', () => {
    const history = [{ senderName: '名無し', itemName: 'れいん思考中…', points: 500, time: '0:01:00' }];
    const ledger = buildMarketingGiftThrowLedger({ giftSubAppHistory: { source: 'koken-api', history }, giftEvents });
    expect(ledger.totalPoints).toBe(500);
  });

  it('ギフト深掘りの合計にも入り、公式履歴の「名無し」とは二重に数えない', () => {
    expect(analyzeGiftMomentum({ comments: [], giftEvents }).totals.totalPoints).toBe(1100);
    const officialGiftHistory = [{ advertiserName: '名無し', giftName: 'れいん思考中…', point: 500 }];
    expect(analyzeGiftMomentum({ comments: [], giftEvents, officialGiftHistory }).totals.totalPoints).toBe(1100);
  });
});
