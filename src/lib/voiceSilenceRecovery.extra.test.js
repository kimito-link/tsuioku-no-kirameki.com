import { describe, it, expect } from 'vitest';
import { planVoiceSilenceRecovery, VOICE_SILENCE_RECOVERY_MS } from './voiceSilenceRecovery.js';

describe('VOICE_SILENCE_RECOVERY_MS', () => {
  it('定数は 18000 である', () => {
    expect(VOICE_SILENCE_RECOVERY_MS).toBe(18000);
  });
});

describe('planVoiceSilenceRecovery / enabled の厳密判定', () => {
  const valid = { nowMs: 30000, lastInputAt: 1000 };

  it('enabled が true のときだけ判定が進む', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, ...valid })).toEqual({
      recover: true,
      silentMs: 29000,
      reason: 'silent-input',
    });
  });

  it('s が null なら recover しない', () => {
    expect(planVoiceSilenceRecovery(null)).toEqual({ recover: false, silentMs: 0, reason: '' });
  });

  it('s が undefined なら recover しない', () => {
    expect(planVoiceSilenceRecovery(undefined)).toEqual({ recover: false, silentMs: 0, reason: '' });
  });

  it('引数なしなら recover しない', () => {
    expect(planVoiceSilenceRecovery()).toEqual({ recover: false, silentMs: 0, reason: '' });
  });

  it('s が空オブジェクトなら recover しない', () => {
    expect(planVoiceSilenceRecovery({})).toEqual({ recover: false, silentMs: 0, reason: '' });
  });

  it('enabled が未指定なら recover しない', () => {
    expect(planVoiceSilenceRecovery({ ...valid })).toEqual({ recover: false, silentMs: 0, reason: '' });
  });

  it('enabled が false なら recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: false, ...valid })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it("enabled が文字列 'true' なら recover しない", () => {
    expect(planVoiceSilenceRecovery({ enabled: 'true', ...valid })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it('enabled が数値 1 なら recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: 1, ...valid })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it('enabled が null なら recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: null, ...valid })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it('enabled が空文字なら recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: '', ...valid })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it('enabled が全角文字なら recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: 'ｔｒｕｅ', ...valid })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it('enabled が絵文字なら recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: '🎤', ...valid })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });
});

describe('planVoiceSilenceRecovery / nowMs と lastInputAt の異常入力', () => {
  it('nowMs が undefined なら recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, lastInputAt: 1000 })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it('nowMs が NaN なら recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: NaN, lastInputAt: 1000 })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it('nowMs が Infinity なら recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: Infinity, lastInputAt: 1000 })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it('nowMs が -Infinity なら recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: -Infinity, lastInputAt: 1000 })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it('nowMs が空文字なら lastInputAt より前として recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: '', lastInputAt: 1000 })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it('nowMs が null なら recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: null, lastInputAt: 1000 })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it('nowMs が英字文字列なら recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: 'abc', lastInputAt: 1000 })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it('nowMs が全角数字文字列なら数値化できず recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: '１９０００', lastInputAt: 1000 })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it('nowMs が絵文字文字列なら recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: '🎤🎤🎤', lastInputAt: 1000 })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it('nowMs が数値文字列なら Number 変換されて判定される', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: '19000', lastInputAt: 1000 })).toEqual({
      recover: true,
      silentMs: 18000,
      reason: 'silent-input',
    });
  });

  it('lastInputAt が 0 なら recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: 30000, lastInputAt: 0 })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it('lastInputAt が負数なら recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: 30000, lastInputAt: -1 })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it('lastInputAt が大きな負数でも recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: 30000, lastInputAt: -999999999 })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it('lastInputAt が undefined なら recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: 30000 })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it('lastInputAt が null なら recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: 30000, lastInputAt: null })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it('lastInputAt が空文字なら recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: 30000, lastInputAt: '' })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it('lastInputAt が NaN なら recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: 30000, lastInputAt: NaN })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it('lastInputAt が全角数字文字列なら recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: 30000, lastInputAt: '１０００' })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it('lastInputAt が絵文字文字列なら recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: 30000, lastInputAt: '🔇' })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it('lastInputAt が数値文字列なら Number 変換されて判定される', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: 19000, lastInputAt: '1000' })).toEqual({
      recover: true,
      silentMs: 18000,
      reason: 'silent-input',
    });
  });

  it('nowMs が lastInputAt より小さいなら recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: 999, lastInputAt: 1000 })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });

  it('nowMs と lastInputAt が等しいなら silentMs は 0 で recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: 1000, lastInputAt: 1000 })).toEqual({
      recover: false,
      silentMs: 0,
      reason: '',
    });
  });
});

describe('planVoiceSilenceRecovery / しきい値の境界', () => {
  it('無音 17999ms は recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: 18999, lastInputAt: 1000 })).toEqual({
      recover: false,
      silentMs: 17999,
      reason: '',
    });
  });

  it('無音 18000ms ちょうどで recover する', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: 19000, lastInputAt: 1000 })).toEqual({
      recover: true,
      silentMs: 18000,
      reason: 'silent-input',
    });
  });

  it('無音 18001ms で recover する', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: 19001, lastInputAt: 1000 })).toEqual({
      recover: true,
      silentMs: 18001,
      reason: 'silent-input',
    });
  });

  it('無音 0ms は recover しない', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: 1001, lastInputAt: 1000 })).toEqual({
      recover: false,
      silentMs: 1,
      reason: '',
    });
  });

  it('silenceStartedAt を起点にしても 17999ms は recover しない', () => {
    expect(
      planVoiceSilenceRecovery({ enabled: true, nowMs: 19999, lastInputAt: 1000, silenceStartedAt: 2000 }),
    ).toEqual({ recover: false, silentMs: 17999, reason: '' });
  });

  it('silenceStartedAt を起点に 18000ms ちょうどで recover する', () => {
    expect(
      planVoiceSilenceRecovery({ enabled: true, nowMs: 20000, lastInputAt: 1000, silenceStartedAt: 2000 }),
    ).toEqual({ recover: true, silentMs: 18000, reason: 'silent-input' });
  });

  it('巨大な nowMs でも差分をそのまま返す', () => {
    expect(
      planVoiceSilenceRecovery({ enabled: true, nowMs: 1000000000000000, lastInputAt: 1000 }),
    ).toEqual({ recover: true, silentMs: 999999999999000, reason: 'silent-input' });
  });

  it('巨大な lastInputAt との差分がしきい値未満なら recover しない', () => {
    expect(
      planVoiceSilenceRecovery({
        enabled: true,
        nowMs: 1000000000010000,
        lastInputAt: 1000000000000000,
      }),
    ).toEqual({ recover: false, silentMs: 10000, reason: '' });
  });
});

describe('planVoiceSilenceRecovery / base (lastAudibleAt / lastRecoveryAt)', () => {
  it('lastInputAt が lastAudibleAt 以下なら対象外で silentMs は now - base', () => {
    expect(
      planVoiceSilenceRecovery({ enabled: true, nowMs: 30000, lastInputAt: 1000, lastAudibleAt: 5000 }),
    ).toEqual({ recover: false, silentMs: 25000, reason: '' });
  });

  it('lastInputAt が lastRecoveryAt 以下なら対象外で silentMs は now - base', () => {
    expect(
      planVoiceSilenceRecovery({ enabled: true, nowMs: 30000, lastInputAt: 1000, lastRecoveryAt: 7000 }),
    ).toEqual({ recover: false, silentMs: 23000, reason: '' });
  });

  it('base は lastAudibleAt と lastRecoveryAt の大きい方である', () => {
    expect(
      planVoiceSilenceRecovery({
        enabled: true,
        nowMs: 30000,
        lastInputAt: 1000,
        lastAudibleAt: 5000,
        lastRecoveryAt: 9000,
      }),
    ).toEqual({ recover: false, silentMs: 21000, reason: '' });
  });

  it('lastInputAt が base と等しいなら対象外である', () => {
    expect(
      planVoiceSilenceRecovery({ enabled: true, nowMs: 30000, lastInputAt: 5000, lastAudibleAt: 5000 }),
    ).toEqual({ recover: false, silentMs: 25000, reason: '' });
  });

  it('lastInputAt が base を 1ms 超えたら対象になり started は lastInputAt になる', () => {
    expect(
      planVoiceSilenceRecovery({ enabled: true, nowMs: 30000, lastInputAt: 5001, lastAudibleAt: 5000 }),
    ).toEqual({ recover: true, silentMs: 24999, reason: 'silent-input' });
  });

  it('base が nowMs より後でも silentMs は負にならず 0 になる', () => {
    expect(
      planVoiceSilenceRecovery({ enabled: true, nowMs: 30000, lastInputAt: 1000, lastAudibleAt: 40000 }),
    ).toEqual({ recover: false, silentMs: 0, reason: '' });
  });

  it('対象外のときは synth や queue の状態があっても reason は空である', () => {
    expect(
      planVoiceSilenceRecovery({
        enabled: true,
        nowMs: 30000,
        lastInputAt: 1000,
        lastAudibleAt: 5000,
        synthInFlight: 3,
        queueLength: 5,
        playing: true,
        audioStarted: true,
      }),
    ).toEqual({ recover: false, silentMs: 25000, reason: '' });
  });

  it('lastAudibleAt が 0 以下なら 0 として扱われる', () => {
    expect(
      planVoiceSilenceRecovery({ enabled: true, nowMs: 19000, lastInputAt: 1000, lastAudibleAt: 0 }),
    ).toEqual({ recover: true, silentMs: 18000, reason: 'silent-input' });
    expect(
      planVoiceSilenceRecovery({ enabled: true, nowMs: 19000, lastInputAt: 1000, lastAudibleAt: -5000 }),
    ).toEqual({ recover: true, silentMs: 18000, reason: 'silent-input' });
  });

  it('lastRecoveryAt が負数なら 0 として扱われる', () => {
    expect(
      planVoiceSilenceRecovery({ enabled: true, nowMs: 19000, lastInputAt: 1000, lastRecoveryAt: -1 }),
    ).toEqual({ recover: true, silentMs: 18000, reason: 'silent-input' });
  });

  it('lastAudibleAt が null / 空文字 / NaN なら 0 として扱われる', () => {
    expect(
      planVoiceSilenceRecovery({ enabled: true, nowMs: 19000, lastInputAt: 1000, lastAudibleAt: null }),
    ).toEqual({ recover: true, silentMs: 18000, reason: 'silent-input' });
    expect(
      planVoiceSilenceRecovery({ enabled: true, nowMs: 19000, lastInputAt: 1000, lastAudibleAt: '' }),
    ).toEqual({ recover: true, silentMs: 18000, reason: 'silent-input' });
    expect(
      planVoiceSilenceRecovery({ enabled: true, nowMs: 19000, lastInputAt: 1000, lastAudibleAt: NaN }),
    ).toEqual({ recover: true, silentMs: 18000, reason: 'silent-input' });
  });

  it('lastAudibleAt が絵文字 / 全角数字文字列なら 0 として扱われる', () => {
    expect(
      planVoiceSilenceRecovery({ enabled: true, nowMs: 19000, lastInputAt: 1000, lastAudibleAt: '🔊' }),
    ).toEqual({ recover: true, silentMs: 18000, reason: 'silent-input' });
    expect(
      planVoiceSilenceRecovery({ enabled: true, nowMs: 19000, lastInputAt: 1000, lastAudibleAt: '５０００' }),
    ).toEqual({ recover: true, silentMs: 18000, reason: 'silent-input' });
  });

  it('lastAudibleAt が数値文字列なら Number 変換されて base になる', () => {
    expect(
      planVoiceSilenceRecovery({ enabled: true, nowMs: 30000, lastInputAt: 1000, lastAudibleAt: '5000' }),
    ).toEqual({ recover: false, silentMs: 25000, reason: '' });
  });
});

describe('planVoiceSilenceRecovery / silenceStartedAt', () => {
  it('silenceStartedAt が lastInputAt より前でもそちらから数える', () => {
    expect(
      planVoiceSilenceRecovery({ enabled: true, nowMs: 30000, lastInputAt: 1000, silenceStartedAt: 500 }),
    ).toEqual({ recover: true, silentMs: 29500, reason: 'silent-input' });
  });

  it('silenceStartedAt が base より後ならそちらから数える', () => {
    expect(
      planVoiceSilenceRecovery({
        enabled: true,
        nowMs: 30000,
        lastInputAt: 6000,
        lastAudibleAt: 5000,
        silenceStartedAt: 20000,
      }),
    ).toEqual({ recover: false, silentMs: 10000, reason: '' });
  });

  it('silenceStartedAt が base より前なら base から数える', () => {
    expect(
      planVoiceSilenceRecovery({
        enabled: true,
        nowMs: 30000,
        lastInputAt: 6000,
        lastAudibleAt: 5000,
        lastRecoveryAt: 8000,
        silenceStartedAt: 7000,
      }),
    ).toEqual({ recover: false, silentMs: 22000, reason: '' });
  });

  it('silenceStartedAt が未指定なら lastInputAt から数える', () => {
    expect(planVoiceSilenceRecovery({ enabled: true, nowMs: 19000, lastInputAt: 1000 })).toEqual({
      recover: true,
      silentMs: 18000,
      reason: 'silent-input',
    });
  });

  it('silenceStartedAt が 0 / 負数 / null / 空文字なら lastInputAt にフォールバックする', () => {
    for (const silenceStartedAt of [0, -100, null, '']) {
      expect(
        planVoiceSilenceRecovery({ enabled: true, nowMs: 19000, lastInputAt: 1000, silenceStartedAt }),
      ).toEqual({ recover: true, silentMs: 18000, reason: 'silent-input' });
    }
  });

  it('silenceStartedAt が NaN / 絵文字 / 全角数字文字列なら lastInputAt にフォールバックする', () => {
    for (const silenceStartedAt of [NaN, '🔇', '５００']) {
      expect(
        planVoiceSilenceRecovery({ enabled: true, nowMs: 19000, lastInputAt: 1000, silenceStartedAt }),
      ).toEqual({ recover: true, silentMs: 18000, reason: 'silent-input' });
    }
  });

  it('silenceStartedAt が nowMs より後なら silentMs は 0 で recover しない', () => {
    expect(
      planVoiceSilenceRecovery({ enabled: true, nowMs: 30000, lastInputAt: 1000, silenceStartedAt: 40000 }),
    ).toEqual({ recover: false, silentMs: 0, reason: '' });
  });

  it('silenceStartedAt が nowMs と等しいなら silentMs は 0 である', () => {
    expect(
      planVoiceSilenceRecovery({ enabled: true, nowMs: 30000, lastInputAt: 1000, silenceStartedAt: 30000 }),
    ).toEqual({ recover: false, silentMs: 0, reason: '' });
  });
});

describe('planVoiceSilenceRecovery / reason の優先順位', () => {
  const baseInput = { enabled: true, nowMs: 30000, lastInputAt: 1000 };

  it('どれにも当てはまらなければ silent-input である', () => {
    expect(planVoiceSilenceRecovery({ ...baseInput })).toEqual({
      recover: true,
      silentMs: 29000,
      reason: 'silent-input',
    });
  });

  it('synthInFlight が 1 以上なら synth-stall である', () => {
    expect(planVoiceSilenceRecovery({ ...baseInput, synthInFlight: 1 })).toEqual({
      recover: true,
      silentMs: 29000,
      reason: 'synth-stall',
    });
  });

  it('synthInFlight は playing + audioStarted より優先される', () => {
    expect(
      planVoiceSilenceRecovery({ ...baseInput, synthInFlight: 2, playing: true, audioStarted: true, queueLength: 9 }),
    ).toEqual({ recover: true, silentMs: 29000, reason: 'synth-stall' });
  });

  it('playing が true で audioStarted が true でなければ synth-stall である', () => {
    expect(planVoiceSilenceRecovery({ ...baseInput, playing: true, audioStarted: false })).toEqual({
      recover: true,
      silentMs: 29000,
      reason: 'synth-stall',
    });
    expect(planVoiceSilenceRecovery({ ...baseInput, playing: true })).toEqual({
      recover: true,
      silentMs: 29000,
      reason: 'synth-stall',
    });
  });

  it('audioStarted が 1 や文字列 true では true 扱いにならず synth-stall である', () => {
    expect(planVoiceSilenceRecovery({ ...baseInput, playing: true, audioStarted: 1 })).toEqual({
      recover: true,
      silentMs: 29000,
      reason: 'synth-stall',
    });
    expect(planVoiceSilenceRecovery({ ...baseInput, playing: true, audioStarted: 'true' })).toEqual({
      recover: true,
      silentMs: 29000,
      reason: 'synth-stall',
    });
  });

  it('playing が true で audioStarted が true なら playback-stall である', () => {
    expect(planVoiceSilenceRecovery({ ...baseInput, playing: true, audioStarted: true })).toEqual({
      recover: true,
      silentMs: 29000,
      reason: 'playback-stall',
    });
  });

  it('queueLength があっても playing + audioStarted なら playback-stall が優先される', () => {
    expect(
      planVoiceSilenceRecovery({ ...baseInput, playing: true, audioStarted: true, queueLength: 2 }),
    ).toEqual({ recover: true, silentMs: 29000, reason: 'playback-stall' });
  });

  it('再生中でなく queueLength が 1 以上なら queue-stall である', () => {
    expect(planVoiceSilenceRecovery({ ...baseInput, queueLength: 1 })).toEqual({
      recover: true,
      silentMs: 29000,
      reason: 'queue-stall',
    });
    expect(planVoiceSilenceRecovery({ ...baseInput, playing: false, queueLength: 3 })).toEqual({
      recover: true,
      silentMs: 29000,
      reason: 'queue-stall',
    });
  });

  it('queueLength が 0 / 負数 / NaN なら queue-stall にならない', () => {
    for (const queueLength of [0, -2, NaN]) {
      expect(planVoiceSilenceRecovery({ ...baseInput, queueLength })).toEqual({
        recover: true,
        silentMs: 29000,
        reason: 'silent-input',
      });
    }
  });

  it('synthInFlight が 0 / 負数 / NaN なら synth-stall にならない', () => {
    for (const synthInFlight of [0, -1, NaN]) {
      expect(planVoiceSilenceRecovery({ ...baseInput, synthInFlight })).toEqual({
        recover: true,
        silentMs: 29000,
        reason: 'silent-input',
      });
    }
  });

  it('synthInFlight と queueLength が数値文字列なら Number 変換されて判定される', () => {
    expect(planVoiceSilenceRecovery({ ...baseInput, synthInFlight: '2' })).toEqual({
      recover: true,
      silentMs: 29000,
      reason: 'synth-stall',
    });
    expect(planVoiceSilenceRecovery({ ...baseInput, queueLength: '3' })).toEqual({
      recover: true,
      silentMs: 29000,
      reason: 'queue-stall',
    });
  });

  it('synthInFlight と queueLength が絵文字 / 全角数字文字列なら数値化できず無視される', () => {
    expect(planVoiceSilenceRecovery({ ...baseInput, synthInFlight: '🎤', queueLength: '２' })).toEqual({
      recover: true,
      silentMs: 29000,
      reason: 'silent-input',
    });
  });

  it('synthInFlight と queueLength が空文字 / null なら無視される', () => {
    expect(planVoiceSilenceRecovery({ ...baseInput, synthInFlight: '', queueLength: null })).toEqual({
      recover: true,
      silentMs: 29000,
      reason: 'silent-input',
    });
  });

  it("playing が文字列 'true' なら true 扱いにならない", () => {
    expect(planVoiceSilenceRecovery({ ...baseInput, playing: 'true', audioStarted: true })).toEqual({
      recover: true,
      silentMs: 29000,
      reason: 'silent-input',
    });
  });

  it('playing が 1 なら true 扱いにならず queueLength が効く', () => {
    expect(planVoiceSilenceRecovery({ ...baseInput, playing: 1, audioStarted: true, queueLength: 2 })).toEqual({
      recover: true,
      silentMs: 29000,
      reason: 'queue-stall',
    });
  });

  it('しきい値未満では synth や queue の状態があっても reason は空である', () => {
    expect(
      planVoiceSilenceRecovery({
        enabled: true,
        nowMs: 18999,
        lastInputAt: 1000,
        synthInFlight: 3,
        playing: true,
        audioStarted: true,
        queueLength: 5,
      }),
    ).toEqual({ recover: false, silentMs: 17999, reason: '' });
  });

  it('synthInFlight が巨大でも synth-stall である', () => {
    expect(planVoiceSilenceRecovery({ ...baseInput, synthInFlight: 1000000000 })).toEqual({
      recover: true,
      silentMs: 29000,
      reason: 'synth-stall',
    });
  });

  it('queueLength が巨大でも queue-stall である', () => {
    expect(planVoiceSilenceRecovery({ ...baseInput, queueLength: 1000000000 })).toEqual({
      recover: true,
      silentMs: 29000,
      reason: 'queue-stall',
    });
  });
});