import { describe, it, expect } from 'vitest';
import {
  LIVE_EVENT_FLUSH_MS,
  LIVE_EVENT_MAX_ITEMS,
  LIVE_EVENT_MAX_BYTES,
  shouldFlushLiveEvents,
  planLiveEventBatch,
} from './liveEventBatch.js';

describe('constants', () => {
  it('LIVE_EVENT_FLUSH_MS は 3000', () => {
    expect(LIVE_EVENT_FLUSH_MS).toBe(3000);
  });

  it('LIVE_EVENT_MAX_ITEMS は 50', () => {
    expect(LIVE_EVENT_MAX_ITEMS).toBe(50);
  });

  it('LIVE_EVENT_MAX_BYTES は 5 * 1024 = 5120', () => {
    expect(LIVE_EVENT_MAX_BYTES).toBe(5120);
    expect(LIVE_EVENT_MAX_BYTES).toBe(5 * 1024);
  });
});

describe('shouldFlushLiveEvents', () => {
  it('引数が null / undefined / 空オブジェクトなら false', () => {
    expect(shouldFlushLiveEvents(null)).toBe(false);
    expect(shouldFlushLiveEvents(undefined)).toBe(false);
    expect(shouldFlushLiveEvents()).toBe(false);
    expect(shouldFlushLiveEvents({})).toBe(false);
  });

  it('引数がオブジェクトでなくても例外にならず false', () => {
    expect(shouldFlushLiveEvents('gift')).toBe(false);
    expect(shouldFlushLiveEvents(123)).toBe(false);
    expect(shouldFlushLiveEvents(true)).toBe(false);
    expect(shouldFlushLiveEvents([])).toBe(false);
  });

  it('pendingCount が 0 以下なら、どれだけ時間が経っても false', () => {
    expect(shouldFlushLiveEvents({ pendingCount: 0, lastFlushAt: 0, nowMs: 999999 })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: -1, lastFlushAt: 0, nowMs: 999999 })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: -1000000, lastFlushAt: 0, nowMs: 999999 })).toBe(false);
  });

  it('pendingCount が null / undefined / 空文字 / NaN なら false（Number||0 で 0 になる）', () => {
    expect(shouldFlushLiveEvents({ pendingCount: null, lastFlushAt: 0, nowMs: 999999 })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: undefined, lastFlushAt: 0, nowMs: 999999 })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: '', lastFlushAt: 0, nowMs: 999999 })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: NaN, lastFlushAt: 0, nowMs: 999999 })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: 'abc', lastFlushAt: 0, nowMs: 999999 })).toBe(false);
  });

  it('pendingCount が全角文字・絵文字の文字列なら Number 化できず false', () => {
    expect(shouldFlushLiveEvents({ pendingCount: '１', lastFlushAt: 0, nowMs: 999999 })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: '🎁', lastFlushAt: 0, nowMs: 999999 })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: 'あ', lastFlushAt: 0, nowMs: 999999 })).toBe(false);
  });

  it('既定間隔 3000ms の境界: ちょうど 3000 で true、2999 で false', () => {
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: 0, nowMs: 3000 })).toBe(true);
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: 0, nowMs: 2999 })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: 1, nowMs: 3000 })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: 1, nowMs: 3001 })).toBe(true);
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: 0, nowMs: 3001 })).toBe(true);
  });

  it('lastFlushAt からの差分で判定する（絶対時刻ではない）', () => {
    expect(shouldFlushLiveEvents({ pendingCount: 3, lastFlushAt: 10000, nowMs: 12999 })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: 3, lastFlushAt: 10000, nowMs: 13000 })).toBe(true);
  });

  it('カスタム intervalMs が正ならそれを採用する', () => {
    expect(shouldFlushLiveEvents({ pendingCount: 2, lastFlushAt: 0, nowMs: 10, intervalMs: 10 })).toBe(true);
    expect(shouldFlushLiveEvents({ pendingCount: 2, lastFlushAt: 0, nowMs: 9, intervalMs: 10 })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: 2, lastFlushAt: 100, nowMs: 109, intervalMs: 10 })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: 2, lastFlushAt: 100, nowMs: 110, intervalMs: 10 })).toBe(true);
  });

  it('intervalMs が数値文字列でも採用される', () => {
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: 0, nowMs: 10, intervalMs: '10' })).toBe(true);
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: 0, nowMs: 9, intervalMs: '10' })).toBe(false);
  });

  it('intervalMs が 0 / 負 / NaN / 空文字 / null / 文字列なら既定 3000 に戻る', () => {
    for (const intervalMs of [0, -5, NaN, '', null, undefined, 'abc', '３０００', '🎁']) {
      expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: 0, nowMs: 2999, intervalMs })).toBe(false);
      expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: 0, nowMs: 3000, intervalMs })).toBe(true);
    }
  });

  it('intervalMs が小数ならそのまま比べる', () => {
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: 0, nowMs: 10, intervalMs: 10.5 })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: 0, nowMs: 10.5, intervalMs: 10.5 })).toBe(true);
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: 0, nowMs: 11, intervalMs: 10.5 })).toBe(true);
  });

  it('intervalMs が巨大値・Infinity なら通常の差分では false', () => {
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: 0, nowMs: 3000, intervalMs: 1e12 })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: 0, nowMs: 1000000000, intervalMs: Infinity })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: 0, nowMs: Infinity, intervalMs: Infinity })).toBe(true);
  });

  it('lastFlushAt が null / 空文字 / NaN / undefined なら 0 として扱う', () => {
    for (const lastFlushAt of [null, '', NaN, undefined]) {
      expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt, nowMs: 2999 })).toBe(false);
      expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt, nowMs: 3000 })).toBe(true);
    }
  });

  it('lastFlushAt が未来なら差分が負になり false', () => {
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: 5000, nowMs: 3000 })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: 5000, nowMs: 4999 })).toBe(false);
  });

  it('lastFlushAt が負なら差分はその分大きくなる', () => {
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: -1000, nowMs: 1999 })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: -1000, nowMs: 2000 })).toBe(true);
  });

  it('lastFlushAt / nowMs が数値文字列でも数値として比べる', () => {
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: '1000', nowMs: '3999' })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: '1000', nowMs: '4000' })).toBe(true);
  });

  it('nowMs が欠落・NaN・文字列なら false', () => {
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: 0 })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: 0, nowMs: NaN })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: 0, nowMs: 'abc' })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: 0, nowMs: '' })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: 0, nowMs: null })).toBe(false);
  });

  it('nowMs が Infinity なら true', () => {
    expect(shouldFlushLiveEvents({ pendingCount: 1, lastFlushAt: 0, nowMs: Infinity })).toBe(true);
  });

  it('pendingCount が数値文字列・真偽値・小数・巨大値でも 0 より大きければ対象になる', () => {
    expect(shouldFlushLiveEvents({ pendingCount: '2', lastFlushAt: 0, nowMs: 3000 })).toBe(true);
    expect(shouldFlushLiveEvents({ pendingCount: '0', lastFlushAt: 0, nowMs: 3000 })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: true, lastFlushAt: 0, nowMs: 3000 })).toBe(true);
    expect(shouldFlushLiveEvents({ pendingCount: false, lastFlushAt: 0, nowMs: 3000 })).toBe(false);
    expect(shouldFlushLiveEvents({ pendingCount: 0.5, lastFlushAt: 0, nowMs: 3000 })).toBe(true);
    expect(shouldFlushLiveEvents({ pendingCount: 1e100, lastFlushAt: 0, nowMs: 3000 })).toBe(true);
    expect(shouldFlushLiveEvents({ pendingCount: Infinity, lastFlushAt: 0, nowMs: 3000 })).toBe(true);
  });
});

describe('planLiveEventBatch - 入力の正規化', () => {
  it('null / undefined / 空オブジェクト / pending が配列でない場合は空の結果', () => {
    const empty = { send: [], carry: [], dropped: 0 };
    expect(planLiveEventBatch(null)).toEqual(empty);
    expect(planLiveEventBatch(undefined)).toEqual(empty);
    expect(planLiveEventBatch()).toEqual(empty);
    expect(planLiveEventBatch({})).toEqual(empty);
    expect(planLiveEventBatch({ pending: null })).toEqual(empty);
    expect(planLiveEventBatch({ pending: undefined })).toEqual(empty);
    expect(planLiveEventBatch({ pending: 'abc' })).toEqual(empty);
    expect(planLiveEventBatch({ pending: 123 })).toEqual(empty);
    expect(planLiveEventBatch({ pending: {} })).toEqual(empty);
    expect(planLiveEventBatch({ pending: '' })).toEqual(empty);
  });

  it('pending が空配列なら空の結果', () => {
    expect(planLiveEventBatch({ pending: [] })).toEqual({ send: [], carry: [], dropped: 0 });
  });

  it('null・オブジェクトでない要素は捨てられ、dropped にも数えない', () => {
    const comment = { type: 'comment', n: 1 };
    const result = planLiveEventBatch({
      pending: [null, undefined, 0, '', 'comment', 123, true, () => {}, Symbol('x'), comment],
    });
    expect(result.send).toEqual([comment]);
    expect(result.carry).toEqual([]);
    expect(result.dropped).toBe(0);
  });

  it('配列の要素自体はオブジェクトとして残る（type 無し扱い）', () => {
    const result = planLiveEventBatch({ pending: [[1, 2], { type: 'comment' }] });
    expect(result.send).toEqual([[1, 2], { type: 'comment' }]);
    expect(result.carry).toEqual([]);
    expect(result.dropped).toBe(0);
  });

  it('元の pending 配列と要素オブジェクトを変更しない', () => {
    const gift = { type: 'gift', n: 1 };
    const comment = { type: 'comment', n: 2 };
    const pending = [comment, gift];
    const result = planLiveEventBatch({ pending, maxItems: 1 });
    expect(pending).toEqual([{ type: 'comment', n: 2 }, { type: 'gift', n: 1 }]);
    expect(pending).toHaveLength(2);
    expect(result.send).not.toBe(pending);
    expect(result.send[0]).toBe(gift);
  });
});

describe('planLiveEventBatch - 優先順位と件数制限', () => {
  it('例: gift/ad を優先し、残り枠に一番新しい comment を入れ、古い comment を落とす', () => {
    const result = planLiveEventBatch({
      pending: [
        { type: 'comment', n: 1 },
        { type: 'gift', n: 2 },
        null,
        { type: 'comment', n: 3 },
        { type: 'ad', n: 4 },
        { type: 'comment', n: 5 },
      ],
      maxItems: 3,
    });
    expect(result.send).toEqual([
      { type: 'gift', n: 2 },
      { type: 'ad', n: 4 },
      { type: 'comment', n: 5 },
    ]);
    expect(result.carry).toEqual([]);
    expect(result.dropped).toBe(2);
  });

  it('例: liveChanged は落とさない種類で、comment は新しい方を残す', () => {
    const result = planLiveEventBatch({
      pending: [
        { type: 'comment', n: 1 },
        { type: 'comment', n: 2 },
        { type: 'liveChanged' },
      ],
      maxItems: 2,
    });
    expect(result.send).toEqual([{ type: 'comment', n: 2 }, { type: 'liveChanged' }]);
    expect(result.carry).toEqual([]);
    expect(result.dropped).toBe(1);
  });

  it('gift / ad / liveChanged はいずれも comment より先に確保される', () => {
    for (const type of ['gift', 'ad', 'liveChanged']) {
      const keep = { type, n: 9 };
      const result = planLiveEventBatch({
        pending: [{ type: 'comment', n: 1 }, keep, { type: 'comment', n: 2 }],
        maxItems: 1,
      });
      expect(result.send).toEqual([keep]);
      expect(result.carry).toEqual([]);
      expect(result.dropped).toBe(2);
    }
  });

  it('send は元の順（古→新）を保つ。詰め込み順ではない', () => {
    const result = planLiveEventBatch({
      pending: [
        { type: 'comment', n: 1 },
        { type: 'comment', n: 2 },
        { type: 'comment', n: 3 },
        { type: 'comment', n: 4 },
      ],
      maxItems: 3,
    });
    expect(result.send).toEqual([
      { type: 'comment', n: 2 },
      { type: 'comment', n: 3 },
      { type: 'comment', n: 4 },
    ]);
    expect(result.dropped).toBe(1);
  });

  it('keep 種類が枠を超えた分は carry に古い順で残り、dropped には数えない', () => {
    const result = planLiveEventBatch({
      pending: [
        { type: 'gift', n: 1 },
        { type: 'ad', n: 2 },
        { type: 'comment', n: 3 },
      ],
      maxItems: 1,
    });
    expect(result.send).toEqual([{ type: 'gift', n: 1 }]);
    expect(result.carry).toEqual([{ type: 'ad', n: 2 }]);
    expect(result.dropped).toBe(1);
  });

  it('carry が複数あるときも元の順を保つ', () => {
    const result = planLiveEventBatch({
      pending: [
        { type: 'gift', n: 1 },
        { type: 'gift', n: 2 },
        { type: 'gift', n: 3 },
      ],
      maxItems: 1,
    });
    expect(result.send).toEqual([{ type: 'gift', n: 1 }]);
    expect(result.carry).toEqual([{ type: 'gift', n: 2 }, { type: 'gift', n: 3 }]);
    expect(result.dropped).toBe(0);
  });

  it('type の大文字小文字は区別する（Gift は keep ではない）', () => {
    const result = planLiveEventBatch({
      pending: [{ type: 'Gift', n: 1 }, { type: 'comment', n: 2 }],
      maxItems: 1,
    });
    expect(result.send).toEqual([{ type: 'comment', n: 2 }]);
    expect(result.carry).toEqual([]);
    expect(result.dropped).toBe(1);
  });

  it('type が無い・空文字・null・数値・絵文字の要素は「その他」として新しい順に扱う', () => {
    const result = planLiveEventBatch({
      pending: [{ n: 1 }, { type: '', n: 2 }, { type: null, n: 3 }, { type: 123, n: 4 }, { type: '🎁', n: 5 }],
      maxItems: 2,
    });
    expect(result.send).toEqual([{ type: 123, n: 4 }, { type: '🎁', n: 5 }]);
    expect(result.carry).toEqual([]);
    expect(result.dropped).toBe(3);
  });

  it("type が配列 ['gift'] のときは String 化されて 'gift' とみなされる", () => {
    const weird = { type: ['gift'], n: 2 };
    const result = planLiveEventBatch({
      pending: [{ type: 'comment', n: 1 }, weird],
      maxItems: 1,
    });
    expect(result.send).toEqual([weird]);
    expect(result.carry).toEqual([]);
    expect(result.dropped).toBe(1);
  });

  it('maxItems の既定は 50: 51 件の comment は一番古い 1 件だけ落とす', () => {
    const pending = Array.from({ length: 51 }, (_, i) => ({ type: 'comment', n: i }));
    const result = planLiveEventBatch({ pending });
    expect(result.send).toHaveLength(50);
    expect(result.send[0]).toEqual({ type: 'comment', n: 1 });
    expect(result.send[49]).toEqual({ type: 'comment', n: 50 });
    expect(result.carry).toEqual([]);
    expect(result.dropped).toBe(1);
  });

  it('大量入力でも既定 50 件に収まる: 1000 件なら dropped は 950', () => {
    const pending = Array.from({ length: 1000 }, (_, i) => ({ type: 'comment', n: i }));
    const result = planLiveEventBatch({ pending });
    expect(result.send).toHaveLength(50);
    expect(result.send[0].n).toBe(950);
    expect(result.send[49].n).toBe(999);
    expect(result.dropped).toBe(950);
  });

  it('maxItems が 0 / 負 / NaN / 空文字 / null / 文字列なら既定 50 に戻る', () => {
    const pending = [
      { type: 'comment', n: 1 },
      { type: 'comment', n: 2 },
      { type: 'comment', n: 3 },
    ];
    for (const maxItems of [0, -1, NaN, '', null, undefined, 'abc', '５０']) {
      const result = planLiveEventBatch({ pending, maxItems });
      expect(result.send).toEqual(pending);
      expect(result.dropped).toBe(0);
    }
  });

  it('maxItems が数値文字列なら採用される', () => {
    const result = planLiveEventBatch({
      pending: [
        { type: 'comment', n: 1 },
        { type: 'comment', n: 2 },
        { type: 'comment', n: 3 },
      ],
      maxItems: '2',
    });
    expect(result.send).toEqual([{ type: 'comment', n: 2 }, { type: 'comment', n: 3 }]);
    expect(result.dropped).toBe(1);
  });

  it('maxItems が小数 2.9 のときは 2 件までしか入らない', () => {
    const result = planLiveEventBatch({
      pending: [
        { type: 'comment', n: 1 },
        { type: 'comment', n: 2 },
        { type: 'comment', n: 3 },
      ],
      maxItems: 2.9,
    });
    expect(result.send).toEqual([{ type: 'comment', n: 2 }, { type: 'comment', n: 3 }]);
    expect(result.dropped).toBe(1);
  });

  it('maxItems が Infinity なら件数では落とさない', () => {
    const pending = Array.from({ length: 100 }, (_, i) => ({ type: 'comment', n: i }));
    const result = planLiveEventBatch({ pending, maxItems: Infinity });
    expect(result.send).toHaveLength(100);
    expect(result.dropped).toBe(0);
  });
});

describe('planLiveEventBatch - バイト数制限', () => {
  it('{type:"comment"} は JSON 18 バイト。[] の 2 + 要素 + 区切り 1 で上限 21 が境界', () => {
    const e = { type: 'comment' };
    expect(planLiveEventBatch({ pending: [e], maxBytes: 21 }).send).toEqual([e]);
    const ng = planLiveEventBatch({ pending: [e], maxBytes: 20 });
    expect(ng.send).toEqual([]);
    expect(ng.carry).toEqual([]);
    expect(ng.dropped).toBe(1);
  });

  it('日本語「あ」は 3 バイトとして数える（上限 31 が境界）', () => {
    const e = { type: 'comment', t: 'あ' };
    expect(planLiveEventBatch({ pending: [e], maxBytes: 31 }).send).toEqual([e]);
    expect(planLiveEventBatch({ pending: [e], maxBytes: 30 }).dropped).toBe(1);
  });

  it('全角英字「Ａ」も 3 バイトとして数える（上限 31 が境界）', () => {
    const e = { type: 'comment', t: 'Ａ' };
    expect(planLiveEventBatch({ pending: [e], maxBytes: 31 }).send).toEqual([e]);
    expect(planLiveEventBatch({ pending: [e], maxBytes: 30 }).dropped).toBe(1);
  });

  it('2 バイト文字「é」は 2 バイトとして数える（上限 30 が境界）', () => {
    const e = { type: 'comment', t: 'é' };
    expect(planLiveEventBatch({ pending: [e], maxBytes: 30 }).send).toEqual([e]);
    expect(planLiveEventBatch({ pending: [e], maxBytes: 29 }).dropped).toBe(1);
  });

  it('絵文字「😀」はサロゲートペアで 4 バイトとして数える（上限 32 が境界）', () => {
    const e = { type: 'comment', t: '😀' };
    expect(planLiveEventBatch({ pending: [e], maxBytes: 32 }).send).toEqual([e]);
    expect(planLiveEventBatch({ pending: [e], maxBytes: 31 }).dropped).toBe(1);
  });

  it('空文字のプロパティも JSON の引用符などの分だけバイトを食う', () => {
    const e = { type: 'comment', t: '' };
    expect(planLiveEventBatch({ pending: [e], maxBytes: 28 }).send).toEqual([e]);
    expect(planLiveEventBatch({ pending: [e], maxBytes: 27 }).dropped).toBe(1);
  });

  it('バイト数は要素ごとに累積する: comment 2 件は上限 52 が境界', () => {
    const pending = [{ type: 'comment', n: 1 }, { type: 'comment', n: 2 }];
    expect(planLiveEventBatch({ pending, maxBytes: 52 }).send).toEqual(pending);
    const ng = planLiveEventBatch({ pending, maxBytes: 51 });
    expect(ng.send).toEqual([{ type: 'comment', n: 2 }]);
    expect(ng.dropped).toBe(1);
  });

  it('バイト不足で comment が複数落ちると dropped はその件数になる', () => {
    const result = planLiveEventBatch({
      pending: [
        { type: 'comment', n: 1 },
        { type: 'comment', n: 2 },
        { type: 'comment', n: 3 },
      ],
      maxBytes: 27,
    });
    expect(result.send).toEqual([{ type: 'comment', n: 3 }]);
    expect(result.dropped).toBe(2);
  });

  it('例: 大きい gift はバイト上限で carry へ回り、小さい comment だけ送る', () => {
    const gift = { type: 'gift', t: 'あ'.repeat(10) };
    const comment = { type: 'comment' };
    const result = planLiveEventBatch({ pending: [gift, comment], maxBytes: 30 });
    expect(result.send).toEqual([comment]);
    expect(result.carry).toEqual([gift]);
    expect(result.dropped).toBe(0);
  });

  it('入りきらない keep の次に来る小さい keep は入れることができる', () => {
    const gift = { type: 'gift', t: 'あ'.repeat(10) };
    const ad = { type: 'ad' };
    const result = planLiveEventBatch({ pending: [gift, ad, { type: 'comment' }], maxBytes: 30 });
    expect(result.send).toEqual([ad]);
    expect(result.carry).toEqual([gift]);
    expect(result.dropped).toBe(1);
  });

  it('絵文字 gift のバイト境界: 上限 33 で送り、32 では carry', () => {
    const gift = { type: 'gift', t: '🎁🎁' };
    expect(planLiveEventBatch({ pending: [gift], maxBytes: 33 }).send).toEqual([gift]);
    const ng = planLiveEventBatch({ pending: [gift], maxBytes: 32 });
    expect(ng.send).toEqual([]);
    expect(ng.carry).toEqual([gift]);
    expect(ng.dropped).toBe(0);
  });

  it('バイト上限で keep が複数回るときも carry は元の順', () => {
    const pending = [
      { type: 'gift', n: 1 },
      { type: 'gift', n: 2 },
      { type: 'gift', n: 3 },
    ];
    const result = planLiveEventBatch({ pending, maxBytes: 24 });
    expect(result.send).toEqual([{ type: 'gift', n: 1 }]);
    expect(result.carry).toEqual([{ type: 'gift', n: 2 }, { type: 'gift', n: 3 }]);
    expect(result.dropped).toBe(0);
  });

  it('maxBytes が 0 / 負 / NaN / 空文字 / null / 文字列なら既定 5120 に戻る', () => {
    const pending = [{ type: 'comment', n: 1 }, { type: 'comment', n: 2 }];
    for (const maxBytes of [0, -1, NaN, '', null, undefined, 'abc', '５１２０']) {
      const result = planLiveEventBatch({ pending, maxBytes });
      expect(result.send).toEqual(pending);
      expect(result.dropped).toBe(0);
    }
  });

  it('maxBytes が数値文字列なら採用される', () => {
    const e = { type: 'comment' };
    expect(planLiveEventBatch({ pending: [e], maxBytes: '21' }).send).toEqual([e]);
    expect(planLiveEventBatch({ pending: [e], maxBytes: '20' }).dropped).toBe(1);
  });

  it('maxBytes が Infinity ならバイトでは落とさない', () => {
    const e = { type: 'comment', t: 'あ'.repeat(1000) };
    const result = planLiveEventBatch({ pending: [e], maxBytes: Infinity });
    expect(result.send).toEqual([e]);
    expect(result.dropped).toBe(0);
  });

  it('既定の maxBytes 5120 を超える巨大な comment は落とす', () => {
    const huge = { type: 'comment', t: 'a'.repeat(6000) };
    const result = planLiveEventBatch({ pending: [huge] });
    expect(result.send).toEqual([]);
    expect(result.carry).toEqual([]);
    expect(result.dropped).toBe(1);
  });

  it('既定の maxBytes 5120 を超える巨大な gift は落とさず carry へ回す', () => {
    const huge = { type: 'gift', t: 'a'.repeat(6000) };
    const result = planLiveEventBatch({ pending: [huge] });
    expect(result.send).toEqual([]);
    expect(result.carry).toEqual([huge]);
    expect(result.dropped).toBe(0);
  });

  it('件数とバイト数の両方を満たさないと入らない', () => {
    const pending = [{ type: 'comment', n: 1 }, { type: 'comment', n: 2 }];
    const byItems = planLiveEventBatch({ pending, maxItems: 1, maxBytes: 100000 });
    expect(byItems.send).toEqual([{ type: 'comment', n: 2 }]);
    expect(byItems.dropped).toBe(1);
    const byBytes = planLiveEventBatch({ pending, maxItems: 100, maxBytes: 27 });
    expect(byBytes.send).toEqual([{ type: 'comment', n: 2 }]);
    expect(byBytes.dropped).toBe(1);
  });

  it('undefined / 関数 / Symbol のプロパティ値は JSON 化で省略され、バイト数に数えない', () => {
    const e = { type: 'comment', u: undefined, f: () => {}, s: Symbol('x') };
    expect(planLiveEventBatch({ pending: [e], maxBytes: 21 }).send).toEqual([e]);
    expect(planLiveEventBatch({ pending: [e], maxBytes: 20 }).dropped).toBe(1);
  });
});

describe('planLiveEventBatch - 異常な要素', () => {
  it('循環参照を持つ要素は JSON 化で TypeError になる', () => {
    const circular = { type: 'comment' };
    circular.self = circular;
    expect(() => planLiveEventBatch({ pending: [circular] })).toThrow(TypeError);
  });

  it('BigInt を含む要素は JSON 化で TypeError になる', () => {
    expect(() => planLiveEventBatch({ pending: [{ type: 'comment', n: 10n }] })).toThrow(TypeError);
  });

  it('循環参照を持つ gift も TypeError になる（keep の判定中も JSON 化する）', () => {
    const circular = { type: 'gift' };
    circular.self = circular;
    expect(() => planLiveEventBatch({ pending: [circular] })).toThrow(TypeError);
  });
});
