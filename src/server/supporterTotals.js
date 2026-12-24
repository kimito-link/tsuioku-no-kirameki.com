// @ts-nocheck
/**
 * 総合ランキング(ニコ生・ギフト/広告/コメント)の足し算。純関数だけ(I/O は api/live-ranking.js)。
 *
 * ■ 何を数えるか
 *   /live/ の収集(5分おき)で一覧に載った配信の、人ごとの値を配信をまたいで足す。
 *   - ギフト: ニコ生が公開している配信ごとのギフト順位(上位10人)の貢献度(pt ではない・supportAmount.js)
 *   - 広告:   ニコ生が公開している配信ごとの広告順位(上位10人)の pt
 *   - コメント: 当サイトが数えた配信ごとの件数(名簿があれば全員・無ければ上位10人)
 *   配信ごとの値は放送中に増えていくだけなので、配信×人ごとに前回見た値を控え、増えた分だけ足す。
 *   ★同じ配信を2回数えない。値が減って見えたとき(取り直し等)は足しも引きもしない。
 *
 * ■ 数えない人
 *   匿名(184)・名無しは配信ごとに別の識別子になり、配信をまたいで同じ人か分からない。
 *   数値のユーザー ID がある人だけを数える(混ぜると別人の合計になる)。
 *
 * ■ 置き場の形(Upstash のコマンド数を増やさないため、まとめて JSON で持つ)
 *   seen:   { [kind]: { [lv]: { at, u: { [uid]: value } } } }
 *   board:  { week: { key, rows }, month: { key, rows }, all: { key:'all', rows } }
 *           rows = { [uid]: [value, name] }
 */

import { normalizeKokenRankingResponse } from '../lib/kokenContributionRankingApi.js';
import { normalizeNicoadRankingResponse } from '../lib/nicoadContributionRankingApi.js';

export const TOTAL_KINDS = Object.freeze(['gift', 'ad', 'comment']);
export const TOTAL_PERIODS = Object.freeze(['week', 'month', 'all']);
/** 1つの順位表に持つ人数の上限(置き場の大きさを抑える)。下位から落とす。 */
export const BOARD_CAP = 3000;
/** 配信ごとの「前回見た値」を持っておく時間。一覧から外れて戻ってきた配信を2回数えないため。 */
export const SEEN_KEEP_MS = 3 * 24 * 60 * 60 * 1000;
/** 画面に返す人数。 */
export const TOTAL_TOP_N = 50;
const NAME_MAX = 80;
const UID_RE = /^[1-9]\d{0,17}$/;
const USER_PAGE_RE = /\/user\/(\d{1,18})(?:[/?#]|$)/;
const JST_OFFSET_MS = 9 * 60 * 60 * 1000;

/** @param {number} ms @returns {string} 'YYYY-MM'(日本時間) */
export function jstMonthKey(ms) {
  return new Date(ms + JST_OFFSET_MS).toISOString().slice(0, 7);
}

/** @param {number} ms @returns {string} その週の月曜の日付 'YYYY-MM-DD'(日本時間) */
export function jstWeekKey(ms) {
  const d = new Date(ms + JST_OFFSET_MS);
  const back = (d.getUTCDay() + 6) % 7;
  d.setUTCDate(d.getUTCDate() - back);
  return d.toISOString().slice(0, 10);
}

/** @param {number} ms */
export function periodKeys(ms) {
  return { week: jstWeekKey(ms), month: jstMonthKey(ms), all: 'all' };
}

function uidFromUserPageUrl(url) {
  const m = String(url || '').match(USER_PAGE_RE);
  return m && UID_RE.test(m[1]) ? m[1] : '';
}

function cleanName(v) {
  return String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, NAME_MAX);
}

function countOf(v) {
  const n = Math.floor(Number(v));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * 収集結果から「配信 → 人 → いまの値」を取り出す。
 * @param {any[]} lives api/live-ranking.js の collect() の lives
 * @param {any} commentsStored COMMENTS_KEY の中身({ byLive: { lv: { rankers } } })
 * @param {any} commentState STATE_KEY の中身({ byLive: { lv: { uids } } })
 * @returns {Record<string, Record<string, Record<string, { v: number, name: string }>>>}
 */
export function pickTotalsInput(lives, commentsStored, commentState) {
  const out = { gift: {}, ad: {}, comment: {} };
  const put = (kind, lv, uid, v, name) => {
    if (!UID_RE.test(uid) || !(v > 0)) return;
    const byUid = out[kind][lv] || (out[kind][lv] = {});
    const prev = byUid[uid];
    if (!prev || v > prev.v) byUid[uid] = { v, name: cleanName(name) || (prev ? prev.name : '') };
  };
  for (const l of Array.isArray(lives) ? lives : []) {
    const lv = String((l && l.liveId) || '').toLowerCase();
    if (!/^lv\d{6,15}$/.test(lv)) continue;
    const giftRows = l.gift ? normalizeKokenRankingResponse({ data: { rankers: l.gift.rankers } }) : null;
    for (const r of giftRows || []) {
      if (!r.isAnonymous) put('gift', lv, uidFromUserPageUrl(r.userPageUrl), r.contribution, r.name);
    }
    const adRows = l.ad ? normalizeNicoadRankingResponse({ data: { ranking: l.ad.ranking } }) : null;
    for (const r of adRows || []) {
      if (!r.isAnonymous) put('ad', lv, uidFromUserPageUrl(r.userPageUrl), r.contribution, r.name);
    }
  }
  // コメント: 全員の名簿(state)を先に、無い配信は上位10人(表示用の集計)で補う。
  const stateBy = commentState && commentState.byLive && typeof commentState.byLive === 'object' ? commentState.byLive : {};
  const shownBy = commentsStored && commentsStored.byLive && typeof commentsStored.byLive === 'object' ? commentsStored.byLive : {};
  for (const [lvRaw, e] of Object.entries(stateBy)) {
    const lv = String(lvRaw).toLowerCase();
    if (!/^lv\d{6,15}$/.test(lv) || !e || !e.uids || typeof e.uids !== 'object') continue;
    for (const [uid, u] of Object.entries(e.uids)) {
      if (u && u.anon !== true) put('comment', lv, String(uid), countOf(u.count), u.name);
    }
  }
  for (const [lvRaw, e] of Object.entries(shownBy)) {
    const lv = String(lvRaw).toLowerCase();
    if (!/^lv\d{6,15}$/.test(lv) || !e || !Array.isArray(e.rankers)) continue;
    for (const r of e.rankers) {
      if (r && r.anon !== true) put('comment', lv, String(r.uid || ''), countOf(r.count), r.name);
    }
  }
  return out;
}

function freshBoard(keys) {
  return { week: { key: keys.week, rows: {} }, month: { key: keys.month, rows: {} }, all: { key: 'all', rows: {} } };
}

/** 期間が変わった表は空から始める。形が壊れていたら作り直す。 */
function rollBoard(board, keys) {
  const b = board && typeof board === 'object' ? board : {};
  const out = {};
  for (const p of TOTAL_PERIODS) {
    const cur = b[p];
    out[p] = cur && cur.key === keys[p] && cur.rows && typeof cur.rows === 'object'
      ? { key: keys[p], rows: { ...cur.rows } }
      : { key: keys[p], rows: {} };
  }
  return out;
}

function capRows(rows) {
  const ids = Object.keys(rows);
  if (ids.length <= BOARD_CAP) return rows;
  ids.sort((a, b) => (Number(rows[b][0]) || 0) - (Number(rows[a][0]) || 0));
  const out = {};
  for (const id of ids.slice(0, BOARD_CAP)) out[id] = rows[id];
  return out;
}

/**
 * 前回の控えと今回の値から、増えた分だけを順位表に足す。
 * @param {{ seen?: any, boards?: Record<string, any> }} prev
 * @param {ReturnType<typeof pickTotalsInput>} input
 * @param {number} nowMs
 * ★deltas は「今回増えた分」(配信 → 人 → [増えた量, 名前])。配信者ごとの表(streamerTotals.js)が
 *   同じ増分を使うために返す(2回数えない仕組みを2つ作らない)。
 * @returns {{ seen: any, boards: Record<string, any>, added: Record<string, number>, deltas: Record<string, Record<string, Record<string, [number, string]>>> }}
 */
export function applyTotals(prev, input, nowMs) {
  const keys = periodKeys(nowMs);
  const seenIn = prev && prev.seen && typeof prev.seen === 'object' ? prev.seen : {};
  const boardsIn = prev && prev.boards && typeof prev.boards === 'object' ? prev.boards : {};
  const seen = {};
  const boards = {};
  const added = {};
  const deltas = {};
  for (const kind of TOTAL_KINDS) {
    const kindDeltas = {};
    const kindSeen = {};
    // 古い配信の控えは捨てる(一覧から長く外れた配信)。
    for (const [lv, e] of Object.entries(seenIn[kind] || {})) {
      if (e && e.u && typeof e.u === 'object' && nowMs - (Number(e.at) || 0) < SEEN_KEEP_MS) {
        kindSeen[lv] = { at: Number(e.at) || 0, u: { ...e.u } };
      }
    }
    const board = boardsIn[kind] ? rollBoard(boardsIn[kind], keys) : freshBoard(keys);
    let sum = 0;
    for (const [lv, byUid] of Object.entries((input && input[kind]) || {})) {
      const s = kindSeen[lv] || (kindSeen[lv] = { at: nowMs, u: {} });
      s.at = nowMs;
      for (const [uid, cur] of Object.entries(byUid)) {
        const before = Number(s.u[uid]) || 0;
        if (cur.v <= before) continue;
        const d = cur.v - before;
        s.u[uid] = cur.v;
        sum += d;
        (kindDeltas[lv] || (kindDeltas[lv] = {}))[uid] = [d, cur.name || ''];
        for (const p of TOTAL_PERIODS) {
          const row = board[p].rows[uid];
          board[p].rows[uid] = [(row ? Number(row[0]) || 0 : 0) + d, cur.name || (row ? row[1] : '')];
        }
      }
    }
    for (const p of TOTAL_PERIODS) board[p].rows = capRows(board[p].rows);
    seen[kind] = kindSeen;
    boards[kind] = board;
    added[kind] = sum;
    deltas[kind] = kindDeltas;
  }
  return { seen, boards, added, deltas };
}

/**
 * 画面に返す形(上位 N 人)。期間が変わったあと、まだ誰も足されていない表は空で返す。
 * @param {any} board 1種類ぶん
 * @param {number} nowMs
 * @param {number} [limit]
 * @returns {Record<string, { key: string, people: number, rows: { rank: number, uid: string, name: string, value: number }[] }>}
 */
export function publicBoards(board, nowMs, limit = TOTAL_TOP_N) {
  const keys = periodKeys(nowMs);
  const rolled = rollBoard(board, keys);
  const out = {};
  for (const p of TOTAL_PERIODS) {
    const entries = Object.entries(rolled[p].rows).map(([uid, r]) => ({ uid, name: r && r[1], value: r && r[0] }));
    out[p] = { key: rolled[p].key, ...rankEntries(entries, limit) };
  }
  return out;
}

/**
 * 人ごとの値を順位表にする(多い順・同じ値は同じ順位・上位 N 人)。
 * ★総合(publicBoards)と配信者ごと(streamerTotals.js)で同じ並べ方を使うための共通部品。
 * @param {{ uid: string, name: unknown, value: unknown }[]} entries
 * @param {number} limit
 * @returns {{ people: number, rows: { rank: number, uid: string, name: string, value: number }[] }}
 */
export function rankEntries(entries, limit) {
  const clean = entries
    .map((e) => ({ uid: String(e.uid), name: cleanName(e.name), value: countOf(e.value) }))
    .filter((r) => UID_RE.test(r.uid) && r.value > 0)
    .sort((a, b) => b.value - a.value || (a.uid < b.uid ? -1 : 1));
  let rank = 0;
  let last = -1;
  const rows = clean.slice(0, limit).map((r, i) => {
    if (r.value !== last) { rank = i + 1; last = r.value; }
    return { rank, ...r };
  });
  return { people: clean.length, rows };
}
