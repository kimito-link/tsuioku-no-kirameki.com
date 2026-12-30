/**
 * この端末の記録の箱(yt_kirameki_db)に保存済みの動画カードだけを読む。書き込み・外部送信・巡回はしない。
 * 記録の箱がまだ無いときは、新しく作らずに空を返す。
 */

const DB_NAME = 'yt_kirameki_db';
const PREFIX = 'vrec:';

/** @returns {Promise<IDBDatabase | null>} */
function openExisting() {
  return new Promise((resolve) => {
    let created = false;
    /** @type {IDBOpenDBRequest} */
    let req;
    try {
      req = indexedDB.open(DB_NAME);
    } catch {
      resolve(null);
      return;
    }
    req.onupgradeneeded = () => {
      created = true;
      try { req.transaction?.abort(); } catch { /* 作らない */ }
    };
    req.onsuccess = () => {
      if (created) {
        try { req.result.close(); } catch { /* no-op */ }
        resolve(null);
        return;
      }
      resolve(req.result);
    };
    req.onerror = () => resolve(null);
  });
}

/**
 * 保存済みの動画カードの包み。Instagram 以外も含むので、呼び出し側で絞る。
 * @returns {Promise<Array<{ videoId: string, at: number, card: any }>>}
 */
export async function listSavedVideoCards() {
  const db = await openExisting();
  if (!db || !db.objectStoreNames.contains('comments')) {
    try { db?.close(); } catch { /* no-op */ }
    return [];
  }
  return new Promise((resolve) => {
    /** @type {Array<{ videoId: string, at: number, card: any }>} */
    const out = [];
    try {
      const tx = db.transaction('comments', 'readonly');
      const store = tx.objectStore('comments');
      const idx = store.indexNames.contains('by_videoId') ? store.index('by_videoId') : null;
      if (!idx) {
        try { db.close(); } catch { /* no-op */ }
        resolve([]);
        return;
      }
      const req = idx.openCursor(IDBKeyRange.bound(PREFIX, PREFIX + '\uffff'));
      req.onsuccess = () => {
        const cur = req.result;
        if (!cur) return;
        const row = cur.value;
        if (row && row.id === '__video_card__' && row.card) {
          out.push({ videoId: String(row.card.videoId || ''), at: Number(row.recordedAt) || 0, card: row.card });
        }
        cur.continue();
      };
      tx.oncomplete = () => {
        try { db.close(); } catch { /* no-op */ }
        resolve(out);
      };
      tx.onerror = () => resolve(out);
      tx.onabort = () => resolve(out);
    } catch {
      resolve([]);
    }
  });
}
