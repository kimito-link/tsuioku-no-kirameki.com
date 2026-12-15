// 通信(NDGR)の受信の畳み込み(flushNdgrChatRowsBatch)で、184 とアカウント種別(accountStatus)が
// 落ちていた不具合のテスト。畳み込みは foldNdgrFlushRows(純関数)に移し、保存・読む側まで通す。
import { describe, expect, it } from 'vitest';
import { foldNdgrFlushRows } from './ndgrFlushDedupKey.js';
import { buildCommentDedupeState, mergeNewCommentsIncremental } from './commentRecord.js';
import { appendToTailWithNdgrUpgrades, selectNewTailRows, tailStorageKey } from './commentTailBuffer.js';
import { chunkIndexKey, planAppendRowsAsChunks, planMigrateMainToChunks, readChunkedComments } from './commentChunkStore.js';
import { readAllCommentsForLive } from './readAllCommentsForLive.js';
import { commentsStorageKey } from './storageKeys.js';
import { aggregateMarketingReport } from './marketingAggregate.js';

/** @param {Record<string, unknown>} bag */
const getManyFrom = (bag) => async (/** @type {string[]} */ keys) => {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const k of keys) if (k in bag) out[k] = bag[k];
  return out;
};

// アカウント種別は公式の定義(accountStatusKind.js): 1=プレミアム・0=一般
const PREMIUM = { commentNo: '7', text: 'こんばんは', userId: '12345', vpos: 500, accountStatus: 1 };
const ANON = { commentNo: '8', text: 'わこつ', userId: 'a:hashedAbc123', vpos: 600, accountStatus: 0, is184: true };

describe('foldNdgrFlushRows: 通信の行の 184・アカウント種別を残す', () => {
  it('1行ずつ: is184 は true のときだけ、accountStatus は付いているときだけ残る', () => {
    const rows = foldNdgrFlushRows([PREMIUM, ANON, { commentNo: '9', text: 'plain', userId: '999' }]);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ commentNo: '7', accountStatus: 1 });
    expect(rows[0]).not.toHaveProperty('is184');
    expect(rows[1]).toMatchObject({ commentNo: '8', accountStatus: 0, is184: true });
    expect(rows[2]).not.toHaveProperty('accountStatus');
    expect(rows[2]).not.toHaveProperty('is184');
  });

  it('同じ鍵の2行を1つにするとき、片方にしか無い 184・アカウント種別も落とさない', () => {
    const rows = foldNdgrFlushRows([
      { commentNo: '8', text: 'わこつ', userId: 'a:hashedAbc123' },
      { commentNo: '8', text: 'わこつ', userId: 'a:hashedAbc123', accountStatus: 0, is184: true }
    ]);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ accountStatus: 0, is184: true });
  });

  it('accountStatus が数でない・負の値は残さない(ページから偽装された値を保存しない)', () => {
    const rows = foldNdgrFlushRows([
      { commentNo: '1', text: 'a', userId: '1', accountStatus: 'x' },
      { commentNo: '2', text: 'b', userId: '2', accountStatus: -1 },
      { commentNo: '3', text: 'c', userId: '3', accountStatus: 0 }
    ]);
    expect(rows[0]).not.toHaveProperty('accountStatus');
    expect(rows[1]).not.toHaveProperty('accountStatus');
    expect(rows[2]).toMatchObject({ accountStatus: 0 });
  });

  it('これまで残していた項目(番号・本文・人・vpos・時刻・来場の印)は変わらない', () => {
    const rows = foldNdgrFlushRows([
      { commentNo: '3', text: ' hi ', userId: '42', nickname: 'たろう', vpos: 10, capturedAt: 1_700_000_000_000 },
      { commentNo: '', text: '「サッカー」が好きな1人が来場しました', userId: null, capturedAt: 1_700_000_000_500, arrivalCapture: 'ndgr', ndgrMessageId: 'm1' }
    ]);
    expect(rows[0]).toEqual({ commentNo: '3', text: 'hi', userId: '42', nickname: 'たろう', vpos: 10, capturedAt: 1_700_000_000_000 });
    expect(rows[1]).toMatchObject({ commentNo: '', userId: null, capturedAt: 1_700_000_000_500, arrivalCapture: 'ndgr', ndgrMessageId: 'm1' });
  });
});

describe('畳み込んだ通信の行が、保存と読む側まで 184・アカウント種別を持つ', () => {
  it('チャンク保存(インクリメンタル)とテールのどちらでも、保存された行に残る', async () => {
    const lv = 'lv9';
    const folded = foldNdgrFlushRows([PREMIUM, ANON]);
    const added = mergeNewCommentsIncremental(lv, buildCommentDedupeState(lv, []), folded).added;
    expect(added[0]).toMatchObject({ commentNo: '7', accountStatus: 1 });
    expect(added[1]).toMatchObject({ commentNo: '8', accountStatus: 0, is184: true });

    const tail = selectNewTailRows(lv, folded, new Set(), 1).fresh;
    expect(tail[1]).toMatchObject({ accountStatus: 0, is184: true });

    // 書き出し・HTML レポート・マーケの集計(全件読み)
    const plan = planAppendRowsAsChunks(lv, planMigrateMainToChunks(lv, []).index, added);
    const bag = { ...plan.writes, [chunkIndexKey(lv)]: plan.index };
    const all = await readAllCommentsForLive(lv, { readAllFromCommentDb: async () => null, getMany: getManyFrom(bag), nowMs: 1 });
    const report = aggregateMarketingReport(/** @type {any} */ (all), lv);
    expect(report.premium).toMatchObject({ premiumCount: 1, standardCount: 1, knownCount: 2 });
    expect(report.is184).toMatchObject({ count184: 1, knownCount: 2 });
  });

  it('画面の行が先・通信の行が後(#1454 の直し)でも、読むと 184・アカウント種別が付く', async () => {
    const lv = 'lv9';
    const DOM = { commentNo: '8', text: 'わこつ', userId: 'a:hashedAbc123', nickname: '画面の名前', capturedAt: 1_700_000_000_000 };
    const state = buildCommentDedupeState(lv, []);
    const dom = mergeNewCommentsIncremental(lv, state, [DOM]).added;
    const ndgr = foldNdgrFlushRows([ANON]);

    // テールにいる間に直る場合
    const known = new Set();
    const domTail = selectNewTailRows(lv, [DOM], known, 1);
    for (const k of domTail.keys) known.add(k);
    const fixedTail = appendToTailWithNdgrUpgrades(domTail.fresh, selectNewTailRows(lv, ndgr, known, 2).fresh);
    expect(fixedTail).toHaveLength(1);
    expect(fixedTail[0]).toMatchObject({ text: 'わこつ', vpos: 600, accountStatus: 0, is184: true });

    // 本体へ畳み込み済みの画面の行に、通信の行を印付きで足す場合
    const up = mergeNewCommentsIncremental(lv, state, ndgr).added;
    expect(up).toHaveLength(1);
    const plan = planAppendRowsAsChunks(lv, planMigrateMainToChunks(lv, []).index, [...dom, ...up]);
    const bag = { ...plan.writes, [chunkIndexKey(lv)]: plan.index, [tailStorageKey(lv)]: [] };
    const read = await readChunkedComments(lv, commentsStorageKey(lv), getManyFrom(bag));
    expect(read.rows).toHaveLength(1);
    expect(read.rows[0]).toMatchObject({ id: dom[0].id, vpos: 600, accountStatus: 0, is184: true });
  });
});
