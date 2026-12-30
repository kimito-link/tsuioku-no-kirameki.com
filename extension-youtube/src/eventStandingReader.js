/* global fetch */
/**
 * ふわっち・SHOWROOM・ミクチャの公式のイベント順位を読む(通信だけ・描かない・storage に書かない)。
 *   横の欄(ytEventStanding.js)と会場(ytVenueEventBoards.js)の両方がここを使う。サービスを足すときもここに足す。
 */
import {
  wwEventInfoUrlForStanding,
  parseWwEventGroups,
  wwRankingUrl,
  parseWwRanking,
  srEventAndSupportUrlForStanding,
  parseSrStanding,
  srEventRankingUrl,
  parseSrEventRankingPage,
  mxLiveUrlForStanding,
  parseMxEventRef,
  mxEventRankingUrl,
  parseMxEventRanking,
} from '../../src/lib/platform/eventStandingParsers.js';
import { srRoomStatusUrl, parseSrRoomStatus, srRoomKeyOfStreamKey } from '../../src/lib/showroom/srParse.js';
import { wwLiveIdOfStreamKey } from '../../src/lib/whowatch/wwParse.js';
import { mxUserIdOfStreamKey } from '../../src/lib/mixch/mxParse.js';
import { platformFetchTimeoutSignal } from '../../src/lib/platform/fetchTimeout.js';

/** @type {Readonly<Record<string, string>>} サービス → 配信キーの頭 */
const KEY_PREFIX = Object.freeze({ whowatch: 'ww.', showroom: 'sr.', mixch: 'mx.' });
export const EVENT_STANDING_PLATFORMS = new Set(Object.keys(KEY_PREFIX));
const GROUPS_EVERY_MS = 10 * 60_000;

/** @param {string} platform @param {string} key 配信キー */
export function canReadStanding(platform, key) {
  return EVENT_STANDING_PLATFORMS.has(platform) && key.startsWith(KEY_PREFIX[platform]);
}

/** @param {string} url */
export async function getJson(url) {
  if (!url) throw new Error('no-url');
  const res = await fetch(url, { credentials: 'omit', signal: platformFetchTimeoutSignal(), headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/**
 * 出ているイベントごとの、配信者の順位と一覧の上位。
 * @param {string} platform @param {string} key 配信キー
 * @param {any} ctx この配信の覚え(部屋の番号・部門)。呼ぶ側が配信ごとに持つ。selfId と who(配信者の名前)が入る
 * @param {{ now?: () => number, alive?: () => boolean, rows?: number }} [opts] rows: 一覧の上位も要る人数(0 = 自分の順位だけ)
 * @returns {Promise<any[] | null>} イベントに出ていなければ []。応答を読めなければ null(前の表示を残す)
 */
export async function readStandings(platform, key, ctx, { now = Date.now, alive = () => true, rows = 0 } = {}) {
  if (platform === 'whowatch') {
    ctx.selfId = String(key.split('.')[2] || '');
    if (!ctx.groups || now() - ctx.groupsAt > GROUPS_EVERY_MS) {
      ctx.groups = parseWwEventGroups(await getJson(wwEventInfoUrlForStanding(wwLiveIdOfStreamKey(key))));
      ctx.groupsAt = now();
    }
    /** @type {Map<string, any>} 部門 → 最後に読めた分。1つ読めないだけで全部の部門を消さない */
    const last = (ctx.last ||= new Map());
    const cards = [];
    for (const grp of ctx.groups) {
      if (!alive()) return null;
      const raw = await getJson(wwRankingUrl(grp, ctx.selfId, { limit: Math.max(1, rows) })).catch(() => null);
      if (!raw) {
        if (last.has(grp.rankingType)) cards.push(last.get(grp.rankingType));
        continue;
      }
      const r = parseWwRanking(raw, { eventName: grp.eventName, group: grp.group });
      const own = (Array.isArray(raw) ? raw[0] : raw)?.publisher_ranking;
      const name = String(own?.user?.name || own?.user_name || '').trim();
      if (name) ctx.who = name.slice(0, 40);
      if (!r) continue;
      const card = { standing: r.standing, rows: r.rows, fetchedAt: now(), listKey: grp.rankingType, grp };
      last.set(grp.rankingType, card);
      cards.push(card);
    }
    if (ctx.groups.length && !cards.length) throw new Error('ranking');
    return cards;
  }
  if (platform === 'showroom') {
    if (!ctx.roomId) {
      const st = parseSrRoomStatus(await getJson(srRoomStatusUrl(srRoomKeyOfStreamKey(key))));
      if (!st) throw new Error('room-status');
      ctx.roomId = st.roomId;
      ctx.who = st.roomName;
      ctx.selfId = st.roomId;
    }
    const r = parseSrStanding(await getJson(srEventAndSupportUrlForStanding(ctx.roomId)));
    if (!r) return [];
    // 順位は出ているのに一覧だけ読めないときは、順位だけ出す
    const page = rows ? await getJson(srEventRankingUrl(r.urlKey, r.blockId, 1, r.eventId)).then(parseSrEventRankingPage, () => null) : null;
    return [{ ...r, rows: page?.rows || [], fetchedAt: now(), listKey: r.urlKey }];
  }
  if (platform === 'mixch') {
    ctx.selfId = mxUserIdOfStreamKey(key);
    const ref = parseMxEventRef(await getJson(mxLiveUrlForStanding(ctx.selfId)));
    if (!ref) return [];
    const r = parseMxEventRanking(await getJson(mxEventRankingUrl(ref.eventId)), ctx.selfId, ref);
    if (!r) return null;
    ctx.who = r.rows.find((x) => x.id === ctx.selfId)?.name || ctx.who;
    return [{ ...r, fetchedAt: now(), listKey: ref.eventId, eventId: ref.eventId }];
  }
  return [];
}
