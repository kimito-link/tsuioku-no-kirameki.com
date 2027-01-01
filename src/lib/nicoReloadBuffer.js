// #2529 拡張の入れ替え後も、ページの sessionStorage には同期で書ける。
// 通常の記録中は行の参照だけを持ち、保存を待っている間も退避できるようにする。
import { cleanNdgrChatRows } from './cleanNdgrChatRows.js';
import { isValidChatRow } from './nlsInterceptAuth.js';
import { normalizePersistLiveId } from './persistRowLiveIdRoute.js';
import { isContextInvalidatedError, isExtensionContextAlive } from './reportSilentError.js';
import {
  buildChatPendingValues, parseChatPendingValue, chatPendingStorageKey,
  CHAT_PENDING_CHAR_LIMITS, CHAT_PENDING_MAX_ROWS
} from './platform/chatPendingSnapshot.js';

/**
 * @param {{
 *   enabled: () => boolean, liveId: () => string, lidOf: (row: unknown) => string,
 *   ndgr: () => { capturedLid: string }[], storage: () => Storage, now?: () => number,
 *   alive?: () => boolean
 * }} opts
 */
export function createNicoReloadBuffer({ enabled, liveId, lidOf, ndgr, storage, now = Date.now, alive = isExtensionContextAlive }) {
  /** @type {Set<unknown>} */
  const pending = new Set();

  function save() {
    const lid = normalizePersistLiveId(liveId());
    if (!lid || !enabled()) return;
    const rows = [...pending].filter(row => lidOf(row) === lid);
    for (const row of ndgr()) {
      if (!row.capturedLid || row.capturedLid === lid) rows.push(row);
    }
    if (!rows.length) return;
    const key = 'nico:' + lid;
    const at = now();
    // ページから読める場所にはコメントの欄だけを置く。seenAt はタイムシフトの投稿時刻とは別。
    const items = cleanNdgrChatRows(rows).map(row => ({ ...row, id: row.commentNo || row.userId || '', seenAt: at }));
    for (const maxChars of CHAT_PENDING_CHAR_LIMITS) {
      try {
        const value = buildChatPendingValues([{ key, rows: items }], at, { maxChars }).get(key);
        if (value) storage().setItem(chatPendingStorageKey(key), value);
        return;
      } catch { /* サイトの空きが少なければ新しい行だけで試す */ }
    }
  }

  function take() {
    const lid = normalizePersistLiveId(liveId());
    if (!lid || !enabled()) return [];
    const key = 'nico:' + lid;
    try {
      const store = storage();
      const raw = store.getItem(chatPendingStorageKey(key));
      if (!raw) return [];
      store.removeItem(chatPendingStorageKey(key));
      // ページからも書けるので、受信時と同じ検査を通し、記録に使う欄だけ戻す。
      const rows = parseChatPendingValue(raw, key, now());
      return cleanNdgrChatRows(rows.filter(row =>
        typeof row.text === 'string' && typeof row.commentNo === 'string' && isValidChatRow(row) &&
        (row.nickname == null || typeof row.nickname === 'string') &&
        (row.vpos == null || Number.isFinite(row.vpos)) &&
        (row.capturedAt == null || Number.isFinite(row.capturedAt)) &&
        (row.ndgrMessageId == null || typeof row.ndgrMessageId === 'string')
      ));
    } catch { return []; }
  }

  return {
    save, take,
    track(/** @type {unknown[]} */ rows) {
      if (!enabled()) return;
      for (const row of rows) pending.add(row);
      for (const oldest of pending) {
        if (pending.size <= CHAT_PENDING_MAX_ROWS) break;
        pending.delete(oldest);
      }
    },
    async settle(/** @type {unknown[]} */ rows, /** @type {Promise<void>} */ write) {
      try {
        await write;
      } catch (err) {
        if (isContextInvalidatedError(err) || !alive()) save();
        throw err;
      }
      // 無効化に気づいて例外を出さずに抜ける保存経路もある。
      if (!alive()) return save();
      for (const row of rows) pending.delete(row);
    },
    clear() { pending.clear(); }
  };
}
