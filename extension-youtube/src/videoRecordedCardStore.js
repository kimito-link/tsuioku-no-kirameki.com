/** 録画・動画共通の永続記録ホスト。既存IDBに動画別で足す。ライブ・上限付きvc控えとは別の名前空間。 */
import { openYtCommentsDb, getYtStreamCommentsByVideoId } from './ytIdbStore.js';
import { createVideoRecordedCardStore, VIDEO_RECORD_PREFIX } from '../../src/lib/videoWatch/videoRecordedCard.js';
import { KEY_VOD_VIDEO_WATCH_CARD } from '../../src/lib/storageKeys.js';
import { isRecordingConsentPending, isVideoRecordingAllowed } from '../../src/extension/recordingConsentGate.js';
import { isTtFeedUrl } from '../../src/lib/tiktok/ttFeedVideo.js';
import { vodWatchPageFromUrl, vodIdentityFromPageKey } from '../../src/lib/videoWatch/vodWatchUrl.js';

/** そのページで開いている動画か。TikTok のおすすめは URL に動画が無いので、ページが読んだ番号を受け取る @param {unknown} url @param {unknown} key */
const pageShowsVideo = (url, key) => vodWatchPageFromUrl(url)?.pageKey === key || (isTtFeedUrl(url) && /^ttvid:/.test(String(key)));

/** @param {string} key @param {any} wrap */
async function load(key, wrap) {
  const stored = await getYtStreamCommentsByVideoId(key);
  if (stored.length) return { rows: stored.filter(r => r.id !== '__video_card__'), card: stored.find(r => r.id === '__video_card__')?.card };
  const legacy = await getYtStreamCommentsByVideoId(key.replace(/^vrec:/, 'vc:'));
  const old = (await chrome.storage.local.get(KEY_VOD_VIDEO_WATCH_CARD))[KEY_VOD_VIDEO_WATCH_CARD];
  return { rows: legacy.length ? legacy : (old?.videoId === wrap.videoId ? old.card?.videoRows || [] : []), card: old?.videoId === wrap.videoId ? old.card : null };
}
/** @param {string} key @param {any} data @param {any} previous */
async function save(key, data, previous) {
  if (!key.startsWith(VIDEO_RECORD_PREFIX)) throw new Error('invalid_video_record_key');
  const db = await openYtCommentsDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction('comments', 'readwrite');
    const store = tx.objectStore('comments');
    const old = new Map((previous.rows || []).map(r => [r.id, r]));
    const kept = new Set(data.rows.map(r => r.id));
    for (const r of previous.rows || []) if (!kept.has(r.id)) store.delete(`${key}:${r.id}`);
    for (const r of data.rows) {
      if (old.get(r.id) === r) continue;
      store.put({ ...r, pk: `${key}:${r.id}`, videoId: key });
    }
    store.put({ pk: `${key}:__video_card__`, id: '__video_card__', videoId: key, card: data.card, recordedAt: Date.now() });
    tx.oncomplete = () => resolve(undefined);
    tx.onerror = () => reject(tx.error || new Error('video_record_write_failed'));
    tx.onabort = () => reject(tx.error || new Error('video_record_write_aborted'));
  });
}
export const store = createVideoRecordedCardStore({ load, save, cacheValid: async (key, card) => (await readVideoRecordedCard(key))?.card?.recordRevision === card.recordRevision, publish: async wrap => {
  if (wrap.sourceTabId != null) {
    const tab = await chrome.tabs.get(wrap.sourceTabId);
    if (!pageShowsVideo(tab.url, wrap.videoId)) return;
    if (isTtFeedUrl(tab.url)) wrap = { ...wrap, feedTabId: wrap.sourceTabId };
  }
  const published = { ...wrap }; delete published.sourceTabId;
  await chrome.storage.local.set({ [KEY_VOD_VIDEO_WATCH_CARD]: published });
} });
/** @param {any} message @param {any} sender */
export async function storeVideoRecordedCard(message, sender) {
  if (await isRecordingConsentPending()) throw new Error('recording_consent_pending');
  const wrap = message.wrap;
  const page = vodIdentityFromPageKey(wrap?.videoId);
  if (!page || wrap?.card?.videoId !== page.pageKey || wrap?.card?.platform !== page.platform || !Array.isArray(message.rows)) throw new Error('video_record_identity_mismatch');
  // sender.url は文書を読み込んだときの URL のまま(ページの中で一覧から録画へ移っても変わらない)。いまの URL はタブに聞く
  const url = sender?.tab?.id != null ? (await chrome.tabs.get(sender.tab.id)).url : sender?.url;
  if (!pageShowsVideo(url, page.pageKey)) throw new Error('video_record_navigation_changed');
  // 横の欄で記録を OFF にしている間は、動画・録画のコメントを記録の箱(vrec:)に足さない。今読んだ分のカードだけ横の欄へ出す(見るだけ)
  if (!(await isVideoRecordingAllowed(page.platform))) {
    // 記録を止めていた間のカードの印。あとで記録を戻しても、このカードからは控えへ書き直さない
    const published = { ...wrap, recordingPaused: true };
    if (isTtFeedUrl(url) && sender?.tab?.id != null) published.feedTabId = sender.tab.id;
    await chrome.storage.local.set({ [KEY_VOD_VIDEO_WATCH_CARD]: published });
    return { count: message.rows.length, recording: false };
  }
  return store({ ...wrap, sourceTabId: sender.tab?.id }, message.rows);
}

/** 動画別の保存済みメタ行だけを読む。別タブの最新カードと混ぜない。
 * @param {string} key */
export async function readVideoRecordedCard(key) {
  if (!/^vrec:(?:lv[0-9]+|(?:sm|so|nm)[0-9]+)$/.test(key)) return null;
  const db = await openYtCommentsDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction('comments', 'readonly');
    const req = tx.objectStore('comments').get(`${key}:__video_card__`);
    req.onsuccess = () => { const card = req.result?.card; resolve(card ? { videoId: card.videoId, at: req.result.recordedAt, card } : null); };
    req.onerror = () => reject(req.error);
  });
}
