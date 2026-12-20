/**
 * 保存待ちのコメント行を【拾った配信】の記録へ書くための純関数群(storage は呼び出し側が渡す)。
 *
 * なぜ要るか:
 *   watch ページは再読み込みなしで別の配信へ移る(SPA の移動・ch の次の枠・タイムシフトから別の配信)。
 *   保存待ちの行(コアレッサの間引き待ち・書き込みが詰まったあとの再投入)は、書く瞬間の liveId の
 *   記録へ書かれていたので、移った直後に前の配信のコメントが次の配信の記録へ混ざっていた。
 *   ここでは「行 → 拾った配信」を覚えておき、書く瞬間に今の配信の行とそれ以外に分ける。
 *   今の配信でない行は、その配信の取り置き(nls_swbf_staged_<lv>・SW の取り置きと同じキーと形式)へ
 *   足しておく。その配信を開いているタブが、SW の取り置きと同じ畳み込みで記録へ入れる(捨てない)。
 *
 * @module persistRowLiveIdRoute
 */
import { buildSwBackfillStagedWrite, isSwBackfillStagedForLive } from './swBackfillStaging.js';

/**
 * @param {unknown} v
 * @returns {string} 小文字の放送 ID(無ければ '')
 */
export function normalizePersistLiveId(v) {
  return String(v ?? '').trim().toLowerCase();
}

/**
 * 「行 → 拾った配信」の控え。行オブジェクトに欄を足さない(storage に余計な欄を残さない)ので WeakMap。
 * 最初に付けた配信を守る(再投入で同じ行がもう一度来ても、移った先の配信で上書きしない)。
 * @returns {{ tag: (rows: unknown, liveId: unknown) => void, lidOf: (row: unknown) => string }}
 */
export function createPersistRowLiveIdTags() {
  /** @type {WeakMap<object, string>} */
  const map = new WeakMap();
  return {
    tag(rows, liveId) {
      const lid = normalizePersistLiveId(liveId);
      if (!lid || !Array.isArray(rows)) return;
      for (const r of rows) {
        if (r && typeof r === 'object' && !map.has(r)) map.set(r, lid);
      }
    },
    lidOf(row) {
      return row && typeof row === 'object' ? map.get(row) || '' : '';
    }
  };
}

/**
 * 書く瞬間の配信と、行を拾った配信を比べて分ける。印の無い行は今の配信の行として扱う(従来どおり)。
 * @param {unknown[]} rows
 * @param {unknown} currentLiveId 書く瞬間の liveId
 * @param {(row: unknown) => string} lidOf
 * @returns {{ current: unknown[], parked: Map<string, unknown[]> }}
 */
export function partitionRowsByCapturedLiveId(rows, currentLiveId, lidOf) {
  const cur = normalizePersistLiveId(currentLiveId);
  /** @type {unknown[]} */
  const current = [];
  /** @type {Map<string, unknown[]>} */
  const parked = new Map();
  for (const r of Array.isArray(rows) ? rows : []) {
    const own = lidOf(r);
    if (!own || own === cur) {
      current.push(r);
      continue;
    }
    const list = parked.get(own);
    if (list) list.push(r);
    else parked.set(own, [r]);
  }
  return { current, parked };
}

/**
 * 今の配信でない行を、その配信の取り置きへ足す(読み直して足して書く。commentNo の重複は新しい側を残す)。
 * 失敗は投げ返す(呼び出し側が行を持ち直す)。
 * @param {{
 *   lid: string,
 *   rows: unknown[],
 *   storageKey: string,
 *   storage: { get: (key: string) => Promise<unknown>, set: (key: string, value: unknown) => Promise<void> },
 *   now: number
 * }} args
 * @returns {Promise<number>} 取り置きの行数(書いた後)
 */
export async function parkRowsForCapturedLive({ lid, rows, storageKey, storage, now }) {
  const id = normalizePersistLiveId(lid);
  if (!id || !Array.isArray(rows) || !rows.length) return 0;
  const existing = await storage.get(storageKey);
  const keep = isSwBackfillStagedForLive(existing, id) ? existing : null;
  const { payload, items } = buildSwBackfillStagedWrite({
    lid: id,
    existingStaged: keep,
    newRows: rows,
    stopReason: keep ? /** @type {{ stopReason?: unknown }} */ (keep).stopReason : '',
    now
  });
  // 30,000 行からあふれた古い行(spill)を先に書き、本体(spill の鍵を覚える)を後に書く。
  //   本体の書き込みが失敗しても spill は残るだけ(呼び出し側が行を持ち直す=重なっても捨てない)。
  for (const [key, value] of Object.entries(items)) {
    if (value !== payload) await storage.set(key, value);
  }
  await storage.set(storageKey, payload);
  return payload.rows.length;
}
