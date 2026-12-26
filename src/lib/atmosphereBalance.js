/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】追憶のきらめき独自の「場の空気バランス」を、コメントの本文と発言者から決める。
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.* / 新しい Observer / タイマー / 外部 AI / 新しい辞書
 * 【書けるstorageキー】なし
 * 【正本宣言】場の空気の帯・参加の広がり・次の一手ヒント・時間帯ごとの空気の変化の決まりはこのファイルだけ。
 *   気持ちの種類は commentEmotionHeatmap.js の 8 種類を再利用する(新しい判定辞書は作らない)。
 *
 * 独自性:
 *   文字数や「短い反応」などの汎用集計ではなく、配信者が「今の場の空気」と
 *   「次に拾うと伸びること」を一瞬で掴める、振り返り・応援・再訪問向けの指標。
 *   外部 AI には送らない。決まった言葉と絵文字だけの目安。
 *
 * @module atmosphereBalance
 */

import { classifyCommentEmotion, emotionColorOf, emotionMetaOf, pickMoodVerdict, moodTemperature, moodTemperatureLabel, EMOTION_WARM_FIRST as ATMOSPHERE_MEMBER_ORDER } from './commentEmotionHeatmap.js';
import { durationMsOf, toEpochMs } from './timeAuthority.js';
import { isAnonymousViewer } from './viewerBehavior.js';
import { isYtGiftOnlyCommentRow } from './youtube/ytGiftOnlyRow.js';
import { isNoticeRecordRow, isPaidRecordKind } from './commentRecordBreakdown.js';
import { vposToElapsedSinceBeginMs } from './vposBase.js';
import { safeSlice } from './htmlText.js';

/** 空気の帯の順(左から。気になる声は件数があるときだけ出す)。 */
export const ATMOSPHERE_BAND_IDS = Object.freeze(['cheer', 'fun', 'daily', 'ask', 'harsh']);

/** @type {Readonly<Record<string, { id: string, label: string, color: string, optional?: boolean }>>} */
export const ATMOSPHERE_BANDS = Object.freeze({
  cheer: Object.freeze({ id: 'cheer', label: '応援・称賛', color: emotionColorOf('cheer').color }),
  fun: Object.freeze({ id: 'fun', label: '笑い・盛り上がり', color: emotionColorOf('fun').color }),
  daily: Object.freeze({ id: 'daily', label: '共感・日常', color: emotionColorOf('plain').color }),
  ask: Object.freeze({ id: 'ask', label: '質問・反応', color: emotionColorOf('ask').color }),
  harsh: Object.freeze({ id: 'harsh', label: '気になる声', color: emotionColorOf('harsh').color, optional: true }),
});

/** 既存 8 種類 → 空気の帯。新しい辞書は作らず、同じ判定結果を束ねるだけ。 */
export const EMOTION_TO_ATMOSPHERE_BAND = Object.freeze({
  cheer: 'cheer',
  moved: 'cheer',
  wow: 'fun',
  fun: 'fun',
  plain: 'daily',
  sad: 'daily',
  ask: 'ask',
  harsh: 'harsh',
});

/** 帯ごとの中身の気持ち(凡例・帯の塗り分けに使う)。EMOTION_TO_ATMOSPHERE_BAND から導く。 */
export const ATMOSPHERE_BAND_MEMBERS = Object.freeze(Object.fromEntries(
  ['cheer', 'fun', 'daily', 'ask', 'harsh'].map((id) => [
    id,
    Object.freeze(ATMOSPHERE_MEMBER_ORDER.filter((k) => EMOTION_TO_ATMOSPHERE_BAND[/** @type {keyof typeof EMOTION_TO_ATMOSPHERE_BAND} */ (k)] === id)),
  ]),
));

/** 内訳の無い古い計算済みの帯を読むときの、帯の代表の気持ち。 */
const ATMOSPHERE_BAND_PRIMARY_KIND = Object.freeze({ cheer: 'cheer', fun: 'fun', daily: 'plain', ask: 'ask', harsh: 'harsh' });

export const ATMOSPHERE_PRIVACY_NOTE =
  '手元のブラウザ内だけでキーワードから目安を集計（外部AIへの送信なし）';

/** POP・会場の再計算で見る本文の上限(低スペックでも重くしない)。レポートは呼び出し側が渡した件数を全部見る。 */
export const ATMOSPHERE_LIVE_TEXT_CAP = 500;

/** 時間帯の図に出す区間の上限。 */
export const ATMOSPHERE_TIMELINE_MAX_BUCKETS = 6;

/** まず試す区間の幅(10分)。全体が長いときは均等に広げる。 */
export const ATMOSPHERE_TIMELINE_PREF_BUCKET_MS = 10 * 60 * 1000;

/** 時間帯の図を出すための、時刻付き本文コメントの下限。 */
export const ATMOSPHERE_TIMELINE_MIN_TIMED = 6;

/** 1区間だけに潰れるような短すぎる幅では出さない。 */
export const ATMOSPHERE_TIMELINE_MIN_SPAN_MS = 2 * 60 * 1000;

/** 投稿時刻が日をまたぐとき、経過分ではなく日付で刻む。 */
export const ATMOSPHERE_TIMELINE_CALENDAR_SPAN_MS = 18 * 60 * 60 * 1000;

/**
 * @typedef {{
 *   text: string,
 *   userId: string,
 *   name: string,
 *   isAnonymous: boolean,
 *   relation?: 'regular' | 'new' | 'unknown' | '',
 *   atMs?: number | null,
 *   timeAxis?: 'elapsed' | 'absolute' | '',
 *   paid?: boolean,
 *   more?: number,
 * }} AtmosphereComment
 *
 * @typedef {{
 *   id: string,
 *   label: string,
 *   color: string,
 *   count: number,
 *   ratio: number,
 *   members: AtmosphereBandMember[],
 * }} AtmosphereBand
 *
 * 帯の中身(件数のある気持ちだけ・熱い順)。色は吹き出しと同じ emotionColorOf。
 * @typedef {{ kind: string, label: string, color: string, count: number }} AtmosphereBandMember
 *
 * @typedef {{
 *   total: number,
 *   classified: number,
 *   bands: AtmosphereBand[],
 *   temp: number,
 *   tempLabel: string,
 *   top3Share: number | null,
 *   top3ShareText: string,
 *   perPersonAvg: number | null,
 *   perPersonAvgText: string,
 *   uniquePeople: number,
 *   namedPeople: number,
 *   anonymousComments: number,
 *   anonymousRate: number | null,
 *   anonymousRateText: string,
 *   newShare: number | null,
 *   spreadLabel: string,
 *   moodLabel: string,
 *   hint: string,
 *   privacyNote: string,
 *   sig: string,
 * }} AtmosphereBalance
 */

/** @param {unknown} v */
function str(v) {
  return v == null ? '' : String(v);
}

/** @param {unknown} row */
function commentTextOf(row) {
  if (row == null) return '';
  if (typeof row === 'string') return row.replace(/\s+/g, ' ').trim();
  if (typeof row !== 'object') return '';
  const o = /** @type {any} */ (row);
  return str(o.text ?? o.body ?? o.message ?? o.comment ?? '').replace(/\s+/g, ' ').trim();
}

/** @param {unknown} id @param {unknown} name */
function isAnon(id, name) {
  try {
    return isAnonymousViewer(id, name);
  } catch {
    return !str(id).trim();
  }
}

/** v0.1.2318: 横の欄が計算した帯の結果を、レーンの鏡に載せて会場へ渡す形の版。 */
export const ATMOSPHERE_SNAPSHOT_VERSION = 1;

/** @type {null | ((rows: unknown, state: unknown) => { sig?: string } | null | undefined)} */
let atmosphereTopicsAttach = null;

/**
 * commentTopics.js が読み込まれたときに、記録のスナップショットへ話題を載せる関数を登録する。
 * 循環 import を避ける（このファイルは commentTopics を import しない）。
 * @param {(rows: unknown, state: unknown) => { sig?: string } | null | undefined} fn
 */
export function registerAtmosphereTopicsAttach(fn) {
  atmosphereTopicsAttach = typeof fn === 'function' ? fn : null;
}


/**
 * 記録の行がギフト等(有料の応援)か。本文はギフトの名前なので、話題の言葉には使わない。
 * @param {any} r
 */
function isRowPaid(r) {
  return !!r && (r.paid === true || isPaidRecordKind(r.ytKind || r.kind));
}

/**
 * 書かれた順に並べた結果の控え。横の欄は4万行の記録と500行の直近を交互に並べるので、1つだけだと
 * 毎回上書きされて控えが効かなかった(2026-12-11 計測: 3,492回のうち使い回し0回)。呼び出しごとに数個持つ。
 * rows: 並べた配列(同じ物) / len: そのときの長さ / out: 並べた結果 / keys: out の各行の並べる値
 * counts: 軸を決めた数 / rule: 選んだ軸
 * @typedef {{ rows: unknown[], len: number, out: unknown[], keys: number[], counts: { numbered: number, written: number, elapsed: number, absolute: number }, rule: string }} PostedOrderMemo
 */
/** @type {PostedOrderMemo[]} 新しく使った順 */
const postedOrderMemos = [];
const POSTED_ORDER_MEMO_SLOTS = 4;

/** これより小さい数は時点(epoch)ではなく経過。commentTimeOf と同じ境目。 */
const YEAR_2000_MS = Date.parse('2000-01-01T00:00:00Z');

/**
 * ニコ生のコメント番号。数字だけ(isOfficialCommentNo と同じ)。
 * 他サービスは初めて見た順の番号を commentNo に入れる(書かれた順ではない)。
 * 書かれた時刻(ytPostedAt / postedAtMs)を持つ行は番号にしない。
 * @param {unknown} row
 * @returns {number | null}
 */
function nicoPostedNo(row) {
  if (row == null || typeof row !== 'object') return null;
  const o = /** @type {any} */ (row);
  if (o.ytPostedAt != null || o.postedAtMs != null) return null;
  const s = String(o.commentNo ?? '').trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) ? n : null;
}

/**
 * 他サービスの「書かれた時刻」。受け取った時刻(capturedAt)とは別。
 * 開いたときに残っていた分は、受け取った時刻がいまになる。
 * @param {unknown} row
 * @returns {number | null}
 */
export function writtenAtMs(row) {
  if (row == null || typeof row !== 'object') return null;
  const o = /** @type {any} */ (row);
  for (const key of ['ytPostedAt', 'postedAtMs']) {
    if (o[key] == null || o[key] === '') continue;
    const ms = toEpochMs(o[key]);
    if (ms >= YEAR_2000_MS) return ms;
  }
  return null;
}

/**
 * 記録のいちばん早い時刻(配信の始まりの目安)。書かれた時刻、無ければ受け取った時刻。分からなければ 0。
 * @param {readonly unknown[]} rows
 */
export function startedAtOfComments(rows) {
  let min = 0;
  for (const row of rows) {
    const at = writtenAtMs(row) || toEpochMs(/** @type {any} */ (row)?.capturedAt);
    if (at && (!min || at < min)) min = at;
  }
  return min;
}

/**
 * 記録の配列を書かれた順に並べ直す。場の空気の「直近」はこの順だけを使う。
 * 視聴ページの欄は受け取った時刻だけ、別の窓は再生位置だけを持つ。受け取った時刻で並べると、
 * 読み足した序盤が直近に入り、温度が 3〜4 ポイントずれる(2026-12-08 ニコ生実測)。
 * ニコ生はコメント番号(両画面が持つ)。他サービスは書かれた時刻。どちらも無ければ再生位置、
 * それも無ければ受け取った時刻。番号や書かれた時刻が過半数のときだけ、その軸にする
 * (数件の番号で残りの直近を古い側へ落とさない)。軸の無い行は古い側。同じ配列なら並べ直しを使い回す。
 * @param {unknown[]} rows
 */
export function rowsInPostedOrder(rows) {
  for (const m of postedOrderMemos) {
    if (m.rows === rows && m.len === rows.length) {
      touchPostedOrderMemo(m);
      return m.out;
    }
  }
  // 横の欄は描き直しのたびに「前の記録+新しい行」の配列を作る(4万行で毎回並べ直すと、
  //   描き直し1回で数十〜百ms・ごみ集めも重くなり、同じ拡張の記録の書き込みまで遅れた=2026-12-11 計測)。
  //   前の配列の行がそのまま先頭に並んでいれば、新しい行だけ並べて前の結果と合わせる(全部並べ直したのと同じ順)。
  const grown = postedOrderGrownFrom(rows);
  if (grown) return grown;
  /** @type {{ r: unknown, i: number, t: { axis: string, ms: number } | null, no: number | null, written: number | null }[]} */
  const keyed = rows.map((r, i) => ({ r, i, t: commentTimeOf(r), no: nicoPostedNo(r), written: writtenAtMs(r) }));
  const counts = { numbered: 0, written: 0, elapsed: 0, absolute: 0 };
  for (const k of keyed) addPostedOrderCounts(counts, k);
  const rule = postedOrderRule(counts, rows.length);
  const keyOf = (/** @type {typeof keyed[number]} */ k) => postedOrderKey(rule, k);
  keyed.sort((a, b) => {
    const ta = keyOf(a);
    const tb = keyOf(b);
    return ta === tb ? a.i - b.i : ta - tb;
  });
  const out = keyed.map((k) => k.r);
  rememberPostedOrder(null, { rows, len: rows.length, out, keys: keyed.map(keyOf), counts, rule });
  return out;
}

/**
 * @param {{ numbered: number, written: number, elapsed: number, absolute: number }} counts
 * @param {{ t: { axis: string, ms: number } | null, no: number | null, written: number | null }} k
 */
function addPostedOrderCounts(counts, k) {
  if (k.no != null) counts.numbered += 1;
  if (k.written != null) counts.written += 1;
  if (k.t?.axis === 'elapsed') counts.elapsed += 1;
  else if (k.t?.axis === 'absolute') counts.absolute += 1;
}

/**
 * 番号や書かれた時刻が過半数のときだけ、その軸にする。それ以外は多い方の時刻の軸。
 * @param {{ numbered: number, written: number, elapsed: number, absolute: number }} c
 * @param {number} n
 */
function postedOrderRule(c, n) {
  if (c.numbered * 2 >= n && c.numbered >= c.elapsed) return 'no';
  if (c.written * 2 >= n && c.written >= c.elapsed) return 'written';
  return c.elapsed >= c.absolute ? 'elapsed' : 'absolute';
}

/**
 * @param {string} rule
 * @param {{ t: { axis: string, ms: number } | null, no: number | null, written: number | null }} k
 */
function postedOrderKey(rule, k) {
  if (rule === 'no') return k.no ?? -Infinity;
  if (rule === 'written') return k.written ?? -Infinity;
  return k.t && k.t.axis === rule ? k.t.ms : -Infinity;
}

/** @param {PostedOrderMemo} m */
function touchPostedOrderMemo(m) {
  const at = postedOrderMemos.indexOf(m);
  if (at > 0) {
    postedOrderMemos.splice(at, 1);
    postedOrderMemos.unshift(m);
  }
}

/**
 * @param {PostedOrderMemo | null} replace 元にした控え(あれば置き換える)
 * @param {PostedOrderMemo} next
 */
function rememberPostedOrder(replace, next) {
  const at = replace ? postedOrderMemos.indexOf(replace) : -1;
  if (at >= 0) postedOrderMemos.splice(at, 1);
  postedOrderMemos.unshift(next);
  if (postedOrderMemos.length > POSTED_ORDER_MEMO_SLOTS) postedOrderMemos.length = POSTED_ORDER_MEMO_SLOTS;
}

/**
 * 前に並べた配列の行が同じ順で先頭にあり、後ろに行が増えただけなら、増えた行だけ並べて合わせる。
 * 軸が変わる・並べる値が数でない行があるときは null(全部並べ直す)。
 * @param {unknown[]} rows
 * @returns {unknown[] | null}
 */
function postedOrderGrownFrom(rows) {
  for (const m of postedOrderMemos) {
    const out = postedOrderGrownFromMemo(rows, m);
    if (out) return out;
  }
  return null;
}

/**
 * @param {unknown[]} rows
 * @param {PostedOrderMemo} m
 * @returns {unknown[] | null}
 */
function postedOrderGrownFromMemo(rows, m) {
  const prev = m.rows;
  const prevLen = m.len;
  // 同じ配列に足された(中身が入れ替わったかもしれない)ときは全部並べ直す。
  if (prev === rows || prevLen <= 0 || rows.length < prevLen || prev.length < prevLen) return null;
  if (rows[0] !== prev[0]) return null;
  for (let i = 1; i < prevLen; i += 1) if (rows[i] !== prev[i]) return null;
  /** @type {{ r: unknown, i: number, t: { axis: string, ms: number } | null, no: number | null, written: number | null }[]} */
  const tail = [];
  const counts = { ...m.counts };
  for (let i = prevLen; i < rows.length; i += 1) {
    const r = rows[i];
    const k = { r, i, t: commentTimeOf(r), no: nicoPostedNo(r), written: writtenAtMs(r) };
    addPostedOrderCounts(counts, k);
    tail.push(k);
  }
  const rule = postedOrderRule(counts, rows.length);
  if (rule !== m.rule) return null;
  const tailKeys = tail.map((k) => postedOrderKey(rule, k));
  for (const v of tailKeys) if (Number.isNaN(v)) return null;
  const order = tail.map((_, j) => j).sort((a, b) => (tailKeys[a] === tailKeys[b] ? a - b : tailKeys[a] - tailKeys[b]));
  const prevOut = m.out;
  const prevKeys = m.keys;
  /** @type {unknown[]} */
  const out = new Array(rows.length);
  /** @type {number[]} */
  const keys = new Array(rows.length);
  // 同じ値なら前からある行(配列で先にある)が先=全部並べ直したときの順と同じ。
  let a = 0;
  let b = 0;
  let w = 0;
  while (a < prevOut.length || b < order.length) {
    if (b >= order.length || (a < prevOut.length && prevKeys[a] <= tailKeys[order[b]])) {
      out[w] = prevOut[a];
      keys[w] = prevKeys[a];
      a += 1;
    } else {
      out[w] = tail[order[b]].r;
      keys[w] = tailKeys[order[b]];
      b += 1;
    }
    w += 1;
  }
  rememberPostedOrder(m, { rows, len: rows.length, out, keys, counts, rule });
  return out;
}

/**
 * コメントの配列だけ書かれた順にする。鏡のセルや本文の配列はそのまま。
 * @param {unknown[]} input
 */
function commentListInPostedOrder(input) {
  if (input.length < 2) return input;
  let comments = 0;
  for (let i = 0; i < input.length; i += 1) {
    const r = input[i];
    if (!r || typeof r !== 'object') continue;
    const o = /** @type {any} */ (r);
    if (o.atmosphere || o.link || o.gift || o.konta || o.tanu || o.ad) continue;
    if (Array.isArray(o.recentTexts) || Array.isArray(o.comments) || Array.isArray(o.rows)) continue;
    if (o.text != null || o.body != null || o.message != null || o.comment != null || o.commentNo != null || o.vpos != null || o.ytPostedAt != null || o.postedAtMs != null || o.capturedAt != null) {
      comments += 1;
    }
  }
  if (comments * 2 < input.length) return input;
  return rowsInPostedOrder(input);
}

/**
 * v0.1.2318: 記録したコメント(書かれた順の最後 cap 件)を、帯の計算に使う軽い行にする。
 * アイコン列の数人分ではなく記録の全体から数える(横の欄と会場で同じ数字にするため)。
 * 本文は計算にだけ使い、帯の表示には出さない。
 * @param {unknown} rows 記録したコメント(古い→新しい)
 * @param {number} [cap]
 * @returns {{ text: string, userId: string, name: string, isAnonymous?: boolean }[]}
 */
export function recentAtmosphereRows(rows, cap = ATMOSPHERE_LIVE_TEXT_CAP) {
  if (!Array.isArray(rows) || rows.length === 0) return [];
  const n = Number.isFinite(Number(cap)) && Number(cap) > 0 ? Math.floor(Number(cap)) : ATMOSPHERE_LIVE_TEXT_CAP;
  const ordered = rowsInPostedOrder(rows);
  /** @type {{ text: string, userId: string, name: string, isAnonymous?: boolean }[]} */
  const out = [];
  // 新しい方から数えて cap 件。数えない行(来場のお知らせなど)で枠が埋まらないよう、選ぶ前に外す。
  for (let i = ordered.length - 1; i >= 0 && out.length < n; i -= 1) {
    const r = /** @type {any} */ (ordered[i]);
    if (!r || typeof r !== 'object') continue;
    // ギフトの名前だけの行(「音符(アニメ) ×10」「ギフト」)は言葉ではないので、気持ちの分類にも入れない(人の広がりには数える)。
    //   話題からは paid の印で外れる(下)。2026-12-05 PC 実配信: SHOWROOM で分類の9割が「ふだん」になっていた。
    // 来場のお知らせ(「「○○」が好きな1人が来場しました」)は人の言葉ではない。「好き」で応援に数えて赤に振れていた(2026-12-08 ニコ生実測)。
    //   他サービスの知らせ(TikTok の「フォローしました」・Twitch の「42人でレイドしてきました」等)も同じ(isNoticeRecordRow)。
    if (isNoticeRecordRow(r)) continue;
    const text = isYtGiftOnlyCommentRow(r) ? '' : commentTextOf(r);
    const userId = str(r.userId ?? r.uid ?? '').trim();
    if (!text && !userId) continue;
    /** @type {{ text: string, userId: string, name: string, isAnonymous?: boolean, paid?: boolean }} */
    const row = { text, userId, name: str(r.nickname ?? r.name ?? r.nameLine ?? '').replace(/\s+/g, ' ').trim() };
    if (r.isAnonymous === true || r.isAnonymous === false) row.isAnonymous = r.isAnonymous;
    // ギフト等の行(本文はギフトの名前)は話題の言葉に使わない印(2026-12-05 TikTok 実ページで話題がギフト名だった)
    if (isRowPaid(r)) /** @type {any} */ (row).paid = true;
    out.push(row);
  }
  return out.reverse();
}

/**
 * v0.1.2318: 計算済みの帯(本文なし・数だけ)をレーンの鏡に載せる形にする。
 * @param {AtmosphereBalance} bal
 * 時刻は入れない(鏡の書き込みの「同じ内容なら書かない」を効かせるため)。
 * @param {{ liveId?: string, topics?: { sig?: string } }} [meta]
 */
export function atmosphereSnapshotOf(bal, meta = {}) {
  if (!bal || !(bal.total > 0)) return null;
  return {
    v: ATMOSPHERE_SNAPSHOT_VERSION,
    liveId: str(meta.liveId).trim().toLowerCase(),
    total: bal.total,
    classified: bal.classified,
    bands: bal.bands.map((b) => ({ id: b.id, count: b.count })),
    kinds: kindCountsOfBands(bal.bands),
    top3Share: bal.top3Share,
    perPersonAvg: bal.perPersonAvg,
    uniquePeople: bal.uniquePeople,
    namedPeople: bal.namedPeople,
    anonymousComments: bal.anonymousComments,
    anonymousRate: bal.anonymousRate,
    newShare: bal.newShare,
    spreadLabel: bal.spreadLabel,
    moodLabel: bal.moodLabel,
    // 温度は作った側(横の欄)の設定で決める。会場などは設定を読まずにこの値を使う(moodPrefs)。
    temp: bal.temp,
    ...(meta.topics && meta.topics.sig ? { topics: meta.topics } : {}),
  };
}

/**
 * v0.1.2318: 横の欄がいま持っている記録(STORY_SOURCE_STATE)から、帯の結果を作る。新しい読み込みはしない。
 * 記録が無い・別の配信の記録なら null(呼び出し側はこれまでどおりレーンのセルから数える)。
 * @param {{ liveId?: unknown, storageRowsForCurrentLive?: unknown } | null | undefined} state
 * @param {unknown} liveId
 */
export function liveAtmosphereSnapshotFrom(state, liveId) {
  try {
    const lid = str(liveId).trim().toLowerCase();
    if (!lid || !state || str(state.liveId).trim().toLowerCase() !== lid) return null;
    const rows = recentAtmosphereRows(state.storageRowsForCurrentLive);
    if (!rows.length) return null;
    const bal = computeAtmosphereBalance(rows, { includeHint: false });
    /** @type {{ liveId: string, topics?: unknown }} */
    const meta = { liveId: lid };
    if (atmosphereTopicsAttach) {
      try {
        const topics = atmosphereTopicsAttach(rows, state);
        if (topics && topics.sig) meta.topics = topics;
      } catch { /* 話題の失敗で帯を止めない */ }
    }
    return atmosphereSnapshotOf(bal, meta);
  } catch {
    return null;
  }
}

/** @param {unknown} v */
function finiteOrNull(v) {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/**
 * レーンの鏡(配列で渡されることもある)に載った計算済みの帯を探して、帯の形へ戻す。無ければ null。
 * @param {unknown} source
 * @returns {AtmosphereBalance | null}
 */
export function precomputedAtmosphereIn(source) {
  try {
    const list = Array.isArray(source) ? source.slice(0, 4) : [source];
    for (const item of list) {
      const o = item && typeof item === 'object' ? /** @type {any} */ (item) : null;
      const snap = o && o.atmosphere && typeof o.atmosphere === 'object' ? o.atmosphere : null;
      if (!snap || snap.v !== ATMOSPHERE_SNAPSHOT_VERSION || !Array.isArray(snap.bands)) continue;
      const total = Number(snap.total);
      const classified = Number(snap.classified);
      if (!(total > 0) || !Number.isFinite(classified) || classified < 0) continue;
      /** @type {Record<string, number>} */
      const counts = {};
      for (const b of snap.bands) {
        if (b && typeof b.id === 'string' && Number.isFinite(Number(b.count))) counts[b.id] = Math.max(0, Number(b.count));
      }
      const kindCounts = emptyKindCounts();
      const kinds = snap.kinds && typeof snap.kinds === 'object' ? snap.kinds : null;
      for (const id of ATMOSPHERE_BAND_IDS) {
        const members = ATMOSPHERE_BAND_MEMBERS[id];
        const fromKinds = kinds ? members.reduce((s, k) => s + Math.max(0, Number(kinds[k]) || 0), 0) : 0;
        if (kinds && fromKinds === (counts[id] || 0)) {
          for (const k of members) kindCounts[k] = Math.max(0, Number(kinds[k]) || 0);
        } else {
          kindCounts[ATMOSPHERE_BAND_PRIMARY_KIND[/** @type {keyof typeof ATMOSPHERE_BAND_PRIMARY_KIND} */ (id)]] = counts[id] || 0;
        }
      }
      const bands = bandsFromKindCounts(kindCounts, classified);
      const temp = finiteOrNull(snap.temp) ?? moodTemperature(kindCounts).temp;
      const top3Share = finiteOrNull(snap.top3Share);
      const perPersonAvg = finiteOrNull(snap.perPersonAvg);
      const anonymousRate = finiteOrNull(snap.anonymousRate);
      const uniquePeople = Number(snap.uniquePeople) || 0;
      const spreadLabel = str(snap.spreadLabel);
      const moodLabel = str(snap.moodLabel) || pickMoodVerdict({
        total: classified,
        harshCount: counts.harsh || 0,
        warmCount: (counts.cheer || 0) + (counts.fun || 0),
        askCount: counts.ask || 0,
        sadCount: Number(snap.sadCount) || 0,
      });
      const sig = [classified, total, uniquePeople, bandsSig(bands), spreadLabel, moodLabel, '', temp].join('|');
      return {
        total,
        classified,
        bands,
        temp,
        tempLabel: moodTemperatureLabel(temp),
        top3Share,
        top3ShareText: top3Share == null ? '' : `上位3人 ${pctText(top3Share)}`,
        perPersonAvg,
        perPersonAvgText: perPersonAvg == null ? '' : `1人あたり ${formatAvg(perPersonAvg)}件`,
        uniquePeople,
        namedPeople: Number(snap.namedPeople) || 0,
        anonymousComments: Number(snap.anonymousComments) || 0,
        anonymousRate,
        anonymousRateText: anonymousRate == null ? '' : `匿名 ${pctText(anonymousRate)}`,
        newShare: finiteOrNull(snap.newShare),
        spreadLabel,
        moodLabel,
        hint: '',
        privacyNote: ATMOSPHERE_PRIVACY_NOTE,
        sig,
      };
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * レーンの鏡・横の欄の人ごとの行・マーケHTMLのコメント列など、形の違う入力を同じ行にそろえる。
 * @param {unknown} source
 * @param {VposElapsedBases | null} [bases] ニコ生の vpos を「配信開始から」にする基準(commentTimeOf)
 * @returns {AtmosphereComment[]}
 */
export function normalizeAtmosphereComments(source, bases = null) {
  /** @type {AtmosphereComment[]} */
  const out = [];
  try {
    const walk = (/** @type {unknown} */ input, /** @type {string} */ inheritedId, /** @type {string} */ inheritedName, /** @type {boolean | null} */ inheritedAnon, /** @type {string} */ inheritedRelation, laneCell = false) => {
      if (input == null) return;
      if (Array.isArray(input)) {
        // 直近の切り方はここだけ。画面が配列の後ろを「新しい」とみなしても、書かれた順で揃う。
        const list = commentListInPostedOrder(input);
        for (const item of list) walk(item, inheritedId, inheritedName, inheritedAnon, inheritedRelation, laneCell);
        return;
      }
      if (typeof input === 'string') {
        const text = commentTextOf(input);
        if (!text && !inheritedId) return;
        out.push(rowOf(text, inheritedId, inheritedName, inheritedAnon, inheritedRelation));
        return;
      }
      if (typeof input !== 'object') return;
      const o = /** @type {any} */ (input);

      // レーンの鏡(5段のセル)
      if (o.link || o.gift || o.konta || o.tanu || o.ad) {
        for (const tier of ['link', 'gift', 'ad', 'konta', 'tanu']) {
          if (Array.isArray(o[tier])) walk(o[tier], '', '', null, '', true);
        }
        return;
      }

      // 横の欄のボード
      if (Array.isArray(o.rows)) {
        walk(o.rows, '', '', null, '');
        return;
      }

      // レーンの鏡のメモリ上のセルは人の ID を entry.userId・名前を meta.nameLine に持つ(横の欄の帯が読む形)。
      // 人の中のコメント(動画・録画のボードの comments)の id はコメントの番号。人の ID は親から受け取る。
      const userId = str(o.userId ?? o.uid ?? (inheritedId || o.id || o.entry?.userId)).trim();
      const name = str(o.name ?? o.nameLine ?? o.meta?.nameLine ?? o.title ?? inheritedName).replace(/\s+/g, ' ').trim();
      const relation = str(o.relation ?? inheritedRelation).trim();
      const anon = o.isAnonymous === true || o.isAnonymous === false
        ? o.isAnonymous === true
        : (inheritedAnon != null ? inheritedAnon : isAnon(userId, name));

      if (Array.isArray(o.recentTexts) || Array.isArray(o.comments)) {
        const texts = Array.isArray(o.recentTexts) ? o.recentTexts : o.comments;
        const before = out.length;
        walk(texts, userId, name, anon, relation);
        const added = out.length - before;
        // 保存したボードの本文は1人8件まで。残りの件数を持たせ、1人あたり・上位3人は全部の件数で数える
        const more = Array.isArray(o.recentTexts) ? 0 : Math.floor(Number(o.commentCount)) - added;
        if (added > 0 && more > 0) out[out.length - 1].more = more;
        // 件数だけ分かって本文が少ないときは、広がりの人数に使う空の行を足さない
        // (本文がある行だけで空気と人数を揃える)。stats.c は参考にしない。
        if (added === 0) {
          const n = Number(o.commentCount);
          if (Number.isFinite(n) && n > 0 && userId) {
            // 本文がまだ無い人は、参加の広がりだけに使う(空気の帯には入れない)
            for (let i = 0; i < Math.min(Math.floor(n), 40); i += 1) {
              out.push(rowOf('', userId, name, anon, relation));
            }
          } else if (laneCell && userId) {
            // 保存した鏡は本文が無い人も recentTexts: [] を持つ。メモリ上のセル(本文の欄が無い)と同じく、
            // 1人分の空の行で数える(会場の帯だけ名前ありの人が消えて「匿名 100%」になっていた)。
            out.push(rowOf('', userId, name, anon, relation));
          }
        }
        return;
      }

      if (isNoticeRecordRow(o)) return;
      const text = commentTextOf(o);
      if (text || userId) {
        const row = rowOf(text, userId, name, anon, relation, commentTimeOf(o, bases));
        if (isRowPaid(o)) row.paid = true;
        out.push(row);
      }
    };
    walk(source, '', '', null, '');
  } catch {
    return [];
  }
  return out;
}

/**
 * @param {string} text
 * @param {string} userId
 * @param {string} name
 * @param {boolean} isAnonymous
 * @param {string} relation
 * @param {{ axis?: string, ms?: number } | null} [time]
 * @returns {AtmosphereComment}
 */
function rowOf(text, userId, name, isAnonymous, relation, time = null) {
  const rel = relation === 'regular' || relation === 'new' || relation === 'unknown' ? relation : '';
  const atMs = time && Number.isFinite(time.ms) && time.ms >= 0 ? time.ms : null;
  const timeAxis = atMs != null && (time.axis === 'elapsed' || time.axis === 'absolute') ? time.axis : '';
  return { text, userId, name, isAnonymous: !!isAnonymous, relation: rel, atMs, timeAxis };
}

/** @param {number} n */
function pctText(n) {
  if (n == null || !Number.isFinite(n)) return '';
  const p = Math.round(n * 1000) / 10;
  return `${p % 1 === 0 ? String(p.toFixed(0)) : String(p)}%`;
}

/** 場の温度を決める直近の件数(どの画面も持っている長さ)。 */
export const MOOD_WINDOW_TEXTS = 200;

/**
 * @param {unknown} source
 * @param {{ maxTexts?: number, includeHint?: boolean, normalized?: AtmosphereComment[] | null }} [opts]
 *   normalized: 同じ source を normalizeAtmosphereComments でそろえ済みの行(マーケ分析レポートの1章で1回だけそろえる)。
 *   時刻(atMs・timeAxis)はここでは読まないので、時刻の基準つきでそろえた行でもよい。
 * @returns {AtmosphereBalance}
 */
export function computeAtmosphereBalance(source, opts = {}) {
  const empty = emptyBalance();
  const pre = precomputedAtmosphereIn(source);
  if (pre) return pre;
  let comments;
  try {
    comments = Array.isArray(opts.normalized) ? opts.normalized : normalizeAtmosphereComments(source);
  } catch {
    return empty;
  }
  const total = comments.length;
  if (total === 0) return empty;

  const maxTexts = Number.isFinite(Number(opts.maxTexts)) && Number(opts.maxTexts) > 0
    ? Math.floor(Number(opts.maxTexts))
    : Infinity;

  const kindCounts = emptyKindCounts();
  let classified = 0;
  let harshCount = 0;
  let warmCount = 0;
  let askCount = 0;
  let sadCount = 0;
  const textRows = comments.filter((c) => c.text);
  const start = textRows.length > maxTexts ? textRows.length - maxTexts : 0;
  const moodStart = textRows.length - MOOD_WINDOW_TEXTS;
  const moodKinds = emptyKindCounts();
  for (let i = start; i < textRows.length; i += 1) {
    let kind = 'plain';
    try {
      kind = classifyCommentEmotion(textRows[i].text).kind;
    } catch {
      kind = 'plain';
    }
    if (!Object.prototype.hasOwnProperty.call(kindCounts, kind)) kind = 'plain';
    kindCounts[kind] += 1;
    if (i >= moodStart) moodKinds[kind] += 1;
    classified += 1;
    if (kind === 'harsh') harshCount += 1;
    else if (kind === 'cheer' || kind === 'moved' || kind === 'fun' || kind === 'wow') warmCount += 1;
    else if (kind === 'ask') askCount += 1;
    else if (kind === 'sad') sadCount += 1;
  }

  const bands = bandsFromKindCounts(kindCounts, classified);
  // 温度(針・ふち)は直近 MOOD_WINDOW_TEXTS 件だけで決める。画面ごとに持っている記録の長さが違い
  //   (視聴ページの横の欄は読み込み途中の約300件・別に開いた欄は500件)、同じ配信で向きが逆に出た(2026-12-08 ニコ生実測)。
  //   どの画面も持っている直近の件数にそろえ、いまの空気を映す。帯の内訳は今までどおり全体。
  const temp = moodTemperature(moodKinds).temp;

  /** @type {Map<string, { count: number, named: boolean, isAnonymous: boolean, relation: string }>} */
  const people = new Map();
  let anonymousComments = 0;
  let unknownRows = 0;
  let newComments = 0;
  let relationKnown = 0;
  let spoken = total;
  for (let i = 0; i < comments.length; i += 1) {
    const c = comments[i];
    const count = 1 + (Number(c.more) || 0);
    spoken += count - 1;
    const anon = c.isAnonymous === true || isAnon(c.userId, c.name);
    if (anon) anonymousComments += count;
    if (c.relation === 'new' || c.relation === 'regular') {
      relationKnown += 1;
      if (c.relation === 'new') newComments += 1;
    }
    const key = anon
      ? (genericAnonId(c.userId) ? `anon#${i}` : `anon:${c.userId || c.name || i}`)
      : (c.userId || `named:${c.name || i}`);
    if (anon ? genericAnonId(c.userId) : !c.userId && !c.name) unknownRows += 1;
    const cur = people.get(key);
    if (cur) cur.count += count;
    else people.set(key, { count, named: !anon, isAnonymous: anon, relation: c.relation || '' });
  }

  // 誰の発言か分からない行は人数に入れない(commentPerson.js と同じ決まり)。平均も、その件数を外して割る
  const uniquePeople = people.size - unknownRows;
  const namedPeople = [...people.values()].filter((p) => p.named).length;
  const namedCounts = [...people.values()].filter((p) => p.named).map((p) => p.count).sort((a, b) => b - a);
  const top3 = namedCounts.slice(0, 3).reduce((s, n) => s + n, 0);
  const top3Share = namedPeople > 0 ? top3 / spoken : null;
  const perPersonAvg = uniquePeople > 0 ? Math.round(((spoken - unknownRows) / uniquePeople) * 10) / 10 : null;
  const anonymousRate = anonymousComments > 0 ? anonymousComments / spoken : null;
  const newShare = relationKnown > 0 ? newComments / relationKnown : null;

  const spreadLabel = pickSpreadLabel({
    total,
    classified,
    uniquePeople,
    top3Share,
    anonymousRate,
    newShare,
    bands,
  });
  const includeHint = opts.includeHint !== false;
  const hint = includeHint ? pickHint({ spreadLabel, bands, classified, newShare, top3Share, anonymousRate }) : '';
  const moodLabel = pickMoodVerdict({ total: classified, harshCount, warmCount, askCount, sadCount });

  const sig = [
    classified,
    total,
    uniquePeople,
    bandsSig(bands),
    spreadLabel,
    moodLabel,
    hint,
    temp,
  ].join('|');

  return {
    total,
    classified,
    bands,
    temp,
    tempLabel: moodTemperatureLabel(temp),
    top3Share,
    top3ShareText: top3Share == null ? '' : `上位3人 ${pctText(top3Share)}`,
    perPersonAvg,
    perPersonAvgText: perPersonAvg == null ? '' : `1人あたり ${formatAvg(perPersonAvg)}件`,
    uniquePeople,
    namedPeople,
    anonymousComments,
    anonymousRate,
    anonymousRateText: anonymousRate == null ? '' : `匿名 ${pctText(anonymousRate)}`,
    newShare,
    spreadLabel,
    moodLabel,
    hint,
    privacyNote: ATMOSPHERE_PRIVACY_NOTE,
    sig,
  };
}

/** @param {string} userId */
function genericAnonId(userId) {
  const i = str(userId).trim();
  return !i || i === '184' || i === 'anonymous' || /^(__anon_|anon:)/i.test(i);
}

/** @param {number} n */
function formatAvg(n) {
  return n % 1 === 0 ? String(n) : n.toFixed(1);
}

/** @returns {AtmosphereBalance} */
function emptyBalance() {
  return {
    total: 0,
    classified: 0,
    temp: 0,
    tempLabel: moodTemperatureLabel(0),
    bands: ATMOSPHERE_BAND_IDS.filter((id) => !ATMOSPHERE_BANDS[id].optional).map((id) => ({
      id,
      label: ATMOSPHERE_BANDS[id].label,
      color: ATMOSPHERE_BANDS[id].color,
      count: 0,
      ratio: 0,
      members: /** @type {AtmosphereBandMember[]} */ ([]),
    })),
    top3Share: null,
    top3ShareText: '',
    perPersonAvg: null,
    perPersonAvgText: '',
    uniquePeople: 0,
    namedPeople: 0,
    anonymousComments: 0,
    anonymousRate: null,
    anonymousRateText: '',
    newShare: null,
    spreadLabel: 'まだコメントなし',
    moodLabel: 'まだコメントなし',
    hint: '',
    privacyNote: ATMOSPHERE_PRIVACY_NOTE,
    sig: 'empty',
  };
}

/**
 * @param {{
 *   total: number,
 *   classified: number,
 *   uniquePeople: number,
 *   top3Share: number | null,
 *   anonymousRate: number | null,
 *   newShare: number | null,
 *   bands: AtmosphereBand[],
 * }} m
 */
function pickSpreadLabel(m) {
  if (m.total <= 0) return 'まだコメントなし';
  const ratio = (/** @type {string} */ id) => {
    const b = m.bands.find((x) => x.id === id);
    return b && m.classified > 0 ? b.ratio : 0;
  };
  if (m.classified >= 4 && ratio('ask') >= 0.25) return '質問が多め';
  if (m.newShare != null && m.newShare >= 0.45 && m.uniquePeople >= 4) return '初参加が広がっています';
  if (m.top3Share != null && m.uniquePeople >= 4 && m.top3Share >= 0.6) return '常連が牽引中';
  if (m.uniquePeople >= 5 && (m.top3Share == null || m.top3Share <= 0.4)) return '広く参加中';
  if (m.classified >= 4 && ratio('fun') >= 0.3) return '盛り上がり中';
  if (m.classified >= 4 && ratio('cheer') >= 0.35) return '応援の空気';
  if (m.classified >= 3 && ratio('harsh') >= 0.2) return '気になる声あり';
  if (m.uniquePeople >= 3 && (m.top3Share == null || m.top3Share <= 0.5)) return '広く参加中';
  return '落ち着いた空気';
}

/**
 * @param {{
 *   spreadLabel: string,
 *   bands: AtmosphereBand[],
 *   classified: number,
 *   newShare: number | null,
 *   top3Share: number | null,
 *   anonymousRate: number | null,
 * }} m
 */
function pickHint(m) {
  if (m.classified <= 0) return 'コメントが集まると、次に拾うと伸びる一手が見えてきます。';
  const ratio = (/** @type {string} */ id) => {
    const b = m.bands.find((x) => x.id === id);
    return b && m.classified > 0 ? b.ratio : 0;
  };
  if (m.spreadLabel === '質問が多め' || ratio('ask') >= 0.25) {
    return '質問が多いので、拾って返すと場が伸びます。';
  }
  if (m.spreadLabel === '初参加が広がっています' || (m.newShare != null && m.newShare >= 0.45)) {
    return '初参加・広がりが強いので、挨拶が効果的です。';
  }
  if (m.spreadLabel === '広く参加中') {
    return '参加の幅が広いので、名前を少し拾うと次の来訪につながります。';
  }
  if (m.spreadLabel === '常連が牽引中' || (m.top3Share != null && m.top3Share >= 0.6)) {
    return '常連が場を支えています。名前を呼ぶと、さらに温まります。';
  }
  if (ratio('fun') >= 0.3) {
    return '笑いが跳ねています。この流れを少し伸ばすと、山場になります。';
  }
  if (ratio('cheer') >= 0.35) {
    return '応援が厚いので、お礼の一言が次の来訪につながります。';
  }
  if (ratio('harsh') > 0) {
    return '気になる声もあります。受け止めて場を整えると、安心感が出ます。';
  }
  return 'いまの空気を大切にすると、続きやすくなります。';
}


/** @param {string} text @returns {string} 8種類のどれか(分からなければ plain) */
function kindOfText(text) {
  let kind = 'plain';
  try {
    kind = classifyCommentEmotion(text).kind;
  } catch {
    kind = 'plain';
  }
  return Object.prototype.hasOwnProperty.call(EMOTION_TO_ATMOSPHERE_BAND, kind) ? kind : 'plain';
}

/**
 * コメント1件から、再生位置(経過)か投稿・記録時刻かを読み取る。
 * 時点(capturedAt / postedAt など)の解釈は timeAuthority に委ねる。
 * 再生位置などの経過は durationMsOf で読む。分からないときは null。
 * ニコ生の vpos は vposBaseTime から数える。bases があれば配信開始(beginTime)からの経過に直す
 * (公式番組は開場が開始より前で、そのままだと10分ほど長く見える)。無ければ今までどおり vpos × 10ms。
 * @param {unknown} row
 * @param {VposElapsedBases | null} [bases]
 * @returns {{ axis: 'elapsed' | 'absolute', ms: number } | null}
 *
 * @typedef {{ vposBaseAtMs?: number | null, programBeginAtMs?: number | null }} VposElapsedBases
 */
export function commentTimeOf(row, bases = null) {
  if (row == null || typeof row !== 'object') return null;
  const o = /** @type {any} */ (row);

  const elapsedMs = durationMsOf(o.vposMs ?? o.offsetMs ?? o.elapsedMs ?? o.positionMs);
  if (elapsedMs != null && elapsedMs < YEAR_2000_MS) {
    return { axis: 'elapsed', ms: Math.floor(elapsedMs) };
  }

  const elapsedSecRaw = o.elapsedSec ?? o.offsetSec ?? o.positionSec;
  if (elapsedSecRaw != null && elapsedSecRaw !== '') {
    const elapsedSec = durationMsOf(elapsedSecRaw);
    if (elapsedSec != null && elapsedSec < YEAR_2000_MS) {
      const ms = elapsedSec >= 100_000 ? Math.floor(elapsedSec) : Math.floor(elapsedSec * 1000);
      if (ms < YEAR_2000_MS) return { axis: 'elapsed', ms };
    }
  }

  if (o.vpos != null && o.vpos !== '') {
    const vpos = durationMsOf(o.vpos);
    if (vpos != null && vpos < YEAR_2000_MS) {
      // ニコ生の vpos は 1/100 秒・vposBaseTime から。配信開始からの経過にそろえる(lib/vposBase.js)。
      const ms = vposToElapsedSinceBeginMs(vpos, bases?.vposBaseAtMs, bases?.programBeginAtMs);
      if (ms != null) return { axis: 'elapsed', ms };
    }
  }

  const absKeys = ['capturedAt', 'postedAtMs', 'postedAt', 'at', 'date', 'timestamp', 'createdAt'];
  for (let i = 0; i < absKeys.length; i += 1) {
    const raw = o[absKeys[i]];
    if (raw == null || raw === '') continue;
    const ms = toEpochMs(raw);
    if (ms >= YEAR_2000_MS) return { axis: 'absolute', ms };
  }
  return null;
}

/**
 * 経過時間のラベル(20:00 / 1:20:00)。ニコ動の再生位置表示と同じ形。
 * @param {number} ms
 */
export function formatAtmosphereElapsedLabel(ms) {
  const n = Number(ms);
  if (!Number.isFinite(n) || n < 0) return '0:00';
  const total = Math.floor(n / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return `${m}:${String(s).padStart(2, '0')}`;
}

/**
 * @param {number} ms
 * @param {{ withTime?: boolean }} [opts]
 */
function formatAtmosphereJstLabel(ms, opts = {}) {
  const d = new Date(ms + 9 * 3600 * 1000);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getUTCFullYear();
  const mo = d.getUTCMonth() + 1;
  const da = d.getUTCDate();
  if (opts.withTime === false) return `${y}/${mo}/${da}`;
  const hh = d.getUTCHours();
  const mi = String(d.getUTCMinutes()).padStart(2, '0');
  return `${y}/${mo}/${da} ${hh}:${mi}`;
}

/**
 * @param {number} startMs
 * @param {number} endMs
 * @param {'elapsed' | 'elapsedFromStart' | 'calendar'} mode
 * @param {number} originMs
 * @param {number} [bucketMs]
 */
export function formatAtmosphereTimeRange(startMs, endMs, mode, originMs, bucketMs = 0) {
  if (mode === 'elapsed') {
    return `${formatAtmosphereElapsedLabel(startMs)}〜${formatAtmosphereElapsedLabel(endMs)}`;
  }
  if (mode === 'elapsedFromStart') {
    return `${formatAtmosphereElapsedLabel(startMs - originMs)}〜${formatAtmosphereElapsedLabel(endMs - originMs)}`;
  }
  const withTime = !(bucketMs >= 20 * 60 * 60 * 1000);
  return `${formatAtmosphereJstLabel(startMs, { withTime })}〜${formatAtmosphereJstLabel(endMs, { withTime })}`;
}

/** @type {Readonly<Record<string, number>>} */
const BAND_TIEBREAK = Object.freeze({ fun: 5, cheer: 4, ask: 3, daily: 2, harsh: 1 });

/** @param {string} id */
function bandPrefer(id) {
  return id && Object.prototype.hasOwnProperty.call(BAND_TIEBREAK, id) ? BAND_TIEBREAK[id] : 0;
}

/**
 * @param {Array<{ id: string, count: number }>} bands
 * @returns {string}
 */
function dominantBandId(bands) {
  let bestId = '';
  let bestCount = -1;
  for (let i = 0; i < bands.length; i += 1) {
    const b = bands[i];
    const count = b.count || 0;
    if (count > bestCount || (count === bestCount && bandPrefer(b.id) > bandPrefer(bestId))) {
      bestCount = count;
      bestId = b.id;
    }
  }
  return bestCount > 0 ? bestId : '';
}

/** @returns {Record<string, number>} 8種類の気持ちごとの件数 */
function emptyKindCounts() {
  /** @type {Record<string, number>} */
  const out = {};
  for (const k of ATMOSPHERE_MEMBER_ORDER) out[k] = 0;
  return out;
}

/**
 * 気持ちごとの件数 → 5帯(件数・割合・ラベルは帯のまま。中身の色は members に持つ)。
 * @param {Record<string, number>} kindCounts
 * @param {number} classified
 * @returns {AtmosphereBand[]}
 */
function bandsFromKindCounts(kindCounts, classified) {
  return ATMOSPHERE_BAND_IDS.map((id) => {
    const meta = ATMOSPHERE_BANDS[id];
    const members = ATMOSPHERE_BAND_MEMBERS[id]
      .filter((k) => (kindCounts[k] || 0) > 0)
      .map((k) => ({ kind: k, label: emotionMetaOf(k).label, color: emotionColorOf(k).color, count: kindCounts[k] }));
    const count = members.reduce((s, m) => s + m.count, 0);
    return {
      id,
      label: meta.label,
      color: meta.color,
      count,
      ratio: classified > 0 ? count / classified : 0,
      members,
    };
  }).filter((b) => !ATMOSPHERE_BANDS[b.id].optional || b.count > 0);
}

/** @param {AtmosphereBand[]} bands */
function kindCountsOfBands(bands) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const b of bands) for (const m of b.members || []) out[m.kind] = m.count;
  return out;
}

/** 署名: 帯の件数に加え、中身の内訳が入れ替わっても描き直す。 @param {AtmosphereBand[]} bands */
function bandsSig(bands) {
  return bands.map((b) => `${b.id}:${b.count}${(b.members || []).map((m) => `/${m.kind}${m.count}`).join('')}`).join(',');
}

/**
 * @param {number} rangeSpan
 * @returns {{ bucketMs: number, bucketCount: number }}
 */
function pickTimelineBuckets(rangeSpan) {
  const maxB = ATMOSPHERE_TIMELINE_MAX_BUCKETS;
  let bucketMs = ATMOSPHERE_TIMELINE_PREF_BUCKET_MS;
  let bucketCount = Math.max(1, Math.ceil(rangeSpan / bucketMs));
  if (bucketCount > maxB) {
    const raw = Math.ceil(rangeSpan / maxB);
    bucketMs = raw >= 60_000 ? Math.ceil(raw / 60_000) * 60_000 : raw;
    bucketCount = Math.min(maxB, Math.max(2, Math.ceil(rangeSpan / bucketMs)));
    if (bucketCount > maxB) {
      bucketMs = Math.ceil(rangeSpan / maxB);
      bucketCount = maxB;
    }
  } else if (bucketCount < 2) {
    bucketMs = Math.max(60_000, Math.ceil(rangeSpan / 2));
    bucketCount = Math.max(2, Math.ceil(rangeSpan / bucketMs));
    if (bucketCount > maxB) {
      bucketMs = Math.ceil(rangeSpan / maxB);
      bucketCount = maxB;
    }
  }
  return { bucketMs, bucketCount };
}

/**
 * 時刻付きコメントを最大6区間に分け、山場を決める。足りないときは null(図は出さない)。
 * @param {unknown} source
 * @param {VposElapsedBases | null} [bases] ニコ生の vpos を「配信開始から」にする基準
 * @param {AtmosphereComment[] | null} [normalized] 同じ source・同じ bases でそろえ済みの行
 * @returns {AtmosphereTimeline | null}
 *
 * @typedef {{
 *   index: number,
 *   startMs: number,
 *   endMs: number,
 *   label: string,
 *   count: number,
 *   classified: number,
 *   bands: AtmosphereBand[],
 *   isPeak: boolean,
 *   dominantId: string,
 *   dominantLabel: string,
 * }} AtmosphereTimelineBucket
 *
 * @typedef {{
 *   axis: 'elapsed' | 'absolute',
 *   labelMode: 'elapsed' | 'elapsedFromStart' | 'calendar',
 *   bucketMs: number,
 *   timed: number,
 *   buckets: AtmosphereTimelineBucket[],
 *   peakIndex: number,
 *   summary: string,
 * }} AtmosphereTimeline
 */
export function computeAtmosphereTimeline(source, bases = null, normalized = null) {
  try {
    // そろえ済みの行があれば使う(マーケ分析レポートの1章で1回だけそろえる)
    const comments = Array.isArray(normalized) ? normalized : normalizeAtmosphereComments(source, bases);
    const timedAll = comments.filter((c) => c.text && c.atMs != null && Number.isFinite(c.atMs) && c.atMs >= 0 && c.timeAxis);
    const elapsed = timedAll.filter((c) => c.timeAxis === 'elapsed');
    const absolute = timedAll.filter((c) => c.timeAxis === 'absolute');
    const axis = elapsed.length >= ATMOSPHERE_TIMELINE_MIN_TIMED
      ? 'elapsed'
      : (absolute.length >= ATMOSPHERE_TIMELINE_MIN_TIMED ? 'absolute' : '');
    if (!axis) return null;
    const rows = (axis === 'elapsed' ? elapsed : absolute).slice().sort((a, b) => (a.atMs || 0) - (b.atMs || 0));
    if (rows.length < ATMOSPHERE_TIMELINE_MIN_TIMED) return null;
    const min = /** @type {number} */ (rows[0].atMs);
    const max = /** @type {number} */ (rows[rows.length - 1].atMs);
    const span = max - min;
    if (!(span >= ATMOSPHERE_TIMELINE_MIN_SPAN_MS)) return null;

    const labelMode = axis === 'elapsed'
      ? 'elapsed'
      : (span >= ATMOSPHERE_TIMELINE_CALENDAR_SPAN_MS ? 'calendar' : 'elapsedFromStart');
    const originMs = axis === 'elapsed' ? 0 : min;
    const rangeEnd = max;
    let rangeStart = axis === 'elapsed' && min < ATMOSPHERE_TIMELINE_PREF_BUCKET_MS ? 0 : min;
    let rangeSpan = Math.max(span, rangeEnd - rangeStart);
    let { bucketMs, bucketCount } = pickTimelineBuckets(rangeSpan);
    if (axis === 'elapsed' && bucketMs > 0) {
      rangeStart = Math.floor(rangeStart / bucketMs) * bucketMs;
      if (rangeStart < 0) rangeStart = 0;
      rangeSpan = Math.max(span, rangeEnd - rangeStart);
      bucketCount = Math.min(ATMOSPHERE_TIMELINE_MAX_BUCKETS, Math.max(2, Math.ceil(rangeSpan / bucketMs)));
      if (bucketCount > ATMOSPHERE_TIMELINE_MAX_BUCKETS || rangeSpan / bucketMs > ATMOSPHERE_TIMELINE_MAX_BUCKETS) {
        const picked = pickTimelineBuckets(rangeSpan);
        bucketMs = picked.bucketMs;
        rangeStart = Math.floor((min < bucketMs ? 0 : min) / bucketMs) * bucketMs;
        if (rangeStart < 0) rangeStart = 0;
        bucketCount = picked.bucketCount;
        const again = Math.min(ATMOSPHERE_TIMELINE_MAX_BUCKETS, Math.max(2, Math.ceil((rangeEnd - rangeStart) / bucketMs)));
        bucketCount = again;
      }
    }

    /** @type {AtmosphereTimelineBucket[]} */
    const buckets = [];
    for (let i = 0; i < bucketCount; i += 1) {
      const startMs = rangeStart + i * bucketMs;
      const endMs = startMs + bucketMs;
      buckets.push({
        index: i,
        startMs,
        endMs,
        label: formatAtmosphereTimeRange(startMs, endMs, labelMode, originMs, bucketMs),
        count: 0,
        classified: 0,
        bands: bandsFromKindCounts(emptyKindCounts(), 0),
        isPeak: false,
        dominantId: '',
        dominantLabel: '',
      });
    }

    const countsList = buckets.map(() => emptyKindCounts());
    for (let i = 0; i < rows.length; i += 1) {
      const c = rows[i];
      let idx = Math.floor((/** @type {number} */ (c.atMs) - rangeStart) / bucketMs);
      if (idx < 0) idx = 0;
      if (idx >= bucketCount) idx = bucketCount - 1;
      countsList[idx][kindOfText(c.text)] += 1;
      buckets[idx].count += 1;
      buckets[idx].classified += 1;
    }

    for (let i = 0; i < buckets.length; i += 1) {
      const b = buckets[i];
      b.bands = bandsFromKindCounts(countsList[i], b.classified);
      const dom = dominantBandId(b.bands);
      b.dominantId = dom;
      b.dominantLabel = dom && ATMOSPHERE_BANDS[dom] ? ATMOSPHERE_BANDS[dom].label : '';
    }

    const filled = buckets.filter((b) => b.count > 0);
    if (filled.length < 2) return null;

    let peakIndex = 0;
    let peakCount = -1;
    for (let i = 0; i < buckets.length; i += 1) {
      const b = buckets[i];
      const funCheer = (b.bands.find((x) => x.id === 'fun')?.count || 0) + (b.bands.find((x) => x.id === 'cheer')?.count || 0);
      const peakFunCheer = (buckets[peakIndex].bands.find((x) => x.id === 'fun')?.count || 0) + (buckets[peakIndex].bands.find((x) => x.id === 'cheer')?.count || 0);
      const better = b.count > peakCount
        || (b.count === peakCount && funCheer > peakFunCheer)
        || (b.count === peakCount && funCheer === peakFunCheer && bandPrefer(b.dominantId) > bandPrefer(buckets[peakIndex].dominantId));
      if (b.count > 0 && better) {
        peakCount = b.count;
        peakIndex = i;
      }
    }
    buckets[peakIndex].isPeak = true;
    const peak = buckets[peakIndex];
    const countText = `${peak.count.toLocaleString('ja-JP')}件`;
    const mid = peak.dominantLabel ? `は『${peak.dominantLabel}』が中心でした` : 'が山場でした';
    const summary = `一番盛り上がった時間帯（${peak.label}・${countText}）${mid}。`;

    return {
      axis,
      labelMode,
      bucketMs,
      timed: rows.length,
      buckets,
      peakIndex,
      summary,
    };
  } catch {
    return null;
  }
}

/**
 * 参加の広がりを 1 行にまとめる(空の項目は出さない)。
 * @param {AtmosphereBalance} bal
 */
export function atmosphereSummaryLine(bal) {
  if (!bal || bal.total <= 0) return bal?.spreadLabel || 'まだコメントなし';
  const parts = [bal.spreadLabel, bal.top3ShareText, bal.perPersonAvgText, bal.anonymousRateText].filter(Boolean);
  return parts.join(' ・ ');
}

/**
 * 答えの集計を1行の文にする(「1番 12人／2番 8人」)。集計そのものは commentTopics.js(正本)が作る。
 * @param {ReadonlyArray<{ label: string, people: number }> | null | undefined} answers
 * @returns {string}
 */
export function formatAnswerTally(answers) {
  if (!Array.isArray(answers) || answers.length < 2) return '';
  return answers.map((a) => `${/^[1-9]$/.test(a.label) ? `${a.label}番` : a.label} ${Number(a.people) || 0}人`).join('／');
}

/**
 * 場の空気といまの話題を「口コミのような一言」にまとめる純関数(ライブ・動画共通・外部 AI なし)。
 * コメント本文そのものは出さず、抽出済みの話題語(2〜3語)と空気ラベルだけを使う。
 * 弾幕(3人以上が同じ一文を送ったもの)だけは一文を出す。会場の画面の中だけで使う(レポートには入らない)。
 * @param {AtmosphereBalance | null | undefined} bal
 * 答えの集計(直近で「1」「2」などを送った人数)と直近の質問も出す。
 * @param {{ status?: string, topics?: ReadonlyArray<{ word?: string }>, danmaku?: ReadonlyArray<{ text?: string, people?: number }>, answers?: ReadonlyArray<{ label: string, people: number }>, questions?: ReadonlyArray<{ text?: string, people?: number }> } | null | undefined} [topics]
 * @returns {string}
 */
export function formatAtmosphereVoiceLine(bal, topics) {
  const line = atmosphereVoiceTopicLine(bal, topics);
  if (!bal || bal.total <= 0) return line;
  const tally = formatAnswerTally(topics && Array.isArray(topics.answers) ? topics.answers : null);
  const d = topics && Array.isArray(topics.danmaku) ? topics.danmaku[0] : null;
  const dText = str(d?.text).trim();
  const q = topics && Array.isArray(topics.questions) ? topics.questions[0] : null;
  const qText = str(q?.text).trim();
  // 会場の1行は狭いので、2人以上が聞いている質問だけ(1人の質問は POP の箱に出る)
  const ask = qText && Number(q?.people) >= 2 ? `質問「${qText.length > 20 ? `${safeSlice(qText, 19)}…` : qText}」${q?.people}人・` : '';
  // 集計と質問は「いま」拾うものなので先頭に置く(会場の1行は狭いと後ろが切れる)
  return `${tally ? `答え ${tally}・` : ''}${ask}${line}${dText ? `・弾幕「${dText}」${Number(d?.people) || 0}人` : ''}`;
}

/**
 * @param {AtmosphereBalance | null | undefined} bal
 * @param {{ status?: string, topics?: ReadonlyArray<{ word?: string }> } | null | undefined} [topics]
 */
function atmosphereVoiceTopicLine(bal, topics) {
  if (!bal || !(bal.total > 0)) return 'まだコメントなし';
  const mood = str(bal.moodLabel || '落ち着いている');
  const spread = str(bal.spreadLabel || '落ち着いた空気');
  const list = topics && topics.status === 'ready' && Array.isArray(topics.topics)
    ? topics.topics.map((t) => str(t?.word).trim()).filter(Boolean).slice(0, 3)
    : [];
  if (list.length >= 2) {
    const words = list.map((w) => `「${w}」`).join('');
    if (spread === '質問が多め') return `${words}まわりの質問が多め — 拾って返すと伸びやすい空気`;
    if (spread === '盛り上がり中') return `${words}で盛り上がり中 — ${mood}`;
    if (spread === '応援の空気') return `${words}に応援が集まっています — ${mood}`;
    return `${words}が話題 — ${mood}・${spread}`;
  }
  if (bal.total >= 4) return spread === mood ? spread : `${spread} — ${mood}`;
  return `${mood} — コメントが増えると話題が見えてきます`;
}
