import { describe, it, expect, vi, afterEach } from 'vitest';
import { shouldSkipDiagWrite, makeDiagTabToken, DIAG_KEEP_RECORDING_MS } from './diagTabShare.js';

describe('shouldSkipDiagWrite', () => {
  const baseNow = 1_700_000_000_000;

  describe('me.streamKey が truthy の場合は prev に関係なく false', () => {
    it('prev が null でも false', () => {
      expect(shouldSkipDiagWrite(null, { tab: 'tab-a', streamKey: 'stream-1', now: baseNow })).toBe(false);
    });

    it('prev が最近の別タブ記録でも false', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: baseNow };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', streamKey: 'stream-1', now: baseNow })).toBe(false);
    });

    it('streamKey が空でない文字列なら false', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: baseNow };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', streamKey: 'x', now: baseNow })).toBe(false);
    });

    it('streamKey が全角文字でも truthy なら false', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: baseNow };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', streamKey: 'あ', now: baseNow })).toBe(false);
    });

    it('streamKey が絵文字でも truthy なら false', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: baseNow };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', streamKey: '🔑', now: baseNow })).toBe(false);
    });

    it('streamKey が巨大な文字列でも false', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: baseNow };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', streamKey: 'k'.repeat(10000), now: baseNow })).toBe(false);
    });
  });

  describe('prev がオブジェクトでない場合は false', () => {
    it('prev が null なら false', () => {
      expect(shouldSkipDiagWrite(null, { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it('prev が undefined なら false', () => {
      expect(shouldSkipDiagWrite(undefined, { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it('prev が文字列なら false', () => {
      expect(shouldSkipDiagWrite('prev-value', { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it('prev が空文字なら false', () => {
      expect(shouldSkipDiagWrite('', { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it('prev が数値なら false', () => {
      expect(shouldSkipDiagWrite(12345, { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it('prev が 0 なら false', () => {
      expect(shouldSkipDiagWrite(0, { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it('prev が boolean なら false', () => {
      expect(shouldSkipDiagWrite(true, { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it('prev が空オブジェクトなら streamKey が無いため false', () => {
      expect(shouldSkipDiagWrite({}, { tab: 'tab-a', now: baseNow })).toBe(false);
    });
  });

  describe('prev.streamKey が空の場合は false', () => {
    it('streamKey が undefined なら false', () => {
      const prev = { tab: 'tab-b', updatedAt: baseNow };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it('streamKey が null なら false', () => {
      const prev = { tab: 'tab-b', streamKey: null, updatedAt: baseNow };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it('streamKey が空文字なら false', () => {
      const prev = { tab: 'tab-b', streamKey: '', updatedAt: baseNow };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it('streamKey が 0 なら false', () => {
      const prev = { tab: 'tab-b', streamKey: 0, updatedAt: baseNow };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it('streamKey が false なら false', () => {
      const prev = { tab: 'tab-b', streamKey: false, updatedAt: baseNow };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(false);
    });
  });

  describe('prev.tab が me.tab と同じ場合は false', () => {
    it('同じ tab で最近の記録でも false', () => {
      const prev = { tab: 'tab-a', streamKey: 'stream-2', updatedAt: baseNow };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it('同じ tab で空文字同士でも false', () => {
      const prev = { tab: '', streamKey: 'stream-2', updatedAt: baseNow };
      expect(shouldSkipDiagWrite(prev, { tab: '', now: baseNow })).toBe(false);
    });

    it('同じ tab で全角文字でも false', () => {
      const prev = { tab: 'タブＡ', streamKey: 'stream-2', updatedAt: baseNow };
      expect(shouldSkipDiagWrite(prev, { tab: 'タブＡ', now: baseNow })).toBe(false);
    });

    it('同じ tab で絵文字でも false', () => {
      const prev = { tab: 'tab-🎬', streamKey: 'stream-2', updatedAt: baseNow };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-🎬', now: baseNow })).toBe(false);
    });

    it('tab が undefined 同士でも false', () => {
      const prev = { tab: undefined, streamKey: 'stream-2', updatedAt: baseNow };
      expect(shouldSkipDiagWrite(prev, { tab: undefined, now: baseNow })).toBe(false);
    });
  });

  describe('別タブの最近の記録は true（スキップする）', () => {
    it('updatedAt が now と同じなら差 0 で true', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: baseNow };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(true);
    });

    it('差 119999 は true（境界値）', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: baseNow - 119999 };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(true);
    });

    it('差 1 は true', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: baseNow - 1 };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(true);
    });

    it('差が DIAG_KEEP_RECORDING_MS - 1 は true', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: baseNow - (DIAG_KEEP_RECORDING_MS - 1) };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(true);
    });

    it('updatedAt が文字列の数値でも Number 変換されて true', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: String(baseNow) };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(true);
    });

    it('updatedAt が未来なら差が負で true', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: baseNow + 1 };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(true);
    });

    it('updatedAt が大きく未来なら差が大きく負で true', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: baseNow + 10_000_000 };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(true);
    });

    it('updatedAt が Number.MAX_SAFE_INTEGER で now が小さいと差が負で true', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: Number.MAX_SAFE_INTEGER };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(true);
    });
  });

  describe('別タブでも古い・不正な updatedAt は false', () => {
    it('差 120000 は false（境界値）', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: baseNow - 120000 };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it('差が DIAG_KEEP_RECORDING_MS ちょうどは false', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: baseNow - DIAG_KEEP_RECORDING_MS };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it('差 120001 は false', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: baseNow - 120001 };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it('updatedAt が無いと 0 として扱われ、now が大きいと false', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2' };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it('updatedAt が無い場合、now が 119999 なら差 119999 で true', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2' };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: 119999 })).toBe(true);
    });

    it('updatedAt が無い場合、now が 120000 なら差 120000 で false', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2' };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: 120000 })).toBe(false);
    });

    it('updatedAt が null なら 0 として扱われる', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: null };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(false);
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: 1000 })).toBe(true);
    });

    it('updatedAt が 0 なら 0 として扱われる', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: 0 };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(false);
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: 119999 })).toBe(true);
    });

    it('updatedAt が空文字なら 0 として扱われる', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: '' };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it("updatedAt が 'abc' なら NaN で false", () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: 'abc' };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it('updatedAt が全角数字文字列なら NaN で false', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: '１２３' };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it('updatedAt が絵文字なら NaN で false', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: '🕐' };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it('updatedAt が NaN なら false', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: NaN };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it('updatedAt が Infinity なら有限でないため false', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: Infinity };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it('updatedAt が -Infinity なら有限でないため false', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: -Infinity };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it("updatedAt が 'Infinity' なら有限でないため false", () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: 'Infinity' };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it('updatedAt が巨大な負数なら差が大きく false', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: -Number.MAX_SAFE_INTEGER };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(false);
    });

    it('me.streamKey が空文字なら falsy として通常判定になる', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: baseNow };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', streamKey: '', now: baseNow })).toBe(true);
    });

    it('me.streamKey が undefined なら通常判定になる', () => {
      const prev = { tab: 'tab-b', streamKey: 'stream-2', updatedAt: baseNow };
      expect(shouldSkipDiagWrite(prev, { tab: 'tab-a', now: baseNow })).toBe(true);
    });

    it('prev が配列なら streamKey が無いため false', () => {
      expect(shouldSkipDiagWrite([], { tab: 'tab-a', now: baseNow })).toBe(false);
    });
  });

  describe('DIAG_KEEP_RECORDING_MS の値', () => {
    it('120000 である', () => {
      expect(DIAG_KEEP_RECORDING_MS).toBe(120000);
      expect(DIAG_KEEP_RECORDING_MS).toBe(120_000);
    });
  });
});

describe('makeDiagTabToken', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('Math.random が 0 のとき空文字を返す', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    expect(makeDiagTabToken()).toBe('');
    expect(makeDiagTabToken()).toBe((0).toString(36).slice(2, 10));
  });

  it('固定した Math.random の値と toString(36).slice(2, 10) が一致する', () => {
    const value = 0.123456789;
    vi.spyOn(Math, 'random').mockReturnValue(value);
    expect(makeDiagTabToken()).toBe(value.toString(36).slice(2, 10));
  });

  it('別の固定値でも変換結果と一致する', () => {
    const value = 0.987654321;
    vi.spyOn(Math, 'random').mockReturnValue(value);
    expect(makeDiagTabToken()).toBe(value.toString(36).slice(2, 10));
  });

  it('0.5 のとき変換結果と一致する', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.5);
    expect(makeDiagTabToken()).toBe((0.5).toString(36).slice(2, 10));
  });

  it('普通の値では 8 文字以下の [0-9a-z] である', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.123456789);
    const token = makeDiagTabToken();
    expect(token.length).toBeLessThanOrEqual(8);
    expect(token).toMatch(/^[0-9a-z]*$/);
  });

  it('複数の普通の値でいずれも 8 文字以下の [0-9a-z] である', () => {
    const spy = vi.spyOn(Math, 'random');
    for (const value of [0.1, 0.25, 0.333333333, 0.5, 0.75, 0.999999]) {
      spy.mockReturnValue(value);
      const token = makeDiagTabToken();
      expect(token.length).toBeLessThanOrEqual(8);
      expect(token).toMatch(/^[0-9a-z]*$/);
      expect(token).toBe(value.toString(36).slice(2, 10));
    }
  });

  it('モックなしの通常呼び出しでも 8 文字以下の [0-9a-z] である', () => {
    const token = makeDiagTabToken();
    expect(typeof token).toBe('string');
    expect(token.length).toBeLessThanOrEqual(8);
    expect(token).toMatch(/^[0-9a-z]*$/);
  });
});