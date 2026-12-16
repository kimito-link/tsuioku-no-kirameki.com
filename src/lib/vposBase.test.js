import { describe, expect, it } from 'vitest';
import {
  VPOS_CENTISECONDS_TO_MS,
  pickEmbeddedVposBaseAt,
  pickVposBaseAt,
  resolveVposBaseMs,
  vposToWallMs
} from './vposBase.js';
import { deriveBackfillCapturedAt } from './backfillCapturedAt.js';
import { resolveNdgrChatCapturedAt } from './ndgrChatCapturedAt.js';

// vpos(1/100 秒)は program.vposBaseTime から数える。公式番組では vposBaseTime が開始(beginTime)より
// 前(開場)なので、beginTime に足すと開場〜開始の差だけ遅れて保存される。
// 実測: docs/handoff/timeshift-sidepanel-symptoms-MAP.md §1.1（lv342383970）
//   beginTime=1695034800 / vposBaseTime=1695034200（600 秒前）。

const BEGIN_SEC = 1695034800;
const VPOS_BASE_SEC = BEGIN_SEC - 600;
const DAY = 24 * 60 * 60 * 1000;

/** lv342383970 の埋め込みデータ（必要なキーだけ） */
const officialProps = {
  program: {
    status: 'ENDED',
    beginTime: BEGIN_SEC,
    endTime: BEGIN_SEC + 5846,
    vposBaseTime: VPOS_BASE_SEC
  }
};

describe('vposToWallMs', () => {
  it('基準 + vpos × 10ms', () => {
    expect(VPOS_CENTISECONDS_TO_MS).toBe(10);
    expect(vposToWallMs(60000, 1_000_000)).toBe(1_000_000 + 600_000);
    expect(vposToWallMs('6000', 1_000_000)).toBe(1_060_000);
  });
  it('基準が無い・vpos が無い/負/数でない → null', () => {
    expect(vposToWallMs(60000, null)).toBeNull();
    expect(vposToWallMs(60000, 0)).toBeNull();
    expect(vposToWallMs(null, 1_000_000)).toBeNull();
    expect(vposToWallMs('', 1_000_000)).toBeNull();
    expect(vposToWallMs(-1, 1_000_000)).toBeNull();
    expect(vposToWallMs('abc', 1_000_000)).toBeNull();
  });
});

describe('pickEmbeddedVposBaseAt', () => {
  it('program.vposBaseTime（Unix 秒）を ms で返す', () => {
    expect(pickEmbeddedVposBaseAt(officialProps)).toBe(VPOS_BASE_SEC * 1000);
  });
  it('ISO 文字列（WebSocket messageServer の形）も読む', () => {
    expect(pickEmbeddedVposBaseAt({ program: { vposBaseTime: '2023-09-18T19:50:00+09:00' } })).toBe(
      VPOS_BASE_SEC * 1000
    );
  });
  it('program.vposBaseAt（n-air-app の programinfo の名前）も読む', () => {
    expect(pickEmbeddedVposBaseAt({ program: { vposBaseAt: VPOS_BASE_SEC } })).toBe(VPOS_BASE_SEC * 1000);
  });
  it('無ければ null（beginTime には落ちない）', () => {
    expect(pickEmbeddedVposBaseAt({ program: { beginTime: BEGIN_SEC } })).toBeNull();
    expect(pickEmbeddedVposBaseAt(null)).toBeNull();
    expect(pickEmbeddedVposBaseAt({ program: { vposBaseTime: 0 } })).toBeNull();
  });
});

describe('pickVposBaseAt / resolveVposBaseMs', () => {
  it('vposBaseTime を beginTime より先に選ぶ', () => {
    expect(pickVposBaseAt(officialProps)).toBe(VPOS_BASE_SEC * 1000);
  });
  it('vposBaseTime が無ければ従来どおり配信開始（pickProgramBeginAt）', () => {
    expect(pickVposBaseAt({ program: { beginTime: BEGIN_SEC } })).toBe(BEGIN_SEC * 1000);
    expect(pickVposBaseAt({})).toBeNull();
  });
  it('resolveVposBaseMs: vpos の基準 → 配信開始 → null', () => {
    expect(resolveVposBaseMs(VPOS_BASE_SEC * 1000, BEGIN_SEC * 1000)).toBe(VPOS_BASE_SEC * 1000);
    expect(resolveVposBaseMs(null, BEGIN_SEC * 1000)).toBe(BEGIN_SEC * 1000);
    expect(resolveVposBaseMs(0, NaN)).toBeNull();
  });
});

describe('vposBaseTime = beginTime − 600秒 の番組で、vpos 60000 のコメントは beginTime に入る', () => {
  const base = pickVposBaseAt(officialProps);
  it('backfill / forward の式（deriveBackfillCapturedAt）', () => {
    expect(deriveBackfillCapturedAt({ vpos: 60000, programStartMs: base })).toBe(BEGIN_SEC * 1000);
    expect(deriveBackfillCapturedAt({ vpos: 60000, programStartMs: base })).not.toBe(BEGIN_SEC * 1000 + 600_000);
  });
  it('プレイヤーの NDGR（タイムシフト）', () => {
    expect(
      resolveNdgrChatCapturedAt({ vpos: 60000, programStartMs: base, programEnded: true, nowMs: BEGIN_SEC * 1000 + 3 * DAY })
    ).toBe(BEGIN_SEC * 1000);
  });
  it('生放送中の NDGR: 今書かれたコメントは今になる（beginTime 基準だと10分先＝未来で捨てられていた）', () => {
    const now = BEGIN_SEC * 1000 + 3_600_000; // 開始から1時間
    const vposNow = (now - VPOS_BASE_SEC * 1000) / 10;
    expect(resolveNdgrChatCapturedAt({ vpos: vposNow, programStartMs: base, programEnded: false, nowMs: now })).toBe(now);
    expect(
      resolveNdgrChatCapturedAt({ vpos: vposNow, programStartMs: BEGIN_SEC * 1000, programEnded: false, nowMs: now })
    ).toBeNull();
  });
});
