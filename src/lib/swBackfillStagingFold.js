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
 * 2026-12-16: 本体が 30,000 行を超えた古い行は spill の鍵(書き直さない)にある。1回の畳み込みでは
 *   spill を古い順に1つ(無ければ本体)だけ入れる=1回に入れる行数は今までどおり 30,000 行まで。
 *   spill は書き直されないので、入れ終えたら鍵ごと消すだけ(本体は触らない=SW の書き足しと競らない)。
 *   本体が覚えている鍵のうち、もう無いもの(入れ終えて消した spill)は本体を畳み込むときに忘れる。
 *
 * @module swBackfillStagingFold
 */
import { isSwBackfillStagedForLive, swBackfillSpillRows, swBackfillStagedSpillKeys } from './swBackfillStaging.js';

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
 *   spill の鍵は、goneSpills(もう無いと確かめた鍵)だけ忘れる。読んだ後に足された鍵は残す。
 *
 * @param {{ lid: string, foldedIdentities: Set<string>, current: unknown, goneSpills?: Set<string> }} args
 * @returns {{ action: 'none', remaining: number }
 *   | { action: 'remove', remaining: 0 }
 *   | { action: 'write', remaining: number, payload: Record<string, unknown> }}
 */
export function planSwBackfillStagingAfterFold({ lid, foldedIdentities, current, goneSpills }) {
  if (!isSwBackfillStagedForLive(current, lid)) {
    return { action: 'none', remaining: 0 };
  }
  const payload = /** @type {Record<string, unknown> & { rows: unknown[] }} */ (
    current
  );
  const remainingRows = payload.rows.filter(
    (row) => !foldedIdentities.has(swBackfillStagedRowIdentity(row))
  );
  const spills = swBackfillStagedSpillKeys(payload, lid);
  const keptSpills = goneSpills ? spills.filter((k) => !goneSpills.has(k)) : spills;
  const remaining = remainingRows.length + keptSpills.length;
  if (remaining === 0) return { action: 'remove', remaining: 0 };
  // 畳み込んだ行が1件も残っていない=別の誰かが既に片付け、SW が新しく書いた分だけ。触らない。
  if (remainingRows.length === payload.rows.length && keptSpills.length === spills.length) {
    return { action: 'none', remaining };
  }
  /** @type {Record<string, unknown>} */
  const next = { ...payload, rows: remainingRows };
  if (keptSpills.length) next.spills = keptSpills;
  else delete next.spills;
  return { action: 'write', remaining, payload: next };
}

/**
 * 本体が覚えている spill を古い順に見て、まだある最初の1つを返す(もう無い鍵は gone に入れる)。
 * @param {{ lid: string, staged: unknown, get: (key: string) => Promise<unknown> }} args
 * @param {Set<string>} gone
 * @returns {Promise<{ key: string, rows: object[] } | null>}
 */
async function firstLiveSpill({ lid, staged, get }, gone) {
  for (const key of swBackfillStagedSpillKeys(staged, lid)) {
    const rows = swBackfillSpillRows(await get(key), lid);
    if (rows.length) return { key, rows };
    gone.add(key);
  }
  return null;
}

/**
 * 畳み込みのあと、取り置きから入れた行だけを外して書き戻す。
 * 読み直してから書くので、その間に足された行は残る。
 * @param {{
 *   storage: { get: (key: string) => Promise<unknown>, set: (key: string, value: unknown) => Promise<void>, remove: (key: string) => Promise<void> },
 *   lid: string,
 *   storageKey: string,
 *   foldedIdentities: Set<string> | string[],
 *   goneSpills?: Set<string> | string[]
 * }} args
 * @returns {Promise<{ outcome: 'done'|'remainder', remaining: number }>}
 */
export async function commitFoldedStagedRows({ storage, lid, storageKey, foldedIdentities, goneSpills }) {
  const ids = foldedIdentities instanceof Set ? foldedIdentities : new Set(foldedIdentities || []);
  const gone = goneSpills instanceof Set ? goneSpills : new Set(goneSpills || []);
  const current = await storage.get(storageKey);
  const plan = planSwBackfillStagingAfterFold({ lid, foldedIdentities: ids, current, goneSpills: gone });
  if (plan.action === 'remove') {
    await storage.remove(storageKey);
    return { outcome: 'done', remaining: 0 };
  }
  if (plan.action === 'write') await storage.set(storageKey, plan.payload);
  return { outcome: plan.remaining > 0 ? 'remainder' : 'done', remaining: plan.remaining };
}

/**
 * 取り置きを1回畳み込む。flush の失敗は投げ返す(取り置きは残る)。
 *
 * - outcome 'empty': 取り置きが無い
 * - outcome 'rejected': persist の関門で落とされた(取り置きは消さない・flush もしない)
 * - outcome 'done': 畳み込んで取り置きは空になった(キーを消した)
 * - outcome 'remainder': 畳み込んだが、その間に SW が書いた行か、まだ入れていない spill が残っている(次回畳み込む)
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
 *   flush: () => Promise<void>,
 *   commitRemainder?: (op: Record<string, unknown>) => Promise<{ ok?: boolean, outcome?: string, remaining?: number }>
 * }} deps
 * @returns {Promise<{ outcome: 'empty'|'rejected'|'done'|'remainder', folded: number, remaining: number }>}
 */
export async function foldSwBackfillStagingOnce({
  lid,
  storage,
  storageKey,
  persistRows,
  flush,
  commitRemainder
}) {
  const staged = await storage.get(storageKey);
  if (!isSwBackfillStagedForLive(staged, lid)) {
    return { outcome: 'empty', folded: 0, remaining: 0 };
  }
  /** @type {Set<string>} */
  const goneSpills = new Set();
  const spill = await firstLiveSpill({ lid, staged, get: storage.get }, goneSpills);
  if (spill) {
    if (!persistRows(spill.rows)) {
      return { outcome: 'rejected', folded: 0, remaining: spill.rows.length };
    }
    await flush();
    if (typeof commitRemainder === 'function') {
      const removed = await commitRemainder({ op: 'remove', lid, storageKey, removeKey: spill.key });
      if (!removed || removed.ok === false) throw new Error('staged spill remove failed');
    } else {
      await storage.remove(spill.key);
    }
    // 本体(と残りの spill)は次の回で入れる。
    return { outcome: 'remainder', folded: spill.rows.length, remaining: Math.max(1, /** @type {{ rows: object[] }} */ (staged).rows.length) };
  }
  const rows = /** @type {{ rows: object[] }} */ (staged).rows;
  // persist が行へ印を足す前に同一性を取る(commentNo 無しの行は中身で見分けるため)。
  const foldedIdentities = new Set(rows.map(swBackfillStagedRowIdentity));
  // 本体の行が空(spill だけ覚えていて、それも入れ終えた)なら入れる物は無い。忘れるだけ。
  if (rows.length) {
    if (!persistRows(rows)) {
      return { outcome: 'rejected', folded: 0, remaining: rows.length };
    }
    await flush();
  }
  const foldedCount = rows.length;
  if (typeof commitRemainder === 'function') {
    const committed = await commitRemainder({
      op: 'fold',
      lid,
      storageKey,
      foldedIdentities: [...foldedIdentities],
      goneSpills: [...goneSpills]
    });
    if (!committed || committed.ok === false) throw new Error('staged fold commit failed');
    return {
      outcome: committed.outcome === 'remainder' ? 'remainder' : 'done',
      folded: foldedCount,
      remaining: Math.max(0, Number(committed.remaining) || 0)
    };
  }
  const committed = await commitFoldedStagedRows({ storage, lid, storageKey, foldedIdentities, goneSpills });
  return { outcome: committed.outcome, folded: foldedCount, remaining: committed.remaining };
}
