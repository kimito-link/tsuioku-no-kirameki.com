import { describe, it, expect } from 'vitest';
import {
  VENUE_SPEECH_POLL_INTERVAL_MS,
  VENUE_SPEECH_PUSH_FRESH_MS,
  shouldSkipVenueSpeechPollRead,
} from './venueSpeechPollGate.js';

describe('VENUE_SPEECH_POLL_INTERVAL_MS / VENUE_SPEECH_PUSH_FRESH_MS', () => {
  it('間隔は 800 である', () => {
    expect(VENUE_SPEECH_POLL_INTERVAL_MS).toBe(800);
  });

  it('鮮度ウィンドウは 2400 である', () => {
    expect(VENUE_SPEECH_PUSH_FRESH_MS).toBe(2400);
  });

  it('鮮度ウィンドウは間隔の 3 倍である', () => {
    expect(VENUE_SPEECH_PUSH_FRESH_MS).toBe(VENUE_SPEECH_POLL_INTERVAL_MS * 3);
  });
});

describe('shouldSkipVenueSpeechPollRead 基本の鮮度判定', () => {
  it('age が 0 のとき true（下限・境界値）', () => {
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: 5000 })).toBe(true);
  });

  it('age が 1 のとき true', () => {
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: 4999 })).toBe(true);
  });

  it('age が 1000 のとき true', () => {
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: 4000 })).toBe(true);
  });

  it('age が 2399 のとき true（上限の内側・境界値）', () => {
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: 2601 })).toBe(true);
  });

  it('age が 2400 のとき false（上限ちょうど・境界値）', () => {
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: 2600 })).toBe(false);
  });

  it('age が 2401 のとき false', () => {
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: 2599 })).toBe(false);
  });

  it('age が大きいとき false', () => {
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 10000, lastPushAt: 1000 })).toBe(false);
  });

  it('age が負のとき false（時計が戻った場合）', () => {
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 4000, lastPushAt: 5000 })).toBe(false);
  });

  it('age が -1 のとき false', () => {
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 4999, lastPushAt: 5000 })).toBe(false);
  });

  it('panelRefreshDue が false のときは鮮度だけで判定する', () => {
    expect(
      shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: 4000, panelRefreshDue: false }),
    ).toBe(true);
    expect(
      shouldSkipVenueSpeechPollRead({ nowMs: 10000, lastPushAt: 1000, panelRefreshDue: false }),
    ).toBe(false);
  });

  it('panelRefreshDue が未指定のときは鮮度だけで判定する', () => {
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: 4000 })).toBe(true);
  });
});

describe('shouldSkipVenueSpeechPollRead panelRefreshDue', () => {
  it('panelRefreshDue が true なら鮮度内でも false', () => {
    expect(
      shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: 5000, panelRefreshDue: true }),
    ).toBe(false);
    expect(
      shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: 4000, panelRefreshDue: true }),
    ).toBe(false);
  });

  it('panelRefreshDue が true なら他の値に関係なく false', () => {
    expect(
      shouldSkipVenueSpeechPollRead({ nowMs: NaN, lastPushAt: NaN, panelRefreshDue: true }),
    ).toBe(false);
    expect(
      shouldSkipVenueSpeechPollRead({ nowMs: 10000, lastPushAt: 1000, panelRefreshDue: true }),
    ).toBe(false);
  });

  it("panelRefreshDue が文字列 'true' のときは省かない理由にならず鮮度で判定する", () => {
    expect(
      shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: 4000, panelRefreshDue: 'true' }),
    ).toBe(true);
  });

  it('panelRefreshDue が 1 のときは省かない理由にならず鮮度で判定する', () => {
    expect(
      shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: 4000, panelRefreshDue: 1 }),
    ).toBe(true);
  });

  it('panelRefreshDue が null / 0 / 空文字 / 絵文字のときは鮮度で判定する', () => {
    expect(
      shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: 4000, panelRefreshDue: null }),
    ).toBe(true);
    expect(
      shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: 4000, panelRefreshDue: 0 }),
    ).toBe(true);
    expect(
      shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: 4000, panelRefreshDue: '' }),
    ).toBe(true);
    expect(
      shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: 4000, panelRefreshDue: '😀' }),
    ).toBe(true);
  });
});

describe('shouldSkipVenueSpeechPollRead 引数 s 自体が異常な入力', () => {
  it('s が null なら false', () => {
    expect(shouldSkipVenueSpeechPollRead(null)).toBe(false);
  });

  it('s が undefined なら false', () => {
    expect(shouldSkipVenueSpeechPollRead(undefined)).toBe(false);
  });

  it('s を渡さなければ false', () => {
    expect(shouldSkipVenueSpeechPollRead()).toBe(false);
  });

  it('s が空オブジェクトなら false', () => {
    expect(shouldSkipVenueSpeechPollRead({})).toBe(false);
  });

  it('s が文字列・数値・真偽値・配列・絵文字文字列でも false', () => {
    expect(shouldSkipVenueSpeechPollRead('sample-text')).toBe(false);
    expect(shouldSkipVenueSpeechPollRead('😀')).toBe(false);
    expect(shouldSkipVenueSpeechPollRead(5000)).toBe(false);
    expect(shouldSkipVenueSpeechPollRead(0)).toBe(false);
    expect(shouldSkipVenueSpeechPollRead(true)).toBe(false);
    expect(shouldSkipVenueSpeechPollRead(false)).toBe(false);
    expect(shouldSkipVenueSpeechPollRead([])).toBe(false);
  });

  it('nowMs だけ / lastPushAt だけでは false', () => {
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000 })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ lastPushAt: 4000 })).toBe(false);
  });
});

describe('shouldSkipVenueSpeechPollRead nowMs / lastPushAt の異常値', () => {
  it('NaN は false', () => {
    expect(shouldSkipVenueSpeechPollRead({ nowMs: NaN, lastPushAt: 4000 })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: NaN })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: NaN, lastPushAt: NaN })).toBe(false);
  });

  it('Infinity / -Infinity は false', () => {
    expect(shouldSkipVenueSpeechPollRead({ nowMs: Infinity, lastPushAt: 4000 })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: -Infinity, lastPushAt: 4000 })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: Infinity })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: -Infinity })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: Infinity, lastPushAt: Infinity })).toBe(false);
  });

  it('null / undefined のフィールドは false', () => {
    expect(shouldSkipVenueSpeechPollRead({ nowMs: null, lastPushAt: 4000 })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: null })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: undefined, lastPushAt: 4000 })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: undefined })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: null, lastPushAt: null })).toBe(false);
  });

  it('数字でない文字列は false', () => {
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 'abc', lastPushAt: 4000 })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: 'abc' })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 'test-5000', lastPushAt: 'test-4000' })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 'Infinity', lastPushAt: 4000 })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: 'NaN' })).toBe(false);
  });

  it('全角数字の文字列は Number で読めず false', () => {
    expect(shouldSkipVenueSpeechPollRead({ nowMs: '５０００', lastPushAt: 4000 })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: '４０００' })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: '５０００', lastPushAt: '４０００' })).toBe(false);
  });

  it('絵文字の文字列は false', () => {
    expect(shouldSkipVenueSpeechPollRead({ nowMs: '😀', lastPushAt: 4000 })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: '😀' })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: '🎤✨', lastPushAt: '🎤' })).toBe(false);
  });

  it('空文字・空白だけの文字列は false', () => {
    // Number('') === 0, Number('   ') === 0 として読まれるため
    expect(shouldSkipVenueSpeechPollRead({ nowMs: '', lastPushAt: 4000 })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: '' })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: '', lastPushAt: '' })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: '   ', lastPushAt: 4000 })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: '   ' })).toBe(false);
  });

  it('オブジェクト型のフィールドは false', () => {
    expect(shouldSkipVenueSpeechPollRead({ nowMs: {}, lastPushAt: 4000 })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: {} })).toBe(false);
  });

  it('lastPushAt が 0 以下なら false', () => {
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 1000, lastPushAt: 0 })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 0, lastPushAt: 0 })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: -1 })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: -100000 })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: '0' })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: '-5' })).toBe(false);
  });
});

describe('shouldSkipVenueSpeechPollRead 数字の文字列と型変換', () => {
  it("'5000' のような数字の文字列は Number で読まれる", () => {
    expect(shouldSkipVenueSpeechPollRead({ nowMs: '5000', lastPushAt: '4000' })).toBe(true);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: '5000', lastPushAt: 4000 })).toBe(true);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000, lastPushAt: '4000' })).toBe(true);
  });

  it('数字の文字列でも境界値は同じ', () => {
    expect(shouldSkipVenueSpeechPollRead({ nowMs: '5000', lastPushAt: '5000' })).toBe(true);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: '5000', lastPushAt: '2601' })).toBe(true);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: '5000', lastPushAt: '2600' })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: '4000', lastPushAt: '5000' })).toBe(false);
  });

  it('前後に空白のある数字の文字列は Number で読まれる', () => {
    expect(shouldSkipVenueSpeechPollRead({ nowMs: ' 5000 ', lastPushAt: ' 4000 ' })).toBe(true);
  });

  it('小数を含む場合も age の比較どおりに判定する', () => {
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 5000.5, lastPushAt: 4000 })).toBe(true);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 6399.9, lastPushAt: 4000 })).toBe(true);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 6400.1, lastPushAt: 4000 })).toBe(false);
  });
});

describe('shouldSkipVenueSpeechPollRead 巨大な値', () => {
  it('Date.now() 相当の大きな時刻でも同じ判定になる', () => {
    const base = 1735689600000;
    expect(shouldSkipVenueSpeechPollRead({ nowMs: base, lastPushAt: base })).toBe(true);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: base + 2399, lastPushAt: base })).toBe(true);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: base + 2400, lastPushAt: base })).toBe(false);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: base - 1, lastPushAt: base })).toBe(false);
  });

  it('1e15 級の時刻でも同じ判定になる', () => {
    const base = 1000000000000000;
    expect(shouldSkipVenueSpeechPollRead({ nowMs: base + 100, lastPushAt: base })).toBe(true);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: base + 2399, lastPushAt: base })).toBe(true);
    expect(shouldSkipVenueSpeechPollRead({ nowMs: base + 2400, lastPushAt: base })).toBe(false);
  });

  it('Number.MAX_SAFE_INTEGER 付近でも age の差で判定する', () => {
    const at = Number.MAX_SAFE_INTEGER - 100;
    expect(shouldSkipVenueSpeechPollRead({ nowMs: Number.MAX_SAFE_INTEGER, lastPushAt: at })).toBe(true);
  });

  it('巨大な数字の文字列でも同じ判定になる', () => {
    expect(
      shouldSkipVenueSpeechPollRead({ nowMs: '1735689601000', lastPushAt: '1735689600000' }),
    ).toBe(true);
    expect(
      shouldSkipVenueSpeechPollRead({ nowMs: '1735689602400', lastPushAt: '1735689600000' }),
    ).toBe(false);
  });

  it('巨大でも lastPushAt が 0 以下・非有限なら false', () => {
    expect(shouldSkipVenueSpeechPollRead({ nowMs: 1000000000000000, lastPushAt: 0 })).toBe(false);
    expect(
      shouldSkipVenueSpeechPollRead({ nowMs: 1000000000000000, lastPushAt: Infinity }),
    ).toBe(false);
  });
});