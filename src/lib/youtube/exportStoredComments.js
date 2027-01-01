/**
 * 疑似 lv の書き出しは、画面用の組み立て（人物・アイコン・ランキング）を待たない。
 * 保存層の行を、レポートが使う列だけに写す。視聴タブが開いていても、閉じたあとでも同じ行を読む。
 * ニコ生の書き出し束はこの登録を使わない（登録が無ければ null）。
 */

import { panelNumberForPerson } from '../personFaceKey.js';
import { parseYtReplayOffsetSec, ytPostedAtFromClock, ytReplayPostedAt, ytReplayStreamStartedAt, ytRowCapturedAt } from './ytPostedAt.js';

/** この件数ごとに画面へ制御を返す。10万件でも低スペックのPCを固めない。 */
export const EXPORT_STORED_MAP_CHUNK = 500;

/** @type {((lv: string) => Promise<unknown>) | null} */
let storedExportReader = null;

/**
 * @param {((lv: string) => Promise<unknown>) | null} fn
 */
export function setStoredExportCommentReader(fn) {
  storedExportReader = typeof fn === 'function' ? fn : null;
}

/**
 * @param {string} lv
 * @returns {Promise<unknown[] | null>} 登録が無い・失敗したときは null（従来の読みに戻す）
 */
export async function readStoredExportComments(lv) {
  if (!storedExportReader) return null;
  try {
    const rows = await storedExportReader(lv);
    return Array.isArray(rows) ? rows : null;
  } catch {
    return null;
  }
}

/**
 * channelId 接頭辞から配信サービス識別子を補完する（row.platform が未保存の行向け）。
 * @param {unknown} channelId
 * @returns {string}
 */
function inferPlatformFromChannelId(channelId) {
  const ch = String(channelId || '');
  if (ch.startsWith('mx:')) return 'mixch';
  if (ch.startsWith('tc:')) return 'twitcasting';
  if (ch.startsWith('tw:')) return 'twitch';
  if (ch.startsWith('kk:')) return 'kick';
  if (ch.startsWith('sr:')) return 'showroom';
  if (ch.startsWith('tt:')) return 'tiktok';
  if (ch.startsWith('ww:')) return 'whowatch';
  if (ch.startsWith('ab:')) return 'abema';
  if (ch.startsWith('ig:')) return 'instagram';
  return '';
}

/**
 * @param {Record<string, unknown>} row
 * @param {number} index
 * @param {string} liveId
 * @param {{ streamStartedAt?: number }} [opts] streamStartedAt: 配信の開始時刻(リプレイの行の書かれた時刻に使う・0 = 分からない)
 */
export function exportCommentFromStoredRow(row, index, liveId, opts) {
  const at = ytRowCapturedAt(row);
  const start = Number(opts?.streamStartedAt) > 0 ? Number(opts?.streamStartedAt) : Number(row?._streamStartedAt || 0);
  const postedAt = Number(row?.postedAtMs) > 0
    ? Number(row.postedAtMs)
    : row?.replay
      ? ytReplayPostedAt(String(row?.ts || ''), start, at)
      : ytPostedAtFromClock(String(row?.ts || ''), at, row?.seenTz);
  const backfilled = row?.skipVoice === true;
  const capturedAt = (row?.replay && postedAt > 0) || (backfilled && postedAt > 0 && postedAt < at)
    ? postedAt
    : at;
  const name = String(row?.name || row?.author || '');
  const login = String(row?.login || '').trim();
  const channelId = String(row?.channelId || '').trim();
  const icon = String(row?.avatarUrl || row?.iconUrl || '').trim();
  const avatarUrl = /^https:\/\//i.test(icon) ? icon : '';
  const rawId = String(row?.commentId || row?.id || '').trim();
  const commentId = rawId && !/^stored_\d+$/i.test(rawId) ? rawId : '';
  return {
    id: commentId || String(row?.id || `stored_${index}`),
    ...(commentId ? { commentId } : {}),
    liveId,
    commentNo: String(row?.commentNo || index + 1),
    text: String(row?.text ?? row?.message ?? ''),
    userId: exportPublicUserId(row),
    nickname: name,
    name,
    ...(login ? { login } : {}),
    ...(channelId ? { channelId } : {}),
    ...(avatarUrl ? { avatarUrl } : {}),
    capturedAt,
    ...(backfilled ? { skipVoice: true } : {}), // レポートが「開く前の分」を見分ける(marketingOperatorReport.js の silentSpanBeforeOpen)
    ytKind: String(row?.kind || row?.ytKind || ''),
    ytAmount: row?.amount ?? row?.ytAmount ?? '',
    ytCurrency: String(row?.currency || row?.ytCurrency || ''),
    ytGiftCount: row?.giftCount,
    ...(row?.giftPartOf ? { giftPartOf: String(row.giftPartOf) } : {}),
    ...(row?.giftName || row?.ytGiftName ? { ytGiftName: String(row.giftName || row.ytGiftName) } : {}),
    ...(row?.subTier ? { subTier: String(row.subTier) } : {}),
    ...(Array.isArray(row?.badges) && row.badges.length ? { badges: row.badges } : {}),
    ...(Number(row?.replyLevel) > 0 || row?.parentId ? { isReply: true } : {}),
    ...(row?.parentId ? { parentId: String(row.parentId) } : {}),
    ...(row?.isCreator === true ? { isCreator: true } : {}),
    subMonths: row?.subMonths,
    subEvent: row?.subEvent,
    ytPlatform: String(row?.platform || inferPlatformFromChannelId(row?.channelId)),
  };
}

/**
 * @param {Record<string, unknown>} row
 */
function exportPersonKey(row) {
  const channel = String(row?.channelId || '').trim();
  if (channel) return channel;
  const login = String(row?.login || '').trim();
  if (login) return `login:${login.toLowerCase()}`;
  const name = String(row?.name || '').trim();
  if (name) return `name:${name}`;
  return '';
}

/**
 * 画面のスレッドと同じ人キー（channelId / login）を優先し、無いときだけ内部ハッシュ。
 * @param {Record<string, unknown> | null | undefined} row
 */
function exportPublicUserId(row) {
  const channel = String(row?.channelId || '').trim();
  if (channel) return channel;
  const login = String(row?.login || '').trim();
  if (login) return `login:${login.toLowerCase()}`;
  return panelNumberForPerson(exportPersonKey(row));
}

/**
 * Twitch・Kick の録画で、書かれた時刻が分からず読み込んだ時刻が入っている行(前の版の控えなど)を、録画の頭 + 再生位置にそろえる。
 *   録画の頭は書かれた時刻が分かる行から出す。1 件も無ければいちばん早く読み込んだ時刻を頭とみなす(時計は違っても、間隔と長さは合う)。
 * @param {Array<Record<string, any>>} rows
 * @returns {(row: Record<string, any>) => number} 0 = そのままでよい
 */
function vodWrittenAtOf(rows) {
  const offsetOf = (/** @type {Record<string, any>} */ r) => (
    r?.videoComment === true && (r.platform === 'twitch' || r.platform === 'kick') ? parseYtReplayOffsetSec(String(r.replayTimeText || '')) : null
  );
  let start = 0;
  let firstRead = Infinity;
  let missing = false;
  for (const r of rows) {
    const off = offsetOf(r);
    if (off == null) continue;
    if (r.writtenAtKnown !== true) {
      missing = true;
      firstRead = Math.min(firstRead, Number(r.recordedAt) || Infinity);
    } else if (!start) start = Number(r.recordedAt) - off * 1000;
  }
  if (!missing) return () => 0;
  if (!start && Number.isFinite(firstRead)) start = firstRead;
  return (r) => {
    const off = r?.writtenAtKnown === true ? null : offsetOf(r);
    return off != null && start > 0 ? start + off * 1000 : 0;
  };
}

/**
 * 保存層の行を、書き出しのコメント列にする。件数は保存した行数と揃える。
 * @param {unknown} rows
 * @param {string} lv
 * @param {() => Promise<void> | void} [pause]
 * @param {{ streamStartedAt?: number }} [opts] 配信の開始時刻(リプレイの行の書かれた時刻に使う)
 */
export async function exportCommentsFromStoredRows(rows, lv, pause, opts) {
  const list = Array.isArray(rows) ? rows : [];
  const liveId = String(lv || '');
  const writtenAtOf = vodWrittenAtOf(list);
  /** @type {Array<Record<string, unknown>>} */
  const out = new Array(list.length);
  const wait = typeof pause === 'function'
    ? pause
    : () => new Promise((resolve) => { setTimeout(resolve, 0); });
  for (let i = 0; i < list.length; i += 1) {
    const row = /** @type {Record<string, unknown>} */ (list[i] && typeof list[i] === 'object' ? list[i] : {});
    const writtenAt = writtenAtOf(row);
    out[i] = exportCommentFromStoredRow(writtenAt ? { ...row, recordedAt: writtenAt, postedAtMs: writtenAt } : row, i, liveId, opts);
    if ((i + 1) % EXPORT_STORED_MAP_CHUNK === 0 && i + 1 < list.length) await wait();
  }
  return out;
}

/**
 * 配信者本人の行の人の ID を、横の欄と同じ配信者の ID(スナップショットの broadcasterUserId)にそろえる。
 *   書き出しの行の ID はチャンネル(UC… / tw:… など)なので、そのままだと数字の broadcasterUserId と合わず、
 *   マーケ分析の「総コメント数」「ユニーク」などに配信者本人が入っていた(横の欄・HTML レポートは外している)。
 *   外す決まりは今までどおり aggregationBroadcasterUserId(ID が同じ行を外す)。ここは ID の書き方だけをそろえる。
 * @param {Array<Record<string, unknown>>} rows exportCommentsFromStoredRows の結果(中身を書き換える)
 * @param {{ personKey?: unknown, userId?: unknown } | null | undefined} broadcaster personKey=行の ID(チャンネル)・userId=横の欄の配信者の ID
 * @returns {Array<Record<string, unknown>>}
 */
export function alignBroadcasterUserId(rows, broadcaster) {
  const list = Array.isArray(rows) ? rows : [];
  const key = String(broadcaster?.personKey ?? '').trim();
  const uid = String(broadcaster?.userId ?? '').trim();
  if (!key || !uid || key === uid) return list;
  for (const row of list) {
    if (row && String(row.userId ?? '').trim() === key) row.userId = uid;
  }
  return list;
}

/**
 * ギフトの記録の送り主の ID を、書き出しのコメントの行と同じ ID にそろえる。
 *   ギフトの記録は横の欄用の 10 桁の番号、コメントの行はチャンネル(UC… / tw:…)で、そのままだと
 *   1人が「コメントだけの人」と「ギフトだけの人」の2行に分かれ、応援者の人数も多く出ていた。
 * @template {Record<string, any>} T
 * @param {ReadonlyArray<Record<string, unknown>>} comments exportCommentsFromStoredRows の結果
 * @param {readonly T[]} giftRows userId を持つ行
 * @returns {T[]} 番号が分かった行だけ userId を差し替えた写し
 */
export function alignGiftSenderIds(comments, giftRows) {
  if (!Array.isArray(giftRows) || giftRows.length === 0) return [];
  /** @type {Map<string, string>} */
  const publicIdByPanelId = new Map();
  for (const c of Array.isArray(comments) ? comments : []) {
    const uid = String(c?.userId || '').trim();
    const key = exportPersonKey(c);
    if (uid && key) publicIdByPanelId.set(panelNumberForPerson(key), uid);
  }
  return giftRows.map((row) => {
    const uid = publicIdByPanelId.get(String(row?.userId || '').trim());
    return uid ? { ...row, userId: uid } : row;
  });
}

/**
 * 疑似 lv の書き出しの読み口。保存層の行をそのまま写す(画面用の組み立てを待たない)。
 * アーカイブのチャットのリプレイの行は、画面と同じ開始時刻で「書かれた時刻」にする(見た時刻にしない)。
 * 配信者本人の行は、横の欄と同じ配信者の ID にする(broadcasterOf・alignBroadcasterUserId)。
 * @param {{
 *   ready: () => Promise<unknown> | unknown,
 *   videoIdOf: (lv: string) => string,
 *   readRows: (videoId: string) => Promise<unknown>,
 *   readSummaries: () => Promise<Record<string, any> | null | undefined> | Record<string, any> | null | undefined,
 *   broadcasterOf?: (videoId: string) => { personKey?: unknown, userId?: unknown } | null | undefined,
 * }} deps
 * @returns {(lv: string) => Promise<Array<Record<string, unknown>> | null>}
 */
export function makeYtStoredExportReader(deps) {
  return async (lv) => {
    await deps.ready();
    const vid = deps.videoIdOf(lv);
    if (!vid) return null;
    const raw = await deps.readRows(vid);
    const rows = Array.isArray(raw) ? raw : [];
    const streamStartedAt = await ytReplayStreamStartedAt(rows, vid, deps.readSummaries);
    const out = await exportCommentsFromStoredRows(rows, String(lv || ''), undefined, { streamStartedAt });
    /** @type {{ personKey?: unknown, userId?: unknown } | null | undefined} */
    let broadcaster = null;
    try {
      broadcaster = typeof deps.broadcasterOf === 'function' ? deps.broadcasterOf(vid) : null;
    } catch {
      broadcaster = null; // 配信者が分からなければ今までどおり(誰の ID も変えない)
    }
    return alignBroadcasterUserId(out, broadcaster);
  };
}
