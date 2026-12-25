/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】視聴者数の急な増え方とコメントの様子の判定・その説明文
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】視聴者数が急に増えた理由の分け方はこのファイルのみ
 *
 * viewerSurge.js — 視聴者数が急に増えた時間帯と、そのとき人が来た様子があったか(配信の水増しの目安)。
 *
 * 2026-12-07 りんく「水増しも検知できますか？」「急に増えた場合がボットじゃない場合もあるんじゃないの？」。
 * ボットかどうかは記録からは決められない。ここで分けるのは次の3つだけ:
 *   raid        … レイド・ホストの記録がその時間にあり、増えた分の半分以上を説明できる
 *   people      … 増えたあと、1分あたりにコメントした人も同じ配信の増える前の割合どおりに増えた
 *   unexplained … 記録の中に増えた理由が見当たらない(おすすめ表示・埋め込みなど記録に残らない理由もある)
 *   pending     … 増えてからまだ間がなく、判断できない
 * 比べる相手はその配信の増える前の時間だけ。決め打ちの「何%以下なら怪しい」は使わない。
 *
 * 横の欄(popup-entry.js)とマーケ分析レポート(viewerSurgeHtml.js)はここだけを使う。
 */
import { PLATFORM_CAPABILITIES } from './platform/platformMetrics.js';
import { normalizedUserIdFromRow } from './liveCommenterStats.js';
import { toEpochMs } from './timeAuthority.js';

const MINUTE = 60_000;

/** 急に増えたと見る幅と倍率。章の説明文にもこの値を書く。 */
export const VIEWER_SURGE_RULE = Object.freeze({
  windowMin: 10,
  ratio: 1.5,
  minGain: 30,
});

/** 増えたあと、この分だけ様子を見てから判断する */
const SETTLE_MIN = 5;
/** レイドの記録を増えた時間帯と結び付ける前後の余裕 */
const RAID_SLACK_MS = 2 * MINUTE;

const RAID_KINDS = new Set(['tw_raid', 'kk_host']);
const FOLLOW_KINDS = new Set(['follow', 'mx_fan']);
/** 発言として数えない行(応援・お知らせ) */
const NOT_SPEECH_KINDS = new Set([
  'tw_raid', 'kk_host', 'follow', 'mx_fan', 'tw_hype', 'tw_milestone', 'tw_prediction', 'tw_reward', 'kk_reward',
]);

/**
 * 今見ている人の数を記録しているサービスか(ニコ生は同時視聴の数が無い・ABEMA は累計の視聴数)。
 * @param {string} platformId
 */
export function viewerSurgeSupported(platformId) {
  const cap = /** @type {Record<string, any>} */ (PLATFORM_CAPABILITIES)[String(platformId || '')];
  return !!cap && cap.liveViewerCount === true;
}

/**
 * 横の欄に出す一言。理由が見当たらない増え方が、終わってから30分以内にあるときだけ。
 * @param {{ platformId: string, sessionRows: readonly unknown[], comments: readonly unknown[], now: number }} input
 * @returns {string}
 */
export function viewerSurgePanelNote({ platformId, sessionRows, comments, now }) {
  if (!viewerSurgeSupported(platformId)) return '';
  const { surges } = analyzeViewerSurges({ sessionRows, comments, now });
  const last = surges.filter((s) => s.reason === 'unexplained' && now - s.endAt <= 30 * MINUTE).pop();
  if (!last) return '';
  return `${viewerSurgeSentence(last)}記録に残らない理由(おすすめへの表示など)もあります。図はマーケ分析レポートにあります。`;
}

/**
 * @param {readonly unknown[]} sessionRows broadcast summary の行(officialViewerCount だけを使う。推定値は使わない)
 * @returns {Array<{ at: number, value: number }>}
 */
function viewerPoints(sessionRows) {
  /** @type {Map<number, { at: number, value: number }>} */
  const byMinute = new Map();
  for (const row of Array.isArray(sessionRows) ? sessionRows : []) {
    if (!row || typeof row !== 'object') continue;
    const r = /** @type {{ capturedAt?: unknown, officialViewerCount?: unknown }} */ (row);
    const at = toEpochMs(r.capturedAt);
    const v = Number(r.officialViewerCount);
    if (!(at > 0) || !Number.isFinite(v) || v <= 0) continue;
    const m = Math.floor(at / MINUTE);
    const prev = byMinute.get(m);
    if (!prev || prev.at <= at) byMinute.set(m, { at, value: Math.floor(v) });
  }
  return [...byMinute.values()].sort((a, b) => a.at - b.at);
}

/**
 * @param {readonly unknown[]} comments 記録の行
 */
function commentFacts(comments) {
  /** @type {Map<number, Set<string>>} */
  const people = new Map();
  /** @type {Map<string, number>} */
  const firstAt = new Map();
  /** @type {Array<{ at: number, viewers: number }>} */
  const raids = [];
  /** @type {number[]} */
  const follows = [];
  let lastAt = 0;
  for (const row of Array.isArray(comments) ? comments : []) {
    if (!row || typeof row !== 'object') continue;
    const c = /** @type {Record<string, unknown>} */ (row);
    const at = toEpochMs(c.capturedAt);
    if (!(at > 0)) continue;
    if (at > lastAt) lastAt = at;
    const kind = String(c.ytKind || '');
    if (RAID_KINDS.has(kind)) {
      const n = Math.floor(Number(c.ytAmount) || 0);
      raids.push({ at, viewers: n > 0 ? n : 0 });
      continue;
    }
    if (FOLLOW_KINDS.has(kind)) {
      follows.push(at);
      continue;
    }
    if (NOT_SPEECH_KINDS.has(kind) || c.isSystem === true) continue;
    const uid = normalizedUserIdFromRow(/** @type {any} */ (c));
    if (!uid) continue;
    const m = Math.floor(at / MINUTE);
    let set = people.get(m);
    if (!set) people.set(m, (set = new Set()));
    set.add(uid);
    const f = firstAt.get(uid);
    if (f == null || at < f) firstAt.set(uid, at);
  }
  return { people, firstAt, raids, follows, lastAt };
}

/**
 * [from, to) の1分ごとの「コメントした人」の平均。
 * @param {Map<number, Set<string>>} people
 * @param {number} from
 * @param {number} to
 */
function commentersPerMinute(people, from, to) {
  const m0 = Math.floor(from / MINUTE);
  const m1 = Math.floor(to / MINUTE);
  if (m1 <= m0) return 0;
  let sum = 0;
  for (let m = m0; m < m1; m += 1) sum += people.get(m)?.size || 0;
  return sum / (m1 - m0);
}

/**
 * @param {Array<{ at: number, value: number }>} pts
 * @param {number} from
 * @param {number} to
 */
function avgViewers(pts, from, to) {
  let sum = 0;
  let n = 0;
  for (const p of pts) {
    if (p.at < from) continue;
    if (p.at >= to) break;
    sum += p.value;
    n += 1;
  }
  return n ? sum / n : 0;
}

/**
 * 10分以内に1.5倍以上・30人以上増えた区間。続けて増えている間は1つにまとめる。
 * @param {Array<{ at: number, value: number }>} pts
 */
function findRises(pts) {
  const windowMs = VIEWER_SURGE_RULE.windowMin * MINUTE;
  /** @type {Array<{ startAt: number, endAt: number, from: number, to: number }>} */
  const out = [];
  let j = 1;
  // 前の区間の頂上より前は基準にしない(増えたあとの横ばいを何度も数えない)
  let floor = 0;
  while (j < pts.length) {
    let base = null;
    for (let i = j - 1; i >= floor && pts[j].at - pts[i].at <= windowMs; i -= 1) {
      if (!base || pts[i].value < base.value) base = pts[i];
    }
    const top = pts[j];
    if (base && top.value >= base.value * VIEWER_SURGE_RULE.ratio && top.value - base.value >= VIEWER_SURGE_RULE.minGain) {
      let end = j;
      while (end + 1 < pts.length && pts[end + 1].value > pts[end].value) end += 1;
      out.push({ startAt: base.at, endAt: pts[end].at, from: base.value, to: pts[end].value });
      floor = end;
      j = end + 1;
    } else {
      j += 1;
    }
  }
  return out;
}

/**
 * @typedef {{
 *   startAt: number,
 *   endAt: number,
 *   from: number,
 *   to: number,
 *   reason: 'raid' | 'people' | 'unexplained' | 'pending',
 *   raidViewers: number,
 *   commentersBefore: number,
 *   commentersAfter: number,
 *   newPeople: number,
 *   follows: number,
 * }} ViewerSurge
 */

/**
 * @param {{ sessionRows: readonly unknown[], comments: readonly unknown[], now?: number }} input
 * @returns {{
 *   minutes: Array<{ at: number, viewers: number, commenters: number }>,
 *   surges: ViewerSurge[],
 *   per100: number | null,
 * }}
 */
export function analyzeViewerSurges({ sessionRows, comments, now }) {
  const pts = viewerPoints(sessionRows);
  const facts = commentFacts(comments);
  const minutes = pts.map((p) => ({ at: p.at, viewers: p.value, commenters: facts.people.get(Math.floor(p.at / MINUTE))?.size || 0 }));
  if (pts.length < 2) return { minutes, surges: [], per100: null };

  const dataEnd = Math.max(pts[pts.length - 1].at, facts.lastAt, Number(now) || 0);
  const windowMs = VIEWER_SURGE_RULE.windowMin * MINUTE;
  /** @type {ViewerSurge[]} */
  const surges = findRises(pts).map((r) => {
    const gain = r.to - r.from;
    const raidViewers = facts.raids
      .filter((x) => x.at >= r.startAt - RAID_SLACK_MS && x.at <= r.endAt + RAID_SLACK_MS)
      .reduce((s, x) => s + x.viewers, 0);
    const afterEnd = Math.min(dataEnd, r.endAt + windowMs);
    const commentersBefore = commentersPerMinute(facts.people, r.startAt - windowMs, r.startAt);
    const commentersAfter = commentersPerMinute(facts.people, r.endAt, afterEnd);
    let newPeople = 0;
    for (const at of facts.firstAt.values()) if (at >= r.startAt && at < afterEnd) newPeople += 1;
    const follows = facts.follows.filter((at) => at >= r.startAt && at < afterEnd).length;
    /** @type {ViewerSurge['reason']} */
    let reason;
    if (raidViewers * 2 >= gain) reason = 'raid';
    else if (afterEnd - r.endAt < SETTLE_MIN * MINUTE) reason = 'pending';
    else {
      // 増える前の「視聴者1人あたりのコメントした人」で、増えた人数なら何人増えるはずかを出し、その半分に届いたか
      const before = avgViewers(pts, r.startAt - windowMs, r.startAt + 1) || r.from;
      const expectedRise = before > 0 ? (commentersBefore / before) * gain : 0;
      const rise = commentersAfter - commentersBefore;
      reason = expectedRise > 0 && rise * 2 >= expectedRise ? 'people' : 'unexplained';
    }
    return {
      ...r,
      reason,
      raidViewers,
      commentersBefore: Math.round(commentersBefore * 10) / 10,
      commentersAfter: Math.round(commentersAfter * 10) / 10,
      newPeople,
      follows,
    };
  });

  let sum = 0;
  let n = 0;
  for (const m of minutes) {
    sum += m.commenters / m.viewers;
    n += 1;
  }
  const per100 = n ? Math.round((sum / n) * 1000) / 10 : null;
  return { minutes, surges, per100 };
}

/** @param {number} ms */
function clock(ms) {
  return new Date(ms).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Tokyo' });
}

/** @param {number} n */
function people(n) {
  return `${n.toLocaleString('ja-JP')}人`;
}

/**
 * 増えた時間帯1つの説明(レポートと横の欄で同じ文)。
 * @param {ViewerSurge} s
 */
export function viewerSurgeSentence(s) {
  const head = `${clock(s.startAt)}〜${clock(s.endAt)} に視聴者数が ${people(s.from)}から ${people(s.to)}に増えました。`;
  if (s.reason === 'raid') return `${head}同じ時間にレイド・ホストで ${people(s.raidViewers)}が来ています。`;
  if (s.reason === 'pending') return `${head}コメントの様子はもう少し見てから出します。`;
  const after = s.commentersBefore === s.commentersAfter
    ? `1分あたりにコメントした人は ${s.commentersAfter}人のまま`
    : `1分あたりにコメントした人は ${s.commentersBefore}人から ${s.commentersAfter}人`;
  const extra = [s.newPeople > 0 ? `初めてコメントした人 ${people(s.newPeople)}` : '', s.follows > 0 ? `フォロー ${s.follows}件` : '']
    .filter(Boolean)
    .join('・');
  const tail = extra ? `(${extra})` : '';
  if (s.reason === 'people') return `${head}${after}に増えています${tail}。`;
  return `${head}${after}で、増えた理由は記録に見当たりません${tail}。`;
}

/** 理由が見当たらない時間帯があるときに添える一文 */
export const VIEWER_SURGE_CAVEAT = 'おすすめへの表示や外部サイトへの埋め込みなど、記録に残らない理由でも同じ形になります。この記録だけではボットかどうかは分かりません。';

/**
 * マーケ分析レポートの上の「コメントが集まった時間」に添える文。急な増え方が無ければ null。
 * @param {{ platformId: string, sessionRows: readonly unknown[], comments: readonly unknown[] }} input
 * @returns {{ lines: string[], note: string } | null}
 */
export function viewerSurgeReportSummary({ platformId, sessionRows, comments }) {
  if (!viewerSurgeSupported(platformId)) return null;
  const { surges } = analyzeViewerSurges({ sessionRows, comments });
  if (!surges.length) return null;
  const caveat = surges.some((s) => s.reason === 'unexplained') ? `${VIEWER_SURGE_CAVEAT}` : '';
  return { lines: surges.map(viewerSurgeSentence), note: `${caveat}図は下の「詳しい分析」の中にあります。` };
}
