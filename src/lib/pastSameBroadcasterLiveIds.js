/**
 * 「同じ配信者の過去の配信」を選ぶ(HTML レポートの「きらめきの賞」かよい/はじまりと、マーケ出力の共通の正本)。
 *
 * なぜ要るか(2026-12-15):
 *   記録は「このPCで見た配信」全部なので、直近の配信には他の配信者の配信が混ざる。
 *   HTML レポートは直近 12 配信をそのまま「過去」にしていたため、他の人の配信を見た後だと
 *   配信者 A の常連が「はじまり」、よそでだけ見かけた人が「かよい」になっていた。
 *   マーケ出力は 40 配信まで遡って同じ配信者の配信だけを拾っていた(同じ紙面で食い違っていた)。
 *   → 選び方をここ 1 つにそろえる。
 *
 * 配信者の見分け方:
 *   - userId(数値)が分かれば userId で比べる。
 *   - userId が無い(チャンネル放送 /watch/ch… は userId が取れない)ときは配信者ページ
 *     (ch.nicovideo.jp/<チャンネル>)で比べる。番組ごとに lv… が変わっても同じチャンネルの番組を拾える。
 *   - どちらも分からなければ「分からない」=過去の配信は 0(他の人の配信を過去として使わない)。
 *
 * DB は呼び出し側が開いて渡す(この箱は IDB を開かない)。読む関数は差し替えできる(テスト用)。
 */
import { listRecentUniqueBroadcastLiveIds } from './recentBroadcastLiveIds.js';
import { listBroadcastSessionSummaryForLive } from './broadcastSessionSummaryDb.js';
import { startedAtOfComments } from './atmosphereBalance.js';
import { splitPastBroadcastPrograms } from './broadcastSessionRows.js';

/** 同じ配信者の配信を探すために遡る配信数(新しい順)。 */
export const PAST_SAME_BROADCASTER_SCAN_LIMIT = 40;

/** 配信者を見分けるのに読む要約の行数(1 配信あたり。数行で足りる)。 */
export const PAST_SAME_BROADCASTER_PROBE_ROWS = 5;

/**
 * 配信者ページ URL を比べられる形にする(https・ホスト小文字・クエリ/# と末尾の / を落とす)。http(s) 以外は ''。
 * @param {unknown} url
 * @returns {string}
 */
export function normalizeBroadcasterPageUrl(url) {
  const s = String(url ?? '').trim();
  const m = s.match(/^https?:\/\/([^/?#\s]+)([^?#\s]*)/i);
  if (!m) return '';
  return `https://${m[1].toLowerCase()}${m[2].replace(/\/+$/, '')}`;
}

/**
 * @typedef {{ broadcasterUserId?: unknown, broadcasterPageUrl?: unknown }} BroadcasterKey
 */

/**
 * @param {BroadcasterKey} key
 * @returns {{ uid: string, pageUrl: string }}
 */
function keyOf(key) {
  return {
    uid: String(key?.broadcasterUserId ?? '').trim(),
    pageUrl: normalizeBroadcasterPageUrl(key?.broadcasterPageUrl)
  };
}

/**
 * 配信者が分かるか(userId か配信者ページのどちらかがある)。
 * @param {BroadcasterKey} key
 * @returns {boolean}
 */
export function hasBroadcasterKey(key) {
  const k = keyOf(key);
  return Boolean(k.uid || k.pageUrl);
}

/**
 * summary の行がこの配信者のものか。userId があれば userId、無ければ配信者ページで比べる。
 * @param {string} uid
 * @param {string} pageUrl
 * @returns {(row: unknown) => boolean}
 */
function rowMatcherOf(uid, pageUrl) {
  return (row) => {
    const r = /** @type {any} */ (row);
    if (uid) return String(r?.broadcasterUserId ?? '').trim() === uid;
    return normalizeBroadcasterPageUrl(r?.broadcasterPageUrl) === pageUrl;
  };
}

/**
 * v0.1.1857: 配信者で絞る。summary の行(どれか1行でも)の配信者が一致する配信だけ残す。
 * userId があれば userId、無ければ配信者ページで比べる。
 * どちらも分からないときは、今の配信(currentLiveId)だけにする
 * (他の配信者の数字を1人の実績として混ぜて出さない・メディアキット)。
 * @param {string[]} liveIds 新しい順
 * @param {Map<string, unknown[]>} rowsByLiveId
 * @param {{ broadcasterUserId?: string, broadcasterPageUrl?: string, currentLiveId?: string, limit: number }} opts
 * @returns {string[]}
 */
export function pickLivesForBroadcaster(liveIds, rowsByLiveId, opts) {
  const { uid, pageUrl } = keyOf(opts);
  const current = String(opts.currentLiveId || '').trim().toLowerCase();
  const rowMatches = rowMatcherOf(uid, pageUrl);
  /** @type {string[]} */
  const out = [];
  for (const lid of liveIds) {
    if (out.length >= opts.limit) break;
    const rows = rowsByLiveId.get(lid) || [];
    const match = uid || pageUrl ? rows.some(rowMatches) : lid === current;
    if (match || (current && lid === current)) out.push(lid);
  }
  return out;
}

/**
 * 同じ配信者の過去の配信(今の配信を除く・新しい順・最大 limit)。
 * scannedLiveIds は遡って調べた配信(他の人の配信も含む。マーケ出力の「見つからないとき」の扱い用)。
 * 配信者が分からないときは何も読まず両方空。
 *
 * @param {IDBDatabase} db
 * @param {BroadcasterKey & {
 *   currentLiveId: string,
 *   limit: number,
 *   scanLimit?: number,
 *   listLiveIds?: (db: IDBDatabase, opts: { limit: number, excludeLiveId: string, acceptRow?: (row: unknown) => boolean }) => Promise<string[]>,
 *   listSummaryForLive?: (db: IDBDatabase, liveId: string, limit: number) => Promise<unknown[]>
 * }} opts
 * @returns {Promise<{ scannedLiveIds: string[], sameLiveIds: string[] }>}
 */
export async function listPastSameBroadcasterLiveIds(db, opts) {
  const { uid, pageUrl } = keyOf(opts);
  if (!uid && !pageUrl) return { scannedLiveIds: [], sameLiveIds: [] };
  const current = String(opts.currentLiveId || '').trim().toLowerCase();
  const listLiveIds = opts.listLiveIds || listRecentUniqueBroadcastLiveIds;
  const listSummaryForLive = opts.listSummaryForLive || listBroadcastSessionSummaryForLive;
  const scanLimit = opts.scanLimit || PAST_SAME_BROADCASTER_SCAN_LIMIT;
  const scannedLiveIds = await listLiveIds(db, {
    limit: scanLimit,
    excludeLiveId: current
  });
  if (!scannedLiveIds.length) return { scannedLiveIds, sameLiveIds: [] };
  const probeRows = await Promise.all(
    scannedLiveIds.map((id) =>
      listSummaryForLive(db, id, PAST_SAME_BROADCASTER_PROBE_ROWS).catch(() => /** @type {unknown[]} */ ([]))
    )
  );
  const probe = new Map(scannedLiveIds.map((id, i) => [id, probeRows[i] || []]));
  const sameLiveIds = pickLivesForBroadcaster(scannedLiveIds, probe, {
    broadcasterUserId: uid,
    broadcasterPageUrl: pageUrl,
    currentLiveId: current,
    limit: opts.limit
  }).filter((id) => String(id).toLowerCase() !== current);
  // ほかの配信者をたくさん見た後だと、直近の配信の中に足りない。配信者で絞ってから数え直す。
  if (sameLiveIds.length >= opts.limit || scannedLiveIds.length < scanLimit) return { scannedLiveIds, sameLiveIds };
  const deep = await listLiveIds(db, { limit: opts.limit, excludeLiveId: current, acceptRow: rowMatcherOf(uid, pageUrl) });
  return { scannedLiveIds, sameLiveIds: deep.length > sameLiveIds.length ? deep : sameLiveIds };
}

/**
 * 番組に分けた過去の配信(splitPastBroadcastPrograms の後)を、始まった時刻(startedAtOfComments)の新しい順に並べる。
 * splitPastBroadcastPrograms は ch… の番組を保存キーの位置に並べるだけなので、そのまま上限で切ると
 * 何週も前の ch… の番組が残り、別のキーの新しい配信が落ちる。始まりの分からない配信は後ろ(受け取った順のまま)。
 * 受け取った配列は書き換えない。
 * @template {{ comments: readonly unknown[] }} B
 * @param {readonly B[]} programs
 * @returns {B[]}
 */
export function sortProgramsNewestFirst(programs) {
  return programs
    .map((b, i) => ({ b, i, at: startedAtOfComments(Array.isArray(b?.comments) ? b.comments : []) }))
    .sort((x, y) => (y.at || -Infinity) - (x.at || -Infinity) || x.i - y.i)
    .map((x) => x.b);
}

/**
 * 同じ配信者の配信のうち、今の配信より前に始まったものだけを、コメントごと読む(始まった時刻の新しい順・最大 limit)。
 * 記録の並びは「最後に見た順」なので、前の配信のレポートを作ると後の配信が先に来る。始まった時刻で確かめる。
 * ch…(チャンネル放送)の保存キーは毎週の番組が積まれるので、番組ごとに 1 つに分けて数える
 * (splitPastBroadcastPrograms・名前は「ch2525 12/15」)。今の配信が ch… なら、同じキーの前の週も足し、今の番組は外す。
 * @template C
 * @param {readonly string[]} liveIds
 * @param {{ beforeAtMs: number, limit: number, readComments: (liveId: string) => Promise<C[]>, currentLiveId?: string }} opts beforeAtMs: 今の配信の始まり(0=分からない)
 * @returns {Promise<{ liveId: string, comments: C[] }[]>}
 */
export async function readEarlierBroadcasts(liveIds, { beforeAtMs, limit, readComments, currentLiveId = '' }) {
  const current = String(currentLiveId).trim();
  const isChannel = (/** @type {string} */ id) => String(id).toLowerCase().startsWith('ch');
  const listed = isChannel(current) && !liveIds.some((id) => String(id).toLowerCase() === current.toLowerCase())
    ? [current, ...liveIds]
    : [...liveIds];
  // ch… の並びは最初の週の時刻で決まるので、新しい週が入っていても後ろへ回る。枠が埋まる前に先に読む。
  const ids = [...listed.filter(isChannel), ...listed.filter((id) => !isChannel(id))];
  /** @type {{ liveId: string, comments: C[], startedAt: number }[]} */
  const out = [];
  let next = 0;
  let found = 0; // ch… は1つの鍵に何週も入っているので数えない(古い週が枠を埋めると、後ろの新しい配信を読まずに終わる)
  while (found < limit && next < ids.length) {
    const batch = ids.slice(next, next + limit - found);
    next += batch.length;
    const lists = await Promise.all(batch.map(readComments));
    const read = batch.map((liveId, i) => ({ liveId, comments: Array.isArray(lists[i]) ? lists[i] : [] }));
    for (const b of splitPastBroadcastPrograms(read, current)) {
      const startedAt = startedAtOfComments(b.comments);
      if (!startedAt || (beforeAtMs && startedAt >= beforeAtMs)) continue;
      out.push({ ...b, startedAt });
      if (!b.liveId.toLowerCase().startsWith('ch')) found += 1;
    }
  }
  return out
    .sort((a, b) => b.startedAt - a.startedAt)
    .slice(0, limit)
    .map(({ liveId, comments }) => ({ liveId, comments }));
}
