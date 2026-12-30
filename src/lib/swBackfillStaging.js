/**
 * Service Worker backfill の取り置きペイロードを扱う純関数群。
 * SW は正本チャンクへ直接書かず、content が既存 persist パイプラインへ畳み込む。
 *
 * @module swBackfillStaging
 */

/**
 * 取り置き本体(nls_swbf_staged_<lv>)に置く最大行数。本体は書き足すたびに読み直して丸ごと書き直す
 * (SW は 2,000 行・2.5 秒ごと)ので、大きくすると毎回の書き込みが重くなる。超えた古い行は捨てずに、
 * 書き直さない別の鍵(spill・swBackfillStagedSpillKey)へ1回だけ書き、本体の spills がその鍵を覚える。
 * 読む側・畳み込みは本体と spill の両方を見る(readAllCommentsForLive / swBackfillStagingFold)。
 */
export const SW_BACKFILL_STAGED_ROWS_MAX = 30_000;

/**
 * 取り置きストレージキーを返す。
 *
 * @param {string} liveId
 * @returns {string}
 */
export function swBackfillStagedKey(liveId) {
  const lid = String(liveId || '').trim().toLowerCase();
  return `nls_swbf_staged_${lid}`;
}

/**
 * 本体からあふれた行を置く鍵(配信ごとに本体の鍵 + '__spill_' + 一意な印)。
 * @param {string} liveId
 * @param {string} suffix
 * @returns {string}
 */
export function swBackfillStagedSpillKey(liveId, suffix) {
  return `${swBackfillStagedKey(liveId)}__spill_${suffix}`;
}

/**
 * 本体が覚えている spill の鍵(その配信の spill の形の名前だけ。他の鍵は読まない)。
 * @param {unknown} staged 本体の値
 * @param {string} liveId
 * @returns {string[]}
 */
export function swBackfillStagedSpillKeys(staged, liveId) {
  const list = staged && typeof staged === 'object' ? /** @type {{ spills?: unknown }} */ (staged).spills : null;
  if (!Array.isArray(list)) return [];
  const prefix = swBackfillStagedSpillKey(liveId, '');
  return list.filter((k) => typeof k === 'string' && k.length > prefix.length && k.startsWith(prefix));
}

/**
 * spill の値から行を取り出す(その配信の spill でなければ空)。
 * @param {unknown} spill
 * @param {string} liveId
 * @returns {object[]}
 */
export function swBackfillSpillRows(spill, liveId) {
  const lid = String(liveId || '').trim().toLowerCase();
  if (!spill || typeof spill !== 'object') return [];
  const v = /** @type {{ v?: unknown, lid?: unknown, rows?: unknown }} */ (spill);
  if (v.v !== 1 || String(v.lid || '').trim().toLowerCase() !== lid || !Array.isArray(v.rows)) return [];
  return /** @type {object[]} */ (v.rows);
}

/**
 * @param {unknown} row
 * @returns {string} コメント番号(無ければ空)
 */
function stagedCommentNo(row) {
  return String((row && typeof row === 'object' ? /** @type {{ commentNo?: unknown }} */ (row).commentNo : '') ?? '').trim();
}

/**
 * 既存取り置きと新規行を commentNo で dedupe し、新規側を優先してマージする。
 * commentNo が無い行は後段の既存 persist パイプラインへそのまま委ねる。
 * 本体が SW_BACKFILL_STAGED_ROWS_MAX を超える分(古い側)は spill の鍵へ移す(捨てない)。
 * items をそのまま chrome.storage.local.set へ渡す(spill と本体を1回で書く)。
 *
 * @param {{
 *   lid: string,
 *   existingStaged: unknown,
 *   newRows: unknown,
 *   stopReason: unknown,
 *   now: number,
 *   spillSuffix?: string
 * }} args
 * @returns {{
 *   payload: { v: 1, lid: string, rows: object[], stopReason: string, done: 1, ts: number, spills?: string[] },
 *   items: Record<string, unknown>
 * }}
 */
export function buildSwBackfillStagedWrite({
  lid,
  existingStaged,
  newRows,
  stopReason,
  now,
  spillSuffix
}) {
  const normalizedLid = String(lid || '').trim().toLowerCase();
  const existingRows =
    existingStaged &&
    typeof existingStaged === 'object' &&
    Array.isArray(/** @type {{ rows?: unknown }} */ (existingStaged).rows)
      ? /** @type {object[]} */ (
          /** @type {{ rows: unknown[] }} */ (existingStaged).rows
        )
      : [];
  const incomingRows = Array.isArray(newRows)
    ? /** @type {object[]} */ (newRows)
    : [];
  // 番号の無い行は、中身がまったく同じ行が既にあれば足さない(返事が時間切れになって送り直された分)。
  const unnumbered = incomingRows.some((row) => !stagedCommentNo(row));
  const existingBodies = new Set(
    unnumbered ? existingRows.filter((row) => !stagedCommentNo(row)).map((row) => JSON.stringify(row)) : []
  );
  const combined = existingRows.concat(
    incomingRows.filter((row) => stagedCommentNo(row) || !existingBodies.has(JSON.stringify(row)))
  );
  const seenCommentNos = new Set();
  /** @type {object[]} */
  const dedupedReversed = [];

  for (let i = combined.length - 1; i >= 0; i -= 1) {
    const row = combined[i];
    const commentNo = stagedCommentNo(row);
    if (commentNo) {
      if (seenCommentNos.has(commentNo)) continue;
      seenCommentNos.add(commentNo);
    }
    dedupedReversed.push(row);
  }

  const all = dedupedReversed.reverse();
  const cut = Math.max(0, all.length - SW_BACKFILL_STAGED_ROWS_MAX);
  const rows = cut ? all.slice(cut) : all;
  const timestamp = Number(now);
  const ts = Number.isFinite(timestamp) ? timestamp : 0;
  const spills = swBackfillStagedSpillKeys(existingStaged, normalizedLid);
  /** @type {Record<string, unknown>} */
  const items = {};
  if (cut) {
    const suffix = String(spillSuffix || `${ts.toString(36)}_${Math.random().toString(36).slice(2, 8)}`);
    const spillKey = swBackfillStagedSpillKey(normalizedLid, suffix);
    items[spillKey] = { v: 1, lid: normalizedLid, rows: all.slice(0, cut), ts };
    spills.push(spillKey);
  }
  /** @type {{ v: 1, lid: string, rows: object[], stopReason: string, done: 1, ts: number, spills?: string[] }} */
  const payload = {
    v: 1,
    lid: normalizedLid,
    rows,
    stopReason: String(stopReason || ''),
    done: 1,
    ts
  };
  if (spills.length) payload.spills = spills;
  items[swBackfillStagedKey(normalizedLid)] = payload;
  return { payload, items };
}

/**
 * 取り置きが指定 live の畳み込み対象として有効か判定する(本体の行か、覚えている spill があれば有効)。
 *
 * @param {unknown} staged
 * @param {string} liveId
 * @returns {boolean}
 */
export function isSwBackfillStagedForLive(staged, liveId) {
  const lid = String(liveId || '').trim().toLowerCase();
  if (!lid || !staged || typeof staged !== 'object') return false;
  const payload = /** @type {{ v?: unknown, lid?: unknown, rows?: unknown }} */ (
    staged
  );
  return (
    payload.v === 1 &&
    String(payload.lid || '').trim().toLowerCase() === lid &&
    Array.isArray(payload.rows) &&
    (payload.rows.length > 0 || swBackfillStagedSpillKeys(staged, lid).length > 0)
  );
}
