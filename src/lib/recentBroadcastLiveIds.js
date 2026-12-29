/**
 * 最近の放送 liveId を `broadcastSessionSummary_v1` IDB から取得する純粋関数群。
 *
 * 設計（0.1.30 AE: chrome.storage.local.get(null) 負荷削減）:
 *   - 0.1.23 で過去 N 配信のコメントをマーケ DL 時にロードする実装が入ったが、
 *     `chrome.storage.local.get(null)` で全 storage を読んでいた。これは
 *     200+ 配信 × 数 MB のデータを毎回ロードする原因になり、メモリと
 *     時間の浪費だった。
 *   - 改善: `broadcastSessionSummary_v1` IDB の `byCapturedAt` index を
 *     新→古でまとめて読んで unique な liveId を最大 N 件抜く。その liveId
 *     から `nls_comments_<lid>` キーリストを作り、`storage.local.get(keys)`
 *     で必要分だけ取得する。
 *
 *   この lib は IDB 操作を含むため非純粋だが、入出力は明確で
 *   `db` を引数で受け取る形にし vitest fakeIndexedDb で testable にする。
 */

import { BROADCAST_SUMMARY_STORE, readSummaryRowsNewestFirst } from './broadcastSessionSummaryDb.js';

/**
 * @param {IDBDatabase} db
 * @param {{ limit?: number, excludeLiveId?: string, acceptLiveId?: (liveId: string) => boolean, acceptRow?: (row: unknown) => boolean }} [opts]
 * @returns {Promise<string[]>}
 */
export async function listRecentUniqueBroadcastLiveIds(db, opts = {}) {
  const limit =
    typeof opts.limit === 'number' && opts.limit > 0 ? Math.floor(opts.limit) : 10;
  const exclude = String(opts.excludeLiveId || '').trim().toLowerCase();
  const accept = typeof opts.acceptLiveId === 'function' ? opts.acceptLiveId : null;
  const acceptRow = typeof opts.acceptRow === 'function' ? opts.acceptRow : null;
  if (!db) return [];
  /** @type {Set<string>} */
  const seen = new Set();
  await readSummaryRowsNewestFirst(
    db.transaction(BROADCAST_SUMMARY_STORE, 'readonly').objectStore(BROADCAST_SUMMARY_STORE).index('byCapturedAt'),
    {
      whole: null,
      timeOf: (key) => key,
      between: (after, upTo) => IDBKeyRange.bound(after, upTo, true),
      firstWindowMs: 24 * 60 * 60_000,
      visit: (row) => {
        const lid = String(row?.liveId || '').trim().toLowerCase();
        if (lid && lid !== exclude && !seen.has(lid) && (!accept || accept(lid)) && (!acceptRow || acceptRow(row))) {
          seen.add(lid);
        }
        return seen.size < limit;
      }
    }
  );
  return [...seen];
}

/**
 * liveId を、記録を始めた時刻の新しい順に並べる(コメントは読まない)。
 * 一覧は最後に見た順なので、古い配信を見返したあとは新しい配信が後ろに回る。読む本数を絞る前に並べ直す。
 * 要約の行が無い配信は後ろ(受け取った順のまま)。
 * @param {IDBDatabase} db
 * @param {readonly string[]} liveIds
 * @returns {Promise<string[]>}
 */
export async function sortLiveIdsByFirstSeen(db, liveIds) {
  const index = db.transaction(BROADCAST_SUMMARY_STORE, 'readonly').objectStore(BROADCAST_SUMMARY_STORE).index('byLiveCaptured');
  const rows = await Promise.all(
    liveIds.map(
      (id) =>
        new Promise((resolve, reject) => {
          const req = index.openKeyCursor(IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]));
          req.onerror = () => reject(req.error);
          req.onsuccess = () => resolve({ id, at: req.result ? Number(/** @type {any} */ (req.result.key)[1]) : 0 });
        })
    )
  );
  return rows.sort((a, b) => b.at - a.at).map((r) => r.id);
}
