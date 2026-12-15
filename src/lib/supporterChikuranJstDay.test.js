import { describe, it, expect } from 'vitest';
import { buildSupporterChikuranRows } from './supporterChikuranScore.js';

const jst = (iso) => Date.parse(`${iso}+09:00`);

describe('buildSupporterChikuranRows: 活動日数は日本時間で数える', () => {
  it('朝8時と朝10時（同じ日本時間の日）は1日と数える', () => {
    const out = buildSupporterChikuranRows(
      {
        liveId: 'lv1',
        comments: [
          { liveId: 'lv1', userId: '111', nickname: 'A', capturedAt: jst('2026-05-29T08:30:00') },
          { liveId: 'lv1', userId: '111', nickname: 'A', capturedAt: jst('2026-05-29T10:30:00') }
        ]
      },
      { nowMs: jst('2026-05-29T11:00:00') }
    );
    expect(out.rows[0].activeDayCount).toBe(1);
  });

  it('夜23時と翌1時（日本時間で日がまたがる）は2日と数える', () => {
    const out = buildSupporterChikuranRows(
      {
        liveId: 'lv1',
        comments: [
          { liveId: 'lv1', userId: '111', nickname: 'A', capturedAt: jst('2026-05-29T23:30:00') },
          { liveId: 'lv1', userId: '111', nickname: 'A', capturedAt: jst('2026-05-30T01:30:00') }
        ]
      },
      { nowMs: jst('2026-05-30T02:00:00') }
    );
    expect(out.rows[0].activeDayCount).toBe(2);
  });
});
