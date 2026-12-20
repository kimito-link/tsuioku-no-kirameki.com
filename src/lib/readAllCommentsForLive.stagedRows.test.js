import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { readAllCommentsForLive, readCommentsForExport } from './readAllCommentsForLive.js';
import { parkRowsForCapturedLive } from './persistRowLiveIdRoute.js';
import { swBackfillStagedKey } from './swBackfillStaging.js';
import { foldSwBackfillStagingOnce } from './swBackfillStagingFold.js';
import { commentsStorageKey } from './storageKeys.js';
import { tailStorageKey } from './commentTailBuffer.js';

/**
 * 取り置き(nls_swbf_staged_<lv>)の行は、その配信のページを開いたタブが記録へ畳み込むまで記録に無い。
 * ch… のタブが次の枠へ移ると前の枠のページは開かれないので、書き出し・HTML レポートに永久に出なかった。
 * 読む側(書き出し・レポート)は取り置きも【読むだけ】で足す(書かない=記録の書き手は記録中のタブだけ)。
 */

const LVA = 'lva100';
const NOW = 1_700_000_000_000;

/** chrome.storage.local の代わり。読み(getMany)と書き(set/remove)の回数を数える。 */
function memoryStorage() {
  /** @type {Map<string, unknown>} */
  const bag = new Map();
  const clone = (/** @type {unknown} */ v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
  const io = { writes: 0 };
  return {
    bag,
    io,
    get: async (/** @type {string} */ key) => clone(bag.get(key)),
    set: async (/** @type {string} */ key, /** @type {unknown} */ value) => {
      io.writes += 1;
      bag.set(key, clone(value));
    },
    remove: async (/** @type {string} */ key) => {
      io.writes += 1;
      bag.delete(key);
    },
    /** 読む側に渡す getMany(読むだけ) */
    getMany: async (/** @type {string[]} */ keys) => {
      /** @type {Record<string, unknown>} */
      const out = {};
      for (const k of keys) if (bag.has(k)) out[k] = clone(bag.get(k));
      return out;
    }
  };
}

/** @param {number} no */
function row(no) {
  return { commentNo: String(no), text: `lvA のコメント${no}`, userId: `u${no}`, liveId: LVA, capturedAt: NOW - 600_000 + no };
}

/** @param {unknown[]} rows */
function commentNos(rows) {
  return rows.map((r) => String(/** @type {any} */ (r).commentNo)).sort((a, b) => Number(a) - Number(b));
}

/** @param {ReturnType<typeof memoryStorage>} storage */
function readers(storage) {
  const deps = { readAllFromCommentDb: async () => null, getMany: storage.getMany, nowMs: NOW };
  return {
    all: () => readAllCommentsForLive(LVA, deps),
    exp: () => readCommentsForExport(LVA, deps)
  };
}

describe('取り置きの行は、その配信のタブが無くても書き出し・レポートに出る(1回だけ)', () => {
  it('配信を移った直後に取り置いた行(#1534)が、lvA のタブ無しで読む側に出る', async () => {
    const storage = memoryStorage();
    storage.bag.set(commentsStorageKey(LVA), [row(1), row(2)]);
    await parkRowsForCapturedLive({ lid: LVA, rows: [row(3), row(4)], storageKey: swBackfillStagedKey(LVA), storage, now: NOW });
    const writesBefore = storage.io.writes;
    const { all, exp } = readers(storage);
    expect(commentNos(await all())).toEqual(['1', '2', '3', '4']);
    expect(commentNos(await exp())).toEqual(['1', '2', '3', '4']);
    // 読む側は書かない(取り置きも記録もそのまま)
    expect(storage.io.writes).toBe(writesBefore);
    expect(/** @type {any} */ (storage.bag.get(swBackfillStagedKey(LVA))).rows).toHaveLength(2);
  });

  it('取り置きが記録の古い行と重なっても(SW の遡り取得)二重に数えない・テールとも重ねない', async () => {
    const storage = memoryStorage();
    const main = Array.from({ length: 3000 }, (_, i) => row(i + 1));
    storage.bag.set(commentsStorageKey(LVA), main);
    storage.bag.set(tailStorageKey(LVA), [row(3001)]);
    await parkRowsForCapturedLive({
      lid: LVA,
      rows: [row(1), row(2), row(5), row(3001), row(3002)],
      storageKey: swBackfillStagedKey(LVA),
      storage,
      now: NOW
    });
    const { all, exp } = readers(storage);
    for (const out of [await all(), await exp()]) {
      const nos = commentNos(out);
      expect(nos).toHaveLength(3002);
      expect(new Set(nos).size).toBe(3002);
      expect(nos.at(-1)).toBe('3002');
    }
  });

  it('IndexedDB の記録から読む場合も取り置きを足す', async () => {
    const storage = memoryStorage();
    await parkRowsForCapturedLive({ lid: LVA, rows: [row(2), row(3)], storageKey: swBackfillStagedKey(LVA), storage, now: NOW });
    const out = await readAllCommentsForLive(LVA, {
      readAllFromCommentDb: async () => [row(1), row(2)],
      getMany: storage.getMany,
      nowMs: NOW
    });
    expect(commentNos(out)).toEqual(['1', '2', '3']);
  });

  it('lvA のタブが記録中(畳み込みの最中)に読んでも1回だけ・読む側は畳み込まない(二重に畳まない)', async () => {
    const storage = memoryStorage();
    storage.bag.set(commentsStorageKey(LVA), [row(1)]);
    await parkRowsForCapturedLive({ lid: LVA, rows: [row(2), row(3)], storageKey: swBackfillStagedKey(LVA), storage, now: NOW });
    const { all, exp } = readers(storage);
    /** @type {unknown[]} */
    let pending = [];
    /** @type {unknown[][]} */
    const duringFold = [];
    let readerWrites = -1;
    const result = await foldSwBackfillStagingOnce({
      lid: LVA,
      storage,
      storageKey: swBackfillStagedKey(LVA),
      persistRows: (rows) => {
        pending = rows;
        return true;
      },
      flush: async () => {
        // 記録中のタブが記録へ書いた直後・取り置きを消す前(記録と取り置きの両方に同じ行がある瞬間)
        const list = /** @type {any[]} */ (storage.bag.get(commentsStorageKey(LVA)));
        storage.bag.set(commentsStorageKey(LVA), list.concat(pending));
        const w = storage.io.writes;
        duringFold.push(await all(), await exp());
        readerWrites = storage.io.writes - w;
      }
    });
    expect(result.outcome).toBe('done');
    expect(readerWrites).toBe(0);
    for (const out of duringFold) expect(commentNos(out)).toEqual(['1', '2', '3']);
    // 畳み込みは記録中のタブの1回だけ(記録に1回ずつ・取り置きは消えた)
    expect(commentNos(/** @type {any[]} */ (storage.bag.get(commentsStorageKey(LVA))))).toEqual(['1', '2', '3']);
    expect(storage.bag.has(swBackfillStagedKey(LVA))).toBe(false);
    expect(commentNos(await all())).toEqual(['1', '2', '3']);
    expect(commentNos(await exp())).toEqual(['1', '2', '3']);
  });

  it('popup の全件読み(HTML レポート・過去の配信)は共有の読み(取り置きを足す側)を通る', () => {
    const src = readFileSync(new URL('../extension/popup-entry.js', import.meta.url), 'utf8');
    const start = src.indexOf('async function readAllCommentsForLive(lv)');
    expect(start).toBeGreaterThan(0);
    const body = src.slice(start, src.indexOf('\n}\n', start));
    expect(body).toContain('readAllCommentsForLiveShared(lv,');
    expect(body).not.toContain('readChunkedComments(');
  });
});
