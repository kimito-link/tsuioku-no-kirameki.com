import { describe, it, expect } from 'vitest';
import {
  SESSION_COMMENT_CACHE_KEY,
  SESSION_COMMENT_CACHE_MAX_ROWS,
  isSessionCommentCacheFresh,
  buildSessionCommentCache,
} from './sessionCommentCache.js';

const mk = (lv, total, n) =>
  buildSessionCommentCache(lv, total, Array.from({ length: n }, (_, i) => ({ no: i })), 1000);

describe('SESSION_COMMENT_CACHE_KEY', () => {
  it('安定キー名', () => {
    expect(SESSION_COMMENT_CACHE_KEY).toBe('nls_session_comment_cache_v1');
  });
});

describe('buildSessionCommentCache', () => {
  it('lvを小文字正規化し版印を載せる', () => {
    const c = buildSessionCommentCache('  LV123 ', 500, [{ a: 1 }], 42);
    expect(c).toEqual({ v: 1, lv: 'lv123', total: 500, writtenAt: 42, arr: [{ a: 1 }] });
  });
  it('total/arr が不正でも壊れない', () => {
    const c = buildSessionCommentCache('lv1', NaN, null, 1);
    expect(c.total).toBe(0);
    expect(c.arr).toEqual([]);
  });
  it('SESSION_COMMENT_CACHE_MAX_ROWS で cap slice する', () => {
    const big = Array.from({ length: SESSION_COMMENT_CACHE_MAX_ROWS + 100 }, (_, i) => i);
    const c = buildSessionCommentCache('lv1', big.length, big, 1);
    expect(c.arr.length).toBe(SESSION_COMMENT_CACHE_MAX_ROWS);
    expect(c.arr[0]).toBe(0); // 先頭(古い順)を保持
  });
  it('nowMs 未指定でも writtenAt が数値', () => {
    const c = buildSessionCommentCache('lv1', 1, [{}]);
    expect(typeof c.writtenAt).toBe('number');
  });
});

describe('isSessionCommentCacheFresh', () => {
  it('lv一致 & total判明 & 80%以上カバーで fresh', () => {
    expect(isSessionCommentCacheFresh(mk('lv1', 1000, 800), 'lv1', 1000)).toBe(true);
    expect(isSessionCommentCacheFresh(mk('lv1', 1000, 799), 'lv1', 1000)).toBe(false); // 79.9%
  });
  it('total が増えたら stale(新着追記→IDB再読みへ)', () => {
    const c = mk('lv1', 1000, 1000);
    expect(isSessionCommentCacheFresh(c, 'lv1', 1000)).toBe(true);
    expect(isSessionCommentCacheFresh(c, 'lv1', 2000)).toBe(false); // total 2倍→80%割れ
  });
  it('lv不一致は stale(別配信混入防止)', () => {
    expect(isSessionCommentCacheFresh(mk('lv1', 100, 100), 'lv2', 100)).toBe(false);
  });
  it('lvは大小/空白を吸収して比較', () => {
    expect(isSessionCommentCacheFresh(mk('lv9', 100, 100), '  LV9 ', 100)).toBe(true);
  });
  it('空arrは stale', () => {
    expect(isSessionCommentCacheFresh(mk('lv1', 0, 0), 'lv1', 0)).toBe(false);
  });
  it('total不明(null/0)なら長さだけで許容', () => {
    expect(isSessionCommentCacheFresh(mk('lv1', 0, 5), 'lv1', null)).toBe(true);
    expect(isSessionCommentCacheFresh(mk('lv1', 0, 5), 'lv1', 0)).toBe(true);
  });
  it('壊れた値/版違いは stale', () => {
    expect(isSessionCommentCacheFresh(null, 'lv1', 100)).toBe(false);
    expect(isSessionCommentCacheFresh({}, 'lv1', 100)).toBe(false);
    expect(isSessionCommentCacheFresh({ v: 2, lv: 'lv1', arr: [{}] }, 'lv1', null)).toBe(false);
    expect(isSessionCommentCacheFresh('nope', 'lv1', 100)).toBe(false);
  });
});

import {
  shouldPersistSessionCommentCache,
  SESSION_COMMENT_PERSIST_MIN_INTERVAL_MS,
  SESSION_COMMENT_PERSIST_GROWTH_RATIO,
  isSessionCommentCacheFresh as _fresh,
  buildSessionCommentCache as _build
} from './sessionCommentCache.js';

describe('shouldPersistSessionCommentCache(全件配列の複製は「必要なときだけ」)', () => {
  const at = 1_000_000;
  const prev = { lv: 'lv1', len: 1000, at };

  it('まだ書いていない/別の配信なら書く', () => {
    expect(shouldPersistSessionCommentCache(null, 'lv1', 1000, at)).toBe(true);
    expect(shouldPersistSessionCommentCache(prev, 'lv2', 1000, at + 1)).toBe(true);
  });

  it('同じ配信で件数がほぼ同じなら書かない(refresh のたびに全件を複製していた)', () => {
    expect(shouldPersistSessionCommentCache(prev, 'lv1', 1000, at + 60_000)).toBe(false);
    expect(shouldPersistSessionCommentCache(prev, 'lv1', 1100, at + 60_000)).toBe(false);
  });

  it('保存分が足りなくなる前(増えた割合が閾値以上)に書き直す', () => {
    const grown = Math.ceil(1000 * SESSION_COMMENT_PERSIST_GROWTH_RATIO);
    expect(shouldPersistSessionCommentCache(prev, 'lv1', grown, at + SESSION_COMMENT_PERSIST_MIN_INTERVAL_MS)).toBe(true);
  });

  it('増えていても最短間隔内は書かない(コメントが速い配信で毎秒書かない)', () => {
    const grown = Math.ceil(1000 * SESSION_COMMENT_PERSIST_GROWTH_RATIO);
    expect(shouldPersistSessionCommentCache(prev, 'lv1', grown, at + SESSION_COMMENT_PERSIST_MIN_INTERVAL_MS - 1)).toBe(false);
  });

  it('時計が戻ったら書く側に倒す(止めない)', () => {
    expect(shouldPersistSessionCommentCache(prev, 'lv1', 1000, at - 1)).toBe(true);
  });

  it('壊れた入力は書く側に倒す(判定できないときに止めない)', () => {
    expect(shouldPersistSessionCommentCache({ lv: 'lv1', len: NaN, at }, 'lv1', 1000, at + 99_999)).toBe(true);
    expect(shouldPersistSessionCommentCache(prev, '', 1000, at + 99_999)).toBe(true);
  });

  it('★不変条件: 閾値どおりに書き直していれば、保存分は常に「再オープン時に有効(80%以上)」のまま', () => {
    // 件数が増え続ける配信を1秒刻みで再現し、毎秒「いま再オープンしたら命中するか」を検査する。
    let state = null;
    let total = 5000;
    let writes = 0;
    let misses = 0;
    for (let sec = 0; sec < 3600; sec += 1) {
      total += 3; // 毎秒3件増える
      const now = sec * 1000;
      if (shouldPersistSessionCommentCache(state, 'lv1', total, now)) {
        state = { lv: 'lv1', len: total, at: now };
        writes += 1;
      }
      const cache = _build('lv1', state.len, new Array(Math.min(state.len, 30000)).fill(0), now);
      if (!_fresh(cache, 'lv1', total)) misses += 1;
    }
    expect(misses).toBe(0); // 命中率は従来(毎回書く)と同じ
    expect(writes).toBeLessThan(40); // 1時間で毎回(数千回)→数十回
  });
});

import { isSessionQuotaError } from './sessionCommentCache.js';

describe('容量が足りずに断られたら、同じ配信では書き直さない(2026-12-05)', () => {
  const at = 1_000_000;
  const full = { lv: 'lv1', len: 40000, at, quotaFull: true };

  it('同じ配信で件数が減っていなければ、時間が経っても・件数が増えても書かない', () => {
    expect(shouldPersistSessionCommentCache(full, 'lv1', 40000, at + 1)).toBe(false);
    expect(shouldPersistSessionCommentCache(full, 'lv1', 80000, at + 3_600_000)).toBe(false);
  });

  it('別の配信なら書く', () => {
    expect(shouldPersistSessionCommentCache(full, 'lv2', 100, at + 1)).toBe(true);
  });

  it('Chrome の容量超えの文言を見分ける', () => {
    expect(isSessionQuotaError(new Error('Session storage quota bytes exceeded. Values were not stored.'))).toBe(true);
    expect(isSessionQuotaError(new Error('Extension context invalidated.'))).toBe(false);
    expect(isSessionQuotaError(null)).toBe(false);
  });
});

import { sessionPersistFailureMemo } from './sessionCommentCache.js';
describe('sessionPersistFailureMemo', () => {
  it('容量超えだけ印を残し、それ以外は null', () => {
    expect(sessionPersistFailureMemo(new Error('Session storage quota bytes exceeded.'), 'LV1', 40000, 5))
      .toEqual({ lv: 'lv1', len: 40000, at: 5, quotaFull: true });
    expect(sessionPersistFailureMemo(new Error('other'), 'lv1', 1, 5)).toBeNull();
  });
});
