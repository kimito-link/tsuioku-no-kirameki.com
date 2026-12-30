// ytVideoCommentArchive.js — 動画・録画のコメントを、マーケHTML のために記録の箱(ライブと同じ yt_kirameki_db)へ控える・読む(v0.1.2310)。
// 【この箱に入るもの】控えを書く順番待ち・上限を超えたときに古い動画から消すこと・控えを読むこと(background だけが使う)
// 【この箱に入らないもの】決まり(鍵・行の形・上限・消す順 = src/lib/videoWatch/videoCommentArchive.js)・通信・タイマー・Observer
// 【書けるstorageキー】なし(IndexedDB の記録の箱の、鍵の頭が 'vc:' の行だけ。ライブの記録の行には触らない)
import {
  appendYtStreamCommentsIdb,
  getYtStreamCommentsByVideoId,
  countYtStreamComments,
  scanYtCommentsByVideoIdPrefix,
  deleteOldestYtCommentsOfVideo,
  resetYtCommentsDb,
} from './ytIdbStore.js';
import {
  VIDEO_ARCHIVE_KEY_PREFIX,
  VIDEO_ARCHIVE_CAP,
  VIDEO_ARCHIVE_PRUNE_TO,
  isVideoArchiveKey,
  planVideoArchivePrune,
  archiveJobForStoredVideoCard,
} from '../../src/lib/videoWatch/videoCommentArchive.js';
import { KEY_NICO_VIDEO_WATCH_CARD, KEY_VOD_VIDEO_WATCH_CARD } from '../../src/lib/storageKeys.js';
import { isVideoRecordingAllowed } from '../../src/extension/recordingConsentGate.js';

/** 控えの鍵からサービス。ニコニコ動画(sm/so/nm)だけニコ生の横の欄のスイッチ、ほかは他サービス版のスイッチ @param {string} key */
const archivePlatformOfKey = (key) => (/^vc:(?:sm|so|nm)\d+$/.test(String(key)) ? 'niconico' : '');

/** 書く順番待ち(1 本ずつ。ライブの記録の順番待ちとは別なので、ライブの保存を待たせない) */
let chain = Promise.resolve();
/**
 * この起動の間に控えた番号と、アイコンの URL も控えたか(鍵ごと・直近 3 本)。同じ 2 万件を 15 秒ごとに書き直さない。
 *   YouTube は画面に近づくまで顔の URL が無いので、あとから URL が付いた行は 1 度だけ書き足す。
 * @type {Map<string, Map<string, boolean>>}
 */
const seenByKey = new Map();

/** 計器: 最後に控えた/消した様子(デバッグ用・メモリだけ) */
export const videoCommentArchiveDiag = { lastKey: '', lastAdded: 0, lastTotal: 0, lastDropped: 0, lastTrimmed: 0, lastError: '' };

/** 1 回の失敗で控えを空のままにしない。切れたつながりは開き直して、同じ行をこの場で書き直す */
const ARCHIVE_WRITE_ATTEMPTS = 3;

/**
 * @param {string} key
 * @param {any[]} rows videoArchiveRowsFromRecordRows の行
 * @param {{ cap?: number, target?: number }} limits
 */
async function writeArchive(key, rows, limits) {
  const cap = Number(limits.cap) > 0 ? Math.floor(Number(limits.cap)) : VIDEO_ARCHIVE_CAP;
  const target = Number(limits.target) > 0 ? Math.floor(Number(limits.target)) : VIDEO_ARCHIVE_PRUNE_TO;
  const res = await appendYtStreamCommentsIdb(key, rows);
  videoCommentArchiveDiag.lastKey = key;
  videoCommentArchiveDiag.lastAdded = Array.isArray(res?.newlyAdded) ? res.newlyAdded.length : 0;
  // 上限の確かめは鍵だけ数える(中身は読まない)。超えたときだけ中身を読んで消す順を決める
  const scan = await scanYtCommentsByVideoIdPrefix(VIDEO_ARCHIVE_KEY_PREFIX);
  let total = 0;
  for (const n of Object.values(scan.counts)) total += n;
  videoCommentArchiveDiag.lastTotal = total;
  if (total <= cap) return;
  const full = await scanYtCommentsByVideoIdPrefix(VIDEO_ARCHIVE_KEY_PREFIX, { withLastAt: true });
  const plan = planVideoArchivePrune({ counts: full.counts, lastAt: full.lastAt, keepKey: key, cap, target });
  let dropped = 0;
  for (const k of plan.dropKeys) {
    dropped += await deleteOldestYtCommentsOfVideo(k);
    seenByKey.delete(k);
  }
  const trimmed = plan.trimKeep > 0 ? await deleteOldestYtCommentsOfVideo(key, plan.trimKeep) : 0;
  if (trimmed > 0) seenByKey.delete(key);
  videoCommentArchiveDiag.lastDropped = dropped;
  videoCommentArchiveDiag.lastTrimmed = trimmed;
}

/**
 * 控えに足す(新しい番号の分だけ)。順番待ちに入れて、すぐ返る。失敗しても視聴・ライブの記録は止めない。
 * 横の欄で記録を OFF にしている間(同意の前も)は控えない。順番待ちの中で見るので、OFF にした後に届いた分も書かない。
 * @param {string} key videoArchiveKey の鍵('vc:…')
 * @param {any[]} rows videoArchiveRowsFromRecordRows の行
 * @param {{ cap?: number, target?: number }} [limits] 試験用(省くと決まりの 20,000 / 18,000)
 * @returns {Promise<void>}
 */
export function queueVideoCommentArchive(key, rows, limits = {}) {
  if (!isVideoArchiveKey(key) || !Array.isArray(rows) || !rows.length) return chain;
  // 届いたときと書くときの両方で ON のときだけ控える(OFF の間に届いた分を、あとで ON に戻してから書かない)
  const allowedOnArrival = isVideoRecordingAllowed(archivePlatformOfKey(key));
  chain = chain.then(async () => {
    if (!(await allowedOnArrival)) return;
    if (!(await isVideoRecordingAllowed(archivePlatformOfKey(key)))) return;
    await writeFreshArchiveRows(key, rows, limits);
  });
  return chain;
}

/** @param {string} key @param {any[]} rows @param {{ cap?: number, target?: number }} limits */
async function writeFreshArchiveRows(key, rows, limits) {
  let seen = seenByKey.get(key);
  if (!seen) {
    seen = new Map();
    seenByKey.set(key, seen);
    while (seenByKey.size > 3) seenByKey.delete(/** @type {string} */ (seenByKey.keys().next().value));
  }
  const s = seen;
  const fresh = rows.filter((r) => {
    if (!r || !r.commentId) return false;
    const hadIcon = s.get(String(r.commentId));
    return hadIcon === undefined || (!hadIcon && !!r.iconUrl);
  });
  if (!fresh.length) return;
  for (const r of fresh) s.set(String(r.commentId), !!r.iconUrl);
  let lastErr = null;
  for (let attempt = 0; attempt < ARCHIVE_WRITE_ATTEMPTS; attempt += 1) {
    try {
      await writeArchive(key, fresh, limits);
      videoCommentArchiveDiag.lastError = '';
      return;
    } catch (err) {
      lastErr = err;
      // 切れたつながりのままだと、書き直しも全部失敗する。つながりはライブの記録の読み出しと共用なので、ほかの失敗では最後の1回の前だけ
      if (/** @type {any} */ (err)?.name === 'InvalidStateError' || attempt === ARCHIVE_WRITE_ATTEMPTS - 2) resetYtCommentsDb();
    }
  }
  // この場で書けなかった分は次の知らせで書き直す。視聴・ライブの記録は止めない
  for (const r of fresh) s.delete(String(r.commentId));
  videoCommentArchiveDiag.lastError = String(lastErr && /** @type {any} */ (lastErr).message || lastErr).slice(0, 120);
}

/**
 * 控えの行。vrec: に行があればそちら(カードの印だけは除く)。無ければ vc:。
 * 読めなかったときは投げる(空と取り違えない)。
 * @param {string} key
 * @returns {Promise<any[]>}
 */
async function loadArchiveRows(key) {
  const recorded = await getYtStreamCommentsByVideoId(key.replace(/^vc:/, 'vrec:'));
  if (recorded.length) return recorded.filter(r => r.id !== '__video_card__');
  return getYtStreamCommentsByVideoId(key);
}

/**
 * 裏方の再起動で順番待ちが消えても、storage に残っているカードをこの鍵だけ控えへ書き直す。
 * 別の動画のカードは混ぜない。storage が無い・読めないときは何もしない。
 * @param {string} key
 */
async function backfillArchiveFromStoredCards(key) {
  const area = globalThis.chrome?.storage?.local;
  if (!area) return;
  const nowMs = Date.now();
  for (const storageKey of [KEY_VOD_VIDEO_WATCH_CARD, KEY_NICO_VIDEO_WATCH_CARD]) {
    let bag;
    try {
      bag = await area.get(storageKey); // get だけ取り出して呼ぶと Chrome は Illegal invocation で投げる
    } catch {
      continue;
    }
    const wrap = bag && typeof bag === 'object' ? bag[storageKey] : null;
    const got = archiveJobForStoredVideoCard(wrap, { nowMs });
    if (got && got.key === key) await queueVideoCommentArchive(got.key, got.rows);
  }
}

/**
 * 控えを読む(古い順)。控えが無いときだけ []。読めなかったときは投げる(0件と取り違えると、直近だけのレポートが黙ってできる)。
 * vc: が空なら、storage に残った同じ動画のカードを書き直してから読み直す。
 * @param {string} key
 * @returns {Promise<any[]>}
 */
export async function readVideoCommentArchive(key) {
  if (!isVideoArchiveKey(key) && !/^vrec:(?:lv[0-9]+|(?:sm|so|nm)[0-9]+)$/.test(key)) return [];
  await chain.catch(() => {});
  const first = await loadArchiveRows(key);
  if (first.length || !isVideoArchiveKey(key)) return first;
  await backfillArchiveFromStoredCards(key);
  await chain.catch(() => {});
  return loadArchiveRows(key);
}

/**
 * 控えの件数だけ(行は読まない)。読む側と同じく、vrec: があればそちらを数える。
 * @param {string} key
 * @returns {Promise<number>}
 */
export async function countVideoCommentArchive(key) {
  if (!isVideoArchiveKey(key)) return 0;
  return (await countYtStreamComments(key.replace(/^vc:/, 'vrec:'))) || countYtStreamComments(key);
}
