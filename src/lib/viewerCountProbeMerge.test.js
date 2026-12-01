import { describe, it, expect } from 'vitest';
import {
  probeViewerCountFromFrameTexts,
  mergeViewerProbeIntoSnapshot,
} from './viewerCountProbeMerge.js';

// Synthetic frame texts only. Parsable examples rely only on the
// known-good patterns of parseViewerCountFromLooseText:
//   'Live now · 3,210 viewers' -> 3210
//   '1,234人が視聴'              -> 1234  (/(\d[\d,]*)\s*人が視聴/)
//   '視聴者数: 50'               -> 50    (/視聴者数\s*[：:]\s*(\d[\d,]*)/)
// Unparsable text such as 'hello' yields null from the parser and is skipped.

describe('probeViewerCountFromFrameTexts', () => {
  it('returns the first parsable frame, even if a later frame also parses', () => {
    expect(
      probeViewerCountFromFrameTexts([
        { text: 'Live now · 3,210 viewers' },
        { text: '1,234人が視聴' },
      ]),
    ).toBe(3210);
    expect(
      probeViewerCountFromFrameTexts([
        { text: '1,234人が視聴' },
        { text: 'Live now · 3,210 viewers' },
      ]),
    ).toBe(1234);
  });

  it('skips unparsable frames and returns the next parsable value', () => {
    expect(
      probeViewerCountFromFrameTexts([{ text: 'hello' }, { text: '視聴者数: 50' }]),
    ).toBe(50);
    expect(
      probeViewerCountFromFrameTexts([
        { text: 'hello' },
        { text: 'world' },
        { text: 'Live now · 3,210 viewers' },
      ]),
    ).toBe(3210);
  });

  it('returns null when no frame parses', () => {
    expect(probeViewerCountFromFrameTexts([{ text: 'hello' }])).toBeNull();
  });

  it.each([null, undefined, 'Live now · 3,210 viewers', 3210, {}, true])(
    'returns null for non-array frames: %s',
    (frames) => {
      expect(probeViewerCountFromFrameTexts(frames)).toBeNull();
    },
  );

  it('returns null for an empty array', () => {
    expect(probeViewerCountFromFrameTexts([])).toBeNull();
  });

  it('skips frames with missing or empty text', () => {
    expect(
      probeViewerCountFromFrameTexts([
        {},
        { text: '' },
        { text: undefined },
        { text: null },
        { text: '1,234人が視聴' },
      ]),
    ).toBe(1234);
    expect(probeViewerCountFromFrameTexts([{}, { text: '' }])).toBeNull();
  });

  it('does not throw when a frame is null or undefined', () => {
    expect(() =>
      probeViewerCountFromFrameTexts([null, undefined, { text: '視聴者数: 50' }]),
    ).not.toThrow();
    expect(probeViewerCountFromFrameTexts([null, { text: '視聴者数: 50' }])).toBe(50);
    expect(probeViewerCountFromFrameTexts([null, undefined])).toBeNull();
  });
});

describe('mergeViewerProbeIntoSnapshot', () => {
  it.each([0, 1, 3210])(
    'returns the SAME reference when viewerCountFromDom is already %s (finite, >= 0)',
    (cur) => {
      const snap = { liveId: 'lv1', viewerCountFromDom: cur };
      const result = mergeViewerProbeIntoSnapshot(snap, 9999);
      expect(result).toBe(snap);
      expect(result.viewerCountFromDom).toBe(cur);
    },
  );

  it('returns a shallow copy with the probe when viewerCountFromDom is missing', () => {
    const snap = { liveId: 'lv1' };
    const result = mergeViewerProbeIntoSnapshot(snap, 3210);
    expect(result).not.toBe(snap);
    expect(result).toEqual({ liveId: 'lv1', viewerCountFromDom: 3210 });
    // original is not mutated
    expect(snap).toEqual({ liveId: 'lv1' });
  });

  it.each([
    ['undefined', undefined],
    ['NaN', NaN],
    ['a string', '3210'],
    ['a negative number', -1],
    ['Infinity', Infinity],
    ['null', null],
  ])(
    'returns a copy with the probe when viewerCountFromDom is %s',
    (_label, cur) => {
      const snap = { liveId: 'lv1', viewerCountFromDom: cur };
      const result = mergeViewerProbeIntoSnapshot(snap, 50);
      expect(result).not.toBe(snap);
      expect(result.viewerCountFromDom).toBe(50);
      expect(result.liveId).toBe('lv1');
    },
  );

  it('preserves other snap fields on copy', () => {
    const snap = { liveId: 'lv1', title: 'synthetic', viewerCountFromDom: NaN };
    const result = mergeViewerProbeIntoSnapshot(snap, 1234);
    expect(result).toEqual({
      liveId: 'lv1',
      title: 'synthetic',
      viewerCountFromDom: 1234,
    });
  });

  it('sets the probe even when the probe is 0', () => {
    const snap = { liveId: 'lv1' };
    const result = mergeViewerProbeIntoSnapshot(snap, 0);
    expect(result).not.toBe(snap);
    expect(result.viewerCountFromDom).toBe(0);
  });

  it.each([null, undefined])(
    'returns snap unchanged (same reference) when probe is %s',
    (probe) => {
      const snap = { liveId: 'lv1' };
      expect(mergeViewerProbeIntoSnapshot(snap, probe)).toBe(snap);
      const withValue = { liveId: 'lv1', viewerCountFromDom: NaN };
      expect(mergeViewerProbeIntoSnapshot(withValue, probe)).toBe(withValue);
    },
  );

  it('returns snap as-is when snap is null or undefined, even if probe is a number', () => {
    expect(mergeViewerProbeIntoSnapshot(null, 3210)).toBeNull();
    expect(mergeViewerProbeIntoSnapshot(undefined, 3210)).toBeUndefined();
    expect(mergeViewerProbeIntoSnapshot(null, null)).toBeNull();
  });
});
