import { describe, it, expect } from 'vitest';
import { buildCommenterSurvivalCurve } from './commenterSurvivalCurve.js';

describe('buildCommenterSurvivalCurve: comments itself is invalid', () => {
  it('returns empty result for null', () => {
    expect(buildCommenterSurvivalCurve(null)).toEqual({
      baseUserCount: 0,
      segments: []
    });
  });

  it('returns empty result for undefined', () => {
    expect(buildCommenterSurvivalCurve(undefined)).toEqual({
      baseUserCount: 0,
      segments: []
    });
    expect(buildCommenterSurvivalCurve()).toEqual({
      baseUserCount: 0,
      segments: []
    });
  });

  it('returns empty result for an empty array', () => {
    expect(buildCommenterSurvivalCurve([])).toEqual({
      baseUserCount: 0,
      segments: []
    });
  });

  it('returns empty result for non-array values', () => {
    for (const input of ['syn-text', 123, 0, true, {}, { length: 1 }]) {
      expect(buildCommenterSurvivalCurve(input)).toEqual({
        baseUserCount: 0,
        segments: []
      });
    }
  });
});

describe('buildCommenterSurvivalCurve: invalid elements are skipped', () => {
  it('skips null, undefined, number, string and boolean elements', () => {
    expect(
      buildCommenterSurvivalCurve([null, undefined, 42, 'syn-text', true, false])
    ).toEqual({ baseUserCount: 0, segments: [] });
  });

  it('skips elements without valid fields and keeps valid ones', () => {
    const result = buildCommenterSurvivalCurve(
      [
        null,
        42,
        'syn-text',
        {},
        { capturedAt: 10000 },
        { userId: 'syn-user-a' },
        { capturedAt: 10000, userId: 'syn-user-a' }
      ],
      { segmentCount: 1 }
    );
    expect(result).toEqual({
      baseUserCount: 1,
      segments: [
        {
          segmentIndex: 0,
          startMin: 0,
          endMin: 0,
          presentCount: 1,
          retentionPct: 100
        }
      ]
    });
  });
});

describe('buildCommenterSurvivalCurve: capturedAt validation', () => {
  it('skips capturedAt 0, negative, NaN, Infinity, -Infinity and non-numbers', () => {
    const badValues = [0, -1, -10000, NaN, Infinity, -Infinity, '10000', null, undefined, true, {}];
    const comments = badValues.map((capturedAt) => ({
      capturedAt,
      userId: 'syn-user-a'
    }));
    expect(buildCommenterSurvivalCurve(comments)).toEqual({
      baseUserCount: 0,
      segments: []
    });
  });

  it('keeps a comment whose capturedAt is a small positive number', () => {
    const result = buildCommenterSurvivalCurve(
      [{ capturedAt: 1, userId: 'syn-user-a' }],
      { segmentCount: 1 }
    );
    expect(result.baseUserCount).toBe(1);
    expect(result.segments).toHaveLength(1);
    expect(result.segments[0].presentCount).toBe(1);
  });
});

describe('buildCommenterSurvivalCurve: userId validation and normalisation', () => {
  it('skips userId null, undefined, empty string and whitespace only', () => {
    const comments = [
      { capturedAt: 10000, userId: null },
      { capturedAt: 10000, userId: undefined },
      { capturedAt: 10000, userId: '' },
      { capturedAt: 10000, userId: '   ' },
      { capturedAt: 10000, userId: '\t\n ' },
      { capturedAt: 10000, userId: '　' },
      { capturedAt: 10000, userId: '　　　' }
    ];
    expect(buildCommenterSurvivalCurve(comments)).toEqual({
      baseUserCount: 0,
      segments: []
    });
  });

  it('trims surrounding whitespace including full-width spaces', () => {
    const result = buildCommenterSurvivalCurve(
      [
        { capturedAt: 10000, userId: '  syn-user-a  ' },
        { capturedAt: 10000, userId: '　syn-user-a　' },
        { capturedAt: 10000, userId: 'syn-user-a' }
      ],
      { segmentCount: 1 }
    );
    expect(result.baseUserCount).toBe(1);
    expect(result.segments[0].presentCount).toBe(1);
  });

  it('converts numeric userId with String() so 123 and " 123 " are the same user, and 0 is valid', () => {
    const result = buildCommenterSurvivalCurve(
      [
        { capturedAt: 10000, userId: 123 },
        { capturedAt: 10000, userId: ' 123 ' },
        { capturedAt: 10000, userId: 0 },
        { capturedAt: 70000, userId: 123 }
      ],
      { segmentCount: 2 }
    );
    expect(result).toEqual({
      baseUserCount: 2,
      segments: [
        {
          segmentIndex: 0,
          startMin: 0,
          endMin: 1,
          presentCount: 2,
          retentionPct: 100
        },
        {
          segmentIndex: 1,
          startMin: 1,
          endMin: 1,
          presentCount: 1,
          retentionPct: 50
        }
      ]
    });
  });

  it('treats full-width, ascii and emoji userIds as distinct users', () => {
    const result = buildCommenterSurvivalCurve(
      [
        { capturedAt: 10000, userId: 'ｓｙｎ－ａ' },
        { capturedAt: 10000, userId: 'syn-a' },
        { capturedAt: 20000, userId: '😀syn-user' },
        { capturedAt: 20000, userId: ' syn-user-😀 ' }
      ],
      { segmentCount: 1 }
    );
    expect(result).toEqual({
      baseUserCount: 4,
      segments: [
        {
          segmentIndex: 0,
          startMin: 0,
          endMin: 0,
          presentCount: 4,
          retentionPct: 100
        }
      ]
    });
  });

  it('keeps emoji and full-width characters inside a userId', () => {
    const result = buildCommenterSurvivalCurve(
      [
        { capturedAt: 10000, userId: 'ｓｙｎ😀ユーザー' },
        { capturedAt: 70000, userId: 'ｓｙｎ😀ユーザー' },
        { capturedAt: 70000, userId: 'ｓｙｎ😀ユーザ' }
      ],
      { segmentCount: 2 }
    );
    // firstAt=10000, lastAt=70000, segSpan=30000
    // base is only the first user; the second user in segment 1 is not in base.
    expect(result.baseUserCount).toBe(1);
    expect(result.segments[0].presentCount).toBe(1);
    expect(result.segments[1].presentCount).toBe(1);
    expect(result.segments[1].retentionPct).toBe(100);
  });
});

describe('buildCommenterSurvivalCurve: segmentation', () => {
  it('handles unsorted input, duplicate comments in one segment, and the last timestamp in the final segment', () => {
    const result = buildCommenterSurvivalCurve(
      [
        { capturedAt: 250000, userId: 'syn-user-b' },
        { capturedAt: 250000, userId: 'syn-user-c' },
        { capturedAt: 20000, userId: 'syn-user-a' },
        { capturedAt: 70000, userId: 'syn-user-a' },
        { capturedAt: 10000, userId: 'syn-user-b' },
        { capturedAt: 10000, userId: 'syn-user-a' },
        { capturedAt: 10000, userId: 'syn-user-a' }
      ],
      { segmentCount: 4 }
    );
    // firstAt=10000, lastAt=250000, totalSpan=240000, segSpan=60000
    // seg0: syn-user-a, syn-user-b / seg1: syn-user-a / seg2: none
    // seg3: syn-user-b (last timestamp clamped) and syn-user-c (not in base)
    expect(result).toEqual({
      baseUserCount: 2,
      segments: [
        { segmentIndex: 0, startMin: 0, endMin: 1, presentCount: 2, retentionPct: 100 },
        { segmentIndex: 1, startMin: 1, endMin: 2, presentCount: 1, retentionPct: 50 },
        { segmentIndex: 2, startMin: 2, endMin: 3, presentCount: 0, retentionPct: 0 },
        { segmentIndex: 3, startMin: 3, endMin: 4, presentCount: 1, retentionPct: 50 }
      ]
    });
  });

  it('counts the same person only once per segment even with many comments', () => {
    const comments = Array.from({ length: 5 }, (_, i) => ({
      capturedAt: 10000 + i * 1000,
      userId: 'syn-user-a'
    }));
    comments.push({ capturedAt: 10000, userId: 'syn-user-b' });
    const result = buildCommenterSurvivalCurve(comments, { segmentCount: 1 });
    expect(result.baseUserCount).toBe(2);
    expect(result.segments[0].presentCount).toBe(2);
  });

  it('does not count users who first appear after the first segment', () => {
    const result = buildCommenterSurvivalCurve(
      [
        { capturedAt: 10000, userId: 'syn-user-a' },
        { capturedAt: 70000, userId: 'syn-user-late' },
        { capturedAt: 130000, userId: 'syn-user-late' }
      ],
      { segmentCount: 2 }
    );
    // firstAt=10000, lastAt=130000, segSpan=60000
    expect(result.baseUserCount).toBe(1);
    expect(result.segments[0].presentCount).toBe(1);
    expect(result.segments[1].presentCount).toBe(0);
    expect(result.segments[1].retentionPct).toBe(0);
  });

  it('uses totalSpan=1 when all comments share the same timestamp', () => {
    const result = buildCommenterSurvivalCurve([
      { capturedAt: 5000, userId: 'syn-user-a' },
      { capturedAt: 5000, userId: 'syn-user-b' },
      { capturedAt: 5000, userId: 'syn-user-c' },
      { capturedAt: 5000, userId: 'syn-user-a' }
    ]);
    expect(result).toEqual({
      baseUserCount: 3,
      segments: [
        { segmentIndex: 0, startMin: 0, endMin: 0, presentCount: 3, retentionPct: 100 },
        { segmentIndex: 1, startMin: 0, endMin: 0, presentCount: 0, retentionPct: 0 },
        { segmentIndex: 2, startMin: 0, endMin: 0, presentCount: 0, retentionPct: 0 },
        { segmentIndex: 3, startMin: 0, endMin: 0, presentCount: 0, retentionPct: 0 }
      ]
    });
  });

  it('rounds retentionPct to one decimal place (1/3 -> 33.3)', () => {
    const result = buildCommenterSurvivalCurve(
      [
        { capturedAt: 10000, userId: 'syn-user-a' },
        { capturedAt: 10000, userId: 'syn-user-b' },
        { capturedAt: 10000, userId: 'syn-user-c' },
        { capturedAt: 130000, userId: 'syn-user-a' }
      ],
      { segmentCount: 2 }
    );
    expect(result).toEqual({
      baseUserCount: 3,
      segments: [
        { segmentIndex: 0, startMin: 0, endMin: 1, presentCount: 3, retentionPct: 100 },
        { segmentIndex: 1, startMin: 1, endMin: 2, presentCount: 1, retentionPct: 33.3 }
      ]
    });
  });

  it('rounds retentionPct to one decimal place (2/3 -> 66.7)', () => {
    const result = buildCommenterSurvivalCurve(
      [
        { capturedAt: 10000, userId: 'syn-user-a' },
        { capturedAt: 10000, userId: 'syn-user-b' },
        { capturedAt: 10000, userId: 'syn-user-c' },
        { capturedAt: 130000, userId: 'syn-user-a' },
        { capturedAt: 130000, userId: 'syn-user-b' }
      ],
      { segmentCount: 2 }
    );
    expect(result.segments[1].presentCount).toBe(2);
    expect(result.segments[1].retentionPct).toBe(66.7);
  });

  it('rounds startMin and endMin to whole minutes', () => {
    const result = buildCommenterSurvivalCurve(
      [
        { capturedAt: 10000, userId: 'syn-user-a' },
        { capturedAt: 100000, userId: 'syn-user-a' }
      ],
      { segmentCount: 2 }
    );
    // totalSpan=90000, segSpan=45000 -> 0, 0.75 and 1.5 minutes
    // Math.round(0.75)=1, Math.round(1.5)=2
    expect(result.segments).toEqual([
      { segmentIndex: 0, startMin: 0, endMin: 1, presentCount: 1, retentionPct: 100 },
      { segmentIndex: 1, startMin: 1, endMin: 2, presentCount: 1, retentionPct: 100 }
    ]);
  });
});

describe('buildCommenterSurvivalCurve: segmentCount option', () => {
  const single = [{ capturedAt: 5000, userId: 'syn-user-a' }];

  it('defaults to 4 when segmentCount is not specified', () => {
    expect(buildCommenterSurvivalCurve(single).segments).toHaveLength(4);
    expect(buildCommenterSurvivalCurve(single, {}).segments).toHaveLength(4);
    expect(buildCommenterSurvivalCurve(single, undefined).segments).toHaveLength(4);
  });

  it('defaults to 4 for segmentCount 0, negative, NaN and non-number values', () => {
    for (const segmentCount of [0, -1, -100, NaN, '2', null, undefined, true]) {
      expect(buildCommenterSurvivalCurve(single, { segmentCount }).segments).toHaveLength(4);
    }
    expect(buildCommenterSurvivalCurve(single, null).segments).toHaveLength(4);
  });

  it('floors a fractional segmentCount (2.7 -> 2)', () => {
    const result = buildCommenterSurvivalCurve(
      [
        { capturedAt: 10000, userId: 'syn-user-a' },
        { capturedAt: 130000, userId: 'syn-user-a' }
      ],
      { segmentCount: 2.7 }
    );
    expect(result.segments).toHaveLength(2);
    expect(result.segments.map((s) => s.segmentIndex)).toEqual([0, 1]);
  });

  it('supports segmentCount 1 with all users in the only segment', () => {
    const result = buildCommenterSurvivalCurve(
      [
        { capturedAt: 10000, userId: 'syn-user-a' },
        { capturedAt: 40000, userId: 'syn-user-b' },
        { capturedAt: 70000, userId: 'syn-user-a' }
      ],
      { segmentCount: 1 }
    );
    expect(result).toEqual({
      baseUserCount: 2,
      segments: [
        { segmentIndex: 0, startMin: 0, endMin: 1, presentCount: 2, retentionPct: 100 }
      ]
    });
  });
});

describe('buildCommenterSurvivalCurve: large values', () => {
  it('works with very large absolute timestamps when the span is ordinary', () => {
    const base = 1000000000000000;
    const result = buildCommenterSurvivalCurve(
      [
        { capturedAt: base + 240000, userId: 'syn-user-a' },
        { capturedAt: base, userId: 'syn-user-b' },
        { capturedAt: base, userId: 'syn-user-a' }
      ],
      { segmentCount: 4 }
    );
    expect(result).toEqual({
      baseUserCount: 2,
      segments: [
        { segmentIndex: 0, startMin: 0, endMin: 1, presentCount: 2, retentionPct: 100 },
        { segmentIndex: 1, startMin: 1, endMin: 2, presentCount: 0, retentionPct: 0 },
        { segmentIndex: 2, startMin: 2, endMin: 3, presentCount: 0, retentionPct: 0 },
        { segmentIndex: 3, startMin: 3, endMin: 4, presentCount: 1, retentionPct: 50 }
      ]
    });
  });

  it('works with a very large span', () => {
    const result = buildCommenterSurvivalCurve(
      [
        { capturedAt: 60000, userId: 'syn-user-a' },
        { capturedAt: 60000060000, userId: 'syn-user-a' }
      ],
      { segmentCount: 2 }
    );
    // totalSpan=60000000000, segSpan=30000000000 -> 500000 minutes per segment
    expect(result.segments).toEqual([
      { segmentIndex: 0, startMin: 0, endMin: 500000, presentCount: 1, retentionPct: 100 },
      { segmentIndex: 1, startMin: 500000, endMin: 1000000, presentCount: 1, retentionPct: 100 }
    ]);
  });
});