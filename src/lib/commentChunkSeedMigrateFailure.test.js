import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  chunkIndexKey,
  chunkMigratedKey,
  chunkStorageKey,
  migrateMainToChunksForSeed,
  planAppendRowsAsChunks,
  readChunkedComments
} from './commentChunkStore.js';

/**
 * 記録の開始(テールの seed)で、まだチャンクになっていない配信をチャンクへ移す set が
 * 容量切れなどで失敗したときの扱い(時間切れ以外の失敗)。
 * 以前は投げて seed ごと失敗し、そのとき届いていた束がどこにも入らずに消えた。
 */

const TIMED_OUT = Symbol('timed out');
const isTimeout = (/** @type {unknown} */ err) => err === TIMED_OUT;
/** content-entry の seedTailFromMain と同じ1回の set(index・移行済みの印・チャンク本体)。 */
const writerFor = (st, lv) => (/** @type {any} */ plan) =>
  st.set({ ...plan.writes, [chunkIndexKey(lv)]: plan.index, [chunkMigratedKey(lv)]: true });

/** chrome.storage.local 相当。failSet のあいだ set は Chrome と同じ文言で reject する(何も書かない)。 */
function fakeStorage(initial = {}) {
  /** @type {Map<string, unknown>} */
  const data = new Map(Object.entries(initial));
  const st = {
    data,
    failSet: /** @type {false|'quota'|'lastError'|'timeout'} */ (false),
    /** @param {Record<string, unknown>} items */
    async set(items) {
      if (st.failSet === 'quota') throw new Error('Resource::kQuotaBytes quota exceeded');
      if (st.failSet === 'lastError') throw new Error('QUOTA_BYTES quota exceeded');
      if (st.failSet === 'timeout') throw TIMED_OUT;
      for (const [k, v] of Object.entries(items)) data.set(k, structuredClone(v));
    },
    /** @param {string[]} keys */
    async getMany(keys) {
      /** @type {Record<string, unknown>} */
      const out = {};
      for (const k of keys) if (data.has(k)) out[k] = structuredClone(data.get(k));
      return out;
    }
  };
  return st;
}

/** createCommentEntry(commentRecord.js)が保存する形の行。 */
function row(lv, no) {
  return {
    id: `id${no}`,
    liveId: lv,
    commentNo: String(no),
    text: `コメント${no}`,
    userId: no % 2 ? `${10000 + no}` : null,
    ...(no % 2 ? {} : { nickname: '匿名', is184: true }),
    vpos: no * 100,
    capturedAt: 1766550000000 + no * 1000,
    arrivalCapture: 'ndgr'
  };
}

describe('記録の開始でチャンクへ移す set が失敗しても、コメントを失わない', () => {
  it('新しい配信: 容量切れでも投げず、手元の空の index で続け、戻った後の追記がすべて読める', async () => {
    const lv = 'lv351700001';
    const st = fakeStorage();
    st.failSet = 'quota';
    const r = await migrateMainToChunksForSeed(lv, [], writerFor(st, lv), isTimeout);
    expect(r.chunkMode).toBe(true);
    expect(r.error).toBeInstanceOf(Error);
    expect(st.data.size).toBe(0);
    // 保存が戻った後の最初の畳み込み(persistCommentRowsImpl と同じく index とチャンクを1回の set で書く)。
    st.failSet = false;
    const rows = [1, 2, 3].map((n) => row(lv, n));
    const plan = planAppendRowsAsChunks(lv, r.index, rows);
    await st.set({ ...plan.writes, [chunkIndexKey(lv)]: plan.index });
    const read = await readChunkedComments(lv, `nls_comments_${lv}`, st.getMany);
    expect(read.complete).toBe(true);
    expect(read.rows.map((x) => /** @type {any} */ (x).commentNo)).toEqual(['1', '2', '3']);
  });

  it('runtime.lastError の文言(QUOTA_BYTES)でも同じ', async () => {
    const st = fakeStorage();
    st.failSet = 'lastError';
    const r = await migrateMainToChunksForSeed('lv351700002', [], writerFor(st, 'lv351700002'), isTimeout);
    expect(r).toMatchObject({ chunkMode: true });
  });

  it('古い形の記録がある配信: 投げず、書けていないチャンクを指す index を作らず、元の行が読めるまま', async () => {
    const lv = 'lv351700003';
    const mainKey = `nls_comments_${lv}`;
    const main = Array.from({ length: 1500 }, (_, i) => row(lv, i + 1));
    const st = fakeStorage({ [mainKey]: main });
    st.failSet = 'quota';
    const r = await migrateMainToChunksForSeed(lv, main, writerFor(st, lv), isTimeout);
    expect(r.chunkMode).toBe(false);
    expect(r.index).toBeNull();
    expect(st.data.has(chunkIndexKey(lv))).toBe(false);
    st.failSet = false;
    const read = await readChunkedComments(lv, mainKey, st.getMany);
    expect(read.fromChunks).toBe(false);
    expect(read.rows).toHaveLength(1500);
    // 次の seed では移し直せる。
    const again = await migrateMainToChunksForSeed(lv, main, writerFor(st, lv), isTimeout);
    expect(again.chunkMode).toBe(true);
    const after = await readChunkedComments(lv, mainKey, st.getMany);
    expect(after).toMatchObject({ fromChunks: true, complete: true });
    expect(after.rows).toHaveLength(1500);
    expect(st.data.has(chunkStorageKey(lv, 1))).toBe(true);
    expect(st.data.get(chunkMigratedKey(lv))).toBe(true);
  });

  it('時間切れは今までどおり投げる(呼び出し側の時間切れの扱いに任せる)', async () => {
    const st = fakeStorage();
    st.failSet = 'timeout';
    await expect(migrateMainToChunksForSeed('lv351700004', [], writerFor(st, 'lv351700004'), isTimeout)).rejects.toBe(TIMED_OUT);
  });

  it('書けたときは index・移行済みの印・チャンクを1回で書く', async () => {
    const lv = 'lv351700005';
    const main = [1, 2].map((n) => row(lv, n));
    const st = fakeStorage();
    const r = await migrateMainToChunksForSeed(lv, main, writerFor(st, lv), isTimeout);
    expect(r).toMatchObject({ chunkMode: true, error: null });
    expect(st.data.get(chunkIndexKey(lv))).toEqual(r.index);
    expect(st.data.get(chunkStorageKey(lv, 0))).toHaveLength(2);
  });
});

describe('配線: 記録の開始(seedTailFromMain)はこの決まりで移す', () => {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
  const src = readFileSync(path.join(root, 'src', 'extension', 'content-entry.js'), 'utf8').replace(/\r\n/g, '\n');
  const start = src.indexOf('async function seedTailFromMain(');
  const body = src.slice(start, src.indexOf('\n}\n', start));
  it('未移行の分岐は migrateMainToChunksForSeed を使い、結果どおりにチャンク運用を決める', () => {
    expect(start).toBeGreaterThan(-1);
    expect(body).toContain('migrateMainToChunksForSeed(lid, main,');
    expect(body).toContain('liveChunkMigrated = moved.chunkMode;');
    // 書けなかったことは今までどおり保存失敗の印(KEY_STORAGE_WRITE_ERROR)に出す。
    expect(body).toContain("reportSilentErrorToStorage('chunkMigrate', moved.error)");
  });
  it('移す set を生のまま await しない(失敗で seed ごと投げない)', () => {
    expect(body).not.toMatch(/planMigrateMainToChunks\(lid, main\)/);
  });
});
