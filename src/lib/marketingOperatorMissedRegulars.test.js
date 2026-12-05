import { describe, expect, it } from 'vitest';
import { buildOperatorReportModel, findMissedRegulars } from './marketingOperatorReport.js';
import { renderOperatorReportHtml } from './marketingOperatorReportHtml.js';

const T0 = Date.UTC(2026, 10, 1, 11, 0, 0);
/** @param {string} uid @param {string} name @param {number} at @param {string} lid */
const c = (uid, name, at, lid) => ({ userId: uid, nickname: name, text: 'こんばんは', capturedAt: at, liveId: lid });

const past = [
  { liveId: 'lv3', comments: [c('100', 'あおい', T0 + 3e6, 'lv3'), c('200', 'みどり', T0 + 3e6, 'lv3'), c('300', 'きいろ', T0 + 3e6, 'lv3')] },
  { liveId: 'lv2', comments: [c('100', 'あおい', T0 + 2e6, 'lv2'), c('200', 'みどり', T0 + 2e6, 'lv2'), c('999', '配信者', T0, 'lv2')] },
  { liveId: 'lv1', comments: [c('100', 'あおい', T0 + 1e6, 'lv1'), c('400', 'しろ', T0 + 1e6, 'lv1')] },
];
const current = [c('200', 'みどり', T0 + 9e6, 'lv9'), c('500', 'はじめて', T0 + 9e6, 'lv9')];

describe('findMissedRegulars', () => {
  it('過去に2配信以上書いた人のうち、今回いない人だけ(配信者・1回だけの人は出さない)', () => {
    const r = findMissedRegulars({ pastBroadcasts: past, currentLiveId: 'lv9', currentComments: current, broadcasterUserId: '999' });
    expect(r.total).toBe(1);
    expect(r.rows[0]).toMatchObject({ uid: '100', name: 'あおい', pastBroadcasts: 3, pastComments: 3 });
    expect(r.rows[0].lastSeenMs).toBe(T0 + 3e6);
  });

  it('今回ギフトだけの人も「来ていた」に数える', () => {
    const r = findMissedRegulars({
      pastBroadcasts: past,
      currentLiveId: 'lv9',
      currentComments: [...current, { userId: '100', nickname: 'あおい', capturedAt: T0 + 9e6, giftName: 'x', kind: 'gift' }],
    });
    expect(r.total).toBe(0);
  });
});

describe('「いつも来てくれるのに、今回は見かけなかった人」の章', () => {
  const base = { liveId: 'lv9', platformId: 'niconico', contentKind: 'live', comments: current, pastBroadcasts: past, broadcasterUserId: '999' };

  it('同じ配信者の配信だと分かっているときだけ出す', () => {
    expect(buildOperatorReportModel(base).sectionKeys).not.toContain('missed');
    const m = buildOperatorReportModel({ ...base, pastSameBroadcasterLiveIds: ['lv3', 'lv2', 'lv1'] });
    expect(m.sectionKeys).toContain('missed');
    const html = renderOperatorReportHtml(m, {});
    expect(html).toContain('いつも来てくれるのに、今回は見かけなかった人');
    expect(html).toContain('あおい');
    expect(html).toContain('過去 3配信で 3件');
  });

  it('同じ配信者と分かる配信の中だけで数える(他の配信者の常連を混ぜない)', () => {
    const m = buildOperatorReportModel({ ...base, pastSameBroadcasterLiveIds: ['lv3', 'lv2'] });
    const sec = m.sections.find((s) => s.key === 'missed');
    expect(sec?.data.rows.map((/** @type {any} */ p) => p.uid)).toEqual(['100']);
    expect(sec?.data.rows[0].pastBroadcasts).toBe(2);
  });

  it('共有用に伏せるときは名前を出さない', () => {
    const m = buildOperatorReportModel({ ...base, pastSameBroadcasterLiveIds: ['lv3', 'lv2', 'lv1'] });
    const html = renderOperatorReportHtml(m, { maskShare: true });
    expect(html).not.toContain('あおい');
  });

  it('動画・録画では出さない', () => {
    const m = buildOperatorReportModel({ ...base, contentKind: 'video', pastSameBroadcasterLiveIds: ['lv3', 'lv2', 'lv1'] });
    expect(m.sectionKeys).not.toContain('missed');
  });
});
