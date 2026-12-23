import { describe, expect, it } from 'vitest';
import {
  mergeLiveRowsByRecordedAt,
  shouldYieldYtBuild,
  ytLiveRowMateriallyChanged,
  YT_BUILD_YIELD_MIN_ROWS,
  YT_IDB_APPEND_CHUNK,
  ytIdbAppendChunk,
  YT_NOTIFY_MIN_GAP_MS,
} from './ytLiveRowOrder.js';
import { countRowReads } from '../../../tests/helpers/countRowReads.js';

const row = (id, at, extra = {}) => ({ id, pk: `v::${id}`, recordedAt: at, text: id, ...extra });

describe('mergeLiveRowsByRecordedAt', () => {
  it('末尾より新しい行は全件を並べ直さず足す', () => {
    const base = [row('a', 10), row('b', 20)];
    const next = mergeLiveRowsByRecordedAt(base, [row('c', 30), row('d', 25)]);
    expect(next.map((r) => r.id)).toEqual(['a', 'b', 'd', 'c']);
    expect(base.map((r) => r.id)).toEqual(['a', 'b']);
    expect(next[0]).toBe(base[0]);
  });

  it('途中の時刻は全件を並べる', () => {
    const base = [row('a', 10), row('c', 30)];
    const next = mergeLiveRowsByRecordedAt(base, [row('b', 20)]);
    expect(next.map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });

  it('同じキーの更新は置き換えてから並べる', () => {
    const base = [row('a', 10, { text: 'old' }), row('b', 20)];
    const next = mergeLiveRowsByRecordedAt(base, [row('a', 10, { text: 'new' })], true);
    expect(next.map((r) => r.text)).toEqual(['new', 'b']);
  });

  // ★「全件を並べ直さない」は時間ではなく、もとの行を読んだ回数で固定する(2026-12-15)。
  //   以前は「50ms未満」だったが、テスト全体の実行中は CPU が混んで時間の上限が当てにならない。
  //   並べ直すと、もとの4万行の recordedAt を何万回も読む。末尾に足すだけなら最後の1行しか見ない。
  it('4万件の末尾追加は、もとの行を並べ直さず(最後の行しか見ない)、先頭の行はそのまま', () => {
    const n = 40000;
    const plain = new Array(n);
    for (let i = 0; i < n; i += 1) plain[i] = row(`i${i}`, i);
    const counted = countRowReads(plain);
    const base = counted.rows;
    const pending = [row('new', n + 1)];
    const t0 = performance.now();
    const next = mergeLiveRowsByRecordedAt(base, pending);
    const ms = performance.now() - t0;
    expect(next).toHaveLength(n + 1);
    expect(next[n].id).toBe('new');
    expect(next[0]).toBe(base[0]);
    expect(counted.total()).toBeLessThan(10);
    expect(ms).toBeLessThan(2000);
  });
});

describe('ytLiveRowMateriallyChanged', () => {
  it('本文も顔も同じなら変わっていない', () => {
    const a = row('a', 1, { iconUrl: 'https://example.test/a.png', name: 'n' });
    expect(ytLiveRowMateriallyChanged(a, { ...a })).toBe(false);
    expect(ytLiveRowMateriallyChanged(a, { ...a, iconUrl: 'https://example.test/b.png' })).toBe(true);
  });
});

describe('区切りの定数', () => {
  it('大きい組み立てだけ手を返す', () => {
    expect(shouldYieldYtBuild(YT_BUILD_YIELD_MIN_ROWS - 1)).toBe(false);
    expect(shouldYieldYtBuild(YT_BUILD_YIELD_MIN_ROWS)).toBe(true);
  });

  it('保存と組み立て直しの間隔は正の数', () => {
    expect(YT_NOTIFY_MIN_GAP_MS).toBeGreaterThanOrEqual(200);
    expect(YT_IDB_APPEND_CHUNK).toBeGreaterThan(0);
    expect(YT_IDB_APPEND_CHUNK).toBeLessThanOrEqual(80);
  });

  it('ふだんの束は小さく刻み、遅れて大きくなった束は少ない回数で書く', () => {
    expect(ytIdbAppendChunk(3)).toBe(YT_IDB_APPEND_CHUNK);
    expect(ytIdbAppendChunk(40)).toBe(YT_IDB_APPEND_CHUNK);
    expect(Math.ceil(400 / ytIdbAppendChunk(400))).toBeLessThanOrEqual(4);
  });
});
