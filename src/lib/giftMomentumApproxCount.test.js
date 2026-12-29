import { Window } from 'happy-dom';
import { describe, expect, it } from 'vitest';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { analyzeGiftMomentum } from './giftMomentumAnalytics.js';

// ギフト深掘りの「時刻つきギフト N件」の下の一言。
// 時刻の分かるギフトがある人の「人ごとの記録」は時刻の分析に使わない(捨てている)のに、
// 「近似時刻 N件も参照」と、使っていない分まで数えて出していた。
const BASE = 1_766_800_000_000;
const LID = 'lv349001234';

/** @param {number} i @param {string} uid @param {string} name @param {string} text */
function comment(i, uid, name, text) {
  return { liveId: LID, commentNo: String(i + 1), userId: uid, nickname: name, text, capturedAt: BASE + i * 30_000 };
}

const comments = [
  comment(0, '11111111', 'あおい', 'こんばんは'),
  comment(1, '22222222', 'みどり', 'わこつ'),
  comment(2, '33333333', 'しろ', 'きたよ'),
  comment(3, '11111111', 'あおい', 'ギフトなげた'),
  comment(4, '22222222', 'みどり', 'おめでとう'),
  comment(5, '33333333', 'しろ', 'すごい'),
  comment(6, '11111111', 'あおい', 'いいね'),
  comment(7, '22222222', 'みどり', 'またね')
];

/** 配信中にこの PC へ届いたギフト(時刻つき) */
const giftEvents = [
  { userId: '11111111', nickname: 'あおい', itemId: 'g1', itemName: '花束', point: 500, capturedAt: BASE + 90_000 },
  { userId: '22222222', nickname: 'みどり', itemId: 'g2', itemName: 'クラッカー', point: 300, capturedAt: BASE + 150_000 },
  { userId: '11111111', nickname: 'あおい', itemId: 'g1', itemName: '花束', point: 500, capturedAt: BASE + 200_000 }
];

/** 同じギフトから作られる「人ごとの記録」(送った人の一覧)。時刻の分かる2人だけ */
const giftUsersSameAsEvents = [
  { userId: '11111111', nickname: 'あおい', throwCount: 2, totalPoints: 1000, capturedAt: BASE + 90_000 },
  { userId: '22222222', nickname: 'みどり', throwCount: 1, totalPoints: 300, capturedAt: BASE + 150_000 }
];

/** 時刻の分からない人(しろ)が1人まじる */
const giftUsersMixed = [
  ...giftUsersSameAsEvents,
  { userId: '33333333', nickname: 'しろ', throwCount: 1, totalPoints: 100, capturedAt: BASE + 170_000 }
];

/**
 * 本物の道筋(集計→レポートの HTML)で作り、happy-dom で「時刻つきギフト」の札を読む
 * @param {object} opts
 */
function timedGiftCard(opts) {
  const html = buildMarketingDashboardHtml(aggregateMarketingReport(comments, LID), {
    commentsForAnalytics: comments,
    ...opts
  });
  const win = new Window();
  win.document.write(html);
  const cards = [...win.document.querySelectorAll('.mkt-gift-card')];
  const card = cards.find((c) => c.querySelector('.mkt-gift-card__label')?.textContent === '時刻つきギフト');
  const notes = [...win.document.querySelectorAll('.mkt-gift-notes li')].map((li) => li.textContent || '');
  return {
    value: card?.querySelector('.mkt-gift-card__value')?.textContent || '',
    hint: card?.querySelector('.mkt-gift-card__hint')?.textContent || '',
    notes
  };
}

describe('ギフト深掘り「時刻つきギフト」の近似時刻の件数は、本当に近似で使った分だけ', () => {
  it('全員に時刻つきのギフトがあるときは「近似時刻 N件も参照」を出さない', () => {
    const card = timedGiftCard({ giftEvents, giftUsers: giftUsersSameAsEvents });
    expect(card.value).toBe('3件');
    expect(card.hint).toBe('配信中にこのPCへ届いた分');
    expect(card.notes.join('\n')).not.toContain('人ごとの記録だけがあるギフト');
  });

  it('時刻の分からない人がまじるときは、その人の分だけ数える', () => {
    const card = timedGiftCard({ giftEvents, giftUsers: giftUsersMixed });
    expect(card.value).toBe('3件');
    expect(card.hint).toBe('近似時刻 1件も参照');
    expect(card.notes.join('\n')).toContain('人ごとの記録だけがあるギフトの時刻は、見つけた時刻の目安です。');
  });

  it('人ごとの記録しか無いときは、今までどおり全部を近似として数える', () => {
    const card = timedGiftCard({ giftUsers: giftUsersMixed });
    expect(card.value).toBe('0件');
    expect(card.hint).toBe('近似時刻 3件も参照');
  });

  it('件数は時刻の分析に入った近似の数と同じ', () => {
    const r = analyzeGiftMomentum({ comments, giftEvents, giftUsers: giftUsersMixed });
    expect(r.totals.exactEventCount).toBe(3);
    expect(r.totals.approxEventCount).toBe(1);
    const approxInWindows = r.timingWindows
      .filter((w) => w.source === 'approx')
      .reduce((n, w) => n + w.giftCount, 0);
    expect(approxInWindows).toBeLessThanOrEqual(r.totals.approxEventCount);
  });
});
