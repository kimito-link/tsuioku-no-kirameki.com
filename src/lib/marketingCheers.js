/**
 * マーケ分析レポートの「前向きなコメント」の集計の正本(純関数・I/O なし)。
 * 気持ちの判定は全画面と同じ classifyCommentEmotion。ここでは数えて並べるだけで、新しい辞書は作らない。
 * 数えるのは人の発言だけ(ギフトの行・来場のお知らせ・配信者本人は除く)。
 * 人ごとの赤・青のゲージは応援者の章(supportersGiftsSection.js)にあるので、ここでは出さない。
 * @module marketingCheers
 */
import { classifyCommentEmotion } from './commentEmotionHeatmap.js';
import { getMoodPrefs } from './moodPrefs.js';
import { MOOD_PERSON_LEAN } from './moodPeople.js';
import { commentTimeOf, writtenAtMs } from './atmosphereBalance.js';
import { extractCommentTopics } from './commentTopics.js';
import { niconicoArrivalSentence } from './arrivalNoticeRows.js';
import { isYtGiftOnlyCommentRow } from './youtube/ytGiftOnlyRow.js';
import { isMarketingSupportRow } from './marketingAggregate.js';
import { nameOf, uidOf } from './marketingOperatorReport.js';
import { isAnonymousViewer } from './viewerBehavior.js';
import { toEpochMs } from './timeAuthority.js';

/** これより少ない配信は割合を出さない(数件で割合が大きく動くため)。 */
export const CHEERS_MIN_COMMENTS = 20;
/** 「集まった」と呼ぶ人数。1人の連投だけでは場面にしない。 */
export const CHEERS_SCENE_MIN_PEOPLE = 3;
export const CHEERS_SCENES_MAX = 3;
/** 比べる過去の配信の数と、比べるのに要る件数。 */
export const CHEERS_COMPARE_PAST_MAX = 4;
export const CHEERS_COMPARE_MIN_COMMENTS = 50;
/** 「増えた・減った」と書く最低の差(ポイント)。これより小さい差は「ほぼ同じ」。 */
export const CHEERS_COMPARE_MIN_DIFF_PT = 3;

const MINUTE = 60_000;
const YIELD_EVERY = 1000;
const POSITIVE = new Set(['cheer', 'moved', 'wow', 'fun']);

/**
 * @typedef {{ text: string, uid: string, name: string, person: string, side: 'pos' | 'neg' | 'other', row: any }} CheersRow
 * @typedef {{ total: number, pos: number, neg: number, other: number }} CheersShare
 * @typedef {{ label: string, pos: number, people: number, total: number, topics: string[], quotes: { text: string, name: string }[] }} CheersScene
 * @typedef {{ uid: string, pos: number, count: number, pastPos: number, pastBroadcasts: number }} CheersRegular
 * @typedef {{ rows: ({ label: string, current: boolean } & CheersShare)[], verdict: 'up' | 'down' | 'same', prevLabel: string, prevPct: number, nowPct: number }} CheersCompare
 * @typedef {{ share: CheersShare, sceneMinutes: number, scenes: CheersScene[], regulars: CheersRegular[], compare: CheersCompare | null }} MarketingCheers
 */

/** @param {string} text @returns {'pos' | 'neg' | 'other'} */
function sideOf(text) {
  const kind = classifyCommentEmotion(text).kind;
  if (POSITIVE.has(kind)) return 'pos';
  if (kind === 'harsh' || (kind === 'sad' && getMoodPrefs().lightNegative)) return 'neg';
  return 'other';
}

/**
 * @param {readonly any[]} comments
 * @param {string} broadcasterUid
 * @returns {Generator<undefined, CheersRow[], unknown>}
 */
function* speechRows(comments, broadcasterUid) {
  /** @type {CheersRow[]} */
  const out = [];
  for (let i = 0; i < comments.length; i += 1) {
    if (i % YIELD_EVERY === YIELD_EVERY - 1) yield;
    const row = comments[i];
    if (!row || row.isCreator === true || isMarketingSupportRow(row) || isYtGiftOnlyCommentRow(row) || niconicoArrivalSentence(row)) continue;
    const text = String(row.text || '').replace(/\s+/g, ' ').trim();
    const uid = uidOf(row);
    if (!text || (broadcasterUid && uid === broadcasterUid)) continue;
    const name = nameOf(row);
    // ID も名前も無い人は何人か分からないので、まとめて1人と数える(人数を多く見せない)
    out.push({ text, uid, name, person: uid || `name:${name}`, side: sideOf(text), row });
  }
  return out;
}

/** @param {CheersRow[]} rows @returns {CheersShare} */
function shareOf(rows) {
  let pos = 0;
  let neg = 0;
  for (const r of rows) {
    if (r.side === 'pos') pos += 1;
    else if (r.side === 'neg') neg += 1;
  }
  return { total: rows.length, pos, neg, other: rows.length - pos - neg };
}

/** @param {CheersShare} s */
const pctOf = (s) => (s.total > 0 ? (s.pos / s.total) * 100 : 0);

/** 日本時間の時刻や日付にする。 @param {number} ms @param {Intl.DateTimeFormatOptions} opts */
const jst = (ms, opts) => new Intl.DateTimeFormat('ja-JP', { timeZone: 'Asia/Tokyo', ...opts }).format(ms);
/** @param {number} ms */
const clock = (ms) => jst(ms, { hour: '2-digit', minute: '2-digit' });

/** @param {number} ms */
function minutesText(ms) {
  const m = Math.round(ms / MINUTE);
  const h = Math.floor(m / 60);
  return h > 0 ? `${h}時間${m % 60}分` : `${m}分`;
}

/**
 * コメントの時刻。再生位置(配信開始からの経過)を先に、無ければ書かれた時刻、最後に受け取った時刻。
 * @param {any} row
 * @param {{ vposBaseAtMs?: number | null, programBeginAtMs?: number | null }} bases
 */
function timeOf(row, bases) {
  const t = commentTimeOf(row, bases);
  if (t?.axis === 'elapsed') return t;
  const written = writtenAtMs(row);
  return written == null ? t : { axis: 'absolute', ms: written };
}

/**
 * 声として見せる一文。短い反応だけの文・URL・連打を避け、同じ人・同じ文は1つだけ。
 * @param {CheersRow[]} rows
 * @param {Set<string>} used ほかの場面でもう見せた人と文
 */
function quotesOf(rows, used) {
  /** @type {{ text: string, name: string }[]} */
  const out = [];
  const weight = (/** @type {CheersRow} */ r) => new Set(r.text).size;
  const candidates = rows
    .filter((r) => r.side === 'pos' && r.text.length <= 60 && weight(r) >= 4 && !/https?:|[@＠]/.test(r.text))
    .sort((a, b) => weight(b) - weight(a));
  for (const r of candidates) {
    if (used.has(r.person) || used.has(r.text)) continue;
    used.add(r.person).add(r.text);
    out.push({ text: r.text, name: isAnonymousViewer(r.uid, r.name) ? '匿名' : r.name });
    if (out.length === 2) break;
  }
  return out;
}

/**
 * 前向きなコメントをくれた人の多い時間帯。隣り合う時間帯は1つの場面なので、多い方だけを残す。
 * @param {CheersRow[]} rows
 * @param {{ isVideo: boolean, vposBaseAtMs?: number | null, programBeginAtMs?: number | null, broadcasterName?: string }} opts
 * @returns {Generator<undefined, { sceneMinutes: number, scenes: CheersScene[] }, unknown>}
 */
function* scenesOf(rows, opts) {
  /** @type {{ sceneMinutes: number, scenes: CheersScene[] }} */
  const none = { sceneMinutes: 0, scenes: [] };
  /** @type {{ r: CheersRow, t: ReturnType<typeof timeOf> }[]} */
  const timed = [];
  for (const r of rows) {
    timed.push({ r, t: timeOf(r.row, opts) });
    if (timed.length % (YIELD_EVERY * 5) === 0) yield;
  }
  const elapsed = timed.filter((x) => x.t?.axis === 'elapsed').length;
  const absolute = timed.filter((x) => x.t?.axis === 'absolute').length;
  const axis = elapsed >= absolute ? 'elapsed' : 'absolute';
  // 動画に後から書かれたコメントの日時は、動画のどこで喜ばれたかを示さない
  if (opts.isVideo && axis === 'absolute') return none;
  const begin = Number(opts.programBeginAtMs) || 0;
  const base = axis === 'absolute' ? begin : 0;
  /** @type {{ r: CheersRow, ms: number }[]} */
  const list = [];
  let min = Infinity;
  let max = -Infinity;
  for (const { r, t } of timed) {
    if (!t || t.axis !== axis || t.ms < base) continue;
    const ms = t.ms - base;
    list.push({ r, ms });
    if (ms < min) min = ms;
    if (ms > max) max = ms;
  }
  if (!list.length) return none;
  const sceneMinutes = max - min < 15 * MINUTE ? 1 : 5;
  const width = sceneMinutes * MINUTE;
  /** @type {Map<number, CheersRow[]>} */
  const buckets = new Map();
  for (const { r, ms } of list) {
    const i = Math.floor(ms / width);
    const b = buckets.get(i);
    if (b) b.push(r);
    else buckets.set(i, [r]);
  }
  const ranked = [...buckets]
    .map(([i, all]) => {
      const pos = all.filter((r) => r.side === 'pos');
      return { i, all, pos: pos.length, people: new Set(pos.map((r) => r.person)).size };
    })
    .filter((b) => b.people >= CHEERS_SCENE_MIN_PEOPLE)
    .sort((a, b) => b.people - a.people || b.pos - a.pos || a.i - b.i);
  /** @type {typeof ranked} */
  const picked = [];
  for (const b of ranked) {
    if (picked.some((p) => Math.abs(p.i - b.i) <= 1)) continue;
    picked.push(b);
    if (picked.length === CHEERS_SCENES_MAX) break;
  }
  const labelOf = (/** @type {number} */ from) => {
    if (axis === 'absolute' && !begin) return `${clock(from)}〜${clock(from + width)}`;
    return `${opts.isVideo ? '再生位置' : '開始から'} ${minutesText(from)}〜${minutesText(from + width)}`;
  };
  /** @type {CheersScene[]} */
  const scenes = [];
  /** @type {Set<string>} */
  const quoted = new Set();
  for (const b of picked) {
    yield;
    const topics = extractCommentTopics(
      b.all.map((r) => ({ text: r.text, userId: r.uid, name: r.name })),
      { extraNames: [opts.broadcasterName || ''] },
    ).topics.map((t) => t.word);
    scenes.push({ label: labelOf(b.i * width), pos: b.pos, people: b.people, total: b.all.length, topics, quotes: quotesOf(b.all, quoted) });
  }
  return { sceneMinutes, scenes };
}

/**
 * 今回も、同じ配信者の過去の配信でも、前向きなコメントをくれた人。きつい言葉の方が多い人は入れない。
 * 匿名の ID は配信や週で変わるので、同じ人とは言えず数えない。
 * @param {CheersRow[]} now
 * @param {CheersRow[][]} past
 * @returns {CheersRegular[]}
 */
function regularsOf(now, past) {
  /** @type {Map<string, CheersRegular & { neg: number }>} */
  const byUid = new Map();
  for (const r of now) {
    if (isAnonymousViewer(r.uid, r.name)) continue;
    let p = byUid.get(r.uid);
    if (!p) byUid.set(r.uid, (p = { uid: r.uid, pos: 0, count: 0, neg: 0, pastPos: 0, pastBroadcasts: 0 }));
    p.count += 1;
    if (r.side === 'pos') p.pos += 1;
    else if (r.side === 'neg') p.neg += 1;
  }
  for (const rows of past) {
    /** @type {Set<string>} */
    const seen = new Set();
    for (const r of rows) {
      const p = byUid.get(r.uid);
      if (!p) continue;
      if (r.side === 'neg') p.neg += 1;
      if (r.side !== 'pos') continue;
      p.pastPos += 1;
      if (!seen.has(r.uid)) p.pastBroadcasts += 1;
      seen.add(r.uid);
    }
  }
  return [...byUid.values()]
    .filter((p) => {
      const pos = p.pos + p.pastPos;
      return p.pos > 0 && p.pastBroadcasts > 0 && (pos - p.neg) / (pos + p.neg) >= MOOD_PERSON_LEAN;
    })
    .sort((a, b) => b.pastBroadcasts - a.pastBroadcasts || b.pos + b.pastPos - a.pos - a.pastPos)
    .map(({ neg: _neg, ...p }) => p);
}

/**
 * 前回との差。件数が少ないと割合はそれだけで揺れるので、揺れの幅(95%)を超えた差だけを増えた・減ったと書く。
 * @param {CheersShare} now
 * @param {{ atMs: number, share: CheersShare }[]} past 新しい順
 * @param {number} nowAtMs
 * @returns {CheersCompare | null}
 */
function compareOf(now, past, nowAtMs) {
  const usable = past.filter((p) => p.share.total >= CHEERS_COMPARE_MIN_COMMENTS);
  if (now.total < CHEERS_COMPARE_MIN_COMMENTS || !usable.length) return null;
  const day = (/** @type {number} */ ms) => jst(ms, { month: 'long', day: 'numeric' });
  const prev = usable[0].share;
  const pooled = (now.pos + prev.pos) / (now.total + prev.total);
  const noise = 1.96 * Math.sqrt(pooled * (1 - pooled) * (1 / now.total + 1 / prev.total)) * 100;
  const diff = pctOf(now) - pctOf(prev);
  const clear = Math.abs(diff) >= Math.max(noise, CHEERS_COMPARE_MIN_DIFF_PT);
  return {
    rows: [
      { label: nowAtMs ? `今回（${day(nowAtMs)}）` : '今回', current: true, ...now },
      ...usable.map((p) => ({ label: day(p.atMs), current: false, ...p.share })),
    ],
    verdict: !clear ? 'same' : diff > 0 ? 'up' : 'down',
    prevLabel: day(usable[0].atMs),
    prevPct: pctOf(prev),
    nowPct: pctOf(now),
  };
}

/** 配信のいちばん早い時刻。 @param {CheersRow[]} rows */
function startedAtOf(rows) {
  let min = 0;
  for (const { row } of rows) {
    const at = writtenAtMs(row) || toEpochMs(row.capturedAt);
    if (at && (!min || at < min)) min = at;
  }
  return min;
}

/**
 * 件数の多い記録でも画面が固まらないよう、合間で止まれる形で集計する。
 * @param {{
 *   comments?: readonly any[],
 *   pastBroadcasts?: readonly { liveId?: string, comments?: readonly any[] }[],
 *   pastSameBroadcasterLiveIds?: readonly string[],
 *   liveId?: string,
 *   isVideo?: boolean,
 *   broadcasterUserId?: string,
 *   broadcasterName?: string,
 *   vposBaseAtMs?: number | null,
 *   programBeginAtMs?: number | null,
 * }} input pastSameBroadcasterLiveIds: 同じ配信者だと確かめられた過去の配信。無ければ常連さんと比べは出さない
 * @returns {Generator<undefined, MarketingCheers | null, unknown>} 件数が足りないときは null(章を出さない)
 */
export function* marketingCheersSteps(input) {
  const broadcasterUid = String(input.broadcasterUserId || '').trim();
  const isVideo = input.isVideo === true;
  const now = yield* speechRows(input.comments || [], broadcasterUid);
  if (now.length < CHEERS_MIN_COMMENTS) return null;

  const same = new Set((input.pastSameBroadcasterLiveIds || []).map((id) => String(id).trim().toLowerCase()));
  same.delete(String(input.liveId || '').trim().toLowerCase());
  /** @type {{ atMs: number, share: CheersShare, rows: CheersRow[] }[]} */
  const past = [];
  const sameBroadcasts = (input.pastBroadcasts || []).filter((b) => same.has(String(b?.liveId || '').trim().toLowerCase()));
  for (const b of sameBroadcasts.slice(0, CHEERS_COMPARE_PAST_MAX)) {
    const rows = yield* speechRows(b.comments || [], broadcasterUid);
    const atMs = startedAtOf(rows);
    if (atMs) past.push({ atMs, share: shareOf(rows), rows });
  }
  past.sort((a, b) => b.atMs - a.atMs);
  yield;
  const share = shareOf(now);
  const scenes = yield* scenesOf(now, { isVideo, vposBaseAtMs: input.vposBaseAtMs, programBeginAtMs: input.programBeginAtMs, broadcasterName: input.broadcasterName });
  yield;
  return {
    share,
    ...scenes,
    regulars: regularsOf(now, past.map((p) => p.rows)),
    // 動画は配信と書かれ方が違うので、割合を並べない
    compare: isVideo ? null : compareOf(share, past, Number(input.programBeginAtMs) || startedAtOf(now)),
  };
}
