import { describe, it, expect } from 'vitest';
import {
  RECORDING_STALL_GRACE_MS,
  RECORDING_STALL_MIN_GAP,
  RECORDING_STALL_OFFICIAL_FRESH_MS,
  RECORDING_STALL_RECOVERY_COOLDOWN_MS,
  evaluateRecordingStall,
  pickStallRecoveryActions,
} from './recordingStallWatchdog.js';

const base = {
  recording: true,
  officialCount: 100,
  recordedCount: 90,
  lastRecordedGrowthAtMs: 0,
  lastOfficialGrowthAtMs: 100000,
  nowMs: 120000,
};

describe('constants', () => {
  it('exposes the documented defaults', () => {
    expect(RECORDING_STALL_GRACE_MS).toBe(30_000);
    expect(RECORDING_STALL_MIN_GAP).toBe(5);
    expect(RECORDING_STALL_OFFICIAL_FRESH_MS).toBe(90_000);
    expect(RECORDING_STALL_RECOVERY_COOLDOWN_MS).toBe(20_000);
  });
});

describe('evaluateRecordingStall - not_recording', () => {
  it('returns not_recording for missing state', () => {
    expect(evaluateRecordingStall(null)).toEqual({ stalled: false, reason: 'not_recording' });
    expect(evaluateRecordingStall(undefined)).toEqual({ stalled: false, reason: 'not_recording' });
    expect(evaluateRecordingStall()).toEqual({ stalled: false, reason: 'not_recording' });
    expect(evaluateRecordingStall(0)).toEqual({ stalled: false, reason: 'not_recording' });
    expect(evaluateRecordingStall('')).toEqual({ stalled: false, reason: 'not_recording' });
    expect(evaluateRecordingStall(false)).toEqual({ stalled: false, reason: 'not_recording' });
  });

  it('returns not_recording when recording is falsy', () => {
    expect(evaluateRecordingStall({})).toEqual({ stalled: false, reason: 'not_recording' });
    expect(evaluateRecordingStall({ ...base, recording: false })).toEqual({ stalled: false, reason: 'not_recording' });
    expect(evaluateRecordingStall({ ...base, recording: 0 })).toEqual({ stalled: false, reason: 'not_recording' });
    expect(evaluateRecordingStall({ ...base, recording: '' })).toEqual({ stalled: false, reason: 'not_recording' });
    expect(evaluateRecordingStall({ ...base, recording: null })).toEqual({ stalled: false, reason: 'not_recording' });
    expect(evaluateRecordingStall({ ...base, recording: undefined })).toEqual({ stalled: false, reason: 'not_recording' });
    expect(evaluateRecordingStall({ ...base, recording: NaN })).toEqual({ stalled: false, reason: 'not_recording' });
  });

  it('treats a non-object state as not_recording', () => {
    expect(evaluateRecordingStall('recording')).toEqual({ stalled: false, reason: 'not_recording' });
    expect(evaluateRecordingStall(123)).toEqual({ stalled: false, reason: 'not_recording' });
    expect(evaluateRecordingStall([])).toEqual({ stalled: false, reason: 'not_recording' });
    expect(evaluateRecordingStall('🎥')).toEqual({ stalled: false, reason: 'not_recording' });
  });

  it('proceeds when recording is any truthy value', () => {
    expect(evaluateRecordingStall({ ...base, recording: 1 })).toEqual({
      stalled: true,
      reason: 'recorded_flat_while_official_advancing',
    });
    expect(evaluateRecordingStall({ ...base, recording: 'true' })).toEqual({
      stalled: true,
      reason: 'recorded_flat_while_official_advancing',
    });
    expect(evaluateRecordingStall({ ...base, recording: '🔴' })).toEqual({
      stalled: true,
      reason: 'recorded_flat_while_official_advancing',
    });
  });
});

describe('evaluateRecordingStall - no_official', () => {
  it('returns no_official for non-finite or non-positive officialCount', () => {
    for (const officialCount of [null, undefined, NaN, Infinity, -Infinity, 0, -1, -100]) {
      expect(evaluateRecordingStall({ ...base, officialCount })).toEqual({
        stalled: false,
        reason: 'no_official',
      });
    }
  });

  it('returns no_official for strings that Number() cannot make positive finite', () => {
    for (const officialCount of ['', ' ', 'x', 'abc', '１００', '🎥', '100件', '1,000']) {
      expect(evaluateRecordingStall({ ...base, officialCount })).toEqual({
        stalled: false,
        reason: 'no_official',
      });
    }
  });

  it('accepts numeric strings for officialCount', () => {
    expect(evaluateRecordingStall({ ...base, officialCount: '100' })).toEqual({
      stalled: true,
      reason: 'recorded_flat_while_official_advancing',
    });
    expect(evaluateRecordingStall({ ...base, officialCount: ' 100 ' })).toEqual({
      stalled: true,
      reason: 'recorded_flat_while_official_advancing',
    });
  });

  it('checks official before gap / freshness / grace', () => {
    expect(
      evaluateRecordingStall({
        recording: true,
        officialCount: 0,
        recordedCount: 0,
        lastRecordedGrowthAtMs: 120000,
        lastOfficialGrowthAtMs: 0,
        nowMs: 120000,
      }),
    ).toEqual({ stalled: false, reason: 'no_official' });
  });
});

describe('evaluateRecordingStall - caught_up and minGap', () => {
  it('returns stalled for the baseline example', () => {
    expect(evaluateRecordingStall(base)).toEqual({
      stalled: true,
      reason: 'recorded_flat_while_official_advancing',
    });
  });

  it('gap exactly equal to the default minGap is caught_up', () => {
    expect(evaluateRecordingStall({ ...base, recordedCount: 95 })).toEqual({
      stalled: false,
      reason: 'caught_up',
    });
    expect(evaluateRecordingStall({ ...base, recordedCount: 96 })).toEqual({
      stalled: false,
      reason: 'caught_up',
    });
    expect(evaluateRecordingStall({ ...base, recordedCount: 100 })).toEqual({
      stalled: false,
      reason: 'caught_up',
    });
    expect(evaluateRecordingStall({ ...base, recordedCount: 101 })).toEqual({
      stalled: false,
      reason: 'caught_up',
    });
  });

  it('gap just above the default minGap is not caught_up', () => {
    expect(evaluateRecordingStall({ ...base, recordedCount: 94 })).toEqual({
      stalled: true,
      reason: 'recorded_flat_while_official_advancing',
    });
    expect(evaluateRecordingStall({ ...base, recordedCount: 94.5 })).toEqual({
      stalled: true,
      reason: 'recorded_flat_while_official_advancing',
    });
  });

  it('honours a custom minGap, including 0', () => {
    expect(evaluateRecordingStall({ ...base, recordedCount: 99, minGap: 0 })).toEqual({
      stalled: true,
      reason: 'recorded_flat_while_official_advancing',
    });
    expect(evaluateRecordingStall({ ...base, recordedCount: 100, minGap: 0 })).toEqual({
      stalled: false,
      reason: 'caught_up',
    });
    expect(evaluateRecordingStall({ ...base, recordedCount: 90, minGap: 10 })).toEqual({
      stalled: false,
      reason: 'caught_up',
    });
    expect(evaluateRecordingStall({ ...base, recordedCount: 89, minGap: 10 })).toEqual({
      stalled: true,
      reason: 'recorded_flat_while_official_advancing',
    });
    expect(evaluateRecordingStall({ ...base, recordedCount: 90, minGap: '10' })).toEqual({
      stalled: false,
      reason: 'caught_up',
    });
  });

  it('falls back to the default minGap for negative / non-finite / non-numeric minGap', () => {
    for (const minGap of [-1, -0.1, NaN, Infinity, -Infinity, 'x', '５', '🎥', undefined]) {
      expect(evaluateRecordingStall({ ...base, recordedCount: 95, minGap })).toEqual({
        stalled: false,
        reason: 'caught_up',
      });
      expect(evaluateRecordingStall({ ...base, recordedCount: 94, minGap })).toEqual({
        stalled: true,
        reason: 'recorded_flat_while_official_advancing',
      });
    }
  });

  it('null と空文字の minGap は Number 化で 0 として採用される', () => {
    for (const minGap of [null, '']) {
      expect(evaluateRecordingStall({ ...base, recordedCount: 95, minGap })).toEqual({
        stalled: true,
        reason: 'recorded_flat_while_official_advancing',
      });
    }
  });

  it('checks caught_up before official freshness and recorded grace', () => {
    expect(
      evaluateRecordingStall({
        ...base,
        recordedCount: 100,
        lastOfficialGrowthAtMs: 0,
        lastRecordedGrowthAtMs: 120000,
      }),
    ).toEqual({ stalled: false, reason: 'caught_up' });
  });
});

describe('evaluateRecordingStall - recordedCount sanitisation', () => {
  it('treats non-finite, non-positive or non-numeric recordedCount as 0', () => {
    for (const recordedCount of [NaN, Infinity, -Infinity, 0, -1, -100, null, undefined, '', 'x', '９０', '🎥']) {
      expect(evaluateRecordingStall({ ...base, recordedCount })).toEqual({
        stalled: true,
        reason: 'recorded_flat_while_official_advancing',
      });
    }
  });

  it('uses a positive numeric string recordedCount as-is', () => {
    expect(evaluateRecordingStall({ ...base, recordedCount: '95' })).toEqual({
      stalled: false,
      reason: 'caught_up',
    });
    expect(evaluateRecordingStall({ ...base, recordedCount: '90' })).toEqual({
      stalled: true,
      reason: 'recorded_flat_while_official_advancing',
    });
  });

  it('handles huge counts without overflow surprises', () => {
    expect(
      evaluateRecordingStall({ ...base, officialCount: 1e15, recordedCount: 1e15 - 6 }),
    ).toEqual({ stalled: true, reason: 'recorded_flat_while_official_advancing' });
    expect(
      evaluateRecordingStall({ ...base, officialCount: 1e15, recordedCount: 1e15 - 5 }),
    ).toEqual({ stalled: false, reason: 'caught_up' });
    expect(
      evaluateRecordingStall({ ...base, officialCount: Number.MAX_SAFE_INTEGER, recordedCount: 0 }),
    ).toEqual({ stalled: true, reason: 'recorded_flat_while_official_advancing' });
  });

  it('handles fractional counts by raw subtraction', () => {
    expect(evaluateRecordingStall({ ...base, officialCount: 100.5, recordedCount: 95 })).toEqual({
      stalled: true,
      reason: 'recorded_flat_while_official_advancing',
    });
    expect(evaluateRecordingStall({ ...base, officialCount: 100.5, recordedCount: 95.5 })).toEqual({
      stalled: false,
      reason: 'caught_up',
    });
  });
});

describe('evaluateRecordingStall - official_idle and officialFreshMs', () => {
  it('official age exactly equal to the default fresh window is still fresh', () => {
    expect(evaluateRecordingStall({ ...base, lastOfficialGrowthAtMs: 30000 })).toEqual({
      stalled: true,
      reason: 'recorded_flat_while_official_advancing',
    });
  });

  it('official age just over the default fresh window is official_idle', () => {
    expect(evaluateRecordingStall({ ...base, lastOfficialGrowthAtMs: 29999 })).toEqual({
      stalled: false,
      reason: 'official_idle',
    });
    expect(evaluateRecordingStall({ ...base, lastOfficialGrowthAtMs: 0 })).toEqual({
      stalled: false,
      reason: 'official_idle',
    });
  });

  it('a future official growth time gives a negative age and is fresh', () => {
    expect(evaluateRecordingStall({ ...base, lastOfficialGrowthAtMs: 999999 })).toEqual({
      stalled: true,
      reason: 'recorded_flat_while_official_advancing',
    });
  });

  it('treats missing / non-numeric lastOfficialGrowthAtMs as 0', () => {
    for (const lastOfficialGrowthAtMs of [null, undefined, NaN, '', 'x', '🎥']) {
      expect(evaluateRecordingStall({ ...base, lastOfficialGrowthAtMs })).toEqual({
        stalled: false,
        reason: 'official_idle',
      });
    }
    expect(evaluateRecordingStall({ ...base, lastOfficialGrowthAtMs: '100000' })).toEqual({
      stalled: true,
      reason: 'recorded_flat_while_official_advancing',
    });
  });

  it('honours a custom officialFreshMs', () => {
    expect(
      evaluateRecordingStall({ ...base, lastOfficialGrowthAtMs: 100000, officialFreshMs: 20000 }),
    ).toEqual({ stalled: true, reason: 'recorded_flat_while_official_advancing' });
    expect(
      evaluateRecordingStall({ ...base, lastOfficialGrowthAtMs: 99999, officialFreshMs: 20000 }),
    ).toEqual({ stalled: false, reason: 'official_idle' });
    expect(
      evaluateRecordingStall({ ...base, lastOfficialGrowthAtMs: 100000, officialFreshMs: '20000' }),
    ).toEqual({ stalled: true, reason: 'recorded_flat_while_official_advancing' });
  });

  it('falls back to the default officialFreshMs for non-positive / non-finite values', () => {
    for (const officialFreshMs of [0, -1, NaN, Infinity, -Infinity, 'x', '', null, undefined]) {
      expect(evaluateRecordingStall({ ...base, lastOfficialGrowthAtMs: 30000, officialFreshMs })).toEqual({
        stalled: true,
        reason: 'recorded_flat_while_official_advancing',
      });
      expect(evaluateRecordingStall({ ...base, lastOfficialGrowthAtMs: 29999, officialFreshMs })).toEqual({
        stalled: false,
        reason: 'official_idle',
      });
    }
  });

  it('checks official_idle before recently_grew', () => {
    expect(
      evaluateRecordingStall({
        ...base,
        lastOfficialGrowthAtMs: 0,
        lastRecordedGrowthAtMs: 120000,
      }),
    ).toEqual({ stalled: false, reason: 'official_idle' });
  });
});

describe('evaluateRecordingStall - recently_grew and graceMs', () => {
  it('recorded age exactly equal to the default grace is stalled', () => {
    expect(evaluateRecordingStall({ ...base, lastRecordedGrowthAtMs: 90000 })).toEqual({
      stalled: true,
      reason: 'recorded_flat_while_official_advancing',
    });
  });

  it('recorded age just under the default grace is recently_grew', () => {
    expect(evaluateRecordingStall({ ...base, lastRecordedGrowthAtMs: 90001 })).toEqual({
      stalled: false,
      reason: 'recently_grew',
    });
    expect(evaluateRecordingStall({ ...base, lastRecordedGrowthAtMs: 120000 })).toEqual({
      stalled: false,
      reason: 'recently_grew',
    });
    expect(evaluateRecordingStall({ ...base, lastRecordedGrowthAtMs: 999999 })).toEqual({
      stalled: false,
      reason: 'recently_grew',
    });
  });

  it('treats missing / non-numeric lastRecordedGrowthAtMs as 0', () => {
    for (const lastRecordedGrowthAtMs of [null, undefined, NaN, '', 'x', '🎥']) {
      expect(evaluateRecordingStall({ ...base, lastRecordedGrowthAtMs })).toEqual({
        stalled: true,
        reason: 'recorded_flat_while_official_advancing',
      });
    }
    expect(evaluateRecordingStall({ ...base, lastRecordedGrowthAtMs: '90001' })).toEqual({
      stalled: false,
      reason: 'recently_grew',
    });
  });

  it('honours a custom graceMs', () => {
    expect(evaluateRecordingStall({ ...base, lastRecordedGrowthAtMs: 110000, graceMs: 10000 })).toEqual({
      stalled: true,
      reason: 'recorded_flat_while_official_advancing',
    });
    expect(evaluateRecordingStall({ ...base, lastRecordedGrowthAtMs: 110001, graceMs: 10000 })).toEqual({
      stalled: false,
      reason: 'recently_grew',
    });
    expect(evaluateRecordingStall({ ...base, lastRecordedGrowthAtMs: 110001, graceMs: '10000' })).toEqual({
      stalled: false,
      reason: 'recently_grew',
    });
  });

  it('falls back to the default graceMs for non-positive / non-finite values', () => {
    for (const graceMs of [0, -1, NaN, Infinity, -Infinity, 'x', '', null, undefined]) {
      expect(evaluateRecordingStall({ ...base, lastRecordedGrowthAtMs: 90000, graceMs })).toEqual({
        stalled: true,
        reason: 'recorded_flat_while_official_advancing',
      });
      expect(evaluateRecordingStall({ ...base, lastRecordedGrowthAtMs: 90001, graceMs })).toEqual({
        stalled: false,
        reason: 'recently_grew',
      });
    }
  });
});

describe('evaluateRecordingStall - nowMs handling', () => {
  it('treats NaN nowMs as 0, which yields recently_grew for the baseline shape', () => {
    expect(evaluateRecordingStall({ ...base, nowMs: NaN })).toEqual({
      stalled: false,
      reason: 'recently_grew',
    });
  });

  it('treats missing / empty / non-numeric nowMs as 0', () => {
    for (const nowMs of [undefined, null, '', 'x', '🎥', '１２００００']) {
      expect(evaluateRecordingStall({ ...base, nowMs })).toEqual({
        stalled: false,
        reason: 'recently_grew',
      });
    }
  });

  it('accepts a numeric string nowMs', () => {
    expect(evaluateRecordingStall({ ...base, nowMs: '120000' })).toEqual({
      stalled: true,
      reason: 'recorded_flat_while_official_advancing',
    });
  });

  it('nowMs 0 with zero timestamps is recently_grew when the gap is large', () => {
    expect(
      evaluateRecordingStall({
        recording: true,
        officialCount: 100,
        recordedCount: 0,
        lastRecordedGrowthAtMs: 0,
        lastOfficialGrowthAtMs: 0,
        nowMs: 0,
      }),
    ).toEqual({ stalled: false, reason: 'recently_grew' });
  });

  it('huge nowMs makes a stale official count official_idle', () => {
    expect(evaluateRecordingStall({ ...base, nowMs: 1e15 })).toEqual({
      stalled: false,
      reason: 'official_idle',
    });
    expect(evaluateRecordingStall({ ...base, nowMs: Infinity })).toEqual({
      stalled: false,
      reason: 'official_idle',
    });
  });

  it('does not mutate the input state', () => {
    const state = { ...base };
    const snapshot = { ...state };
    evaluateRecordingStall(state);
    expect(state).toEqual(snapshot);
  });

  it('returns a fresh object on each call', () => {
    const a = evaluateRecordingStall(base);
    const b = evaluateRecordingStall(base);
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
  });
});

describe('pickStallRecoveryActions', () => {
  it('attempt 1 flushes only', () => {
    expect(pickStallRecoveryActions(1)).toEqual({ flush: true, reseed: false, forwardCrawl: false });
  });

  it('attempt 2 also reseeds', () => {
    expect(pickStallRecoveryActions(2)).toEqual({ flush: true, reseed: true, forwardCrawl: false });
  });

  it('attempt 3 and above also forward-crawls', () => {
    for (const n of [3, 4, 5, 100, 1e9, Number.MAX_SAFE_INTEGER, Infinity]) {
      expect(pickStallRecoveryActions(n)).toEqual({ flush: true, reseed: true, forwardCrawl: true });
    }
  });

  it('clamps 0, negatives and non-numeric input to attempt 1', () => {
    for (const n of [0, -1, -100, 'x', '', ' ', null, undefined, NaN, false, [], '🎥', '２', '３回目']) {
      expect(pickStallRecoveryActions(n)).toEqual({ flush: true, reseed: false, forwardCrawl: false });
    }
    expect(pickStallRecoveryActions()).toEqual({ flush: true, reseed: false, forwardCrawl: false });
  });

  it('floors fractional attempts', () => {
    expect(pickStallRecoveryActions(1.0)).toEqual({ flush: true, reseed: false, forwardCrawl: false });
    expect(pickStallRecoveryActions(1.9)).toEqual({ flush: true, reseed: false, forwardCrawl: false });
    expect(pickStallRecoveryActions(2.0)).toEqual({ flush: true, reseed: true, forwardCrawl: false });
    expect(pickStallRecoveryActions(2.9)).toEqual({ flush: true, reseed: true, forwardCrawl: false });
    expect(pickStallRecoveryActions(3.1)).toEqual({ flush: true, reseed: true, forwardCrawl: true });
    expect(pickStallRecoveryActions(0.9)).toEqual({ flush: true, reseed: false, forwardCrawl: false });
    expect(pickStallRecoveryActions(-2.9)).toEqual({ flush: true, reseed: false, forwardCrawl: false });
  });

  it('accepts numeric strings and booleans via Number()', () => {
    expect(pickStallRecoveryActions('1')).toEqual({ flush: true, reseed: false, forwardCrawl: false });
    expect(pickStallRecoveryActions('2')).toEqual({ flush: true, reseed: true, forwardCrawl: false });
    expect(pickStallRecoveryActions('3')).toEqual({ flush: true, reseed: true, forwardCrawl: true });
    expect(pickStallRecoveryActions(' 2 ')).toEqual({ flush: true, reseed: true, forwardCrawl: false });
    expect(pickStallRecoveryActions('2.9')).toEqual({ flush: true, reseed: true, forwardCrawl: false });
    expect(pickStallRecoveryActions(true)).toEqual({ flush: true, reseed: false, forwardCrawl: false });
    expect(pickStallRecoveryActions([2])).toEqual({ flush: true, reseed: true, forwardCrawl: false });
    expect(pickStallRecoveryActions([3])).toEqual({ flush: true, reseed: true, forwardCrawl: true });
  });

  it('returns a fresh object on each call', () => {
    const a = pickStallRecoveryActions(3);
    const b = pickStallRecoveryActions(3);
    expect(a).toEqual(b);
    expect(a).not.toBe(b);
  });
});
