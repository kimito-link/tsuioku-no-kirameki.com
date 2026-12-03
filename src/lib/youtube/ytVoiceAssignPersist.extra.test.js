import { describe, it, expect } from 'vitest';
import {
  ytVoiceAssignPersistDecision,
  YT_VOICE_ASSIGN_PERSIST_MS,
} from './ytVoiceAssignPersist.js';

describe('YT_VOICE_ASSIGN_PERSIST_MS', () => {
  it('既定の間隔は 30000 ミリ秒である', () => {
    expect(YT_VOICE_ASSIGN_PERSIST_MS).toBe(30000);
  });
});

describe('ytVoiceAssignPersistDecision: s が無効な場合', () => {
  it('s が null なら none', () => {
    expect(ytVoiceAssignPersistDecision(null)).toBe('none');
  });

  it('s が undefined なら none', () => {
    expect(ytVoiceAssignPersistDecision(undefined)).toBe('none');
  });

  it('引数なしなら none', () => {
    expect(ytVoiceAssignPersistDecision()).toBe('none');
  });

  it('s が空文字なら none', () => {
    expect(ytVoiceAssignPersistDecision('')).toBe('none');
  });

  it('s が 0 なら none', () => {
    expect(ytVoiceAssignPersistDecision(0)).toBe('none');
  });

  it('s が false なら none', () => {
    expect(ytVoiceAssignPersistDecision(false)).toBe('none');
  });

  it('s が空オブジェクト（dirty なし）なら none', () => {
    expect(ytVoiceAssignPersistDecision({})).toBe('none');
  });

  it('s が文字列でも dirty がなければ none', () => {
    expect(ytVoiceAssignPersistDecision('🎤テスト文字列')).toBe('none');
  });

  it('s が配列でも dirty がなければ none', () => {
    expect(ytVoiceAssignPersistDecision([])).toBe('none');
  });
});

describe('ytVoiceAssignPersistDecision: dirty が falsy な場合', () => {
  it('dirty が false なら、間隔を十分に過ぎていても none', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: false, lastWrittenAt: 0, now: 999999 }),
    ).toBe('none');
  });

  it('dirty が undefined なら none', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: undefined, lastWrittenAt: 0, now: 999999 }),
    ).toBe('none');
  });

  it('dirty が null なら none', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: null, lastWrittenAt: 0, now: 999999 }),
    ).toBe('none');
  });

  it('dirty が 0 なら none', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: 0, lastWrittenAt: 0, now: 999999 }),
    ).toBe('none');
  });

  it('dirty が空文字なら none', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: '', lastWrittenAt: 0, now: 999999 }),
    ).toBe('none');
  });

  it('dirty が NaN なら none', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: NaN, lastWrittenAt: 0, now: 999999 }),
    ).toBe('none');
  });
});

describe('ytVoiceAssignPersistDecision: dirty が truthy な場合', () => {
  it('dirty が true で間隔を過ぎていれば now', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 0, now: 30000 }),
    ).toBe('now');
  });

  it('dirty が 1（truthy な数値）でも判定される', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: 1, lastWrittenAt: 0, now: 30000 }),
    ).toBe('now');
    expect(
      ytVoiceAssignPersistDecision({ dirty: 1, lastWrittenAt: 0, now: 29999 }),
    ).toBe('later');
  });

  it('dirty が空でない文字列でも判定される', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: 'yes', lastWrittenAt: 0, now: 30000 }),
    ).toBe('now');
  });

  it('dirty が絵文字文字列（truthy）でも判定される', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: '🎤', lastWrittenAt: 0, now: 30000 }),
    ).toBe('now');
    expect(
      ytVoiceAssignPersistDecision({ dirty: '🎤', lastWrittenAt: 0, now: 0 }),
    ).toBe('later');
  });

  it('dirty が全角文字（truthy）でも判定される', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: 'あり', lastWrittenAt: 0, now: 30000 }),
    ).toBe('now');
  });
});

describe('ytVoiceAssignPersistDecision: 既定の間隔（30000）の境界値', () => {
  it('lastWrittenAt=0, now=30000 ちょうどで now', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 0, now: 30000 }),
    ).toBe('now');
  });

  it('lastWrittenAt=0, now=29999 で later', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 0, now: 29999 }),
    ).toBe('later');
  });

  it('lastWrittenAt=0, now=30001 で now', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 0, now: 30001 }),
    ).toBe('now');
  });

  it('lastWrittenAt=0, now=0 で later', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 0, now: 0 }),
    ).toBe('later');
  });

  it('差がちょうど 30000 で now（lastWrittenAt=10000, now=40000）', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 10000, now: 40000 }),
    ).toBe('now');
  });

  it('差が 29999 で later（lastWrittenAt=10000, now=39999）', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 10000, now: 39999 }),
    ).toBe('later');
  });

  it('minGapMs を省略すると既定の間隔が使われる', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 5000, now: 35000 }),
    ).toBe('now');
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 5000, now: 34999 }),
    ).toBe('later');
  });

  it('minGapMs が undefined なら既定の間隔が使われる', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 30000,
        minGapMs: undefined,
      }),
    ).toBe('now');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 29999,
        minGapMs: undefined,
      }),
    ).toBe('later');
  });
});

describe('ytVoiceAssignPersistDecision: minGapMs が 0 の場合', () => {
  it('now と lastWrittenAt が同じなら差 0 >= 0 で now', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 5000,
        now: 5000,
        minGapMs: 0,
      }),
    ).toBe('now');
  });

  it('lastWrittenAt=0, now=0 でも now', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 0,
        minGapMs: 0,
      }),
    ).toBe('now');
  });

  it('now が lastWrittenAt より 1 前なら差 -1 < 0 で later', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 5000,
        now: 4999,
        minGapMs: 0,
      }),
    ).toBe('later');
  });
});

describe('ytVoiceAssignPersistDecision: minGapMs が負数の場合', () => {
  it('minGapMs=-5000 で差がちょうど -5000 なら now', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 10000,
        now: 5000,
        minGapMs: -5000,
      }),
    ).toBe('now');
  });

  it('minGapMs=-5000 で差が -5001 なら later', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 10000,
        now: 4999,
        minGapMs: -5000,
      }),
    ).toBe('later');
  });

  it('minGapMs=-1 で lastWrittenAt=0, now=0 なら差 0 >= -1 で now', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 0,
        minGapMs: -1,
      }),
    ).toBe('now');
  });

  it('minGapMs が大きな負数なら now がかなり前でも now', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 100000,
        now: 0,
        minGapMs: -100000,
      }),
    ).toBe('now');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 100001,
        now: 0,
        minGapMs: -100000,
      }),
    ).toBe('later');
  });
});

describe('ytVoiceAssignPersistDecision: minGapMs が小数の場合', () => {
  it('minGapMs=1500.5 で差 1500 なら later、差 1500.5 ちょうどで now', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 1500,
        minGapMs: 1500.5,
      }),
    ).toBe('later');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 1500.5,
        minGapMs: 1500.5,
      }),
    ).toBe('now');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 1501,
        minGapMs: 1500.5,
      }),
    ).toBe('now');
  });

  it('minGapMs=0.5 で差 0 なら later、差 1 なら now', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 1000,
        now: 1000,
        minGapMs: 0.5,
      }),
    ).toBe('later');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 1000,
        now: 1001,
        minGapMs: 0.5,
      }),
    ).toBe('now');
  });

  it('minGapMs が通常の値ならその値が境界になる', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 999,
        minGapMs: 1000,
      }),
    ).toBe('later');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 1000,
        minGapMs: 1000,
      }),
    ).toBe('now');
  });
});

describe('ytVoiceAssignPersistDecision: minGapMs が有限でない場合は既定に戻る', () => {
  it('minGapMs が NaN なら既定 30000 が使われる', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 29999,
        minGapMs: NaN,
      }),
    ).toBe('later');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 30000,
        minGapMs: NaN,
      }),
    ).toBe('now');
  });

  it('minGapMs が Infinity なら既定 30000 が使われる（Infinity が使われれば常に later になるはず）', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 29999,
        minGapMs: Infinity,
      }),
    ).toBe('later');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 30000,
        minGapMs: Infinity,
      }),
    ).toBe('now');
  });

  it('minGapMs が -Infinity なら既定 30000 が使われる（-Infinity が使われれば常に now になるはず）', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 0,
        minGapMs: -Infinity,
      }),
    ).toBe('later');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 30000,
        minGapMs: -Infinity,
      }),
    ).toBe('now');
  });

  it("minGapMs が文字列 '1000' なら Number.isFinite で弾かれ既定 30000 が使われる", () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 1000,
        minGapMs: '1000',
      }),
    ).toBe('later');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 29999,
        minGapMs: '1000',
      }),
    ).toBe('later');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 30000,
        minGapMs: '1000',
      }),
    ).toBe('now');
  });

  it("minGapMs が文字列 '0' でも既定 30000 が使われる", () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 0,
        minGapMs: '0',
      }),
    ).toBe('later');
  });

  it('minGapMs が null なら既定 30000 が使われる', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 29999,
        minGapMs: null,
      }),
    ).toBe('later');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 30000,
        minGapMs: null,
      }),
    ).toBe('now');
  });

  it('minGapMs が真偽値でも既定 30000 が使われる', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 29999,
        minGapMs: true,
      }),
    ).toBe('later');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 30000,
        minGapMs: false,
      }),
    ).toBe('now');
  });

  it('minGapMs が全角数字文字列でも既定 30000 が使われる', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 29999,
        minGapMs: '１０００',
      }),
    ).toBe('later');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 30000,
        minGapMs: '１０００',
      }),
    ).toBe('now');
  });

  it('minGapMs が絵文字混じりの文字列でも既定 30000 が使われる', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 29999,
        minGapMs: '🎤1000',
      }),
    ).toBe('later');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 30000,
        minGapMs: '🎤1000',
      }),
    ).toBe('now');
  });

  it('minGapMs が空文字でも既定 30000 が使われる', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 29999,
        minGapMs: '',
      }),
    ).toBe('later');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 30000,
        minGapMs: '',
      }),
    ).toBe('now');
  });

  it('minGapMs がオブジェクトでも既定 30000 が使われる', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 30000,
        minGapMs: {},
      }),
    ).toBe('now');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 29999,
        minGapMs: {},
      }),
    ).toBe('later');
  });
});

describe('ytVoiceAssignPersistDecision: lastWrittenAt / now の Number(...) || 0 変換', () => {
  it('lastWrittenAt が NaN なら 0 として扱われる', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: NaN, now: 29999 }),
    ).toBe('later');
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: NaN, now: 30000 }),
    ).toBe('now');
  });

  it('lastWrittenAt が undefined なら 0 として扱われる', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: undefined,
        now: 30000,
      }),
    ).toBe('now');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: undefined,
        now: 29999,
      }),
    ).toBe('later');
  });

  it('lastWrittenAt が null なら 0 として扱われる', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: null, now: 30000 }),
    ).toBe('now');
  });

  it('lastWrittenAt が空文字なら 0 として扱われる', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: '', now: 30000 }),
    ).toBe('now');
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: '', now: 29999 }),
    ).toBe('later');
  });

  it("lastWrittenAt が文字列数値 '20000' なら 20000 として扱われる", () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: '20000',
        now: 50000,
      }),
    ).toBe('now');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: '20000',
        now: 49999,
      }),
    ).toBe('later');
  });

  it("lastWrittenAt が数値化できない文字列 'abc' なら 0 として扱われる", () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 'abc', now: 30000 }),
    ).toBe('now');
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 'abc', now: 29999 }),
    ).toBe('later');
  });

  it('lastWrittenAt が全角数字文字列なら Number が NaN になり 0 として扱われる', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: '３００００',
        now: 30000,
      }),
    ).toBe('now');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: '３００００',
        now: 29999,
      }),
    ).toBe('later');
  });

  it('lastWrittenAt が絵文字文字列なら 0 として扱われる', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: '😀🎤', now: 30000 }),
    ).toBe('now');
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: '😀🎤', now: 29999 }),
    ).toBe('later');
  });

  it('now が NaN なら 0 として扱われる', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 0, now: NaN }),
    ).toBe('later');
  });

  it('now が undefined なら 0 として扱われる', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 0, now: undefined }),
    ).toBe('later');
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 0 }),
    ).toBe('later');
  });

  it('now が null なら 0 として扱われる', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 0, now: null }),
    ).toBe('later');
  });

  it('now が空文字なら 0 として扱われる', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 0, now: '' }),
    ).toBe('later');
  });

  it("now が文字列数値 '30000' なら 30000 として扱われる", () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 0, now: '30000' }),
    ).toBe('now');
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 0, now: '29999' }),
    ).toBe('later');
  });

  it('lastWrittenAt と now の両方が文字列数値でも差で判定される', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: '10000',
        now: '40000',
      }),
    ).toBe('now');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: '10000',
        now: '39999',
      }),
    ).toBe('later');
  });

  it("now が数値化できない文字列 'テスト' なら 0 として扱われる", () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 0, now: 'テスト' }),
    ).toBe('later');
  });

  it('now が全角数字文字列なら 0 として扱われる', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 0, now: '３００００' }),
    ).toBe('later');
  });

  it('now が絵文字文字列なら 0 として扱われる', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 0, now: '🎙️' }),
    ).toBe('later');
  });

  it('lastWrittenAt と now が両方とも異常値なら両方 0 になり later', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: NaN, now: NaN }),
    ).toBe('later');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: undefined,
        now: undefined,
      }),
    ).toBe('later');
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: '😀', now: '🎤' }),
    ).toBe('later');
  });

  it('lastWrittenAt が Infinity ならそのまま使われ、有限な now との差は負の無限大側で later', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: Infinity,
        now: 30000,
      }),
    ).toBe('later');
  });

  it('now が Infinity なら lastWrittenAt が有限なら now', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 0, now: Infinity }),
    ).toBe('now');
  });
});

describe('ytVoiceAssignPersistDecision: now が lastWrittenAt より前の場合', () => {
  it('既定の間隔では差が負になるので later', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 50000, now: 40000 }),
    ).toBe('later');
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 50000, now: 0 }),
    ).toBe('later');
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: 30000, now: 29999 }),
    ).toBe('later');
  });

  it('minGapMs=0 でも差が負なら later', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 50000,
        now: 40000,
        minGapMs: 0,
      }),
    ).toBe('later');
  });

  it('lastWrittenAt が負数で now の方が大きければ通常どおり判定される', () => {
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: -10000, now: 20000 }),
    ).toBe('now');
    expect(
      ytVoiceAssignPersistDecision({ dirty: true, lastWrittenAt: -10000, now: 19999 }),
    ).toBe('later');
  });
});

describe('ytVoiceAssignPersistDecision: 巨大な値', () => {
  it('now が Number.MAX_SAFE_INTEGER なら now', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: Number.MAX_SAFE_INTEGER,
      }),
    ).toBe('now');
  });

  it('巨大な時刻同士でも差 30000 ちょうどで now、差 10000 で later', () => {
    const base = Number.MAX_SAFE_INTEGER;
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: base - 30000,
        now: base,
      }),
    ).toBe('now');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: base - 10000,
        now: base,
      }),
    ).toBe('later');
  });

  it('minGapMs が巨大な値ならその値が境界になる', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 1e12 - 1,
        minGapMs: 1e12,
      }),
    ).toBe('later');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 1e12,
        minGapMs: 1e12,
      }),
    ).toBe('now');
  });

  it('now が 1e15 のような大きな有限値でも判定される', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 1e15 - 30000,
        now: 1e15,
      }),
    ).toBe('now');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 1e15 - 29999,
        now: 1e15,
      }),
    ).toBe('later');
  });
});

describe('ytVoiceAssignPersistDecision: その他の入力', () => {
  it('関係ないプロパティ（絵文字や全角文字を含む）があっても無視される', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0,
        now: 30000,
        note: 'テスト用メモ🎤',
        label: 'ダミーラベル',
      }),
    ).toBe('now');
  });

  it('小数時刻でも差で判定される', () => {
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0.5,
        now: 30000.5,
      }),
    ).toBe('now');
    expect(
      ytVoiceAssignPersistDecision({
        dirty: true,
        lastWrittenAt: 0.5,
        now: 30000.4,
      }),
    ).toBe('later');
  });

  it('入力オブジェクトを変更しない', () => {
    const s = { dirty: true, lastWrittenAt: 0, now: 30000, minGapMs: 1000 };
    expect(ytVoiceAssignPersistDecision(s)).toBe('now');
    expect(s).toEqual({ dirty: true, lastWrittenAt: 0, now: 30000, minGapMs: 1000 });
  });
});