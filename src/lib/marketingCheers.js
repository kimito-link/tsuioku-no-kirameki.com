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
import { commentTimeOf, startedAtOfComments, writtenAtMs } from './atmosphereBalance.js';
import { isBlockedTopicWord } from './commentTopics.js';
import { segmentJapaneseWords } from './giftMomentAnalytics.js';
import { niconicoArrivalSentence } from './arrivalNoticeRows.js';
import { isYtGiftOnlyCommentRow } from './youtube/ytGiftOnlyRow.js';
import { isMarketingSupportRow } from './marketingAggregate.js';
import { commentPersonId as uidOf, isBroadcasterRow } from './commentPerson.js';
import { nameOf } from './marketingOperatorReport.js';
import { isAnonymousViewer } from './viewerBehavior.js';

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
/** 声として見せるのは、お礼・ほめ言葉がはっきり書かれた文だけ。「やば」「草」「えっ」は前向きに数えるが、からかいや心配にも使われる。 */
const PRAISE = /ありがと|感謝|応援して|大好き|かわい(?!そ)|可愛(?!そ)|かっこい|かっこよ|上手|うまい|天才|感動|泣けた|嬉し|うれし|癒さ|素敵|素晴|すごい|凄い|楽し|面白|おもしろ|最高|おめでと/;
/** 打ち消し・疑問・反語・言いかけ・逆接・命令・笑い・呼び捨てのある文は、ほめ言葉があっても皮肉や注文のことがある。 */
const NOT_PLAIN_PRAISE = /[?？…]|どこが|何が|から|(?:の|そう)[。！!]*$|ない|なく|ません|けど|のに|でも|だが|かも|心配|馴れ合い|(?:方|ほう)が|イヤ|嫌|いや(?![さし])|大丈夫|[るすむぶぬくぐつう]な(?:$|[!！。よ])|やめ|しろ(?:$|[!！。よ])|お前|おまえ|草|笑|[wｗ](?![a-zａ-ｚ])/i;
/** 前向きな章に並べると、配信者や視聴者の悪い話に見える言葉。 */
const OUT_OF_PLACE_TOPIC = /悪口|陰口|不倫|浮気|ストーカー|犯罪|逮捕|事故|病気|借金|返済|谷間|巨乳|貧乳|下着|全裸|セクハラ|パンツ|パンチラ|エロ/;
/** 話題の言葉はこの人数以上が使ったものだけ。 */
const TOPIC_MIN_PEOPLE = 3;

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
    if (!row || isBroadcasterRow(row, broadcasterUid) || isMarketingSupportRow(row) || isYtGiftOnlyCommentRow(row) || niconicoArrivalSentence(row)) continue;
    const text = String(row.text || '').replace(/\s+/g, ' ').trim();
    const uid = uidOf(row);
    if (!text) continue;
    const name = nameOf(row);
    // person は同じ人の言葉を並べないための鍵。人数は uid のある行だけで数える(commentPerson.js)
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
  // 一目で読める長さ(18字前後)を先に
  const far = (/** @type {CheersRow} */ r) => Math.abs(r.text.length - 18);
  const candidates = rows
    .filter((r) => r.side === 'pos' && r.text.length >= 6 && r.text.length <= 40
      && PRAISE.test(r.text) && !NOT_PLAIN_PRAISE.test(r.text) && !/https?:|[@＠]/.test(r.text))
    .sort((a, b) => far(a) - far(b));
  for (const r of candidates) {
    if (used.has(r.person) || used.has(r.text)) continue;
    used.add(r.person).add(r.text);
    out.push({ text: r.text, name: isAnonymousViewer(r.uid, r.name) ? '匿名' : r.name });
    if (out.length === 2) break;
  }
  return out;
}

/**
 * その時間に多くの人が使った言葉(何の場面だったかの手がかり)。「最高」「つまらん」のような気持ちの言葉そのものは除く。漢字・カタカナ・英字の続きがまるごと1語のものに限る(ひらがな混じりと、続きの途中で切れた語は、切れ端や助詞付きになりやすい)。
 * @param {CheersRow[]} rows
 * @param {string} broadcasterName
 */
function topicsOf(rows, broadcasterName) {
  const names = [broadcasterName, ...new Set(rows.map((r) => r.name))].join('\n').toLowerCase();
  /** @type {Map<string, Set<string>>} */
  const people = new Map();
  for (const r of rows) {
    const text = r.text.normalize('NFKC');
    const whole = new Set(text.match(/\p{Script=Han}+|[\p{Script=Katakana}ー]+|[a-z]+/giu));
    for (const w of segmentJapaneseWords(text)) {
      if (!whole.has(w)) continue;
      let set = people.get(w);
      if (!set) people.set(w, (set = new Set()));
      if (r.uid) set.add(r.uid);
    }
  }
  return [...people]
    .filter(([w, set]) => set.size >= TOPIC_MIN_PEOPLE && sideOf(w) === 'other' && !isBlockedTopicWord(w) && !OUT_OF_PLACE_TOPIC.test(w) && !names.includes(w.toLowerCase()))
    .sort((a, b) => b[1].size - a[1].size)
    .slice(0, 3)
    .map(([w]) => w);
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
      return { i, all, pos: pos.length, people: new Set(pos.map((r) => r.uid).filter(Boolean)).size };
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
    const topics = topicsOf(b.all, opts.broadcasterName || '');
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
 * 比べの表の配信の名前(日本時間の「12月20日」)。名前だけでどの配信か分かるようにする。
 * - 今回と年が違う配信は年も付ける(去年の 12月27日 が、今回の 12月20日 より後の配信に見えない)
 * - 同じ日の配信が 2 つ以上あれば、その日の分には始まった時刻も付ける(1 日に枠を取り直すと「12月20日」が並ぶ)
 * 時刻の無い配信(0)は ''。年の基準は今回、今回の時刻が無ければいちばん新しい過去の配信。
 * @param {readonly number[]} times 先頭が今回、続けて過去の配信の始まり(新しい順)
 * @returns {string[]}
 */
function compareDayLabels(times) {
  const dated = times.filter((ms) => ms > 0);
  if (!dated.length) return times.map(() => '');
  const yearOf = (/** @type {number} */ ms) => jst(ms, { year: 'numeric' });
  const dayOf = (/** @type {number} */ ms) => jst(ms, { year: 'numeric', month: 'numeric', day: 'numeric' });
  const refYear = yearOf(dated[0]);
  /** @type {Map<string, number>} */
  const perDay = new Map();
  for (const ms of dated) perDay.set(dayOf(ms), (perDay.get(dayOf(ms)) || 0) + 1);
  return times.map((ms) => {
    if (!(ms > 0)) return '';
    const date = jst(ms, yearOf(ms) === refYear ? { month: 'long', day: 'numeric' } : { year: 'numeric', month: 'long', day: 'numeric' });
    return (perDay.get(dayOf(ms)) || 0) > 1 ? `${date} ${clock(ms)}` : date;
  });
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
  const labels = compareDayLabels([nowAtMs, ...usable.map((p) => p.atMs)]);
  const prev = usable[0].share;
  const pooled = (now.pos + prev.pos) / (now.total + prev.total);
  const noise = 1.96 * Math.sqrt(pooled * (1 - pooled) * (1 / now.total + 1 / prev.total)) * 100;
  const diff = pctOf(now) - pctOf(prev);
  const clear = Math.abs(diff) >= Math.max(noise, CHEERS_COMPARE_MIN_DIFF_PT);
  return {
    rows: [
      { label: labels[0] ? `今回（${labels[0]}）` : '今回', current: true, ...now },
      ...usable.map((p, i) => ({ label: labels[i + 1], current: false, ...p.share })),
    ],
    verdict: !clear ? 'same' : diff > 0 ? 'up' : 'down',
    prevLabel: labels[1],
    prevPct: pctOf(prev),
    nowPct: pctOf(now),
  };
}

/**
 * 件数の多い記録でも画面が固まらないよう、合間で止まれる形で集計する。
 * @param {{
 *   comments?: readonly any[],
 *   earlierBroadcasts?: readonly { comments?: readonly any[] }[],
 *   isVideo?: boolean,
 *   broadcasterUserId?: string,
 *   broadcasterName?: string,
 *   vposBaseAtMs?: number | null,
 *   programBeginAtMs?: number | null,
 * }} input earlierBroadcasts: 同じ配信者だと確かめられた、今より前の配信(readEarlierBroadcasts)。無ければ常連さんと比べは出さない
 * @returns {Generator<undefined, MarketingCheers | null, unknown>} 件数が足りないときは null(章を出さない)
 */
export function* marketingCheersSteps(input) {
  const broadcasterUid = String(input.broadcasterUserId || '').trim();
  const isVideo = input.isVideo === true;
  const now = yield* speechRows(input.comments || [], broadcasterUid);
  if (now.length < CHEERS_MIN_COMMENTS) return null;

  /** @type {{ atMs: number, share: CheersShare, rows: CheersRow[] }[]} */
  const past = [];
  for (const b of (input.earlierBroadcasts || []).slice(0, CHEERS_COMPARE_PAST_MAX)) {
    const rows = yield* speechRows(b.comments || [], broadcasterUid);
    const atMs = startedAtOfComments(b.comments || []);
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
    compare: isVideo ? null : compareOf(share, past, Number(input.programBeginAtMs) || startedAtOfComments(input.comments || [])),
  };
}
