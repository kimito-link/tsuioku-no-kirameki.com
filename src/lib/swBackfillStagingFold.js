/**
 * SW backfill の取り置き(nls_swbf_staged_<lv>)を content が記録へ畳み込む1回分の手順。
 *
 * SW は走行中ずっと同じキーへ read-merge-write で書き足し、書いた行はメモリから捨てる。
 * かつての content は「読む → persist → flush を待つ → キーを丸ごと消す」だったため、
 * flush(正本への書き込み・1秒以上かかる)の間に SW が書き足した行まで消していた。
 * ここでは「読んだ時点の行の同一性」を覚えておき、flush の後にもう一度読み直して、
 * 畳み込んだ行だけを取り除いた残り(=読んだ後に SW が足した行)を書き戻す。
 * chrome.storage には比較して書き換える(CAS)命令が無いので、消しすぎの窓は
 * 「読み直し → 書き戻し」の1往復(数ミリ秒)まで縮まる(以前は flush 全体)。
 * キーの形式(v:1)は変えない=拡張の更新を跨いで残った取り置きもそのまま読める。
 *
 * @module swBackfillStagingFold
 */
import { isSwBackfillStagedForLive } from './swBackfillStaging.js';

/**
 * 取り置き行の同一性キー。commentNo があれば commentNo(SW の dedupe と同じ正規化)、
 * 無ければ中身の JSON(storage 往復で変わらない)。
 *
 * @param {unknown} row
 * @returns {string}
 */
export function swBackfillStagedRowIdentity(row) {
  if (row && typeof row === 'object' && 'commentNo' in row) {
    const no = String(
      /** @type {{ commentNo?: unknown }} */ (row).commentNo ?? ''
    ).trim();
    if (no) return `n:${no}`;
  }
  try {
    return `j:${JSON.stringify(row)}`;
  } catch {
    return `j:${String(row)}`;
  }
}

/**
 * flush 後に読み直した取り置きから、畳み込み済みの行を除いて何をすべきか決める。
 *
 * @param {{ lid: string, foldedIdentities: Set<string>, current: unknown }} args
 * @returns {{ action: 'none', remaining: number }
 *   | { action: 'remove', remaining: 0 }
 *   | { action: 'write', remaining: number, payload: Record<string, unknown> }}
 */
export function planSwBackfillStagingAfterFold({ lid, foldedIdentities, current }) {
  if (!isSwBackfillStagedForLive(current, lid)) {
    return { action: 'none', remaining: 0 };
  }
  const payload = /** @type {Record<string, unknown> & { rows: unknown[] }} */ (
    current
  );
  const remainingRows = payload.rows.filter(
    (row) => !foldedIdentities.has(swBackfillStagedRowIdentity(row))
  );
  if (remainingRows.length === 0) return { action: 'remove', remaining: 0 };
  // 畳み込んだ行が1件も残っていない=別の誰かが既に片付け、SW が新しく書いた分だけ。触らない。
  if (remainingRows.length === payload.rows.length) {
    return { action: 'none', remaining: remainingRows.length };
  }
  return {
    action: 'write',
    remaining: remainingRows.length,
    payload: { ...payload, rows: remainingRows }
  };
}

/**
 * 取り置きを1回畳み込む。flush の失敗は投げ返す(取り置きは残る)。
 *
 * - outcome 'empty': 取り置きが無い
 * - outcome 'rejected': persist の関門で落とされた(取り置きは消さない・flush もしない)
 * - outcome 'done': 畳み込んで取り置きは空になった(キーを消した)
 * - outcome 'remainder': 畳み込んだが、その間に SW が書いた行が残っている(次回畳み込む)
 *
 * @param {{
 *   lid: string,
 *   storage: {
 *     get: (key: string) => Promise<unknown>,
 *     set: (key: string, value: unknown) => Promise<void>,
 *     remove: (key: string) => Promise<void>
 *   },
 *   storageKey: string,
 *   persistRows: (rows: object[]) => boolean,
 *   flush: () => Promise<void>
 * }} deps
 * @returns {Promise<{ outcome: 'empty'|'rejected'|'done'|'remainder', folded: number, remaining: number }>}
 */
export async function foldSwBackfillStagingOnce({
  lid,
  storage,
  storageKey,
  persistRows,
  flush
}) {
  const staged = await storage.get(storageKey);
  if (!isSwBackfillStagedForLive(staged, lid)) {
    return { outcome: 'empty', folded: 0, remaining: 0 };
  }
  const rows = /** @type {{ rows: object[] }} */ (staged).rows;
  // persist が行へ印を足す前に同一性を取る(commentNo 無しの行は中身で見分けるため)。
  const foldedIdentities = new Set(rows.map(swBackfillStagedRowIdentity));
  if (!persistRows(rows)) {
    return { outcome: 'rejected', folded: 0, remaining: rows.length };
  }
  await flush();
  const current = await storage.get(storageKey);
  const plan = planSwBackfillStagingAfterFold({ lid, foldedIdentities, current });
  if (plan.action === 'remove') {
    await storage.remove(storageKey);
    return { outcome: 'done', folded: rows.length, remaining: 0 };
  }
  if (plan.action === 'write') {
    await storage.set(storageKey, plan.payload);
  }
  return plan.remaining > 0
    ? { outcome: 'remainder', folded: rows.length, remaining: plan.remaining }
    : { outcome: 'done', folded: rows.length, remaining: 0 };
}
