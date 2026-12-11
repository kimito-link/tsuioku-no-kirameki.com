import { describe, expect, it } from 'vitest';
import { extendRowsWithNewerCommentDbRows } from './commentDb.js';
import { createCdbBroadcastTotalMemo } from './cdbBroadcastTotal.js';

describe('createCdbBroadcastTotalMemo(先に届いた件数を描き直しで使う)', () => {
  it('知らせの件数が要約より大きければ、知らせの件数を使う', () => {
    const m = createCdbBroadcastTotalMemo();
    m.note('LV1', 241, 1000);
    expect(m.effectiveTotal('lv1', 240, 1100)).toBe(241);
  });

  it('要約が追いついたら要約のまま(小さい控えで戻さない)', () => {
    const m = createCdbBroadcastTotalMemo();
    m.note('lv1', 241, 1000);
    expect(m.effectiveTotal('lv1', 245, 1100)).toBe(245);
  });

  it('控えが無い・別の配信・古い控えは使わない', () => {
    const m = createCdbBroadcastTotalMemo({ ttlMs: 5000 });
    expect(m.effectiveTotal('lv1', 240, 0)).toBe(240);
    m.note('lv2', 999, 0);
    expect(m.effectiveTotal('lv1', 240, 100)).toBe(240);
    expect(m.effectiveTotal('lv2', 240, 6000)).toBe(240);
    // 一度古いと分かった控えは捨てる
    expect(m.effectiveTotal('lv2', 240, 100)).toBe(240);
  });

  it('数でない件数は控えない', () => {
    const m = createCdbBroadcastTotalMemo();
    m.note('lv1', 'x', 0);
    m.note('lv1', -1, 0);
    expect(m.effectiveTotal('lv1', 3, 10)).toBe(3);
  });

  it('前は: 要約の古い件数では続きの行を読まず、新しいコメントが足されなかった。控えの件数なら足される', async () => {
    const cached = [{ id: 1 }, { id: 2 }, { id: 3 }];
    const readAfter = async (id) => (id === 3 ? [{ id: 4 }] : []);
    const stale = await extendRowsWithNewerCommentDbRows({ rows: cached, total: 3, readAfter });
    expect(stale).toHaveLength(3);
    const m = createCdbBroadcastTotalMemo();
    m.note('lv1', 4, 0);
    const fresh = await extendRowsWithNewerCommentDbRows({ rows: cached, total: m.effectiveTotal('lv1', 3, 50), readAfter });
    expect(fresh.map((r) => r.id)).toEqual([1, 2, 3, 4]);
  });
});
