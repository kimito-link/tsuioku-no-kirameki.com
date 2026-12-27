/**
 * 【層】L0 判定層(I/O は get の注入だけ)
 * 【この箱に入るもの】記録の小分け(nls_cchunk_<lv>_<番号>)のうち、前に読んだ物を使い回す読み口
 * 【この箱に入らないもの】小分けを1本に並べる処理(commentChunkStore.js の readChunkedComments)・横の欄の使い回し(heavyChunkReadReuse.js)
 * 【書けるstorageキー】なし
 *
 * ■ なぜ要るか(2026-12-27)
 *   コメビュは1分ごとに小分けを全部読み直していた。小分けは後ろに増えるだけで書き直さないので、
 *   長い配信ほど、変わっていない行を毎分 storage から写し直す量が増え続けた。
 */
import { chunkIndexKey, chunkKeysFromIndex, isChunkIndex } from './commentChunkStore.js';

/** 配信1つぶんだけ持つ。配信が替わる・記録が消される(件数が減る、小分けが無くなる)と捨てる。 */
export function createChunkReuse() {
  let heldLv = '';
  let heldTotal = 0;
  /** @type {Map<string, unknown[]>} */
  const held = new Map();

  /** @param {string} lv @param {any} index */
  const checkIndex = (lv, index) => {
    if (!isChunkIndex(index, lv)) {
      held.clear();
      heldTotal = 0;
      return;
    }
    const alive = new Set(chunkKeysFromIndex(lv, index));
    const total = Number(index.total) || 0;
    if (total < heldTotal || [...held.keys()].some((k) => !alive.has(k))) held.clear();
    heldTotal = total;
  };

  /**
   * readChunkedComments に渡す getMany を作る。
   * @param {string} liveId
   * @param {(keys: string[]) => Promise<Record<string, unknown>>} get
   * @returns {(keys: string[]) => Promise<Record<string, unknown>>}
   */
  return (liveId, get) => async (keys) => {
    const lv = String(liveId || '').trim().toLowerCase();
    if (lv !== heldLv) {
      held.clear();
      heldTotal = 0;
      heldLv = lv;
    }
    const idxKey = chunkIndexKey(lv);
    /** @type {Record<string, unknown>} */
    const out = {};
    const missing = [];
    for (const k of keys) {
      const rows = held.get(k);
      if (rows) out[k] = rows;
      else missing.push(k);
    }
    if (!missing.length) return out;
    const bag = (await get(missing)) || {};
    Object.assign(out, bag);
    if (heldLv !== lv) return out; // 読んでいる間に配信が替わった
    if (missing.includes(idxKey)) checkIndex(lv, bag[idxKey]);
    const chunkPrefix = `nls_cchunk_${lv}_`;
    for (const k of missing) {
      const rows = bag[k];
      if (k.startsWith(chunkPrefix) && Array.isArray(rows) && rows.length) held.set(k, rows);
    }
    return out;
  };
}
