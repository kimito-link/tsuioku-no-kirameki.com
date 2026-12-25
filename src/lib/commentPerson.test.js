import { describe, expect, it } from 'vitest';
import { commentPersonId, isBroadcasterRow } from './commentPerson.js';
import { computeAtmosphereBalance } from './atmosphereBalance.js';
import { buildOperatorReportModel } from './marketingOperatorReport.js';

const T0 = Date.parse('2026-12-01T21:00:00+09:00');

describe('誰の発言か', () => {
  it('ID の無い行は誰か分からない。ニコ生の匿名 a: はこの配信の中では1人', () => {
    expect(commentPersonId({ userId: '', nickname: '応援' })).toBe('');
    expect(commentPersonId({ userId: 'a:AbCdEf' })).toBe('a:AbCdEf');
  });

  it('サービスの前置きがあっても無くても配信者本人と分かる', () => {
    expect(isBroadcasterRow({ userId: 'tw:58355428' }, '58355428')).toBe(true);
    expect(isBroadcasterRow({ userId: '58355428' }, 'tw:58355428')).toBe(true);
    expect(isBroadcasterRow({ userId: 'tc:c:hostuser' }, 'c:hostuser')).toBe(true);
    expect(isBroadcasterRow({ userId: '8345678901', ytChannelId: 'tw:58355428' }, 'tw:58355428')).toBe(true);
  });

  it('匿名の a:1572 は、ID が 1572 の配信者ではない', () => {
    expect(isBroadcasterRow({ userId: 'a:1572' }, '1572')).toBe(false);
    expect(isBroadcasterRow({ userId: 'tc:c:1572' }, '1572')).toBe(false);
  });

  it('他サービスの行の仮の10桁は、同じ数字の配信者ではない', () => {
    expect(isBroadcasterRow({ userId: '8345678901', ytChannelId: 'tw:58355428' }, 'tw:8345678901')).toBe(false);
    expect(isBroadcasterRow({ userId: '8345678901' }, '8345678901')).toBe(true);
  });
});

describe('ID の無い行を人数に入れない', () => {
  const row = (/** @type {number} */ i, /** @type {string} */ userId, nickname = '') => ({
    id: `c${i}`, liveId: 'lv1', commentNo: String(i), text: `こんばんは${i}`, userId, nickname, capturedAt: T0 + i * 1000,
  });

  it('場の空気の1人あたりの件数: 同じ匿名の人は1人・誰か分からない行は入れない', () => {
    const rows = [1, 2, 3, 4].map((i) => row(i, 'a:AbCdEfGhIjKlMnOp', '匿名の名前'));
    expect(computeAtmosphereBalance({ comments: rows }).perPersonAvg).toBe(4);
    expect(computeAtmosphereBalance({ comments: [...rows, row(5, ''), row(6, '')] }).perPersonAvg).toBe(4);
    const unknown = computeAtmosphereBalance({ comments: [1, 2, 3, 4, 5, 6].map((i) => row(i, '')) });
    expect([unknown.perPersonAvg, unknown.uniquePeople]).toEqual([null, 0]);
    expect(unknown.spreadLabel).not.toBe('広く参加中');
  });

  it('過去と照合できない人の数は、コメントした人の中だけで数える', () => {
    const model = buildOperatorReportModel({
      liveId: 'lv1', platformId: 'niconico',
      comments: [row(1, '12345', '灯台'), row(2, 'a:AbCdEfGhIjKlMnOp'), row(3, ''), row(4, ''), row(5, '')],
      pastBroadcasts: [{ liveId: 'lv0', comments: [{ userId: '12345', nickname: '灯台', text: '前の回' }] }],
    });
    const who = model.sections.find((s) => s.key === 'who')?.data;
    expect([who?.commenterCount, who?.returningCount, who?.unmatchedCount, who?.incomparableCount]).toEqual([2, 1, 0, 1]);
  });
});
