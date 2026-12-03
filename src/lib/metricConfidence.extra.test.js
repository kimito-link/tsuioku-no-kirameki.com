import { describe, it, expect } from 'vitest';
import { metricConfidenceNote, withConfidence } from './metricConfidence.js';

describe('metricConfidenceNote', () => {
  describe('commenters', () => {
    it('returns the NDGR note only when ndgrConnected is strictly false', () => {
      expect(metricConfidenceNote('commenters', { ndgrConnected: false })).toBe('推定・NDGR未受信で不確か');
      expect(metricConfidenceNote('commenters', { ndgrConnected: false, withUidPercent: 10 })).toBe('推定・NDGR未受信で不確か');
      expect(metricConfidenceNote('commenters', { ndgrConnected: false, withUidPercent: 100 })).toBe('推定・NDGR未受信で不確か');
    });

    it('does not treat falsy non-false ndgrConnected values as disconnected', () => {
      expect(metricConfidenceNote('commenters', { ndgrConnected: 0, withUidPercent: 100 })).toBe('');
      expect(metricConfidenceNote('commenters', { ndgrConnected: '', withUidPercent: 100 })).toBe('');
      expect(metricConfidenceNote('commenters', { ndgrConnected: null, withUidPercent: 100 })).toBe('');
      expect(metricConfidenceNote('commenters', { ndgrConnected: undefined, withUidPercent: 100 })).toBe('');
      expect(metricConfidenceNote('commenters', { ndgrConnected: 'false', withUidPercent: 100 })).toBe('');
      expect(metricConfidenceNote('commenters', { ndgrConnected: true, withUidPercent: 100 })).toBe('');
    });

    it('returns the anonymous-heavy note when withUidPercent is below 50', () => {
      expect(metricConfidenceNote('commenters', { withUidPercent: 0 })).toBe('匿名多め=推定寄り');
      expect(metricConfidenceNote('commenters', { withUidPercent: 1 })).toBe('匿名多め=推定寄り');
      expect(metricConfidenceNote('commenters', { withUidPercent: 49 })).toBe('匿名多め=推定寄り');
      expect(metricConfidenceNote('commenters', { withUidPercent: 49.999 })).toBe('匿名多め=推定寄り');
      expect(metricConfidenceNote('commenters', { withUidPercent: -1 })).toBe('匿名多め=推定寄り');
      expect(metricConfidenceNote('commenters', { withUidPercent: -1e308 })).toBe('匿名多め=推定寄り');
      expect(metricConfidenceNote('commenters', { ndgrConnected: true, withUidPercent: 25 })).toBe('匿名多め=推定寄り');
    });

    it('coerces withUidPercent with Number semantics', () => {
      expect(metricConfidenceNote('commenters', { withUidPercent: '49' })).toBe('匿名多め=推定寄り');
      expect(metricConfidenceNote('commenters', { withUidPercent: ' 49 ' })).toBe('匿名多め=推定寄り');
      expect(metricConfidenceNote('commenters', { withUidPercent: '49.5' })).toBe('匿名多め=推定寄り');
      // Number(null) === 0, Number('') === 0 and Number(false) === 0 in the implementation's num()
      expect(metricConfidenceNote('commenters', { withUidPercent: null })).toBe('匿名多め=推定寄り');
      expect(metricConfidenceNote('commenters', { withUidPercent: '' })).toBe('匿名多め=推定寄り');
      expect(metricConfidenceNote('commenters', { withUidPercent: '   ' })).toBe('匿名多め=推定寄り');
      expect(metricConfidenceNote('commenters', { withUidPercent: false })).toBe('匿名多め=推定寄り');
      expect(metricConfidenceNote('commenters', { withUidPercent: true })).toBe('匿名多め=推定寄り');
    });

    it('returns empty at and above the 50 boundary', () => {
      expect(metricConfidenceNote('commenters', { withUidPercent: 50 })).toBe('');
      expect(metricConfidenceNote('commenters', { withUidPercent: '50' })).toBe('');
      expect(metricConfidenceNote('commenters', { withUidPercent: 50.001 })).toBe('');
      expect(metricConfidenceNote('commenters', { withUidPercent: 100 })).toBe('');
      expect(metricConfidenceNote('commenters', { withUidPercent: 1e308 })).toBe('');
      expect(metricConfidenceNote('commenters', { withUidPercent: '100' })).toBe('');
    });

    it('returns empty for non-finite or non-numeric withUidPercent values', () => {
      expect(metricConfidenceNote('commenters', { withUidPercent: 'abc' })).toBe('');
      expect(metricConfidenceNote('commenters', { withUidPercent: undefined })).toBe('');
      expect(metricConfidenceNote('commenters', { withUidPercent: NaN })).toBe('');
      expect(metricConfidenceNote('commenters', { withUidPercent: Infinity })).toBe('');
      expect(metricConfidenceNote('commenters', { withUidPercent: -Infinity })).toBe('');
      expect(metricConfidenceNote('commenters', { withUidPercent: 'Infinity' })).toBe('');
      expect(metricConfidenceNote('commenters', { withUidPercent: {} })).toBe('');
    });

    it('returns empty for full-width and emoji withUidPercent strings', () => {
      expect(metricConfidenceNote('commenters', { withUidPercent: '４９' })).toBe('');
      expect(metricConfidenceNote('commenters', { withUidPercent: '５０' })).toBe('');
      expect(metricConfidenceNote('commenters', { withUidPercent: '😀' })).toBe('');
      expect(metricConfidenceNote('commenters', { withUidPercent: '49😀' })).toBe('');
      expect(metricConfidenceNote('commenters', { withUidPercent: '😀49' })).toBe('');
    });

    it('treats an omitted or empty ctx as no context', () => {
      expect(metricConfidenceNote('commenters')).toBe('');
      expect(metricConfidenceNote('commenters', undefined)).toBe('');
      expect(metricConfidenceNote('commenters', {})).toBe('');
    });

    it('throws a TypeError when ctx is null', () => {
      expect(() => metricConfidenceNote('commenters', null)).toThrow(TypeError);
    });
  });

  describe('uniqueUsers', () => {
    it('always returns the duplicate-key note', () => {
      expect(metricConfidenceNote('uniqueUsers')).toBe('のべ別キー=匿名で過大');
      expect(metricConfidenceNote('uniqueUsers', {})).toBe('のべ別キー=匿名で過大');
      expect(metricConfidenceNote('uniqueUsers', { ndgrConnected: false, withUidPercent: 0 })).toBe('のべ別キー=匿名で過大');
      expect(metricConfidenceNote('uniqueUsers', { backfillRunning: true, anyCatchingUp: true })).toBe('のべ別キー=匿名で過大');
    });

    it('does not throw when ctx is null', () => {
      expect(() => metricConfidenceNote('uniqueUsers', null)).not.toThrow();
      expect(metricConfidenceNote('uniqueUsers', null)).toBe('のべ別キー=匿名で過大');
    });
  });

  describe('silentEstimate', () => {
    it('always returns the estimate note', () => {
      expect(metricConfidenceNote('silentEstimate')).toBe('推定');
      expect(metricConfidenceNote('silentEstimate', {})).toBe('推定');
      expect(metricConfidenceNote('silentEstimate', { ndgrConnected: false, withUidPercent: 100 })).toBe('推定');
      expect(metricConfidenceNote('silentEstimate', null)).toBe('推定');
    });
  });

  describe('visitors', () => {
    it('always returns empty', () => {
      expect(metricConfidenceNote('visitors')).toBe('');
      expect(metricConfidenceNote('visitors', {})).toBe('');
      expect(metricConfidenceNote('visitors', { ndgrConnected: false, withUidPercent: 0, backfillRunning: true, anyCatchingUp: true })).toBe('');
      expect(metricConfidenceNote('visitors', null)).toBe('');
    });
  });

  describe('captureRate', () => {
    it('returns the provisional note when backfillRunning is truthy', () => {
      expect(metricConfidenceNote('captureRate', { backfillRunning: true })).toBe('暫定・取り込み中');
      expect(metricConfidenceNote('captureRate', { backfillRunning: 1 })).toBe('暫定・取り込み中');
      expect(metricConfidenceNote('captureRate', { backfillRunning: 'yes' })).toBe('暫定・取り込み中');
    });

    it('returns the provisional note when anyCatchingUp is truthy', () => {
      expect(metricConfidenceNote('captureRate', { anyCatchingUp: true })).toBe('暫定・取り込み中');
      expect(metricConfidenceNote('captureRate', { anyCatchingUp: 1 })).toBe('暫定・取り込み中');
      expect(metricConfidenceNote('captureRate', { backfillRunning: false, anyCatchingUp: '😀' })).toBe('暫定・取り込み中');
    });

    it('returns empty when neither flag is truthy', () => {
      expect(metricConfidenceNote('captureRate')).toBe('');
      expect(metricConfidenceNote('captureRate', {})).toBe('');
      expect(metricConfidenceNote('captureRate', { backfillRunning: false, anyCatchingUp: false })).toBe('');
      expect(metricConfidenceNote('captureRate', { backfillRunning: 0, anyCatchingUp: '' })).toBe('');
      expect(metricConfidenceNote('captureRate', { backfillRunning: null, anyCatchingUp: undefined })).toBe('');
      expect(metricConfidenceNote('captureRate', { backfillRunning: NaN, anyCatchingUp: NaN })).toBe('');
    });

    it('throws a TypeError when ctx is null', () => {
      expect(() => metricConfidenceNote('captureRate', null)).toThrow(TypeError);
    });
  });

  describe('unknown metrics', () => {
    it('returns empty for unknown, empty, and missing metric names', () => {
      expect(metricConfidenceNote('zzz')).toBe('');
      expect(metricConfidenceNote('')).toBe('');
      expect(metricConfidenceNote(undefined)).toBe('');
      expect(metricConfidenceNote(null)).toBe('');
      expect(metricConfidenceNote('Commenters')).toBe('');
      expect(metricConfidenceNote('commenters ')).toBe('');
      expect(metricConfidenceNote(' commenters')).toBe('');
      expect(metricConfidenceNote('ｃｏｍｍｅｎｔｅｒｓ')).toBe('');
      expect(metricConfidenceNote('😀')).toBe('');
      expect(metricConfidenceNote(0)).toBe('');
      expect(metricConfidenceNote(123)).toBe('');
    });

    it('does not throw for an unknown metric with null ctx', () => {
      expect(metricConfidenceNote('zzz', null)).toBe('');
      expect(metricConfidenceNote('', null)).toBe('');
      expect(metricConfidenceNote(undefined, null)).toBe('');
    });
  });
});

describe('withConfidence', () => {
  it('appends a note in half-width parentheses', () => {
    expect(withConfidence(26, 'silentEstimate')).toBe('26(推定)');
    expect(withConfidence('26', 'silentEstimate')).toBe('26(推定)');
    expect(withConfidence('26人', 'silentEstimate')).toBe('26人(推定)');
    expect(withConfidence('127人', 'uniqueUsers')).toBe('127人(のべ別キー=匿名で過大)');
    expect(withConfidence('12人', 'commenters', { ndgrConnected: false })).toBe('12人(推定・NDGR未受信で不確か)');
    expect(withConfidence('12人', 'commenters', { withUidPercent: '49' })).toBe('12人(匿名多め=推定寄り)');
    expect(withConfidence('98%', 'captureRate', { backfillRunning: true })).toBe('98%(暫定・取り込み中)');
    expect(withConfidence('98%', 'captureRate', { anyCatchingUp: true })).toBe('98%(暫定・取り込み中)');
  });

  it('returns only the stringified value when there is no note', () => {
    expect(withConfidence('3人', 'zzz')).toBe('3人');
    expect(withConfidence(5, 'zzz')).toBe('5');
    expect(withConfidence(5, 'visitors')).toBe('5');
    expect(withConfidence('5', 'commenters', { withUidPercent: 50 })).toBe('5');
    expect(withConfidence('98%', 'captureRate', {})).toBe('98%');
    expect(withConfidence(0, 'zzz')).toBe('0');
    expect(withConfidence(-0, 'zzz')).toBe('0');
    expect(withConfidence(1e308, 'zzz')).toBe('1e+308');
    expect(withConfidence(null, 'zzz')).toBe('null');
    expect(withConfidence(undefined, 'zzz')).toBe('undefined');
    expect(withConfidence(true, 'zzz')).toBe('true');
    expect(withConfidence(false, 'zzz')).toBe('false');
  });

  it('stringifies non-string values when a note is present', () => {
    expect(withConfidence(0, 'silentEstimate')).toBe('0(推定)');
    expect(withConfidence(null, 'silentEstimate')).toBe('null(推定)');
    expect(withConfidence(undefined, 'silentEstimate')).toBe('undefined(推定)');
    expect(withConfidence(true, 'silentEstimate')).toBe('true(推定)');
    expect(withConfidence('', 'silentEstimate')).toBe('(推定)');
  });

  it('returns an empty string for an empty value with no note', () => {
    expect(withConfidence('', 'zzz')).toBe('');
    expect(withConfidence('', 'visitors')).toBe('');
    expect(withConfidence('', 'commenters', { withUidPercent: 100 })).toBe('');
  });

  it('preserves full-width, emoji, and huge value text unchanged', () => {
    expect(withConfidence('１２３人', 'silentEstimate')).toBe('１２３人(推定)');
    expect(withConfidence('１２３人', 'zzz')).toBe('１２３人');
    expect(withConfidence('👀26人', 'silentEstimate')).toBe('👀26人(推定)');
    expect(withConfidence('😀😀😀', 'uniqueUsers')).toBe('😀😀😀(のべ別キー=匿名で過大)');
    expect(withConfidence('✨ ９９ ✨', 'zzz')).toBe('✨ ９９ ✨');
    expect(withConfidence('999999999999999999999999999999人', 'silentEstimate')).toBe('999999999999999999999999999999人(推定)');
    expect(withConfidence('999999999999999999999999999999人', 'zzz')).toBe('999999999999999999999999999999人');
  });

  it('uses an omitted ctx by default', () => {
    expect(withConfidence('26人', 'commenters')).toBe('26人');
    expect(withConfidence('26人', 'commenters', undefined)).toBe('26人');
    expect(withConfidence('26人', 'captureRate', undefined)).toBe('26人');
  });

  it('propagates the TypeError for commenters with null ctx', () => {
    expect(() => withConfidence('26人', 'commenters', null)).toThrow(TypeError);
    expect(() => withConfidence('26人', 'captureRate', null)).toThrow(TypeError);
  });

  it('does not throw for metrics that do not read ctx', () => {
    expect(withConfidence('26人', 'uniqueUsers', null)).toBe('26人(のべ別キー=匿名で過大)');
    expect(withConfidence('26人', 'silentEstimate', null)).toBe('26人(推定)');
    expect(withConfidence('26人', 'visitors', null)).toBe('26人');
    expect(withConfidence('26人', 'zzz', null)).toBe('26人');
  });
});