import { describe, expect, it } from 'vitest';
import {
  resolveBroadcastOfficialCommentCount,
  resolveBroadcastCommentCount,
  recordedOfficialCommentCountOf,
  resolveSnapshotOfficialCommentCount
} from './resolveOfficialCommentCount.js';

describe('resolveOfficialCommentCount', () => {
  describe('recordedOfficialCommentCountOf', () => {
    it('extracts officialCommentCount from row', () => {
      expect(recordedOfficialCommentCountOf({ officialCommentCount: 100 })).toBe(100);
    });

    it('falls back to commentCount then comments', () => {
      expect(recordedOfficialCommentCountOf({ commentCount: 50 })).toBe(50);
      expect(recordedOfficialCommentCountOf({ comments: 25 })).toBe(25);
      expect(recordedOfficialCommentCountOf({ officialCommentCount: 10, commentCount: 5 })).toBe(10);
    });

    it('returns null for invalid inputs or non-finite/negative numbers', () => {
      expect(recordedOfficialCommentCountOf(null)).toBe(null);
      expect(recordedOfficialCommentCountOf(undefined)).toBe(null);
      expect(recordedOfficialCommentCountOf({ officialCommentCount: '100' })).toBe(null);
      expect(recordedOfficialCommentCountOf({ officialCommentCount: -1 })).toBe(null);
      expect(recordedOfficialCommentCountOf({ officialCommentCount: Infinity })).toBe(null);
    });

    it('returns 0 if the value is 0 (recorded counts treat 0 as valid)', () => {
      expect(recordedOfficialCommentCountOf({ officialCommentCount: 0 })).toBe(0);
    });
  });

  describe('resolveBroadcastOfficialCommentCount', () => {
    it('returns the maximum seen value across watchPageCounts and recordedCounts', () => {
      const sources = {
        watchPageCounts: [10, 50, 30],
        recordedCounts: [20, 60, 40]
      };
      expect(resolveBroadcastOfficialCommentCount(sources)).toBe(60);
    });

    it('treats 0 in watchPageCounts as missing, but 0 in recordedCounts as valid', () => {
      expect(resolveBroadcastOfficialCommentCount({ watchPageCounts: [0] })).toBe(null);
      expect(resolveBroadcastOfficialCommentCount({ recordedCounts: [0] })).toBe(0);
      // If recorded is 0 and watch is 5, 5 wins
      expect(resolveBroadcastOfficialCommentCount({ watchPageCounts: [5], recordedCounts: [0] })).toBe(5);
    });

    it('handles null/undefined/empty sources', () => {
      expect(resolveBroadcastOfficialCommentCount(null)).toBe(null);
      expect(resolveBroadcastOfficialCommentCount({})).toBe(null);
      expect(resolveBroadcastOfficialCommentCount({ watchPageCounts: [null, undefined], recordedCounts: ['a'] })).toBe(null);
    });
  });

  describe('resolveBroadcastCommentCount', () => {
    it('returns the maximum of officialCount and recordedCount', () => {
      expect(resolveBroadcastCommentCount({ officialCount: 100, recordedCount: 120 })).toBe(120);
      expect(resolveBroadcastCommentCount({ officialCount: 200, recordedCount: 150 })).toBe(200);
    });

    it('returns the available value if one is null/invalid', () => {
      expect(resolveBroadcastCommentCount({ officialCount: 100, recordedCount: null })).toBe(100);
      expect(resolveBroadcastCommentCount({ officialCount: undefined, recordedCount: 80 })).toBe(80);
      expect(resolveBroadcastCommentCount({ officialCount: -5, recordedCount: 80 })).toBe(80);
    });

    it('returns 0 if the only valid value is 0', () => {
      expect(resolveBroadcastCommentCount({ officialCount: 0, recordedCount: null })).toBe(0);
    });

    it('returns null if both are missing or invalid', () => {
      expect(resolveBroadcastCommentCount(null)).toBe(null);
      expect(resolveBroadcastCommentCount({ officialCount: 'a', recordedCount: NaN })).toBe(null);
    });
  });

  describe('resolveSnapshotOfficialCommentCount', () => {
    it('resolves using snapshot and programStats logic', () => {
      // programStats 0 is ignored, snapshot 0 is kept.
      expect(resolveSnapshotOfficialCommentCount({ officialCommentCount: 0 }, { commentCount: 0 })).toBe(0);
      // programStats > 0 wins if larger
      expect(resolveSnapshotOfficialCommentCount({ officialCommentCount: 10 }, { commentCount: 20 })).toBe(20);
      // snapshot wins if larger
      expect(resolveSnapshotOfficialCommentCount({ officialCommentCount: 30 }, { commentCount: 20 })).toBe(30);
    });

    it('handles missing objects', () => {
      expect(resolveSnapshotOfficialCommentCount(null, null)).toBe(null);
      expect(resolveSnapshotOfficialCommentCount({ officialCommentCount: 10 }, undefined)).toBe(10);
      expect(resolveSnapshotOfficialCommentCount(undefined, { commentCount: 15 })).toBe(15);
    });
  });
});
