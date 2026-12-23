// 同じ公式番号で「画面(DOM)の行が先・通信(NDGR)の行が後」に来たとき、通信の行を1回だけ通して、
// 読む側で1行に畳む(本文・vpos・時刻は通信の方)。件数は変わらない。
import { describe, expect, it } from 'vitest';
import {
  buildCommentDedupeState,
  mergeNewComments,
  mergeNewCommentsIncremental
} from './commentRecord.js';
import { appendToTailWithNdgrUpgrades, selectNewTailRows } from './commentTailBuffer.js';
import {
  countableRowsOfPart,
  countRecordRows,
  foldNdgrUpgradeRows,
  mergeFreshIntoRecentRing,
  settleFoldedTail
} from './ndgrSameNoUpgrade.js';
import {
  chunkIndexKey,
  planAppendRowsAsChunks,
  planMigrateMainToChunks,
  readChunkedComments
} from './commentChunkStore.js';
import { normalizeStoredCommentEntries } from './storedCommentEntriesNormalize.js';
import { mergeTailRowsIntoDisplay } from './mergeTailRowsIntoDisplay.js';
import { readAllCommentsForLive } from './readAllCommentsForLive.js';
import { commentsStorageKey } from './storageKeys.js';
import { tailStorageKey } from './commentTailBuffer.js';
import { aggregateMarketingReport } from './marketingAggregate.js';
import { aggregateSavedCommentsUidStats, accumulateSavedCommentsUidStats } from './commentObservabilityDiag.js';
import { mergeStoredCommentDedupeVariants } from './storedCommentDedupeMerge.js';

const DOM = { commentNo: '5', text: 'abc', userId: '111', nickname: '画面の名前', avatarUrl: 'https://example.com/a.png', capturedAt: 1_700_000_000_000 };
const NDGR = { commentNo: '5', text: 'abc😀', userId: '111', vpos: 100, arrivalCapture: /** @type {'ndgr'} */ ('ndgr'), capturedAt: 1_600_000_000_000 };

/** @param {Record<string, unknown>} bag */
const getManyFrom = (bag) => async (/** @type {string[]} */ keys) => {
  /** @type {Record<string, unknown>} */
  const out = {};
  for (const k of keys) if (k in bag) out[k] = bag[k];
  return out;
};

describe('同じ番号: 画面の行が先・通信の行が後(保存)', () => {
  it('チャンク保存(インクリメンタル): 通信の行を1回だけ通し、読むと通信の版の1行になる', async () => {
    const state = buildCommentDedupeState('lv1', []);
    const a = mergeNewCommentsIncremental('lv1', state, [DOM]);
    expect(a.added).toHaveLength(1);
    const b = mergeNewCommentsIncremental('lv1', state, [NDGR]);
    expect(b.added).toHaveLength(1);
    // 2回目の通信・あとから来た画面の行は通さない
    expect(mergeNewCommentsIncremental('lv1', state, [{ ...NDGR, text: 'abc😀😀' }]).added).toHaveLength(0);
    expect(mergeNewCommentsIncremental('lv1', state, [DOM]).added).toHaveLength(0);

    const stored = [...a.added, ...b.added];
    // 読む側(画面の重複潰し)は通信の版
    const shown = normalizeStoredCommentEntries(stored).next;
    expect(shown).toHaveLength(1);
    expect(shown[0]).toMatchObject({ text: 'abc😀', vpos: 100, arrivalCapture: 'ndgr', capturedAt: NDGR.capturedAt, nickname: '画面の名前', avatarUrl: DOM.avatarUrl });
    expect(shown[0].ndgrUpgrade).toBeUndefined();

    // チャンクに書いて読む: 行は1つ・件数(index.total)も1
    const plan = planAppendRowsAsChunks('lv1', planMigrateMainToChunks('lv1', []).index, stored);
    const bag = { ...plan.writes, [chunkIndexKey('lv1')]: plan.index };
    expect(plan.index.total).toBe(1);
    const read = await readChunkedComments('lv1', commentsStorageKey('lv1'), getManyFrom(bag));
    expect(read.complete).toBe(true);
    expect(read.rows).toHaveLength(1);
    expect(read.rows[0]).toMatchObject({ id: a.added[0].id, text: 'abc😀', vpos: 100, arrivalCapture: 'ndgr', capturedAt: NDGR.capturedAt });

    // 読み直して作った状態でも、もう通さない
    const reseeded = buildCommentDedupeState('lv1', /** @type {any} */ (read.rows));
    expect(mergeNewCommentsIncremental('lv1', reseeded, [NDGR]).added).toHaveLength(0);
  });

  it('通信が先・画面が後なら1行(画面の行は捨てる)', () => {
    const state = buildCommentDedupeState('lv1', []);
    expect(mergeNewCommentsIncremental('lv1', state, [NDGR, DOM]).added).toHaveLength(1);
    expect(mergeNewCommentsIncremental('lv1', state, [DOM]).added).toHaveLength(0);
  });

  it('書き込み失敗の巻き戻し(undo)で、通信の行の鍵も外れる', () => {
    const state = buildCommentDedupeState('lv1', []);
    mergeNewCommentsIncremental('lv1', state, [DOM]);
    const b = mergeNewCommentsIncremental('lv1', state, [NDGR]);
    b.undo();
    expect(mergeNewCommentsIncremental('lv1', state, [NDGR]).added).toHaveLength(1);
  });

  it('全件保存(mergeNewComments): 本文が同じでも vpos と時刻を通信の方に直す(行は増えない)', () => {
    const first = mergeNewComments('lv1', [], [DOM]);
    const { next, added } = mergeNewComments('lv1', first.next, [{ ...NDGR, text: 'abc' }]);
    expect(added).toHaveLength(0);
    expect(next).toHaveLength(1);
    expect(next[0]).toMatchObject({ id: first.next[0].id, text: 'abc', vpos: 100, capturedAt: NDGR.capturedAt, nickname: '画面の名前' });
  });
});

describe('同じ番号: テール', () => {
  it('同じバッチに画面→通信が並ぶと、テールには通信の版の1行だけが入る', () => {
    const known = new Set();
    const { fresh, keys } = selectNewTailRows('lv1', [DOM, NDGR], known, 1);
    expect(fresh).toHaveLength(2);
    for (const k of keys) known.add(k);
    const tail = appendToTailWithNdgrUpgrades([], fresh);
    expect(tail).toHaveLength(1);
    expect(tail[0]).toMatchObject({ text: 'abc😀', vpos: 100, nickname: '画面の名前' });
    expect(countRecordRows(tail)).toBe(1);
    // 2回目の通信は通さない
    expect(selectNewTailRows('lv1', [NDGR], known, 2).fresh).toHaveLength(0);
  });

  it('通信→画面の順のバッチは1行', () => {
    expect(selectNewTailRows('lv1', [NDGR, DOM], new Set(), 1).fresh).toHaveLength(1);
  });

  it('画面の行が本体に畳み込まれた後の通信は、テールに印付きで入り、件数には数えない', () => {
    const known = new Set();
    for (const k of selectNewTailRows('lv1', [DOM], known, 1).keys) known.add(k);
    const r = selectNewTailRows('lv1', [NDGR], known, 2);
    expect(r.fresh).toHaveLength(1);
    const tail = appendToTailWithNdgrUpgrades([], r.fresh);
    expect(tail).toHaveLength(1);
    expect(countRecordRows(tail)).toBe(0);
  });

  it('畳み込み中にテールの行が通信の版へ直されたら、その行は印付きで残す(直しを落とさない)', () => {
    const domRow = { ...DOM };
    const tail = [domRow, { commentNo: '6', text: 'x' }];
    const foldRows = tail.slice(0, 1);
    const upgraded = appendToTailWithNdgrUpgrades(tail, [{ ...NDGR, ndgrUpgrade: true }]);
    const next = settleFoldedTail(upgraded, foldRows);
    expect(next).toHaveLength(2);
    expect(next[0]).toMatchObject({ text: 'abc😀', ndgrUpgrade: true });
    expect(countRecordRows(next)).toBe(1);
    // 直されていなければ従来どおり先頭を外すだけ
    expect(settleFoldedTail(tail, foldRows)).toEqual([{ commentNo: '6', text: 'x' }]);
  });

  it('直近の行(サマリ)では通信の行が画面の行を置き換え、二重に並ばない', () => {
    const ring = mergeFreshIntoRecentRing([{ ...DOM }], [{ ...NDGR, ndgrUpgrade: true }], 10);
    expect(ring).toHaveLength(1);
    expect(ring[0].text).toBe('abc😀');
  });
});

describe('同じ番号: 件数は画面ごとに変わらない', () => {
  it('本体に画面の行・テールに通信の行がある間も、畳み込み後も、記録・表示・書き出しが同じ1件', async () => {
    const lv = 'lv1';
    const state = buildCommentDedupeState(lv, []);
    const dom = mergeNewCommentsIncremental(lv, state, [DOM]).added;
    const plan = planAppendRowsAsChunks(lv, planMigrateMainToChunks(lv, []).index, dom);
    const known = new Set();
    for (const k of selectNewTailRows(lv, dom, known, 1).keys) known.add(k);
    const tail = appendToTailWithNdgrUpgrades([], selectNewTailRows(lv, [NDGR], known, 2).fresh);
    const bag = { ...plan.writes, [chunkIndexKey(lv)]: plan.index, [tailStorageKey(lv)]: tail };

    // 記録(content): 本体件数 + テールの記録行
    expect(plan.index.total + countRecordRows(tail)).toBe(1);
    // 書き出し・HTML レポート(全件読み)
    const all = await readAllCommentsForLive(lv, { readAllFromCommentDb: async () => null, getMany: getManyFrom(bag), nowMs: 1 });
    expect(all).toHaveLength(1);
    expect(all[0]).toMatchObject({ text: 'abc😀', vpos: 100 });
    expect(aggregateMarketingReport(/** @type {any} */ (all), lv).totalComments).toBe(1);
    // ポップアップ(本体＋テールを表示用に重ね、重複潰し)
    const body = (await readChunkedComments(lv, commentsStorageKey(lv), getManyFrom(bag))).rows;
    const shown = normalizeStoredCommentEntries(mergeTailRowsIntoDisplay(body, tail, { liveId: lv })).next;
    expect(shown).toHaveLength(1);
    expect(shown[0].text).toBe('abc😀');

    // 畳み込み: テールの通信の行を本体へ追記
    const up = mergeNewCommentsIncremental(lv, state, tail).added;
    expect(up).toHaveLength(1);
    expect(countRecordRows(up)).toBe(0);
    const plan2 = planAppendRowsAsChunks(lv, plan.index, up);
    expect(plan2.index.total).toBe(1);
    const bag2 = { ...plan.writes, ...plan2.writes, [chunkIndexKey(lv)]: plan2.index };
    const read2 = await readChunkedComments(lv, commentsStorageKey(lv), getManyFrom(bag2));
    expect(read2.rows).toHaveLength(1);
    expect(read2.rows[0]).toMatchObject({ text: 'abc😀', vpos: 100 });
    // 診断の母数(記録の床に使う)も1
    expect(accumulateSavedCommentsUidStats(aggregateSavedCommentsUidStats(dom), up).totalSaved).toBe(1);
  });

  it('印付きの行は、画面の行が見つからなくても読む側で1行として残る(消さない)', () => {
    const r = foldNdgrUpgradeRows([{ ...NDGR, ndgrUpgrade: true }]);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].ndgrUpgrade).toBeUndefined();
  });

  it('読む側の重ね合わせは、通信の行が先でも後でも通信の版(画面だけの名前・顔は残す)', () => {
    const a = mergeStoredCommentDedupeVariants({ ...NDGR, id: 'n' }, { ...DOM, id: 'd' });
    expect(a).toMatchObject({ id: 'n', text: 'abc😀', vpos: 100, nickname: '画面の名前', avatarUrl: DOM.avatarUrl });
    const b = mergeStoredCommentDedupeVariants({ ...DOM, id: 'd' }, { ...NDGR, id: 'n' });
    expect(b).toMatchObject({ id: 'd', text: 'abc😀', vpos: 100, capturedAt: NDGR.capturedAt });
  });

  it('テールの印付きの行は、画面の行が本体の見る範囲より前にあっても重なる(二重に並ばない)', () => {
    const body = [{ ...DOM, liveId: 'lv1' }];
    for (let i = 0; i < 200; i += 1) body.push({ commentNo: String(100 + i), text: `t${i}`, liveId: 'lv1' });
    const out = mergeTailRowsIntoDisplay(body, [{ ...NDGR, ndgrUpgrade: true }], { liveId: 'lv1' });
    expect(out).toHaveLength(201);
    expect(out[0].text).toBe('abc😀');
  });
});

describe('countableRowsOfPart(増えたチャンクだけから件数を数える)', () => {
  const dom = { commentNo: '7', text: 'こんにちは', userId: 'u1' };
  const upgrade = { ...dom, vpos: 100, ndgrUpgrade: true };
  it('同じ部分に画面の行があれば1行に畳み、別のチャンクにあるなら数えない', () => {
    expect(countableRowsOfPart([dom, upgrade])).toHaveLength(1);
    expect(countableRowsOfPart([upgrade, { ...dom, commentNo: '8' }]).map((r) => r.commentNo)).toEqual(['8']);
  });
  it('番号の無い印付きの行は、番号の無い画面の行があっても数えない', () => {
    expect(countableRowsOfPart([{ ...dom, commentNo: '' }, { ...upgrade, commentNo: '' }])).toHaveLength(1);
  });
  it('前のチャンクの画面の行に人の ID が無かったときは、あとの印付きの行を1件だけ数える', () => {
    const held = new Set();
    countableRowsOfPart([{ ...dom, userId: '' }], held);
    expect(countableRowsOfPart([upgrade], held)).toMatchObject([{ commentNo: '7', userId: 'u1' }]);
    expect(countableRowsOfPart([upgrade], held)).toEqual([]);
  });
  it('前のチャンクの画面の行に本文が無かったとき(絵文字だけ等)も、あとの印付きの行を1件だけ数える', () => {
    const held = new Set();
    countableRowsOfPart([{ ...dom, text: '' }], held);
    expect(countableRowsOfPart([upgrade], held)).toHaveLength(1);
    expect(countableRowsOfPart([upgrade], held)).toEqual([]);
  });
});
