/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】応援レーンの「熱い人」(顔の「+N件」札)を記録の行から数える
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】「+N件」札の数え方の判断根拠はこのファイルのみ(POP が1回だけ数え、会場・別窓・他サービスの横の欄は鏡で読む。横の欄が無く鏡も無い会場だけ venueRecentRows.js がここを呼ぶ)
 *
 * laneHeatTracker.js — 熱い人 = 直近 60 秒に書いたコメントがある人。札の数 = その人の行のうち、行の時刻(capturedAt)が直近 60 秒のものの件数。
 *
 * ■ なぜ「件数の増分」ではなく「行の時刻」で数えるか(2026-12-07)
 *   旧版(v0.1.1566〜0.1.2397)は、人ごとの累計件数を前回と比べた増分を札にしていた。累計件数は
 *   「いま手元にある記録の行数」なので、行が書かれなくても変わる:
 *     ・過去ログの読み足し(開いたあと古い行がまとめて届く)→ 全員の件数が跳ぶ → 全員に「+53件」
 *     ・直近だけの部分的な記録が続いたあと全部の記録に戻る → 戻った分が増分に見える → 「+121件(全123件)」
 *   (実機: 匿名の段 634人のほぼ全員に赤い札。偽の視聴ページでも過去ログ 6,000行の読み足しで 120人全員に +53件)。
 *   場合ごとの抜け道(暫定は peek・減少は窓まで待つ…)を足しても、別の跳び方が来るたびに再発した。
 *   行の時刻で数えれば、読み足した古い行は窓の外・部分的な記録でも直近の行は入っている、なので跳びようがない。
 *
 * ■ 行の時刻はどれを使うか
 *   ・ニコ生の行は vpos(配信の中での位置・1/100秒・配信サーバーが付ける)を持つ。記録した時刻(capturedAt)は
 *     「拡張が受け取った時刻」なので、過去ログの読み足しでは古い行でも「いま」になる(NDGR の通常の行は時刻を運ばない)。
 *     そこで vpos がある行は vpos で比べる。いまの位置 = 一番新しい vpos + その行を受け取ってからの経過。
 *     番組の vpos の基準(vposBaseMs)が分かれば now - 基準 も出し、進んでいる方を使う(2026-12-23 実測: 開いたとき
 *     手元の一番新しい行が41分前だと、受け取りからの経過だけでは時計が41分遅れ、41分前の人に札が付いた)。
 *   ・コメント番号はあるのに vpos だけ無い行(ニコ生の通信の一部の人の行)は、番号の順で判断する。番号は書いた順に
 *     増えるので、窓より前に書かれた行の番号以下なら、その行も窓より前(2026-12-23 実測: 30分以上書いていない人に +6件)。
 *   ・vpos が無い行(他サービス・ページの欄から読んだ行)は書いた時刻で比べる。他サービスの行は ytPostedAt
 *     (チャット欄の時刻など)を持つので、それが受け取った時刻より前ならそれを使い、無ければ capturedAt。
 *     窓は [now - windowMs, now + 5秒](時計のずれ)。
 *   ・視聴ページから先に届いた行(instantPush)で vpos の無いものは、書いた時刻が分からないので数えない
 *     (1〜2秒後に保存した行と入れ替わり、そこで数える)。
 *   ・時刻の無い行・userId の無い行は数えない(書いた時刻が分からない行を「いま」とみなさない)。
 *   ・フォロー・来場などのお知らせ(isNoticeRecordRow)と、ギフト・加入など(isMarketingSupportRow)は数えない。席の件数と同じく、書いたコメントだけを数える。
 *   ・同じ行が2度入らないよう、呼ぶ側は記録の行(重複を除いた保存行)を渡す。
 * 結果は行と now だけで決まる(タイマーは無い。行ごとの時刻の控えだけ持つ: laneHeatRowKeys)。
 */
import { tierForCommentDelta } from './commentDeltaTier.js';
import { isNoticeRecordRow } from './commentRecordBreakdown.js';
import { CANONICAL_TIME_FIELD } from './timeAuthority.js';
import { isMarketingSupportRow } from './viewerCommentPace.js';

export const LANE_HEAT_WINDOW_MS = 60_000;
/** 端末と配信サーバーの時計のずれの許容(先の時刻の行もこの分だけ入れる)。 */
export const LANE_HEAT_FUTURE_SLACK_MS = 5_000;

/**
 * @param {ReadonlyArray<any>|null|undefined} rows 記録の行(userId・vpos・capturedAt を読む)
 * @param {number} nowMs
 * @param {{ windowMs?: number, vposBaseMs?: number|null }} [opts] vposBaseMs = その番組の vpos の基準(epoch ms・lib/vposBase.js)
 * @returns {Map<string, { heat: number, tier: 'small'|'medium'|'large'|'mega', lastAt: number }>} heat>0 の人だけ
 */
export function laneHeatFromRows(rows, nowMs, opts = {}) {
  const windowMs = Number(opts.windowMs) > 0 ? Number(opts.windowMs) : LANE_HEAT_WINDOW_MS;
  const now = Number(nowMs) || 0;
  const list = Array.isArray(rows) ? rows : [];
  // 行ごとの時刻は控え(laneHeatRowKeys)から読む。増えた分だけ読み足すので、毎回全部の行を読み直さない。
  const k = laneHeatRowKeys(list);
  // vpos の時計: いまの位置(ミリ秒) = 一番新しい vpos + その行を受け取ってからの経過
  const maxVposAt = k.maxVposAt || 0;
  const sinceNewestMs = k.maxVpos > -Infinity ? k.maxVpos * 10 + (maxVposAt > 0 ? Math.max(0, now - maxVposAt) : 0) : 0;
  const base = Number(opts.vposBaseMs);
  const vposNowMs = base > 0 ? Math.max(sinceNewestMs, now - base) : sinceNewestMs;
  const vposFromMs = vposNowMs - windowMs;
  const from = now - windowMs;
  const to = now + LANE_HEAT_FUTURE_SLACK_MS;
  /** @type {Map<string, { heat: number, lastAt: number }>} */
  const acc = new Map();
  /** @type {number[]} */
  const undated = [];
  let newestOldNo = -Infinity;
  const n = list.length;
  for (let i = 0; i < n; i += 1) {
    const vk = k.vposMs[i];
    const pAt = k.postedAt[i];
    const recent = vk === vk ? vk >= vposFromMs : pAt >= from && pAt <= to;
    if (!recent) {
      if (vk === vk && k.no[i] > newestOldNo) newestOldNo = k.no[i];
    } else if (vk !== vk && k.no[i] > 0) {
      undated.push(i);
    } else {
      count(i);
    }
  }
  for (const i of undated) if (k.no[i] > newestOldNo) count(i);
  /** @param {number} i */
  function count(i) {
    const r = list[i];
    const uid = r && r.userId != null ? String(r.userId).trim() : '';
    if (!uid || isNoticeRecordRow(r) || isMarketingSupportRow(r)) return;
    const at = k.at[i];
    const seenAt = at > 0 ? at : 0;
    const cur = acc.get(uid);
    if (cur) {
      cur.heat += 1;
      if (seenAt > cur.lastAt) cur.lastAt = seenAt;
    } else {
      acc.set(uid, { heat: 1, lastAt: seenAt });
    }
  }
  /** @type {Map<string, { heat: number, tier: 'small'|'medium'|'large'|'mega', lastAt: number }>} */
  const out = new Map();
  for (const [uid, v] of acc) out.set(uid, { heat: v.heat, tier: tierForCommentDelta(v.heat), lastAt: v.lastAt });
  return out;
}

/**
 * 行ごとの時刻の控え。札は数秒ごとに数え直し、記録の行は数万行あるので、毎回すべての行から vpos・時刻を
 * 読み直すと横の欄が重くなる(大きな記録で 2分に約5秒)。行の並びは前回の並びの後ろに足されるだけのことが多いので、
 * 前回と同じ行が同じ順に並んでいる分(行そのものが同じかを1つずつ確かめる)はそのまま使い、増えた分だけ読む。
 * 同じ行は中身が変わらないとみなす(userId は数えるたびに行から読む)。
 * 並びの違う配列が交互に来ても控えが追い出されないよう、4つまで持つ。
 * @typedef {{ refs: any[], vposMs: Float64Array, postedAt: Float64Array, at: Float64Array, no: Float64Array, maxVpos: number, maxVposAt: number, maxNo: number, maxAt: number }} LaneHeatKeys
 */
/** @type {LaneHeatKeys[]} */
const laneHeatKeyMemos = [];
const LANE_HEAT_KEY_MEMO_SLOTS = 4;

/**
 * @param {ReadonlyArray<any>} list
 * @returns {LaneHeatKeys}
 */
function laneHeatRowKeys(list) {
  const n = list.length;
  /** @type {LaneHeatKeys|null} */
  let best = null;
  let bestAt = -1;
  for (let s = 0; s < laneHeatKeyMemos.length; s += 1) {
    const m = laneHeatKeyMemos[s];
    const len = m.refs.length;
    if (len > n || (best && len <= best.refs.length)) continue;
    let same = true;
    for (let i = 0; i < len; i += 1) {
      if (m.refs[i] !== list[i]) { same = false; break; }
    }
    if (same) { best = m; bestAt = s; }
  }
  if (best) {
    laneHeatKeyMemos.splice(bestAt, 1);
  } else {
    best = { refs: [], vposMs: new Float64Array(0), postedAt: new Float64Array(0), at: new Float64Array(0), no: new Float64Array(0), maxVpos: -Infinity, maxVposAt: 0, maxNo: 0, maxAt: 0 };
    if (laneHeatKeyMemos.length >= LANE_HEAT_KEY_MEMO_SLOTS) laneHeatKeyMemos.pop();
  }
  laneHeatKeyMemos.unshift(best);
  const start = best.refs.length;
  if (start === n) return best;
  if (best.vposMs.length < n) {
    const cap = Math.max(n, best.vposMs.length * 2, 64);
    best.vposMs = growFloat64(best.vposMs, cap, start);
    best.postedAt = growFloat64(best.postedAt, cap, start);
    best.at = growFloat64(best.at, cap, start);
    best.no = growFloat64(best.no, cap, start);
  }
  for (let i = start; i < n; i += 1) {
    const r = list[i];
    const v = vposOf(r);
    const at = Number(r?.[CANONICAL_TIME_FIELD]);
    best.at[i] = at;
    best.no[i] = Number(r?.commentNo) || 0;
    best.postedAt[i] = postedAtOf(r, at);
    if (best.no[i] > best.maxNo) best.maxNo = best.no[i];
    if (at > best.maxAt) best.maxAt = at;
    if (v > -Infinity) {
      best.vposMs[i] = v * 10;
      if (v > best.maxVpos) {
        best.maxVpos = v;
        best.maxVposAt = at || 0;
      }
    } else {
      best.vposMs[i] = NaN;
    }
    best.refs.push(r);
  }
  return best;
}

/**
 * no = 一番新しいコメント番号(番号の無いサービスは 0)・at = 一番新しい行の時刻・
 * vposBaseMs = 一番新しい vpos から出した基準の時刻(会場は一部の行しか持たないので、過去ログの行が「いま」に見えないように渡す。無ければ 0)
 * @typedef {{ no: number, at: number, vposBaseMs: number }} CountedThrough
 */

/**
 * その行の集まりが「どこまで数えたか」。会場はこれより後の行だけを鏡の件数に足す(venueRecentRows.js)。
 * 行が持つ番号・時刻どうしで比べるための値で、端末の時計(鏡を書いた時刻)とは比べない。
 * @param {ReadonlyArray<any>|null|undefined} rows
 * @returns {CountedThrough}
 */
export function countedThroughOfRows(rows) {
  const k = laneHeatRowKeys(Array.isArray(rows) ? rows : []);
  return { no: k.maxNo, at: k.maxAt, vposBaseMs: k.maxVposAt > 0 ? k.maxVposAt - k.maxVpos * 10 : 0 };
}

/** @param {Float64Array} a @param {number} cap @param {number} used */
function growFloat64(a, cap, used) {
  const b = new Float64Array(cap);
  b.set(a.subarray(0, used));
  return b;
}

/** テスト用: 控えを捨てる。 */
export function resetLaneHeatMemoForTest() {
  laneHeatKeyMemos.length = 0;
}

/**
 * vpos の無い行の「書いた時刻」。他サービスの行は書いた時刻(ytPostedAt)を別に持つ(開いたときに残っていた分は
 * 受け取った時刻がいまになるため)。それが受け取った時刻より前ならそちらを使う。
 * @param {any} r @param {number} at
 */
function postedAtOf(r, at) {
  if (r?.instantPush === true) return NaN;
  const p = Number(r?.ytPostedAt);
  return p > 0 && (!(at > 0) || p < at) ? p : at;
}

/** 行の vpos(数でなければ -Infinity)。 @param {any} r */
function vposOf(r) {
  const v = r == null || r.vpos == null || r.vpos === '' ? NaN : Number(r.vpos);
  return Number.isFinite(v) ? v : -Infinity;
}
