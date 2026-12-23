/**
 * 【層】L0 判定層(I/O は getMany の注入だけ)
 * 【この箱に入るもの】横の欄が使い回す全件に、チャンクへ畳まれた新しい行だけを読み足す処理
 * 【この箱に入らないもの】全件読み(commentChunkStore.js)・使い回してよいかの判定(heavyChunkReadReuse.js)・IndexedDB の読み足し(commentDb.js)
 * 【書けるstorageキー】なし
 * 【正本宣言】チャンクの記録の読み足しはこのファイルのみ
 *
 * ■ なぜ要るか(2026-12-23)
 *   横の欄は「前に読んだ全件が今の記録の8割以上なら使い回す」。直近の行はテールから足しているが、テールがチャンクへ
 *   畳まれると、使い回す全件にもテールにも無くなり、書いたばかりの人が次の全件読みまで消えた。顔の「+N件」札も途中で消える
 *   (試験: 227行のうち27行が70秒以上出ない / 会社PCの本物のニコ生: 書いた人の札が約70秒消えた)。
 */
import { chunkIndexKey, chunkKeysFromIndex, isChunkIndex } from './commentChunkStore.js';
import { mergeTailRowsIntoDisplay } from './mergeTailRowsIntoDisplay.js';
import { countRecordRows } from './ndgrSameNoUpgrade.js';

/** 1回に読むチャンクの数。畳み込みごとに小さなチャンクが1つ増えるので、足りるまで後ろから順に読む。 */
const BATCH = 8;

/**
 * @template T
 * @param {string} liveId
 * @param {T} rows 使い回す全件(配列でなければそのまま返す)
 * @param {number|null|undefined} total 今の記録の件数(インデックスの total)
 * @param {(keys: string[]) => Promise<Record<string, unknown>>} getMany
 * @returns {Promise<T>} 足す行が無い・読めないときは rows をそのまま返す
 */
export async function extendRowsWithNewerChunks(liveId, rows, total, getMany) {
  if (!Array.isArray(rows) || !rows.length) return rows;
  const missing = Number(total) - countRecordRows(rows);
  if (!(missing > 0)) return rows;
  try {
    const idxKey = chunkIndexKey(liveId);
    const index = (await getMany([idxKey]))?.[idxKey];
    if (!isChunkIndex(index, liveId)) return rows;
    const keys = chunkKeysFromIndex(liveId, /** @type {{ seqs: number[] }} */ (index));
    /** @type {unknown[]} */
    let newer = [];
    for (let end = keys.length; end > 0 && countRecordRows(newer) < missing; end -= BATCH) {
      const part = keys.slice(Math.max(0, end - BATCH), end);
      const bag = await getMany(part);
      if (!part.every((k) => Array.isArray(bag?.[k]))) return rows;
      newer = part.flatMap((k) => /** @type {unknown[]} */ (bag[k])).concat(newer);
    }
    return /** @type {any} */ (mergeTailRowsIntoDisplay(rows, newer, { liveId }));
  } catch {
    return rows;
  }
}
