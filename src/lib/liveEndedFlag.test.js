import { describe, it, expect } from 'vitest';
import {
  liveEndedStorageKey,
  buildLiveEndedFlag,
  isLiveEndedFlag, shouldWriteLiveEndedFlag
} from './liveEndedFlag.js';

describe('liveEndedStorageKey', () => {
  it('lv を小文字化して接頭辞を付ける', () => {
    expect(liveEndedStorageKey('LV9')).toBe('nls_live_ended_lv9');
  });
});

describe('buildLiveEndedFlag', () => {
  it('liveId 小文字化 + endedAt 整数化 + elapsedSecAtEnd 整数化', () => {
    expect(buildLiveEndedFlag({ liveId: 'LV1', endedAt: 1700.9, elapsedSecAtEnd: 42.9 })).toEqual({
      liveId: 'lv1',
      endedAt: 1700,
      elapsedSecAtEnd: 42
    });
  });
  it('不正な endedAt は 0', () => {
    expect(buildLiveEndedFlag({ liveId: 'lv1', endedAt: NaN }).endedAt).toBe(0);
    expect(buildLiveEndedFlag({ liveId: 'lv1' }).endedAt).toBe(0);
  });
  it('elapsedSecAtEnd 未指定/不正は null(従来通り=表示は begin 差にフォールバック)', () => {
    expect(buildLiveEndedFlag({ liveId: 'lv1', endedAt: 100 }).elapsedSecAtEnd).toBe(null);
    expect(buildLiveEndedFlag({ liveId: 'lv1', endedAt: 100, elapsedSecAtEnd: NaN }).elapsedSecAtEnd).toBe(null);
    expect(buildLiveEndedFlag({ liveId: 'lv1', endedAt: 100, elapsedSecAtEnd: -5 }).elapsedSecAtEnd).toBe(null);
  });
  it('0 秒終了(開始直後終了)は 0 を保持する', () => {
    expect(buildLiveEndedFlag({ liveId: 'lv1', endedAt: 100, elapsedSecAtEnd: 0 }).elapsedSecAtEnd).toBe(0);
  });
});

describe('isLiveEndedFlag', () => {
  it('liveId 文字列 + endedAt>0 で true', () => {
    expect(isLiveEndedFlag({ liveId: 'lv1', endedAt: 100 })).toBe(true);
  });
  it('endedAt 0 / 非オブジェクトは false', () => {
    expect(isLiveEndedFlag({ liveId: 'lv1', endedAt: 0 })).toBe(false);
    expect(isLiveEndedFlag(null)).toBe(false);
    expect(isLiveEndedFlag({})).toBe(false);
  });
});

import { buildLiveEndedFlagOnEnd } from './liveEndedFlag.js';

describe('buildLiveEndedFlagOnEnd(配信終了時に書く印)', () => {
  it('★チャンネル放送(ch…)でも終了の印を作る(キーは nls_live_ended_ch…)', () => {
    expect(buildLiveEndedFlagOnEnd({ liveId: 'CH2646436', nowMs: 10_000, programBeginAtMs: 4_000 })).toEqual({
      liveId: 'ch2646436',
      endedAt: 10_000,
      elapsedSecAtEnd: 6
    });
    expect(liveEndedStorageKey('CH2646436')).toBe('nls_live_ended_ch2646436');
  });
  it('lv も従来どおり作る(begin 不明なら elapsedSecAtEnd は null)', () => {
    expect(buildLiveEndedFlagOnEnd({ liveId: 'lv351581496', nowMs: 5_000 })).toEqual({
      liveId: 'lv351581496',
      endedAt: 5_000,
      elapsedSecAtEnd: null
    });
  });
  it('放送 ID でないもの・時刻不正は作らない', () => {
    for (const id of ['', null, 'syn-live-001', 'co123', 'lv', 'ch']) {
      expect(buildLiveEndedFlagOnEnd({ liveId: id, nowMs: 5_000 })).toBe(null);
    }
    expect(buildLiveEndedFlagOnEnd({ liveId: 'ch1', nowMs: NaN })).toBe(null);
  });
});

describe('shouldWriteLiveEndedFlag', () => {
  const current = { programLv: 'lv2', programBeginAtMs: 1000 };

  it('印が無いときと、前の番組の印のときだけ書く', () => {
    expect(shouldWriteLiveEndedFlag(undefined, current)).toBe(true);
    expect(shouldWriteLiveEndedFlag({ liveId: 'ch1', endedAt: 900, programLv: 'lv1' }, current)).toBe(true);
    expect(shouldWriteLiveEndedFlag({ liveId: 'lv2', endedAt: 5000, programLv: 'lv2' }, current)).toBe(false);
  });
});
