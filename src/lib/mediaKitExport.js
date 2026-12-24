import {
  BROADCAST_SUMMARY_MAX_PER_LIVE,
  listBroadcastSessionSummaryForLive,
  openBroadcastSessionSummaryDb
} from './broadcastSessionSummaryDb.js';
import { listRecentUniqueBroadcastLiveIds } from './recentBroadcastLiveIds.js';
import { pickLivesForBroadcaster, sortProgramsNewestFirst } from './pastSameBroadcasterLiveIds.js';
import { splitPastBroadcastPrograms } from './broadcastSessionRows.js';
import {
  buildMediaKitStats,
  buildMediaKitSupporters,
  MEDIA_KIT_COMMENT_LIVE_CAP
} from './mediaKitStats.js';
import { buildMediaKitHtml } from './mediaKitHtml.js';
import { summarizeRecordedCommenters } from './liveCommenterStats.js';
import { broadcasterProfileStorageKey } from './storageKeys.js';
import { giftEventsArchiveKey, readFullStoredGiftEvents } from './giftEventsArchive.js';
import { alignGiftSenderIds } from './youtube/exportStoredComments.js';

/** メディアキットが遡る配信数の上限。 */
export const MEDIA_KIT_LIVE_LIMIT = 60;

/**
 * v0.1.1857: 配信者で絞るときに遡って調べる配信数の上限。
 * 記録は「見た配信」全部なので、他の配信者の配信も混ざっている。ここから同じ配信者の配信だけを拾う。
 */
export const MEDIA_KIT_SCAN_LIVE_LIMIT = 300;

// v0.1.1857 の配信者での絞り込みは、HTML レポート・マーケ出力と同じ正本(pastSameBroadcasterLiveIds.js)を使う。
export { pickLivesForBroadcaster };

/** 応援者表彰のためのコメント全件読みを打ち切るまでの時間(取れた配信ぶんだけで出す)。 */
export const MEDIA_KIT_SUPPORTER_SCAN_TIMEOUT_MS = 15_000;

/**
 * broadcast summary IDB と配信単位の軽量 storage からメディアキットの HTML を作る(ダウンロードはしない)。
 * 依存(storage・コメント全件読み・タイムアウト・プロフィール辞書)は呼び出し側が渡す=popup でもレポート生成タブでも使える。
 * 応援者はニコ生上で公開されている応援情報(OSINT)の集計で、堂々と表彰として載せる方針(ユーザー指示 2026-06-10)。
 *
 * @param {{
 *   nowMs?: number,
 *   storageGet: (keys: string[]) => Promise<Record<string, unknown>>,
 *   readAllCommentsForLive: (liveId: string) => Promise<unknown[]>,
 *   withTimeout: <T>(p: Promise<T>, ms: number, code: string) => Promise<T>,
 *   resolveProfileMap: () => Promise<Record<string, any>>,
 *   maskSupporters?: boolean,
 *   omitVisitorTotal?: boolean,
 *   broadcasterUserId?: string,
 *   currentLiveId?: string,
 *   followerSamples?: unknown[],
 *   followerEndedAtMs?: number | null,
 *   platformId?: string,
 *   openDb?: () => Promise<IDBDatabase>,
 *   listLiveIds?: (db: IDBDatabase, opts: { limit: number }) => Promise<string[]>,
 *   listSummaryForLive?: (db: IDBDatabase, liveId: string, limit: number) => Promise<unknown[]>
 * }} deps
 * @returns {Promise<{ html: string, filename: string, liveCount: number }>}
 */
export async function buildMediaKitDocument(deps) {
  const nowMs = typeof deps.nowMs === 'number' ? deps.nowMs : Date.now();
  const openDb = deps.openDb || openBroadcastSessionSummaryDb;
  const listLiveIds = deps.listLiveIds || listRecentUniqueBroadcastLiveIds;
  const listSummaryForLive = deps.listSummaryForLive || listBroadcastSessionSummaryForLive;

  /** @type {IDBDatabase|undefined} */
  let db;
  /** @type {string[]} */
  let liveIds = [];
  /** @type {unknown[]} */
  let summaryRows = [];
  /** @type {Record<string, string>} 配信ごとの配信者本人(応援者の集計から除く) */
  const broadcasterUserIdByLive = {};
  try {
    db = await openDb();
    const filterByBroadcaster = deps.broadcasterUserId !== undefined || deps.currentLiveId !== undefined;
    const candidateIds = await listLiveIds(db, {
      limit: filterByBroadcaster ? MEDIA_KIT_SCAN_LIVE_LIMIT : MEDIA_KIT_LIVE_LIMIT
    });
    const openedDb = db;
    /** @param {string[]} ids @param {number} rowLimit */
    const readRows = async (ids, rowLimit) => {
      const arrays = await Promise.all(
        ids.map((liveId) => listSummaryForLive(openedDb, liveId, rowLimit).catch(() => /** @type {unknown[]} */ ([])))
      );
      return new Map(ids.map((lid, index) => [lid, arrays[index] || []]));
    };
    if (filterByBroadcaster) {
      // 配信者の判定は数行で足りる(全行読みは残した配信だけ=遡る枠が増えても重くしない)。
      const probe = await readRows(candidateIds, 5);
      liveIds = pickLivesForBroadcaster(candidateIds, probe, {
        broadcasterUserId: deps.broadcasterUserId,
        currentLiveId: deps.currentLiveId,
        limit: MEDIA_KIT_LIVE_LIMIT
      });
    } else {
      liveIds = candidateIds;
    }
    const rowsByLiveId = await readRows(liveIds, BROADCAST_SUMMARY_MAX_PER_LIVE);
    summaryRows = liveIds.flatMap((lid) => rowsByLiveId.get(lid) || []);
    // 配信の記録にある配信者 → 無ければ渡された配信者(その配信者の配信だけに絞った後なので同じ人)。
    const fallbackUid = String(deps.broadcasterUserId ?? '').trim();
    for (const lid of liveIds) {
      const rowUid = (rowsByLiveId.get(lid) || [])
        .map((r) => String(/** @type {any} */ (r)?.broadcasterUserId ?? '').trim())
        .find(Boolean);
      const uid = rowUid || fallbackUid;
      if (uid) broadcasterUserIdByLive[lid] = uid;
    }
  } finally {
    try {
      db?.close();
    } catch {
      /* no-op */
    }
  }

  const storageKeys = liveIds.flatMap((liveId) => [
    broadcasterProfileStorageKey(liveId),
    `nls_gift_events_${liveId}`,
    `nls_gift_users_${liveId}`,
    giftEventsArchiveKey(liveId) // 500 件からあふれた古い分の置き場
  ]);
  const bag = storageKeys.length ? await deps.storageGet(storageKeys) : {};
  const profileSnapshots = liveIds
    .map((liveId) => {
      const value = /** @type {any} */ (bag[broadcasterProfileStorageKey(liveId)]);
      return value && typeof value === 'object' ? { ...value, liveId } : null;
    })
    .filter(Boolean);
  /** @type {Record<string, unknown[]>} */
  const giftEventsByLive = {};
  for (const liveId of liveIds) {
    const value = bag[`nls_gift_events_${liveId}`];
    // #1361 より前の放送の「1回の投げ=2件」を1件にそろえて読む(保存は書き換えない)。
    if (Array.isArray(value)) giftEventsByLive[liveId] = readFullStoredGiftEvents(value, bag[giftEventsArchiveKey(liveId)]);
  }

  // 応援者セクション。コメント全件読みは直近 MEDIA_KIT_COMMENT_LIVE_CAP 配信のみ・時間で打ち切り(取れた分で出す)。
  //   ch… の保存キーには毎週の番組のコメントが積まれるので、番組ごとに 1 配信に分け(「ch2525 12/15」)、
  //   上限は番組の数で、始まった時刻の新しい順に数える(毎週来る人を「1 配信」にしない・常連さんに入れる)。
  /** @type {Record<string, unknown[]>} */
  const commentRowsByLive = {};
  /** @type {Record<string, string>} 番組の名前 → 配信者本人(元の保存キーのもの) */
  const broadcasterUserIdByProgram = {};
  try {
    const commentLives = liveIds.slice(0, MEDIA_KIT_COMMENT_LIVE_CAP);
    await deps.withTimeout(
      (async () => {
        const arrays = await Promise.all(
          commentLives.map((lid) => deps.readAllCommentsForLive(lid).catch(() => /** @type {unknown[]} */ ([])))
        );
        const read = commentLives.map((lid, index) => ({ key: lid, liveId: lid, comments: Array.isArray(arrays[index]) ? arrays[index] : [] }));
        for (const p of sortProgramsNewestFirst(splitPastBroadcastPrograms(read, '')).slice(0, MEDIA_KIT_COMMENT_LIVE_CAP)) {
          commentRowsByLive[p.liveId] = p.comments;
          if (broadcasterUserIdByLive[p.key]) broadcasterUserIdByProgram[p.liveId] = broadcasterUserIdByLive[p.key];
        }
      })(),
      MEDIA_KIT_SUPPORTER_SCAN_TIMEOUT_MS,
      'media_kit_supporter_scan_timeout'
    );
  } catch {
    /* 打ち切り: 取れた配信ぶんだけで表彰する */
  }
  // 記録の行の件数は最大1分古い(配信中に書き出すと分析レポートより少ない)ので、読めた配信は視聴者のコメントを数え直す(来場のお知らせを入れない)
  /** @type {Record<string, number>} */
  const viewerCommentCountByLive = {};
  /** @type {Record<string, number>} */
  const commenterCountByLive = {};
  for (const [lid, rows] of Object.entries(commentRowsByLive)) {
    if (!lid.startsWith('lv') || !rows.length) continue; // ch… の保存キーには前の番組の分も積まれている
    const { totalComments: counted, uniqueKnownUserIds } = summarizeRecordedCommenters(rows, { broadcasterUserId: broadcasterUserIdByLive[lid] });
    commenterCountByLive[lid] = uniqueKnownUserIds;
    // 読めた行が控えた保存件数より少なければ、時間切れで一部しか読めていないことがある。控えた件数より減らさない
    const sampled = /** @type {import('./mediaKitStats.js').MediaKitSummaryRow[]} */ (summaryRows).filter((r) => String(r?.liveId || '').trim().toLowerCase() === lid);
    const maxOf = (/** @type {'commentStorageCount'|'viewerCommentCount'} */ key) => sampled.reduce((/** @type {number} */ max, r) => Math.max(max, Number(r?.[key]) || 0), 0);
    viewerCommentCountByLive[lid] = rows.length < maxOf('commentStorageCount') ? Math.max(counted, maxOf('viewerCommentCount')) : counted;
  }

  const stats = buildMediaKitStats({
    summaryRows,
    profileSnapshots,
    giftEventsByLive,
    viewerCommentCountByLive,
    commenterCountByLive,
    nowMs,
    windowsDays: [30, 60, 90],
    followerSamples: deps.followerSamples,
    followerEndedAtMs: deps.followerEndedAtMs,
    platformId: deps.platformId,
    rowCapPerLive: BROADCAST_SUMMARY_MAX_PER_LIVE // 上限まで読めた ch… は前の方が消えたいちばん古い番組を数えない
  });

  /** @type {Record<string, any>} */
  let profileMap = {};
  try {
    profileMap = (await deps.resolveProfileMap()) || {};
  } catch {
    profileMap = {};
  }
  // ニコ生以外のギフトの記録は、送り主が画面用の番号で入っている。コメントの行と同じ ID にそろえ、同じ人の顔と名前を使う
  const isNico = (deps.platformId || 'niconico') === 'niconico';
  const readComments = isNico ? [] : /** @type {Array<Record<string, unknown>>} */ (Object.values(commentRowsByLive).flat());
  /** @param {(liveId: string) => unknown} rowsOf @returns {Record<string, unknown[]>} */
  const giftRowsByLive = (rowsOf) =>
    Object.fromEntries(liveIds.map((liveId) => {
      const rows = rowsOf(liveId);
      const list = /** @type {Array<Record<string, any>>} */ (Array.isArray(rows) ? rows : []);
      return [liveId, isNico ? list : alignGiftSenderIds(readComments, list)];
    }));
  const supporters = buildMediaKitSupporters({
    liveIds,
    giftEventsByLive: giftRowsByLive((liveId) => giftEventsByLive[liveId]),
    giftUsersByLive: giftRowsByLive((liveId) => bag[`nls_gift_users_${liveId}`]),
    commentRowsByLive,
    broadcasterUserIdByLive: { ...broadcasterUserIdByLive, ...broadcasterUserIdByProgram },
    profileMap
  });

  // v0.1.682: 配信者アイコンの fetch→data URL 化は廃止(host permission の無い CDN への fetch は CORS で拒否されエラーログに残る)。
  //   応援者サムネと同じく HTML 側が画像を直接参照する。
  const html = buildMediaKitHtml(/** @type {any} */ ({ ...stats, supporters }), {
    generatedAtMs: nowMs,
    sourceLiveLimit: MEDIA_KIT_LIVE_LIMIT,
    sourceLiveLimitReached: liveIds.length >= MEDIA_KIT_LIVE_LIMIT,
    maskSupporters: deps.maskSupporters === true,
    omitVisitorTotal: deps.omitVisitorTotal === true,
    platformId: deps.platformId
  });
  const date = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tokyo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date(nowMs));
  return {
    html,
    filename: `${date}_tsuioku-media-kit.html`,
    liveCount: stats.windows.find((window) => window.days === 90)?.liveCount || 0
  };
}
