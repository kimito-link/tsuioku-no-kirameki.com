import { describe, it, expect, beforeEach } from 'vitest';
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import {
  COMMENT_DB_NAME,
  COMMENT_DB_STORE,
  COMMENT_DB_VERSION,
  COMMENT_DB_INDEX_BY_LIVE,
  COMMENT_DB_INDEX_BY_DKEY,
  openCommentDb,
  normalizeDbRecord,
  appendCommentsToDb,
  countCommentsForLive,
  readAllCommentsForLive,
  readRecentCommentsForLive,
  clearCommentsForLive,
  readRecentCommentsWithCountForLive,
  readCommentsForLiveAfterId,
  readNewerCommentDbRowsForLive,
  extendRowsWithNewerCommentDbRows,
  rowsFromSessionCommentCacheHit
} from './commentDb.js';
import { buildDedupeKey } from './commentRecord.js';

// 各テストで DB を作り直す（fake-indexeddb をリセット）。
beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
});

/** dkey 付きの row を作る（content 側が buildDedupeKey で付与する想定を再現）。 */
const withKey = (liveId, row) => ({
  ...row,
  dkey: buildDedupeKey(liveId, {
    commentNo: row.commentNo,
    text: row.text,
    capturedAt: row.capturedAt,
    userId: row.userId
  })
});

describe('commentDb スキーマ定数（background.js ミラーの drift 検知）', () => {
  it('リテラル値が固定されている', () => {
    expect(COMMENT_DB_NAME).toBe('nls_comment_db_v1');
    expect(COMMENT_DB_STORE).toBe('comments');
    expect(COMMENT_DB_VERSION).toBe(1);
    expect(COMMENT_DB_INDEX_BY_LIVE).toBe('byLive');
    expect(COMMENT_DB_INDEX_BY_DKEY).toBe('byDkey');
  });
});

describe('normalizeDbRecord', () => {
  it('text/dkey が揃っていれば正規化、欠けていれば null', () => {
    expect(normalizeDbRecord('lv1', { text: 'a', dkey: 'k1' })).toMatchObject({
      liveId: 'lv1',
      dkey: 'k1',
      text: 'a'
    });
    expect(normalizeDbRecord('lv1', { text: '   ', dkey: 'k1' })).toBeNull();
    expect(normalizeDbRecord('lv1', { text: 'a', dkey: '' })).toBeNull();
    expect(normalizeDbRecord('', { text: 'a', dkey: 'k1' })).toBeNull();
  });

  it('任意フィールドは存在するものだけ載る', () => {
    const rec = normalizeDbRecord('LV2', {
      text: 'x',
      dkey: 'k',
      userId: 123,
      nickname: 'n',
      avatarUrl: 'https://e/a.png',
      vpos: 10,
      is184: true,
      selfPosted: true
    });
    expect(rec.liveId).toBe('lv2');
    expect(rec.userId).toBe('123');
    expect(rec.nickname).toBe('n');
    expect(rec.avatarUrl).toBe('https://e/a.png');
    expect(rec.vpos).toBe(10);
    expect(rec.is184).toBe(true);
    expect(rec.selfPosted).toBe(true);
  });
});

describe('appendCommentsToDb + count/read', () => {
  it('新規だけ追記し、dkey 重複（既存・バッチ内）は弾く', async () => {
    const db = await openCommentDb();
    const lv = 'lv100';
    const batch1 = [
      withKey(lv, { commentNo: '1', text: 'a', userId: 'u1' }),
      withKey(lv, { commentNo: '2', text: 'b', userId: 'u2' })
    ];
    const r1 = await appendCommentsToDb(db, lv, batch1);
    expect(r1.added).toBe(2);
    expect(await countCommentsForLive(db, lv)).toBe(2);

    // 2 回目: 1 は既存、3 は新規、バッチ内に 3 を2件（重複）。
    const batch2 = [
      withKey(lv, { commentNo: '1', text: 'a', userId: 'u1' }),
      withKey(lv, { commentNo: '3', text: 'c', userId: 'u3' }),
      withKey(lv, { commentNo: '3', text: 'c', userId: 'u3' })
    ];
    const r2 = await appendCommentsToDb(db, lv, batch2);
    expect(r2.added).toBe(1);
    expect(await countCommentsForLive(db, lv)).toBe(3);

    const all = await readAllCommentsForLive(db, lv);
    expect(all.map((r) => r.commentNo)).toEqual(['1', '2', '3']);
    db.close();
  });

  it('別 liveId は混ざらない（byLive index で分離）', async () => {
    const db = await openCommentDb();
    await appendCommentsToDb(db, 'lvA', [withKey('lvA', { commentNo: '1', text: 'a' })]);
    await appendCommentsToDb(db, 'lvB', [
      withKey('lvB', { commentNo: '1', text: 'a' }),
      withKey('lvB', { commentNo: '2', text: 'b' })
    ]);
    expect(await countCommentsForLive(db, 'lvA')).toBe(1);
    expect(await countCommentsForLive(db, 'lvB')).toBe(2);
    db.close();
  });

  it('readRecentCommentsForLive は末尾 n 件を古い→新しい順で返す', async () => {
    const db = await openCommentDb();
    const lv = 'lv200';
    const rows = [];
    for (let i = 1; i <= 10; i += 1) {
      rows.push(withKey(lv, { commentNo: String(i), text: `t${i}`, userId: 'u' }));
    }
    await appendCommentsToDb(db, lv, rows);
    const recent = await readRecentCommentsForLive(db, lv, 3);
    expect(recent.map((r) => r.commentNo)).toEqual(['8', '9', '10']);
    db.close();
  });

  it('readRecentCommentsWithCountForLive は件数と末尾 n 件を一緒に返す(n 以下なら全件と同じ)', async () => {
    const db = await openCommentDb();
    const lv = 'lv201';
    const rows = [];
    for (let i = 1; i <= 10; i += 1) {
      rows.push(withKey(lv, { commentNo: String(i), text: `t${i}`, userId: 'u' }));
    }
    await appendCommentsToDb(db, lv, rows);
    await appendCommentsToDb(db, 'lvOther', [withKey('lvOther', { commentNo: '1', text: 'x' })]);
    const r3 = await readRecentCommentsWithCountForLive(db, lv, 3);
    expect(r3.total).toBe(10);
    expect(r3.rows.map((r) => r.commentNo)).toEqual(['8', '9', '10']);
    const rAll = await readRecentCommentsWithCountForLive(db, lv, 50);
    expect(rAll.total).toBe(10);
    expect(rAll.rows).toEqual(await readAllCommentsForLive(db, lv));
    const r0 = await readRecentCommentsWithCountForLive(db, 'lvNone', 3);
    expect(r0).toEqual({ total: 0, rows: [] });
    db.close();
  });

  it('clearCommentsForLive で当該 live だけ消える', async () => {
    const db = await openCommentDb();
    await appendCommentsToDb(db, 'lvX', [
      withKey('lvX', { commentNo: '1', text: 'a' }),
      withKey('lvX', { commentNo: '2', text: 'b' })
    ]);
    await appendCommentsToDb(db, 'lvY', [withKey('lvY', { commentNo: '1', text: 'a' })]);
    const del = await clearCommentsForLive(db, 'lvX');
    expect(del.deleted).toBe(2);
    expect(await countCommentsForLive(db, 'lvX')).toBe(0);
    expect(await countCommentsForLive(db, 'lvY')).toBe(1);
    db.close();
  });

  it('184 匿名・同秒・別ユーザーは別 dkey なので両方残る', async () => {
    const db = await openCommentDb();
    const lv = 'lv300';
    const cap = 1_700_000_000_000;
    await appendCommentsToDb(db, lv, [
      withKey(lv, { text: '8888', userId: 'a1', capturedAt: cap }),
      withKey(lv, { text: '8888', userId: 'a2', capturedAt: cap }),
      withKey(lv, { text: '8888', userId: 'a1', capturedAt: cap }) // a1 重複
    ]);
    expect(await countCommentsForLive(db, lv)).toBe(2);
    db.close();
  });
});

describe('使い回す全件の続きだけ読んで足す(2026-12-05・横の欄の大きな記録)', () => {
  it('続きだけ足した結果は、全件の読み直しと同じ行・同じ順(別の配信の行は入らない)', async () => {
    const db = await openCommentDb();
    const lv = 'lv700';
    await appendCommentsToDb(db, lv, [1, 2, 3].map((n) => withKey(lv, { commentNo: String(n), text: `t${n}`, userId: 'u1' })));
    const cached = await readAllCommentsForLive(db, lv);
    await appendCommentsToDb(db, 'lv701', [withKey('lv701', { commentNo: '9', text: 'other' })]);
    await appendCommentsToDb(db, lv, [4, 5].map((n) => withKey(lv, { commentNo: String(n), text: `t${n}`, userId: 'u2' })));
    const total = await countCommentsForLive(db, lv);
    const got = await extendRowsWithNewerCommentDbRows({ rows: cached, total, readAfter: (id) => readCommentsForLiveAfterId(db, lv, id) });
    const want = await readAllCommentsForLive(db, lv);
    expect(got).toEqual(want);
    expect(got.slice(0, 3)).toEqual(cached);
    // 開いて閉じる版も同じ
    const maxId = Math.max(...cached.map((r) => Number(r.id)));
    expect(await readNewerCommentDbRowsForLive(lv, maxId)).toEqual(want.slice(3));
    db.close();
  });

  it('全件を持っている・id が無い・読めないときは、渡した行をそのまま返す', async () => {
    const rows = [{ id: 1 }, { id: 2 }];
    let calls = 0;
    const readAfter = async () => { calls += 1; return [{ id: 3 }]; };
    expect(await extendRowsWithNewerCommentDbRows({ rows, total: 2, readAfter })).toBe(rows);
    expect(await extendRowsWithNewerCommentDbRows({ rows: [{ x: 1 }], total: 5, readAfter })).toEqual([{ x: 1 }]);
    expect(calls).toBe(0);
    expect(await extendRowsWithNewerCommentDbRows({ rows, total: 3, readAfter: async () => { throw new Error('x'); } })).toBe(rows);
    expect(await extendRowsWithNewerCommentDbRows({ rows, total: 3, readAfter })).toEqual([{ id: 1 }, { id: 2 }, { id: 3 }]);
  });
});

describe('開き直したときの写し(session)が当たっても、写しより新しい行を落とさない(2026-12-13)', () => {
  it('写しを取ったあとに増えた行も描く行に入る(全件の読み直しと同じ行・同じ順)', async () => {
    const db = await openCommentDb();
    const lv = 'lv800';
    await appendCommentsToDb(db, lv, [1, 2, 3, 4].map((n) => withKey(lv, { commentNo: String(n), text: `t${n}`, userId: 'u1' })));
    // 横の欄を閉じる前に session へ写した全件(4件)
    const sessionRows = structuredClone(await readAllCommentsForLive(db, lv));
    // 閉じているあいだに1件増えた。写しは 4/5=80% なので「新しい」と判定されて使われる
    await appendCommentsToDb(db, lv, [withKey(lv, { commentNo: '5', text: 't5', userId: 'u2' })]);
    const total = await countCommentsForLive(db, lv);
    let fullReads = 0;
    const got = await rowsFromSessionCommentCacheHit({
      sessionRows,
      idbMode: true,
      total,
      readAfter: (id) => readCommentsForLiveAfterId(db, lv, id),
      readAll: async () => { fullReads += 1; return readAllCommentsForLive(db, lv); }
    });
    expect(got).toEqual(await readAllCommentsForLive(db, lv));
    expect(got.map((r) => r.text)).toEqual(['t1', 't2', 't3', 't4', 't5']);
    expect(fullReads).toBe(0); // 写しの続きだけ読む(全件は読み直さない)
    db.close();
  });

  it('写しが無ければ全件を読む・IndexedDB でない記録は写しをそのまま使う', async () => {
    const readAll = async () => [{ id: 9 }];
    const readAfter = async () => [{ id: 3 }];
    expect(await rowsFromSessionCommentCacheHit({ sessionRows: null, idbMode: true, total: 3, readAfter, readAll })).toEqual([{ id: 9 }]);
    expect(await rowsFromSessionCommentCacheHit({ sessionRows: [], idbMode: true, total: 3, readAfter, readAll })).toEqual([{ id: 9 }]);
    const rows = [{ id: 1 }, { id: 2 }];
    expect(await rowsFromSessionCommentCacheHit({ sessionRows: rows, idbMode: false, total: 3, readAfter, readAll })).toBe(rows);
  });
});

// ─────────────────────────────────────────────────────────────────────────────
// 2026-12-14: 写し(session)が当たったときの描く行を、境い目ごとに確かめる。
//   「写しの続きだけ読んで足す」が、どこで写しを取っても全件の読み直しと同じ行になり、
//   読めない・数が分からないときも手元の行を落とさないことを固定する(動作は変えていない)。
// ─────────────────────────────────────────────────────────────────────────────
describe('rowsFromSessionCommentCacheHit: 写しの続きを足しても消えない・二重にならない', () => {
  it('★どの時点で写しを取っても、続きを足した行は全件の読み直しと同じ(id が重ならない)', async () => {
    const db = await openCommentDb();
    const lv = 'lv810';
    await appendCommentsToDb(db, lv, Array.from({ length: 8 }, (_, i) => withKey(lv, { commentNo: String(i + 1), text: `t${i + 1}`, userId: 'u1' })));
    const all = await readAllCommentsForLive(db, lv);
    for (let k = 1; k <= all.length; k += 1) {
      let fullReads = 0;
      const got = await rowsFromSessionCommentCacheHit({
        sessionRows: structuredClone(all.slice(0, k)),
        idbMode: true,
        total: all.length,
        readAfter: (id) => readCommentsForLiveAfterId(db, lv, id),
        readAll: async () => { fullReads += 1; return all; }
      });
      expect(got, `k=${k}`).toEqual(all);
      expect(new Set(got.map((r) => r.id)).size, `k=${k}`).toBe(all.length);
      expect(fullReads, `k=${k}`).toBe(0);
    }
    db.close();
  });

  it('同じ写しで2回描いても同じ行(読み直しのたびに増えたり重なったりしない)', async () => {
    const db = await openCommentDb();
    const lv = 'lv811';
    await appendCommentsToDb(db, lv, [1, 2, 3].map((n) => withKey(lv, { commentNo: String(n), text: `t${n}` })));
    const sessionRows = structuredClone((await readAllCommentsForLive(db, lv)).slice(0, 2));
    const args = {
      sessionRows,
      idbMode: true,
      total: 3,
      readAfter: (id) => readCommentsForLiveAfterId(db, lv, id),
      readAll: async () => null
    };
    const first = await rowsFromSessionCommentCacheHit(args);
    const second = await rowsFromSessionCommentCacheHit(args);
    expect(second).toEqual(first);
    expect(first.map((r) => r.text)).toEqual(['t1', 't2', 't3']);
    expect(sessionRows).toHaveLength(2); // 渡した写しは書き換えない
    db.close();
  });

  it('写しが今の件数と同じなら、続きを読まずに写しそのものを返す', async () => {
    let reads = 0;
    const rows = [{ id: 1 }, { id: 2 }];
    const got = await rowsFromSessionCommentCacheHit({
      sessionRows: rows,
      idbMode: true,
      total: 2,
      readAfter: async () => { reads += 1; return [{ id: 3 }]; },
      readAll: async () => { reads += 1; return []; }
    });
    expect(got).toBe(rows);
    expect(reads).toBe(0);
  });

  it('今の件数が分からない(null・数でない)ときは、写しをそのまま使い続きを読まない', async () => {
    const rows = [{ id: 1 }];
    for (const total of [null, undefined, Number.NaN, 'abc']) {
      let reads = 0;
      const got = await rowsFromSessionCommentCacheHit({
        sessionRows: rows,
        idbMode: true,
        total: /** @type {any} */ (total),
        readAfter: async () => { reads += 1; return [{ id: 2 }]; },
        readAll: async () => { reads += 1; return []; }
      });
      expect(got, String(total)).toBe(rows);
      expect(reads, String(total)).toBe(0);
    }
  });

  it('★続きが読めない(失敗・空・配列でない)ときも、写しの行は1行も落とさない', async () => {
    const rows = [{ id: 1, text: 'a' }, { id: 2, text: 'b' }];
    const readers = [
      async () => { throw new Error('idb closed'); },
      async () => [],
      async () => /** @type {any} */ (null),
      async () => /** @type {any} */ ({ id: 3 })
    ];
    for (const readAfter of readers) {
      let fullReads = 0;
      const got = await rowsFromSessionCommentCacheHit({
        sessionRows: rows,
        idbMode: true,
        total: 5,
        readAfter,
        readAll: async () => { fullReads += 1; return []; }
      });
      expect(got).toBe(rows);
      expect(fullReads).toBe(0);
    }
  });

  it('写しの行に数の id が無いときは、続きを読まず写しをそのまま使う(どこから先か分からないので足さない)', async () => {
    let reads = 0;
    const rows = [{ id: 'nls_tail_lv1_0' }, { text: 'no id' }];
    const got = await rowsFromSessionCommentCacheHit({
      sessionRows: rows,
      idbMode: true,
      total: 10,
      readAfter: async () => { reads += 1; return [{ id: 99 }]; },
      readAll: async () => []
    });
    expect(got).toBe(rows);
    expect(reads).toBe(0);
  });

  it('★写しの id が並んでいなくても、いちばん大きい id の先だけを読む(写しにある行を二重に足さない)', async () => {
    /** @type {number[]} */
    const asked = [];
    const got = await rowsFromSessionCommentCacheHit({
      sessionRows: [{ id: 3 }, { id: 1 }, { id: 2 }],
      idbMode: true,
      total: 4,
      readAfter: async (afterId) => { asked.push(afterId); return [{ id: 4 }]; },
      readAll: async () => []
    });
    expect(asked).toEqual([3]);
    expect(got.map((r) => /** @type {any} */ (r).id)).toEqual([3, 1, 2, 4]);
  });

  it('写しが配列でなければ(壊れた写し)全件を読む', async () => {
    let fullReads = 0;
    const got = await rowsFromSessionCommentCacheHit({
      sessionRows: /** @type {any} */ ({ 0: { id: 1 }, length: 1 }),
      idbMode: false,
      total: 1,
      readAfter: async () => [],
      readAll: async () => { fullReads += 1; return [{ id: 7 }]; }
    });
    expect(got).toEqual([{ id: 7 }]);
    expect(fullReads).toBe(1);
  });
});
