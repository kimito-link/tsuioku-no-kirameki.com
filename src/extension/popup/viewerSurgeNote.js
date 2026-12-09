// viewerSurgeNote.js — 横の欄の「視聴者数が急に増えたのに理由が記録に見当たらない」一言(判定は src/lib/viewerSurge.js)。
//   視聴者数は broadcast summary の IndexedDB から読む。1分に1回だけ読む。
import {
  BROADCAST_SUMMARY_MAX_PER_LIVE,
  listBroadcastSessionSummaryForLive,
  openBroadcastSessionSummaryDb,
} from '../../lib/broadcastSessionSummaryDb.js';
import { viewerSurgePanelNote } from '../../lib/viewerSurge.js';

let lastAt = 0;
let lastLive = '';

/**
 * @param {HTMLElement | null} el
 * @param {string} liveId
 * @param {unknown} platformId 横の欄の配信のサービス(他サービスは snapshot.platform。ニコ生は無い)
 * @param {readonly unknown[]} comments
 */
export async function renderViewerSurgeNote(el, liveId, platformId, comments) {
  if (!el) return;
  const lid = String(liveId || '').trim().toLowerCase();
  const now = Date.now();
  if (!lid || !platformId) {
    el.hidden = true;
    return;
  }
  if (lid === lastLive && now - lastAt < 60_000) return;
  lastLive = lid;
  lastAt = now;
  /** @type {IDBDatabase | undefined} */
  let db;
  try {
    db = await openBroadcastSessionSummaryDb();
    const sessionRows = await listBroadcastSessionSummaryForLive(db, lid, BROADCAST_SUMMARY_MAX_PER_LIVE);
    const text = viewerSurgePanelNote({ platformId: String(platformId), sessionRows, comments, now });
    if (el.textContent !== text) el.textContent = text;
    el.hidden = !text;
  } catch {
    el.hidden = true;
  } finally {
    db?.close();
  }
}
