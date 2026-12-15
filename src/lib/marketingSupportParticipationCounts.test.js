import { describe, it, expect } from 'vitest';
import {
  countUniqueGiftThrowers,
  countUniqueAdContributors,
  summarizeGiftThrowers,
  resolveMarketingSupportParticipationCounts
} from './marketingSupportParticipationCounts.js';

describe('marketingSupportParticipationCounts', () => {
  it('ギフト投げ主を数える（匿名 a:hash の送り主も1人）', () => {
    const n = countUniqueGiftThrowers(
      [
        { userId: '11111', nickname: 'A' },
        { userId: '22222', nickname: 'B' },
        { userId: 'a:x', nickname: 'anon' }
      ],
      [{ userId: '33333' }]
    );
    expect(n).toBe(4);
  });

  it('匿名の送り主（__anon_<名前>）は名前ごとに1人。公式履歴の同じ名前とは重ねない', () => {
    const s = summarizeGiftThrowers(
      [
        { userId: '11111' },
        { userId: '__anon_ななし' },
        { userId: '__anon_むめい' }
      ],
      [{ userId: '11111' }, { userId: '' }, { userId: '__anon_x_123' }],
      [{ userId: '__anon_ななし' }, { userId: '44444' }]
    );
    expect(s).toEqual({ total: 4, identified: 2, anonymous: 2 });
  });

  it('個別イベントは番号IDだけを足す（ID無しのイベントは1回ごとに別人扱いになるため数えない）', () => {
    const s = summarizeGiftThrowers([], [{ userId: '' }, { userId: '' }, { userId: '55555' }], []);
    expect(s).toEqual({ total: 1, identified: 1, anonymous: 0 });
  });

  it('resolve は匿名の人数も返す', () => {
    const r = resolveMarketingSupportParticipationCounts({
      giftUsers: [{ userId: '123456' }, { userId: '__anon_ななし' }]
    });
    expect(r.uniqueGiftThrowers).toBe(2);
    expect(r.anonymousGiftThrowers).toBe(1);
  });

  it('広告ランキング行から広告した人を数える', () => {
    const n = countUniqueAdContributors(
      [
        { userId: '99999', nickname: '広告主', contribution: 100 },
        { userId: '88888', nickname: 'B', contribution: 50 }
      ],
      []
    );
    expect(n).toBe(2);
  });

  it('ランキングが空なら広告コメントから数える', () => {
    const n = countUniqueAdContributors(
      [],
      [{ text: '【ニコニ広告】テストさんが100pt広告しました' }]
    );
    expect(n).toBe(1);
  });

  it('resolve が gift/ad 両方返す', () => {
    const r = resolveMarketingSupportParticipationCounts({
      giftUsers: [{ userId: '123456' }],
      adContributionRanking: [{ userId: '678901', contribution: 10 }]
    });
    expect(r.uniqueGiftThrowers).toBe(1);
    expect(r.uniqueAdContributors).toBe(1);
  });
});
