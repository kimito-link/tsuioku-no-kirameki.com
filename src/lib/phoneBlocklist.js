/**
 * スマホで「この人を隠す」(純関数)。iPhone アプリの審査(ほかの人の書き込みを見せるアプリは、
 *   見たくない人を隠せること・報告できることが要る)に合わせて、この端末だけで隠す人を覚える。
 *   隠すのは画面に出す前(コメントの流れ・応援レーン・応援者ランキング・投げ一覧・公式の貢献度/広告ランキング・
 *   アプリの /live の応援ランキングのページ)。
 *   PC の記録やサーバーには何も書かない。
 *
 * @module phoneBlocklist
 */

import { safeSlice } from './htmlText.js';
import { uidFromUserPageUrl } from './liveRankingView.js';

export const PHONE_BLOCKLIST_KEY = 'nls_phone_blocklist_v1';
/** 覚えておく人数の上限。 */
export const PHONE_BLOCKLIST_MAX = 200;
const LANE_TIERS = ['link', 'konta', 'tanu', 'gift', 'ad'];
const NORTH_STAR_LANES = ['contributionRanking', 'adRanking'];

/** @param {unknown} raw @returns {string[]} */
export function parseBlocklist(raw) {
  /** @type {unknown} */
  let v = raw;
  if (typeof raw === 'string') {
    try { v = JSON.parse(raw); } catch { return []; }
  }
  if (!Array.isArray(v)) return [];
  /** @type {string[]} */
  const out = [];
  for (const x of v) {
    const id = String(x == null ? '' : x).trim();
    if (id && id.length <= 64 && !out.includes(id)) out.push(id);
  }
  return out.slice(-PHONE_BLOCKLIST_MAX);
}

/**
 * 行が誰のものか。欄ごとに持ち方が違う(コメント・レーン=userId、レーンの札=entry.userId、
 *   投げ一覧の送り主=userKey、/live のコメント集計=uid、/live のギフト順位=supporterId、
 *   公式の貢献度/広告ランキング=userPageUrl の数字)ので、1か所でそろえる。
 * @param {any} r
 */
function personIdOf(r) {
  if (!r || typeof r !== 'object') return '';
  return String(r.userId || r.entry?.userId || r.userKey || r.uid || r.supporterId || uidFromUserPageUrl(r.userPageUrl) || '');
}

/** @param {string[]} blocked @returns {(r: any) => boolean} 残す行か */
function keepUnblocked(blocked) {
  const set = new Set(blocked);
  return (r) => !set.has(personIdOf(r));
}

/**
 * 2026-12-25: 「話題・質問」(laneMirror.atmosphere.topics)の質問・弾幕から、隠す人が書いたものを抜く。
 *   質問・弾幕は書いた人の一文がそのまま出るので、書いた人(uids・PC の serializeCommentTopics)に
 *   隠す人が1人でもいれば出さない(まとめた中の別の人の一文に替わっても、隠す人の言葉が混ざりうるため)。
 *   話題の語は2人以上が使った単語で名前は除いてあり、答えは「1」「A」などの札だけなので触らない。
 *   抜いたら署名も変える(署名が同じだと描き直さない=paintTopicsHost)。uids の無い古い PC の分はそのまま。
 * @param {any} atm
 * @param {string[]} blocked
 */
function withoutBlockedTopicLines(atm, blocked) {
  const t = atm.topics;
  if (!t || typeof t !== 'object') return atm;
  const set = new Set(blocked);
  const keep = (/** @type {any} */ x) => !(Array.isArray(x?.uids) && x.uids.some((/** @type {unknown} */ u) => set.has(String(u))));
  const questions = Array.isArray(t.questions) ? t.questions.filter(keep) : [];
  const danmaku = Array.isArray(t.danmaku) ? t.danmaku.filter(keep) : [];
  if (questions.length === (t.questions?.length || 0) && danmaku.length === (t.danmaku?.length || 0)) return atm;
  const shown = [...questions, ...danmaku].map((x) => String(x?.text || '')).join(',');
  return { ...atm, topics: { ...t, questions, danmaku, sig: `${t.sig}|hidden:${shown}` } };
}

/**
 * まとめから隠す人の行を抜く。隠す人がいなければ同じものを返す(余計に作り直さない)。
 *   2026-12-24: 応援者ランキング・投げ一覧・公式の貢献度/広告ランキングからも抜く
 *   (板の約束「隠した人のコメントと顔は、この端末の画面に出なくなり」に、顔の出る欄の全部を合わせる)。
 * @param {any} jsonBlob
 * @param {string[]} blocked
 */
export function applyPhoneBlocklist(jsonBlob, blocked) {
  if (!jsonBlob || typeof jsonBlob !== 'object' || !Array.isArray(blocked) || blocked.length === 0) return jsonBlob;
  const keep = keepUnblocked(blocked);
  /** @param {any} obj @param {string[]} keys 抜く配列のキー */
  const filterKeys = (obj, keys) => {
    const next = { ...obj };
    for (const k of keys) if (Array.isArray(obj[k])) next[k] = obj[k].filter(keep);
    // 載っていた人を全員隠した欄。空の一覧だけだと読み込み前と見分けられず、前に描いた顔と名前が残る。
    const emptied = keys.filter((k) => Array.isArray(obj[k]) && obj[k].length && !next[k].length);
    if (emptied.length) next.allHidden = emptied;
    return next;
  };
  const out = { ...jsonBlob };
  const ctm = jsonBlob.commentTimelineMirror;
  if (ctm && Array.isArray(ctm.rows)) out.commentTimelineMirror = filterKeys(ctm, ['rows']);
  const lane = jsonBlob.laneMirror;
  if (lane && typeof lane === 'object') {
    out.laneMirror = filterKeys(lane, LANE_TIERS);
    if (lane.atmosphere && typeof lane.atmosphere === 'object') out.laneMirror.atmosphere = withoutBlockedTopicLines(lane.atmosphere, blocked);
  }
  const top = jsonBlob.topSupporters;
  if (top && typeof top === 'object') out.topSupporters = filterKeys(top, ['rows']);
  const gift = jsonBlob.giftHistoryMirror;
  if (gift && typeof gift === 'object') out.giftHistoryMirror = filterKeys(gift, ['rooms', 'ledgerRows']);
  const lanes = jsonBlob.northStarMirror?.lanes;
  if (lanes && typeof lanes === 'object') out.northStarMirror = { ...jsonBlob.northStarMirror, lanes: filterKeys(lanes, NORTH_STAR_LANES) };
  return out;
}

/**
 * 2026-12-25: アプリの /live?lv=(PC 無しの会場)の数字の箱に入る応援ランキング(/api/live-ranking の応答)から、
 *   隠す人の行を抜く。ギフト(gift.rankers)・広告(ad.ranking)・コメント集計(comment.rankers / recent)から
 *   描く欄(支えた人の3列・レーン・いま動いた人・流れる顔)は、どれもこの行から作る。
 *   会場の応援者の欄は抜いていたのに、すぐ下のこのページに名前と顔で残っていた。
 *   届いた応答は書き換えず、作り直したものを返す。隠す人がいなければ同じものを返す。
 * @param {any} data
 * @param {string[]} blocked
 */
export function applyPhoneBlocklistToLiveRanking(data, blocked) {
  if (!data || typeof data !== 'object' || !Array.isArray(data.lives) || !Array.isArray(blocked) || blocked.length === 0) return data;
  const keep = keepUnblocked(blocked);
  /** @param {any} box @param {string[]} keys */
  const pick = (box, keys) => {
    if (!box || typeof box !== 'object') return box;
    const next = { ...box };
    for (const k of keys) if (Array.isArray(box[k])) next[k] = box[k].filter(keep);
    return next;
  };
  const lives = data.lives.map((/** @type {any} */ l) => (l && typeof l === 'object'
    ? { ...l, gift: pick(l.gift, ['rankers']), ad: pick(l.ad, ['ranking']), comment: pick(l.comment, ['rankers', 'recent']) }
    : l));
  return { ...data, lives };
}

/**
 * 「隠す」候補: 最近書いた人(新しい順・同じ人は1回)。
 * @param {any[]} rows コメント鏡の行(古→新)
 * @param {number} [max]
 * @returns {{ userId: string, name: string, text: string }[]}
 */
export function recentPeopleForBlock(rows, max = 15) {
  const out = [];
  const seen = new Set();
  const list = Array.isArray(rows) ? rows : [];
  for (let i = list.length - 1; i >= 0 && out.length < max; i -= 1) {
    const r = list[i];
    const userId = String(r?.userId || '').trim();
    if (!userId || seen.has(userId)) continue;
    seen.add(userId);
    out.push({ userId, name: String(r?.name || '匿名'), text: safeSlice(String(r?.text || ''), 40) });
  }
  return out;
}

/**
 * 隠す人の行を抜く(コメントの行の並び用)。隠す人がいなければ同じ配列を返す。
 * @template T
 * @param {T[]} rows
 * @param {string[]} blocked
 * @returns {T[]}
 */
export function dropBlockedRows(rows, blocked) {
  if (!Array.isArray(rows)) return [];
  if (!Array.isArray(blocked) || blocked.length === 0) return rows;
  const set = new Set(blocked);
  return rows.filter((r) => !set.has(String(/** @type {any} */ (r)?.userId || '')));
}

/** コメント番号→書いた人 を覚えておく件数(古い方から忘れる)。 */
export const COMMENT_AUTHOR_MEMORY_MAX = 600;

/**
 * v0.1.1910: コメント番号ごとに書いた人を覚える(隠す前の行から)。
 *   WEB版の読み上げは PC の声を「番号」だけで受け取るので、隠した人の声かどうかを番号から引くために使う。
 * @param {Map<string, string>} map 呼び出し側が持ち続ける(この関数が足して、古い方を捨てる)
 * @param {any[]} rows
 * @param {number} [max]
 * @param {{ keepNoAuthor?: boolean }} [opt] 2026-12-25: 書いた人の無い行の番号も '' で覚える
 *   (読み上げが「まだ届いていない」と待たないように。isBlockedCommentNo は '' を隠さない)。
 */
export function rememberCommentAuthors(map, rows, max = COMMENT_AUTHOR_MEMORY_MAX, opt = {}) {
  if (!(map instanceof Map) || !Array.isArray(rows)) return map;
  for (const r of rows) {
    const no = String(r?.no ?? '');
    const userId = String(r?.userId || '').trim();
    if (!/^\d{1,10}$/.test(no)) continue;
    if (!userId) {
      if (opt?.keepNoAuthor && !map.has(no)) map.set(no, '');
      continue;
    }
    map.delete(no);
    map.set(no, userId);
  }
  while (map.size > max) map.delete(/** @type {string} */ (map.keys().next().value));
  return map;
}

/**
 * この番号のコメントは隠した人のものか(書いた人が分からなければ false=読む)。
 * @param {Map<string, string>} map
 * @param {string} no
 * @param {string[]} blocked
 */
export function isBlockedCommentNo(map, no, blocked) {
  if (!(map instanceof Map) || !Array.isArray(blocked) || blocked.length === 0) return false;
  const userId = map.get(String(no ?? ''));
  return Boolean(userId && blocked.includes(userId));
}

/**
 * 2026-12-25: この番号のコメントを書いた人が、まだこの端末に届いていないか(隠す人がいるときだけ true)。
 *   WEB版の読み上げは声を3秒ごと・コメント鏡を5秒ごとに取るので、声が先に届くことがある。
 *   書いた人が分からないまま鳴らすと、隠した人の声が読まれてしまう(isBlockedCommentNo は分からなければ読む)。
 *   隠す人がいなければ待つ理由が無いので false(ふつうの人の読み上げは遅らせない)。
 * @param {Map<string, string>} map
 * @param {string} no
 * @param {string[]} blocked
 */
export function isUnknownAuthorCommentNo(map, no, blocked) {
  if (!(map instanceof Map) || !Array.isArray(blocked) || blocked.length === 0) return false;
  return !map.has(String(no ?? ''));
}
