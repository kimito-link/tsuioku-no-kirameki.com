/**
 * この端末の記録の箱(yt_kirameki_db)に保存済みの動画カードだけを読む。書き込み・外部送信・巡回はしない。
 * 記録の箱がまだ無いときは、新しく作らずに「保存なし」を返す。
 * 途中で失敗したときは、途中までの結果を返さず「失敗」にする。
 */
import { instagrammerPostKey, instagrammerProfileFromCard, instagrammerUnavailable } from '../lib/instagrammerProfile.js';
import { videoCardForMarketingId, videoCardMarketingId } from '../lib/videoWatch/videoCardMarketingSource.js';

const DB_NAME = 'yt_kirameki_db';
const PREFIX = 'vrec:';
const CARD_ID = '__video_card__';
export const INSTAGRAMMER_DB_TIMEOUT_MS = 4000;
export const INSTAGRAMMER_DB_LIST_TIMEOUT_MS = 8000;

/** @typedef {{ videoId: string, at: number, card: any, recordKey: string }} SavedCard */
/** @typedef {{ status: 'ok' | 'error', cards: SavedCard[], unreadable: number }} ListResult */

/** @param {any} row @param {IDBValidKey} primaryKey @returns {SavedCard | null} */
function savedCard(row, primaryKey) {
  if (!row || row.id !== CARD_ID || !row.card || typeof row.card !== 'object') return null;
  const pk = String(primaryKey ?? row.pk ?? '');
  const suffix = `:${CARD_ID}`;
  if (!pk.startsWith(PREFIX) || !pk.endsWith(suffix)) return null;
  const recordKey = pk.slice(0, -suffix.length);
  const card = row.card;
  let videoId = String(card.videoId || card.pageKey || '');
  if (card.platform === 'instagram') {
    // 箱の行の鍵と一致する投稿を採る。
    const candidates = [card.pageKey, card.videoId];
    for (const c of candidates) {
      const key = instagrammerPostKey({ card: { platform: 'instagram', videoId: c } });
      if (key && `${PREFIX}${videoCardMarketingId({ videoId: key, card: { platform: 'instagram', videoId: key } })}` === recordKey) {
        videoId = key;
        break;
      }
    }
  }
  return { videoId, at: Number(row.recordedAt) || 0, card, recordKey };
}

/**
 * @template T
 * @param {(store: IDBObjectStore, finishRead: () => void) => (() => T)} read
 * @param {number} timeoutMs
 * @returns {Promise<{ status: 'ok', value: T } | { status: 'missing' | 'error' }>} 
 */
function withStore(read, timeoutMs) {
  return new Promise((resolve) => {
    let done = false;
    let created = false;
    /** @type {IDBDatabase | null} */
    let db = null;
    /** @type {IDBTransaction | null} */
    let tx = null;

    /** @param {{ status: 'ok', value: T } | { status: 'missing' | 'error' }} result */
    const finish = (result) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (result.status === 'error' && tx) {
        try { tx.abort(); } catch { /* 終わっている */ }
      }
      try { db?.close(); } catch { /* no-op */ }
      resolve(result);
    };
    const fail = () => finish({ status: 'error' });
    const timer = setTimeout(fail, timeoutMs);

    /** @type {IDBOpenDBRequest} */
    let req;
    try {
      req = indexedDB.open(DB_NAME);
    } catch {
      fail();
      return;
    }
    req.onupgradeneeded = () => {
      created = true;
      try { req.transaction?.abort(); } catch { /* 作らない */ }
    };
    req.onblocked = fail;
    req.onerror = () => finish({ status: created ? 'missing' : 'error' });
    req.onsuccess = () => {
      const opened = req.result;
      if (done || created) {
        try { opened.close(); } catch { /* no-op */ }
        if (created) finish({ status: 'missing' });
        return;
      }
      db = opened;
      db.onversionchange = () => {
        try { opened.close(); } catch { /* no-op */ }
        fail();
      };
      try {
        if (!db.objectStoreNames.contains('comments')) {
          fail();
          return;
        }
        tx = db.transaction('comments', 'readonly');
        const transaction = tx;
        const result = read(transaction.objectStore('comments'), fail);
        transaction.oncomplete = () => {
          try { finish({ status: 'ok', value: result() }); } catch { fail(); }
        };
        transaction.onerror = fail;
        transaction.onabort = fail;
      } catch {
        fail();
      }
    };
  });
}

/**
 * このレポートの投稿のカードを、主キーで1件だけ読む。
 * @param {string} lid
 * @param {{ timeoutMs?: number }} [opts]
 * @returns {Promise<{ status: 'ok', card: SavedCard } | { status: 'missing' | 'error' }>} 
 */
export async function readSavedVideoCardForMarketing(lid, opts = {}) {
  const id = String(lid || '').trim().toLowerCase();
  if (!/^(?:lv[0-9]+|(?:sm|so|nm)[0-9]+)$/.test(id)) return { status: 'missing' };
  const pk = `${PREFIX}${id}:${CARD_ID}`;
  const res = await withStore((store) => {
    const req = store.get(pk);
    return () => {
      if (!req.result) return null;
      const card = savedCard(req.result, pk);
      if (!card) throw new Error('video_card_unreadable');
      return card;
    };
  }, opts.timeoutMs ?? INSTAGRAMMER_DB_TIMEOUT_MS);
  if (res.status !== 'ok') return { status: res.status };
  if (!res.value) return { status: 'missing' };
  return { status: 'ok', card: res.value };
}

/**
 * レポートに使う動画のカード。共有の置き場は最後に開いた動画の1枚だけなので、別の動画に替わっていたら保存した1枚を読む。
 * @param {readonly any[]} wraps
 * @param {string} lid
 * @returns {Promise<any>} 無ければ null
 */
export async function videoCardForExport(wraps, lid) {
  const latest = videoCardForMarketingId(wraps, lid);
  if (latest) return latest;
  const saved = await readSavedVideoCardForMarketing(lid);
  return saved.status === 'ok' ? saved.card : null;
}

/**
 * 手元のカードがあれば DB を読まない。無いときだけ対象の1件を読む。
 * @param {any} videoCardWrap
 * @param {string} lid
 * @param {{ influenceCache?: unknown, nowMs?: number, timeoutMs?: number }} [opts]
 */
export async function loadInstagrammerProfileForExport(videoCardWrap, lid, opts = {}) {
  try {
    if (videoCardWrap) {
      return instagrammerProfileFromCard(videoCardWrap, opts) || instagrammerUnavailable('error');
    }
    const res = await readSavedVideoCardForMarketing(lid, opts);
    if (res.status !== 'ok') return instagrammerUnavailable(res.status);
    return instagrammerProfileFromCard(res.card, opts) || instagrammerUnavailable('error');
  } catch {
    return instagrammerUnavailable('error');
  }
}

/**
 * 比較用に、Instagram の保存済みカードだけを読む。コメントの行は読まない。
 * 1枚だけ読めないときはその記録を外して数を返す。箱そのものを読めないときは失敗にする。
 * @param {{ timeoutMs?: number }} [opts]
 * @returns {Promise<ListResult>}
 */
export async function listSavedVideoCards(opts = {}) {
  const res = await withStore((store, fail) => {
    /** @type {SavedCard[]} */
    const out = [];
    let unreadable = 0;
    if (!store.indexNames.contains('by_id')) throw new Error('video_card_index_missing');
    const req = store.index('by_id').openCursor(IDBKeyRange.only(CARD_ID));
    req.onsuccess = () => {
      try {
        const cur = req.result;
        if (!cur) return;
        const row = cur.value;
        const pk = String(cur.primaryKey ?? '');
        if (pk.startsWith(PREFIX)) {
          const card = savedCard(row, cur.primaryKey);
          if (!card) {
            unreadable += 1;
          } else if (card.card.platform === 'instagram') {
            const key = instagrammerPostKey(card);
            const expected = key ? `${PREFIX}${videoCardMarketingId({ videoId: key, card: { platform: 'instagram', videoId: key } })}` : '';
            if (!key || expected !== card.recordKey) {
              // 行の鍵とカードの投稿が合わない
              unreadable += 1;
              cur.continue();
              return;
            }
            // 比較に要る項目だけ持つ（コメント本文は持ち回らない）。
            const c = card.card;
            card.card = {
              platform: 'instagram',
              videoId: key,
              pageKey: key,
              ownerId: c.ownerId,
              ownerName: c.ownerName,
              ownerIconUrl: c.ownerIconUrl,
              viewCount: c.viewCount,
              broadcasterCount: c.broadcasterCount,
              facts: c.facts,
            };
            out.push(card);
          } else if (!card.card.platform && String(card.card.pageKey || card.card.videoId || '').startsWith('igpost:')) {
            // Instagram の投稿なのにサービスが読めない
            unreadable += 1;
          }
        }
        cur.continue();
      } catch {
        fail();
      }
    };
    return () => ({ cards: out, unreadable });
  }, opts.timeoutMs ?? INSTAGRAMMER_DB_LIST_TIMEOUT_MS);
  if (res.status === 'missing') return { status: 'ok', cards: [], unreadable: 0 };
  if (res.status !== 'ok') return { status: 'error', cards: [], unreadable: 0 };
  return { status: 'ok', ...res.value };
}
