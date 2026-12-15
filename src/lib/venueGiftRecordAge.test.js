import { describe, expect, it } from 'vitest';
import { giftThrowsForUser } from './venueGiftThrowsForUser.js';

const LV = 'lv351615340';
const NOW = 1_800_000_000_000;
const row = { itemName: 'シャンパーン', points: 900, contribution: 9000, time: '0:10:00', sortKey: 600, userId: '111', kokenHistoryId: 'h1' };
/** @param {number} ageMs */
const notesAt = (ageMs) =>
  giftThrowsForUser({
    payload: { liveId: LV, capturedAt: NOW - ageMs, source: 'koken-api', history: [row], totalCounts: [] },
    uid: '111',
    liveId: LV,
    tileGiftPt: null,
    nowMs: NOW
  }).notes.join('');

describe('ギフト記録の古さ注記は、長いときに時間・日の単位で出す', () => {
  it('3時間前の保存は「180分前」でなく「3時間前」', () => {
    const t = notesAt(3 * 3_600_000);
    expect(t).toContain('3時間前の記録です');
    expect(t).not.toContain('180分前');
  });
  it('2日前の保存は「2日前」', () => {
    expect(notesAt(2 * 86_400_000)).toContain('2日前の記録です');
  });
  it('8分前はそのまま分で出す', () => {
    expect(notesAt(8 * 60_000)).toContain('8分前の記録です');
  });
  it('時計がおかしいほど古い(30日超)なら数字を出さず「古い記録です」', () => {
    const t = notesAt(40 * 86_400_000);
    expect(t).toContain('古い記録です');
    expect(t).not.toMatch(/\d+分前/);
  });
});
