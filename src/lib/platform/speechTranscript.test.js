import { describe, expect, it } from 'vitest';
import {
  SPEECH_SEGMENT_CAP,
  appendSpeechSegments,
  buildSpeechReactionBuckets,
  pickSpeechVideoIndex,
  readSpeechLog,
  speechBefore,
  speechStorageKey,
} from './speechTranscript.js';

const T0 = Date.UTC(2026, 11, 8, 12, 0, 0);

describe('speechTranscript', () => {
  it('鍵は配信ごと・小文字', () => {
    expect(speechStorageKey(' LV123 ')).toBe('nls_speech_lv123');
  });

  it('壊れた行だけ捨てて読む', () => {
    const log = readSpeechLog({
      segments: [{ at: T0, text: ' こんにちは ' }, { at: 0, text: 'x' }, null, { at: T0 + 1, text: '' }],
      sessions: [{ from: T0, to: T0 + 10 }, { from: 5, to: 1 }],
    });
    expect(log.segments).toEqual([{ at: T0, text: 'こんにちは', src: 'page' }]);
    expect(log.sessions).toEqual([{ from: T0, to: T0 + 10, src: 'page' }]);
    expect(readSpeechLog('壊れた値')).toEqual({ segments: [], sessions: [] });
  });

  it('同じ発言は1件・文字にしていた時間を延ばす', () => {
    let log = appendSpeechSegments(null, [{ at: T0 + 1000, text: 'あ' }], { sessionFrom: T0, now: T0 + 2000, src: 'mic' });
    log = appendSpeechSegments(log, [{ at: T0 + 1000, text: 'あ' }, { at: T0 + 500, text: 'い' }], { sessionFrom: T0, now: T0 + 5000 });
    expect(log.segments.map((s) => s.text)).toEqual(['い', 'あ']);
    expect(log.sessions).toEqual([{ from: T0, to: T0 + 5000, src: 'mic' }]);
  });

  it('上限を超えたら古い方から捨てる', () => {
    const adds = Array.from({ length: SPEECH_SEGMENT_CAP + 5 }, (_, i) => ({ at: T0 + i, text: `t${i}` }));
    const log = appendSpeechSegments(null, adds);
    expect(log.segments).toHaveLength(SPEECH_SEGMENT_CAP);
    expect(log.segments[0].text).toBe('t5');
  });

  it('広告と別ドメインを除き、再生中のいちばん大きい動画を選ぶ', () => {
    expect(pickSpeechVideoIndex([
      { area: 9e5, playing: true, adLike: true, hasMedia: true },
      { area: 4e5, playing: false, adLike: false, hasMedia: true },
      { area: 2e5, playing: true, adLike: false, hasMedia: true },
      { area: 9e5, playing: true, adLike: false, hasMedia: false },
    ])).toBe(2);
    expect(pickSpeechVideoIndex([])).toBe(-1);
  });

  it('直前60秒の発言だけ', () => {
    const segs = [
      { at: T0, text: '古い', src: 'page' },
      { at: T0 + 50_000, text: 'ギフトありがとう', src: 'page' },
      { at: T0 + 70_000, text: 'いま', src: 'page' },
      { at: T0 + 90_000, text: 'あと', src: 'page' },
    ];
    expect(speechBefore(/** @type {any} */ (segs), T0 + 80_000)).toEqual(['ギフトありがとう', 'いま']);
  });

  it('5分ごとの表: 文字にしていない時間は出さず、無言は文字にしていた中だけ', () => {
    const log = appendSpeechSegments(null, [
      { at: T0 + 10_000, text: '今日はゲームの話' },
      { at: T0 + 15_000, text: 'よろしく' },
      { at: T0 + 100_000, text: '戻りました' },
    ], { sessionFrom: T0, now: T0 + 120_000 });
    const buckets = buildSpeechReactionBuckets({
      log,
      comments: [{ capturedAt: T0 + 20_000 }, { capturedAt: T0 + 30 * 60_000 }],
      supportAts: [T0 + 60_000],
    });
    expect(buckets).toHaveLength(1);
    expect(buckets[0]).toMatchObject({ speechCount: 3, commentCount: 1, supportCount: 0 + 1 });
    expect(buckets[0].silences).toEqual([{ from: T0 + 15_000, to: T0 + 100_000 }]);
    expect(buildSpeechReactionBuckets({ log: { segments: [], sessions: [] } })).toEqual([]);
  });
});
