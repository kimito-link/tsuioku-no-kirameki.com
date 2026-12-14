import { describe, it, expect } from 'vitest';
import {
  buildLiveEndedFlag,
  buildLiveEndedFlagOnEnd,
  isLiveEndedFlag,
  isLiveEndedFlagFromEarlierProgram
} from './liveEndedFlag.js';

/**
 * チャンネル放送(watch/ch…)は同じ ch… のキーが毎週別の番組(lv…)を指す。
 * 先週の番組が終わったときの印(nls_live_ended_ch…)を、今日の番組を開いたときに「前の番組の印」と見分ける。
 */
const WEEK = 7 * 24 * 60 * 60 * 1000;
const TODAY_BEGIN = 1_765_700_000_000;

describe('印に番組 ID(programLv)を入れる', () => {
  it('lv… を渡すと印に入る(小文字に揃える)', () => {
    const f = buildLiveEndedFlag({ liveId: 'ch2646436', endedAt: 10, programLv: 'LV349000001' });
    expect(f).toEqual({ liveId: 'ch2646436', endedAt: 10, elapsedSecAtEnd: null, programLv: 'lv349000001' });
    expect(isLiveEndedFlag(f)).toBe(true);
  });

  it('ch… や壊れた値・未指定は入れない(印の形は従来どおり)', () => {
    for (const programLv of [undefined, null, '', 'ch2646436', 'abc', 123]) {
      const f = buildLiveEndedFlag({ liveId: 'ch2646436', endedAt: 10, programLv });
      expect(f).toEqual({ liveId: 'ch2646436', endedAt: 10, elapsedSecAtEnd: null });
    }
  });

  it('終了時に書く印にも番組 ID が乗る', () => {
    const f = buildLiveEndedFlagOnEnd({ liveId: 'ch2646436', nowMs: TODAY_BEGIN, programLv: 'lv349000001' });
    expect(f?.programLv).toBe('lv349000001');
    expect(f?.liveId).toBe('ch2646436');
  });
});

describe('isLiveEndedFlagFromEarlierProgram', () => {
  const lastWeek = buildLiveEndedFlag({ liveId: 'ch2646436', endedAt: TODAY_BEGIN - WEEK + 3_600_000, programLv: 'lv349000001' });

  it('印の番組と今の番組が違えば前の番組(消してよい)', () => {
    expect(isLiveEndedFlagFromEarlierProgram(lastWeek, { programLv: 'lv349000099', programBeginAtMs: TODAY_BEGIN })).toBe(true);
  });

  it('同じ番組の印は今の番組(消さない)。開始時刻より後かどうかは見ない', () => {
    expect(isLiveEndedFlagFromEarlierProgram(lastWeek, { programLv: 'lv349000001', programBeginAtMs: TODAY_BEGIN })).toBe(false);
  });

  it('番組 ID の無い古い印は、終了時刻が今の番組の開始より前なら前の番組', () => {
    const legacy = buildLiveEndedFlag({ liveId: 'ch2646436', endedAt: TODAY_BEGIN - WEEK });
    expect(isLiveEndedFlagFromEarlierProgram(legacy, { programLv: 'lv349000099', programBeginAtMs: TODAY_BEGIN })).toBe(true);
  });

  it('番組 ID の無い印でも、今の番組が始まった後に書いた印は今の番組(消さない)', () => {
    const today = buildLiveEndedFlag({ liveId: 'ch2646436', endedAt: TODAY_BEGIN + 2 * 3_600_000 });
    expect(isLiveEndedFlagFromEarlierProgram(today, { programLv: 'lv349000099', programBeginAtMs: TODAY_BEGIN })).toBe(false);
  });

  it('今の番組が分からなければ消さない(従来どおり)', () => {
    expect(isLiveEndedFlagFromEarlierProgram(lastWeek, {})).toBe(false);
    expect(isLiveEndedFlagFromEarlierProgram(lastWeek, { programLv: 'ch2646436' })).toBe(false);
    expect(isLiveEndedFlagFromEarlierProgram(lastWeek, { programBeginAtMs: 0 })).toBe(false);
  });

  it('印の番組 ID が分かっても今の番組 ID が分からなければ、開始時刻で決める', () => {
    expect(isLiveEndedFlagFromEarlierProgram(lastWeek, { programBeginAtMs: TODAY_BEGIN })).toBe(true);
  });

  it('印でない値(無い・壊れた)は false', () => {
    for (const v of [undefined, null, {}, { liveId: 'ch1', endedAt: 0 }, 'x']) {
      expect(isLiveEndedFlagFromEarlierProgram(v, { programLv: 'lv1', programBeginAtMs: TODAY_BEGIN })).toBe(false);
    }
  });
});
