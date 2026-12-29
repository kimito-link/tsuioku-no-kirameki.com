/**
 * 放送の全コメントを「IndexedDB(SW集約書きの正本) → chrome.storage チャンク → テール」の
 * 優先順で読む共有リーダ。
 *
 * v0.1.881: popup-entry.js のローカル `readAllCommentsForLive`(v0.1.853 の正本)を【そのまま】
 *   共有 lib に抽出。popup と live-view(応援ライブビュー)が同じ多段ソースで全コメントを読むことで、
 *   応援者ランキング/レポートが「IDB に無いだけ(=chrome.storage チャンクに在る)」で空になる退行を断つ。
 *   会議結論=自作の再現でなく本物を両方が import。chrome.storage 依存は getMany 注入でテスト可能に。
 *
 * 設計(seam): I/O(chrome.storage.local.get / IDB open)は呼び出し側が deps で渡す。lib 本体は
 *   優先順ロジックだけを持つ(純粋寄り)。popup/live-view はそれぞれ本物の I/O を渡す=スタブ無し。
 */

import { readChunkedComments } from './commentChunkStore.js';
import { commentsStorageKey, watchSnapshotStorageKey } from './storageKeys.js';
import { correctBeginBasedVposRowsForSnapshot } from './vposBase.js';
import { TAIL_MAX_ROWS, tailStorageKey } from './commentTailBuffer.js';
import { mergeTailRowsIntoDisplay } from './mergeTailRowsIntoDisplay.js';
import { parseArrivalCommentText } from './parseArrivalComment.js';
import { ytExportRowsAtPostedTime } from './youtube/ytPostedAt.js';
import { isSwBackfillStagedForLive, swBackfillSpillRows, swBackfillStagedKey, swBackfillStagedSpillKeys } from './swBackfillStaging.js';
import { mergeCommentDbRowsWithLocal } from './mergeCommentDbRowsWithLocal.js';

/** 書き出しの本体読み。視聴中は組み立てに数秒かかることがある。短い時間切れでテールだけに落ちない。 */
export const EXPORT_COMMENT_READ_TIMEOUT_MS = 20_000;

/**
 * テール行を表示用に正規化(text 空除去・id/liveId/capturedAt 補完)。popup の同名ヘルパと同一。
 * @param {unknown} rows
 * @param {string} lv
 * @param {number} nowMs
 * @returns {Array<Record<string, unknown>>}
 */
export function normalizeTailRowsForDisplay(rows, lv, nowMs) {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const lid = String(lv || '').trim().toLowerCase();
  /** @type {Array<Record<string, unknown>>} */
  const out = [];
  for (let i = 0; i < rows.length; i += 1) {
    const r = /** @type {Record<string, unknown>} */ (rows[i]);
    if (!r || typeof r !== 'object') continue;
    const text = String(r.text ?? '').trim();
    if (!text) continue;
    const cap = Number(r.capturedAt);
    const hasCap = Number.isFinite(cap) && cap > 0;
    // 来場文の時刻は取り込み時に入っている。表示のときに「今」を打つと、
    // 別の時刻の本物の来場が同じ瞬間に見え、件数を落とす。
    /** @type {Record<string, unknown>} */
    const row = {
      ...r,
      id: String(r.id || `nls_tail_${lid}_${i}`),
      liveId: lid,
      text
    };
    if (hasCap) row.capturedAt = cap;
    else if (!parseArrivalCommentText(text)) row.capturedAt = nowMs;
    out.push(row);
  }
  return out;
}

/**
 * 取り置き(nls_swbf_staged_<lv>)の行を表示用の行へ足す。読むだけで書かない。
 *   取り置きは、その配信のページを開いたタブ(記録中)が記録へ畳み込むまで記録に無い。ch… のタブが次の枠へ
 *   移ると前の枠のページは開かれないので、書き出し・HTML レポートに出ないままだった。畳み込むのは今までどおり
 *   記録中のタブだけ(記録の書き手を増やさない)。読む側は重ねて見せるだけ。
 *   取り置きは記録のどこと重なるか分からない(SW の遡り取得・畳み込みの最中は両方にある)ので全件と突き合わせる。
 * @param {unknown[]} rows 本体(+テール)の行
 * @param {unknown} staged 取り置きの値(chrome.storage の生の値)
 * @param {string} lv
 * @param {number} nowMs
 * @returns {unknown[]}
 */
export function mergeStagedRowsIntoDisplay(rows, staged, lv, nowMs) {
  if (!isSwBackfillStagedForLive(staged, lv)) return rows;
  const lid = String(lv || '').trim().toLowerCase();
  const raw = /** @type {{ rows: unknown[] }} */ (staged).rows;
  // テールの番号(nls_tail_<lv>_<i>)と重ならない仮の番号にする。
  const withIds = raw.map((r, i) =>
    r && typeof r === 'object' && !(/** @type {any} */ (r).id) ? { ...r, id: `nls_swbf_${lid}_${i}` } : r
  );
  const add = normalizeTailRowsForDisplay(withIds, lv, nowMs);
  return mergeTailRowsIntoDisplay(Array.isArray(rows) ? rows : [], add, { liveId: lv, lookbackAll: true });
}

/** @param {unknown} r */
const commentNoOf = (r) => (r && typeof r === 'object' ? String(/** @type {any} */ (r).commentNo ?? '').trim() : '');

/**
 * 取り置きを重ね、読んだ行の時刻を vpos の基準で読み直す(保存は書き換えない・lib/vposBase.js)。
 *   取り置きと視聴スナップショット(その番組の vposBaseTime・開始)は1回の読みでまとめて取る。
 * @param {string} lv
 * @param {unknown[]} rows
 * @param {(keys: string[]) => Promise<Record<string, unknown>>} getMany
 * @param {number} nowMs
 */
async function withStagedRows(lv, rows, getMany, nowMs) {
  const key = swBackfillStagedKey(lv);
  const snapKey = watchSnapshotStorageKey(lv);
  /** @type {Record<string, unknown>} */
  let bag = {};
  try {
    bag = (await getMany([key, snapKey])) || {};
  } catch {
    return rows; // 取り置きは任意(読めなければ本体のみ)
  }
  const merged = await mergeStagedFromBag(lv, rows, bag[key], getMany, nowMs);
  return correctBeginBasedVposRowsForSnapshot(merged, bag[snapKey], lv);
}

/**
 * @param {string} lv
 * @param {unknown[]} rows
 * @param {unknown} staged
 * @param {(keys: string[]) => Promise<Record<string, unknown>>} getMany
 * @param {number} nowMs
 */
async function mergeStagedFromBag(lv, rows, staged, getMany, nowMs) {
  try {
    // 本体の 30,000 行からあふれた古い行(spill の鍵)も、古い順に本体の前へつないで重ねる。
    const spillKeys = isSwBackfillStagedForLive(staged, lv) ? swBackfillStagedSpillKeys(staged, lv) : [];
    if (!spillKeys.length) return mergeStagedRowsIntoDisplay(rows, staged, lv, nowMs);
    const spillBag = (await getMany(spillKeys)) || {};
    const spillRows = spillKeys.flatMap((k) => swBackfillSpillRows(spillBag[k], lv));
    // spill へ移した後に同じ番号がもう一度取り置かれていたら、新しい側(本体)の1行だけにする。
    const baseNos = new Set(/** @type {{ rows: unknown[] }} */ (staged).rows.map(commentNoOf).filter(Boolean));
    const older = spillRows.filter((r) => { const no = commentNoOf(r); if (!no) return true; if (baseNos.has(no)) return false; baseNos.add(no); return true; });
    const all = older.concat(/** @type {{ rows: unknown[] }} */ (staged).rows);
    return mergeStagedRowsIntoDisplay(rows, { .../** @type {object} */ (staged), rows: all }, lv, nowMs);
  } catch {
    return rows; // 取り置きは任意(読めなければ本体のみ)
  }
}

/**
 * 放送の全コメントを多段ソースで読む。IDB と chrome.storage チャンク+テールを重ねる(+取り置き)。
 *   記録の書き先は 2026-06-01 から常に chrome.storage。昔 IDB を使った配信は IDB に1行でもあると
 *   chrome.storage を読まず、その後の記録が落ちていた。重ね方は lib/mergeCommentDbRowsWithLocal.js
 *   (自動バックアップと同じ決まり・同じコメントは chrome.storage の行)。
 *
 * @param {string} lv lv123...
 * @param {{
 *   readAllFromCommentDb: (lv: string) => Promise<unknown[]|null>,
 *   getMany: (keys: string[]) => Promise<Record<string, unknown>>,
 *   nowMs: number
 * }} deps
 *   - readAllFromCommentDb: 拡張オリジン IDB から全件(無ければ null)。popup/live-view が本物を渡す。
 *   - getMany: chrome.storage.local.get 相当(リトライ付きでも素でも可)。
 *   - nowMs: Date.now()(テスト固定用に注入)。
 * @returns {Promise<unknown[]>}
 */
export async function readAllCommentsForLive(lv, deps) {
  const { readAllFromCommentDb, getMany, nowMs } = deps;
  const fromDb = await readAllFromCommentDb(lv);
  const mainKey = commentsStorageKey(lv);
  /** @type {unknown[]} */
  let rows = [];
  try {
    const res = await readChunkedComments(lv, mainKey, (keys) => getMany(keys));
    rows = Array.isArray(res.rows) ? res.rows : [];
  } catch {
    rows = [];
  }
  try {
    const tKey = tailStorageKey(lv);
    const tailBag = await getMany([tKey]);
    const tail = normalizeTailRowsForDisplay(
      /** @type {Record<string, unknown>} */ (tailBag)[tKey],
      lv,
      nowMs
    );
    if (tail.length) rows = mergeTailRowsIntoDisplay(rows, tail, { liveId: lv });
  } catch {
    /* テールは任意（取れなければ本体のみ） */
  }
  return withStagedRows(lv, mergeCommentDbRowsWithLocal(lv, fromDb, rows), getMany, nowMs);
}

/**
 * 自動バックアップ(extension/background.js の控え)の行。POP の読み(readAllCommentsForLive)と同じ行にする。
 *   同じ物を同じ順で使う: チャンク(印付きの通信の行を畳む)→ テールを本体の末尾と突き合わせて足す → IndexedDB と重ねる → 取り置きを重ねる。
 *   2026-12-29: 控えはチャンクとテールをつないでいたので、畳み込みの途中(チャンクは書けたがテールを空にする前)だと
 *   同じ行が2件入り、取り置き(nls_swbf_staged_<lv>)の行は入っていなかった。
 *   POP と違うところ(行の集まりは変えない):
 *   - 本体・テールが読めなければ投げる(この周期は控えを作らない。読めない分を「無い」として控えにしない)。
 *     取り置きは POP と同じく任意(読めなければ取り置き無しの控え)。
 *   - 時刻を vpos の基準で読み直さない(表示のためだけの読み直し。控えは保存した値のまま)。
 * @param {string} lv
 * @param {{
 *   dbRows: unknown[]|null,
 *   getMany: (keys: string[]) => Promise<Record<string, unknown>>,
 *   nowMs: number,
 *   onPartial?: () => void
 * }} deps dbRows: 昔 IndexedDB へ移した配信の IndexedDB の行(移していなければ null)。onPartial: 本体の一部が読めなかったときに呼ぶ
 * @returns {Promise<unknown[]>}
 */
export async function readAllCommentsForBackup(lv, deps) {
  const { dbRows, getMany, nowMs, onPartial } = deps;
  const res = await readChunkedComments(lv, commentsStorageKey(lv), (keys) => getMany(keys));
  if (res.complete === false) onPartial?.();
  let rows = Array.isArray(res.rows) ? res.rows : [];
  const tKey = tailStorageKey(lv);
  const tail = normalizeTailRowsForDisplay((await getMany([tKey]))[tKey], lv, nowMs);
  if (tail.length) rows = mergeTailRowsIntoDisplay(rows, tail, { liveId: lv });
  rows = mergeCommentDbRowsWithLocal(lv, dbRows, rows);
  const key = swBackfillStagedKey(lv);
  /** @type {Record<string, unknown>} */
  let bag = {};
  try {
    bag = (await getMany([key])) || {};
  } catch {
    return rows; // 取り置きは任意(POP と同じ)
  }
  return mergeStagedFromBag(lv, rows, bag[key], getMany, nowMs);
}

/**
 * 本体が空で、テールが画面用の上限以上なら、本体の読みが間に合わず最新分だけが返った。
 * 記録の本体は別にあるので、もう一度読む。テールだけの本物の記録(上限未満)は読み直さない。
 * @param {unknown} bodyRows
 * @param {unknown} tailRows
 */
export function exportBodyNeedsAnotherRead(bodyRows, tailRows) {
  const bodyN = Array.isArray(bodyRows) ? bodyRows.length : 0;
  const tailN = Array.isArray(tailRows) ? tailRows.length : 0;
  return bodyN === 0 && tailN >= TAIL_MAX_ROWS;
}

/**
 * 書き出しの行。本体があればテールは未保存の足し分だけ。本体が空のときはテールを残す(捨てない)。
 * @param {unknown} bodyRows
 * @param {unknown} tailRows
 * @param {string} liveId
 */
export function assembleExportComments(bodyRows, tailRows, liveId) {
  const body = Array.isArray(bodyRows) ? bodyRows : [];
  const tail = Array.isArray(tailRows) ? tailRows : [];
  if (!tail.length) return body;
  if (!body.length) return tail;
  return mergeTailRowsIntoDisplay(body, tail, { liveId });
}

/**
 * @param {string} lv
 * @param {(keys: string[]) => Promise<Record<string, unknown>>} getMany
 * @param {number} nowMs
 */
async function readStoredBodyAndTail(lv, getMany, nowMs) {
  const mainKey = commentsStorageKey(lv);
  /** @type {unknown[]} */
  let rows = [];
  try {
    const res = await readChunkedComments(lv, mainKey, (keys) => getMany(keys));
    rows = Array.isArray(res.rows) ? res.rows : [];
  } catch {
    rows = [];
  }
  /** @type {unknown[]} */
  let tail = [];
  try {
    const tKey = tailStorageKey(lv);
    const tailBag = await getMany([tKey]);
    tail = normalizeTailRowsForDisplay(
      /** @type {Record<string, unknown>} */ (tailBag)[tKey],
      lv,
      nowMs
    );
  } catch {
    tail = [];
  }
  return { rows, tail };
}

/**
 * 書き出し専用の全件。視聴タブが開いているあいだ、画面用テールは最新 TAIL_MAX_ROWS 件だけになる。
 * 本体の読みが時間切れで空だと、そのテールだけを書き出して前半が落ちる。本体が空でテールが上限以上なら、
 * 組み立てが終わったあとの本体をもう一度読む。表示の見回りはここを使わない。
 * @param {string} lv
 * @param {{
 *   readAllFromCommentDb: (lv: string) => Promise<unknown[]|null>,
 *   getMany: (keys: string[]) => Promise<Record<string, unknown>>,
 *   nowMs: number
 * }} deps
 */
export async function readCommentsForExport(lv, deps) {
  const { readAllFromCommentDb, getMany, nowMs } = deps;
  const fromDb = await readAllFromCommentDb(lv);
  const dbRows = Array.isArray(fromDb) ? fromDb : [];
  let stored = await readStoredBodyAndTail(lv, getMany, nowMs);
  if (exportBodyNeedsAnotherRead(stored.rows, stored.tail)) {
    const again = await readStoredBodyAndTail(lv, getMany, nowMs);
    if (again.rows.length) stored = again;
  }
  // IDB と保存した本体を重ねる(長い方だけを選ぶと、片方にしか無い行が落ちる)。視聴中の画面用テールは後で足す。
  const body = mergeCommentDbRowsWithLocal(lv, dbRows, stored.rows);
  // アーカイブのチャットのリプレイの行は書かれた時刻にする(YouTube 版の横の欄の「💾 HTML」・ニコ生の行は触らない)
  const rows = await withStagedRows(lv, assembleExportComments(body, stored.tail, lv), getMany, nowMs);
  return ytExportRowsAtPostedTime(rows);
}
