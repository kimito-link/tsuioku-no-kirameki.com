/**
 * 0.1.69 (AY): empty state（配信なし）popup で「前回の配信」cards を復元するために、
 * `nls_broadcast_summary_v1` IDB から最新（capturedAt 最大）の 1 行を読み出し、
 * 同じ liveId の中での **最新行**を返す純粋関数群。
 *
 * 設計:
 * - `byCapturedAt` index を `prev` 方向に走査し最初の行を採用する
 *   （`listRecentUniqueBroadcastLiveIds` と同じ index で軽量）
 * - 古すぎる行（しきい値超過）は null を返す。デフォルトしきい値は 30 日。
 *   これより古い場合は empty state で「前回の配信」を出すと体感が悪い
 *   （「最近見た放送」じゃない）ので、case A（hide）に倒す。
 * - undefined 許容のフィールドは undefined のまま返す。呼出元 popup-entry が
 *   描画時にフォールバック表記を選ぶ。
 *
 * 注意:
 * - row の中で `viewerCountFromDom` は **その時点での値** であり、放送が伸びた
 *   後の数字ではない（broadcastSessionSummary は 60 秒間欠 sample）。
 *   empty state は最新 sample をそのまま「前回の配信の様子」として表示する。
 * - 2026-12-15: 推定同時接続だけは同じ配信の全 sample のピーク（最新 sample は帰り際の 12 人などで、
 *   マーケの同接グラフの山頂 85 人と食い違っていた）。決め方は concurrentTimelineSeries.js に任せる
 *   → summarizeLastBroadcastSession / loadLastBroadcastSession。
 * - 2026-12-22: 来場者数・公式コメント数も同じ配信の全 sample の一番大きい値（累計は減らない）。
 *   最新 sample は終了後に WS が止まり、ページを開いたときの来場（埋め込みの watchCount）に戻ったり null になったりして、
 *   HTML レポート・メディアキット・マーケ（resolveBroadcastVisitorCount / resolveOfficialCommentCount.js）と食い違っていた
 *   → lastBroadcastSessionCounts。
 */

import {
  BROADCAST_SUMMARY_MAX_PER_LIVE,
  BROADCAST_SUMMARY_STORE,
  listBroadcastSessionSummaryForLive
} from './broadcastSessionSummaryDb.js';
import { BROADCAST_CH_SESSION_GAP_MS, latestBroadcastSessionRows } from './broadcastSessionRows.js';
import { buildConcurrentTimelineSeries } from './concurrentTimelineSeries.js';
import { isLiveEndedFlag, liveEndedStorageKey } from './liveEndedFlag.js';
import { resolveBroadcastVisitorCount } from './resolveVisitorCount.js';
import { resolveBroadcastOfficialCommentCount } from './resolveOfficialCommentCount.js';
import { jstParts } from './kouhaku/time.js';

/**
 * ch…（チャンネル放送）の行で、これより間が空いたら前の番組の行とみなす。
 * 値と切り方の正本は broadcastSessionRows.js（HTML レポート・マーケ・メディアキットと同じ）。
 */
export const LAST_BROADCAST_CH_SESSION_GAP_MS = BROADCAST_CH_SESSION_GAP_MS;

/** デフォルトの「前回の配信」許容鮮度（30 日） */
export const DEFAULT_LAST_BROADCAST_FRESHNESS_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * @typedef {import('./broadcastSessionSummaryDb.js').BroadcastSessionSummaryRow} Row
 */

/**
 * @param {IDBDatabase|null|undefined} db
 * @param {{ nowMs?: number, freshnessMs?: number }} [opts]
 * @returns {Promise<Row|null>}
 */
export async function loadLastBroadcastSummary(db, opts = {}) {
  if (!db) return null;
  const nowMs =
    typeof opts.nowMs === 'number' && Number.isFinite(opts.nowMs)
      ? opts.nowMs
      : Date.now();
  const freshnessMs =
    typeof opts.freshnessMs === 'number' &&
    Number.isFinite(opts.freshnessMs) &&
    opts.freshnessMs > 0
      ? opts.freshnessMs
      : DEFAULT_LAST_BROADCAST_FRESHNESS_MS;

  return new Promise((resolve, reject) => {
    /** @type {IDBTransaction|undefined} */
    let tx;
    try {
      tx = db.transaction(BROADCAST_SUMMARY_STORE, 'readonly');
    } catch (e) {
      reject(e);
      return;
    }
    const store = tx.objectStore(BROADCAST_SUMMARY_STORE);
    const idx = store.index('byCapturedAt');
    const req = idx.openCursor(null, 'prev');
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const cur = req.result;
      if (!cur) {
        resolve(null);
        return;
      }
      const row = /** @type {Row} */ (cur.value);
      const capturedAt =
        typeof row?.capturedAt === 'number' && Number.isFinite(row.capturedAt)
          ? row.capturedAt
          : 0;
      if (capturedAt <= 0 || nowMs - capturedAt > freshnessMs) {
        resolve(null);
        return;
      }
      const lid = String(row?.liveId || '').trim();
      if (!lid) {
        resolve(null);
        return;
      }
      resolve(row);
    };
  });
}

/**
 * 「前回の配信」表示用のビュー型（純粋）。
 * `loadLastBroadcastSummary` で取った row を、popup の cards / banner /
 * action button が必要な形にフラットに整形する。
 *
 * 文字列が空 / 数値が finite でないフィールドは undefined のまま残す
 * （呼出元 popup-entry がフォールバック文言を選ぶ）。
 *
 * @param {Row|null|undefined} row
 * @returns {{
 *   liveId: string,
 *   capturedAt: number,
 *   watchUrl: string,
 *   commentStorageCount: number,
 *   peakConcurrentEstimate: number|null,
 *   officialCommentCount: number|null,
 *   officialViewerCount: number|null,
 *   viewerCount: number|null,
 *   broadcastTitle?: string,
 *   broadcasterName?: string,
 *   broadcasterUserId?: string,
 *   broadcasterIconUrl?: string,
 *   broadcasterPageUrl?: string,
 *   thumbnailUrl?: string
 * } | null}
 */
export function buildLastBroadcastReviewView(row) {
  if (!row || typeof row !== 'object') return null;
  const liveId = String(row.liveId || '').trim();
  if (!liveId) return null;

  const capturedAt =
    typeof row.capturedAt === 'number' && Number.isFinite(row.capturedAt)
      ? row.capturedAt
      : 0;
  if (capturedAt <= 0) return null;

  /**
   * @param {unknown} v
   * @returns {number|null}
   */
  const finiteOrNull = (v) =>
    typeof v === 'number' && Number.isFinite(v) ? v : null;

  /**
   * @param {unknown} v
   * @returns {string|undefined}
   */
  const trimOrUndef = (v) => {
    if (typeof v !== 'string') return undefined;
    const t = v.trim();
    return t || undefined;
  };

  const vc =
    typeof row.viewerCountFromDom === 'number' &&
    Number.isFinite(row.viewerCountFromDom) &&
    row.viewerCountFromDom >= 0
      ? row.viewerCountFromDom
      : null;

  return {
    liveId,
    capturedAt,
    watchUrl: String(row.watchUrl || '').trim(),
    commentStorageCount:
      typeof row.commentStorageCount === 'number' &&
      Number.isFinite(row.commentStorageCount)
        ? row.commentStorageCount
        : 0,
    peakConcurrentEstimate: finiteOrNull(row.peakConcurrentEstimate),
    officialCommentCount: finiteOrNull(row.officialCommentCount),
    officialViewerCount: finiteOrNull(row.officialViewerCount),
    viewerCount: vc,
    broadcastTitle: trimOrUndef(row.broadcastTitle),
    broadcasterName: trimOrUndef(row.broadcasterName),
    broadcasterUserId: trimOrUndef(row.broadcasterUserId),
    broadcasterIconUrl: trimOrUndef(row.broadcasterIconUrl),
    broadcasterPageUrl: trimOrUndef(row.broadcasterPageUrl),
    thumbnailUrl: trimOrUndef(row.thumbnailUrl)
  };
}

/**
 * 「前回の配信（4/30 8:37〜）」のような indicator 文字列を作る純粋関数。
 *
 * 当日なら「前回（HH:mm 〜）」、別日なら「前回（M/D HH:mm 〜）」、
 * 7 日以上前なら「前回（YYYY/M/D 〜）」。
 * 2026-12-15: capturedAt は配信の【最初】の記録時刻を渡す（以前は最後の時刻で、開始に見えて終わりだった）。
 * endAt（最後の記録・終了時刻）を渡すと「前回（22:10 〜 23:58）」。日をまたげば終わりも M/D つき。
 * 開始と同じ・無効・7 日以上前なら終わりは出さない。
 *
 * @param {number} capturedAt epoch ms（配信の最初の記録）
 * @param {number} [nowMs] テスト用に時刻を注入できる
 * @param {number|null} [endAt] epoch ms（配信の終わり）
 * @returns {string}
 */
export function formatLastBroadcastIndicator(capturedAt, nowMs, endAt) {
  if (typeof capturedAt !== 'number' || !Number.isFinite(capturedAt) || capturedAt <= 0) {
    return '前回の配信';
  }
  const now =
    typeof nowMs === 'number' && Number.isFinite(nowMs) ? nowMs : Date.now();
  // 日付・時刻は日本時間(レポートの表 formatDateTime・番組名と同じ)。PC の時間帯では数えない。
  const d = jstParts(new Date(capturedAt));
  const nd = jstParts(new Date(now));
  /** @param {import('./kouhaku/time.js').JstParts} a @param {import('./kouhaku/time.js').JstParts} b */
  const sameDate = (a, b) => a.year === b.year && a.month === b.month && a.day === b.day;
  const sameDay = sameDate(d, nd);
  const ageMs = Math.max(0, now - capturedAt);
  const sevenDays = 7 * 24 * 60 * 60 * 1000;
  /** @param {import('./kouhaku/time.js').JstParts} x */
  const hm = (x) => `${String(x.hour).padStart(2, '0')}:${String(x.minute).padStart(2, '0')}`;
  /** @param {import('./kouhaku/time.js').JstParts} x */
  const md = (x) => `${x.month}/${x.day}`;
  let endText = '';
  if (typeof endAt === 'number' && Number.isFinite(endAt) && endAt > capturedAt) {
    const e = jstParts(new Date(endAt));
    endText = sameDate(e, d) ? ` ${hm(e)}` : ` ${md(e)} ${hm(e)}`;
  }
  if (sameDay) {
    return `前回（${hm(d)} 〜${endText}）`;
  }
  if (ageMs < sevenDays) {
    return `前回（${md(d)} ${hm(d)} 〜${endText}）`;
  }
  return `前回（${d.year}/${d.month}/${d.day} 〜）`;
}

/** @typedef {{ peakConcurrent: number|null, startAt: number|null, endAt: number|null, visitors: number|null, officialCommentCount: number|null, broadcastTitle?: string }} LastBroadcastSession */
/** @returns {undefined} */
const noBag = () => undefined;
/** @type {LastBroadcastSession} */
const EMPTY_SESSION = Object.freeze({ peakConcurrent: null, startAt: null, endAt: null, visitors: null, officialCommentCount: null });

/**
 * 「前回の配信」カード用に、同じ配信の全 sample から
 * 推定同時接続のピーク・最初の記録時刻・終わりの時刻を出す（純粋）。
 *
 * - ピークは buildConcurrentTimelineSeries（マーケ分析の同接グラフと同じ規則:
 *   各行 officialViewerCount 優先、無ければ peakConcurrentEstimate）の最大値。
 * - 終了の印（nls_live_ended_<id>）の endedAt が最初の記録以降なら、それより後の行は数えない
 *   （終了後の行は視聴者が抜けた後の数字・推定が取れない行）。最初の記録より前の印は前の番組の印なので使わない。
 * - ch… は前の番組の行を切り、最新の配信の行だけを使う（切り方は broadcastSessionRows.js。HTML レポート・マーケ・メディアキットと同じ）。
 * - 来場者数・公式コメント数は累計で減らないので、その配信の行で見えた一番大きい値
 *   （HTML レポート・メディアキット・マーケと同じ resolveBroadcastVisitorCount / resolveBroadcastOfficialCommentCount）。
 *   終了後の行も読む（累計なので一番大きい値は変わらない・レポートも全部の行を読む）。
 * - 2026-12-23: タイトル（broadcastTitle）はその配信の行で一番新しい、空でないもの。無ければ項目ごと持たない。
 *   視聴スナップショットが取れず横の欄の要約から作った代わりの値で書いた行（watchSnapshotFromPanelSummary）にはタイトルが無いので、
 *   最新の 1 行だけ見ると、前の行にタイトルがあっても「（タイトル未取得）」になっていた。
 *
 * @param {ReadonlyArray<Partial<Row>>|null|undefined} rows 順不同
 * @param {{ liveId?: string, endedFlag?: unknown }} [opts]
 * @returns {LastBroadcastSession}
 */
export function summarizeLastBroadcastSession(rows, opts = {}) {
  const numeric = (Array.isArray(rows) ? rows : []).filter(
    (r) => r && typeof r.capturedAt === 'number' && Number.isFinite(r.capturedAt) && r.capturedAt > 0
  );
  const session = latestBroadcastSessionRows(numeric, opts.liveId).map((r) => ({ at: /** @type {number} */ (r.capturedAt), r }));
  if (!session.length) return { ...EMPTY_SESSION };
  const startAt = session[0].at;
  const lastAt = session[session.length - 1].at;
  const flag = /** @type {{ endedAt: number }} */ (opts.endedFlag);
  const endedAt = isLiveEndedFlag(flag) && flag.endedAt >= startAt ? flag.endedAt : null;
  const series = buildConcurrentTimelineSeries(session.filter((x) => endedAt == null || x.at <= endedAt).map((x) => x.r));
  const broadcastTitle = session.map((x) => (typeof x.r.broadcastTitle === 'string' ? x.r.broadcastTitle.trim() : '')).filter(Boolean).pop();
  return {
    peakConcurrent: series.points.length ? series.maxValue : null,
    startAt,
    endAt: endedAt == null ? lastAt : Math.min(endedAt, lastAt),
    visitors: resolveBroadcastVisitorCount({ recordedCounts: session.map((x) => x.r.viewerCountFromDom) }),
    officialCommentCount: resolveBroadcastOfficialCommentCount({ recordedCounts: session.map((x) => x.r.officialCommentCount) }),
    ...(broadcastTitle ? { broadcastTitle } : {})
  };
}

/**
 * 「前回の配信」カードの来場者数・公式コメント数を、最新 1 行（buildLastBroadcastReviewView）と
 * 同じ配信の全 sample（summarizeLastBroadcastSession）の一番大きい値にする（純粋）。
 * IDB の全 sample が読めなかったとき（空の session）は最新 1 行の値のまま。
 * 2026-12-23: 最新 1 行にタイトルが無いときだけ、同じ配信の行のタイトル（summarizeLastBroadcastSession）も返す
 *   （popup は戻り値を view に重ねるので、返さなければ今のタイトルのまま）。
 * @param {{ viewerCount: number|null, officialCommentCount: number|null, broadcastTitle?: string }} view
 * @param {Partial<LastBroadcastSession>|null|undefined} session
 * @returns {{ viewerCount: number|null, officialCommentCount: number|null, broadcastTitle?: string }}
 */
export function lastBroadcastSessionCounts(view, session) {
  const sessionTitle = !String(view?.broadcastTitle ?? '').trim() && typeof session?.broadcastTitle === 'string' ? session.broadcastTitle.trim() : '';
  return {
    viewerCount: resolveBroadcastVisitorCount({ recordedCounts: [view?.viewerCount, session?.visitors] }),
    officialCommentCount: resolveBroadcastOfficialCommentCount({ recordedCounts: [view?.officialCommentCount, session?.officialCommentCount] }),
    ...(sessionTitle ? { broadcastTitle: sessionTitle } : {})
  };
}

/**
 * 「前回の配信」の liveId について、IDB の全 sample と終了の印を読んで summarizeLastBroadcastSession する。
 * 読めなければ空（呼出元は従来どおり view の値・表記にフォールバックする）。
 *
 * @param {IDBDatabase|null|undefined} db
 * @param {string} liveId
 * @param {(key: string) => Promise<unknown>} [readStorage] chrome.storage.local.get 相当（終了の印を読む）
 * @returns {Promise<LastBroadcastSession>}
 */
export async function loadLastBroadcastSession(db, liveId, readStorage) {
  const lid = String(liveId || '').trim().toLowerCase();
  if (!db || !lid) return { ...EMPTY_SESSION };
  try {
    const rows = await listBroadcastSessionSummaryForLive(db, lid, BROADCAST_SUMMARY_MAX_PER_LIVE);
    const key = liveEndedStorageKey(lid);
    const bag = typeof readStorage === 'function' ? await readStorage(key).catch(noBag) : undefined;
    const endedFlag = bag && typeof bag === 'object' ? /** @type {Record<string, unknown>} */ (bag)[key] : undefined;
    return summarizeLastBroadcastSession(rows, { liveId: lid, endedFlag });
  } catch {
    return { ...EMPTY_SESSION };
  }
}
