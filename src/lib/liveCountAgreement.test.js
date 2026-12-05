import { describe, expect, it } from 'vitest';
import { buildDedupeKey } from './commentRecord.js';
import { storedCommentDedupeKey } from './storedCommentDedupeKey.js';
import {
  countByDisplayDedupeKey,
  countByStorageDedupeKey,
  createLiveCountAgreementState,
  holdAgreedLiveCount,
  retainVenuePeople
} from './liveCountAgreement.js';

describe('同じコメント番号の本文違いで件数が往復しない', () => {
  it('保存キーは324件、表示キーは302件で、画面は302のまま減らない', () => {
    const liveId = 'lv351949889';
    const rows = [];
    for (let i = 1; i <= 302; i += 1) {
      rows.push({
        liveId,
        commentNo: String(i),
        text: `c${i}`,
        userId: `u${i}`,
        capturedAt: 1_700_000_000_000
      });
    }
    for (let i = 1; i <= 22; i += 1) {
      rows.push({
        liveId,
        commentNo: String(i),
        text: `c${i}-別の文`,
        userId: `u${i}`,
        capturedAt: 1_700_000_100_000
      });
    }
    expect(rows.length).toBe(324);
    expect(new Set(rows.map((row) => buildDedupeKey(liveId, row))).size).toBe(324);
    expect(new Set(rows.map((row) => storedCommentDedupeKey(row))).size).toBe(302);
    expect(countByStorageDedupeKey(liveId, rows)).toBe(324);
    expect(countByDisplayDedupeKey(rows)).toBe(302);

    const state = createLiveCountAgreementState();
    expect(holdAgreedLiveCount(state, liveId, 324, 302)).toBe(302);
    expect(holdAgreedLiveCount(state, liveId, 324, 302)).toBe(302);
    expect(holdAgreedLiveCount(state, liveId, 324, 25)).toBe(302);
    expect(holdAgreedLiveCount(state, '', 302, 324)).toBe(302);
    expect(holdAgreedLiveCount(state, liveId, 350, 330)).toBe(330);
    expect(holdAgreedLiveCount(state, liveId, 350, 300)).toBe(330);

    const nextLive = createLiveCountAgreementState();
    holdAgreedLiveCount(nextLive, liveId, 324, 302);
    expect(holdAgreedLiveCount(nextLive, 'lv2', 10, 10)).toBe(10);

    const storageFirst = createLiveCountAgreementState();
    expect(holdAgreedLiveCount(storageFirst, liveId, 324, 0)).toBe(324);
    expect(holdAgreedLiveCount(storageFirst, liveId, 324, 324)).toBe(324);
    expect(holdAgreedLiveCount(storageFirst, liveId, 324, 302)).toBe(302);

    const far = createLiveCountAgreementState();
    expect(holdAgreedLiveCount(far, liveId, 1956, 1)).toBe(1956);
    expect(holdAgreedLiveCount(far, liveId, 6309, 25)).toBe(6309);

    const kept = retainVenuePeople(
      [{ userId: 'a', name: 'A' }, { userId: 'b', name: 'B' }],
      [{ userId: 'a', name: 'A2' }]
    );
    expect(kept.map((row) => row.userId)).toEqual(['a', 'b']);
    expect(retainVenuePeople([{ userId: 'a', name: 'A' }], []).map((row) => row.userId)).toEqual(['a']);
    const named = retainVenuePeople([{ userId: 'a', name: 'A' }, { name: '' }], [{ userId: 'b', name: 'B' }]);
    expect(named.every((row) => row.userId)).toBe(true);
    expect(named.map((row) => row.userId)).toEqual(['b', 'a']);
  });
});
