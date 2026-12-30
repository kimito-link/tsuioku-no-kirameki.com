/**
 * 読み込んだコメントから「いまの話題」2〜3語を拾う純関数。
 * 外の AI・新しい通信・新しいタイマーは使わない。このPCがすでに読んだ本文だけ。
 * 分かち書きは既存の tokenizeComment / tokenizeSimple / segmentJapaneseWords を再利用する。
 *
 * @module commentTopics
 */

import { isVoiceQuestionText } from './voiceBusyPriority.js';
import { ATMOSPHERE_LIVE_TEXT_CAP, formatAnswerTally, normalizeAtmosphereComments, registerAtmosphereTopicsAttach } from './atmosphereBalance.js';
import { REACTION_TOKENS, STOPWORDS, tokenizeComment } from './broadcastNarrativeBuilder.js';
import { STOP_WORDS, tokenizeSimple } from './commenterCulturalAnalytics.js';
import { detectCommentKindnessNudge } from './commentKindnessNudge.js';
import { isHarshTopicToken, KEYWORD_BAR_KINDS, cueKindsInText } from './commentEmotionHeatmap.js';
import { isForeignFunctionWord, withoutCutWords } from './foreignFunctionWords.js';
import { segmentJapaneseWords } from './giftMomentAnalytics.js';
import { safeSlice } from './htmlText.js';
import { isNegativeHidden } from './negativeVisibility.js';
import { parseYtJewelGiftText } from './youtube/ytJewelGift.js';

export const COMMENT_TOPICS_MAX_TEXTS = ATMOSPHERE_LIVE_TEXT_CAP;
export const COMMENT_TOPICS_MAX_KEYS = 400;
export const COMMENT_TOPICS_MAX_SHOW = 3;
export const COMMENT_TOPICS_MIN_SHOW = 2;
export const COMMENT_TOPICS_MIN_COMMENTS = 4;
export const COMMENT_TOPICS_MIN_PEOPLE = 2;
export const COMMENT_TOPICS_MAX_WORD_LEN = 12;
/** 同じ一文をこの人数以上が送ったら「弾幕」。話題とは分けて出す(2026-12-20 りんく・話題に弾幕が並んだ)。 */
export const COMMENT_DANMAKU_MIN_PEOPLE = 3;
/** 弾幕として出す一文の最大の長さと、出す数 */
export const COMMENT_DANMAKU_MAX_LEN = 40;
export const COMMENT_DANMAKU_MAX_SHOW = 2;
/** 新しい側のこの割合(と最低件数)を「直近」として、急に増えた言葉を上にする */
export const COMMENT_TOPICS_RECENT_SHARE = 0.25;
/** 答えの集計を出す最少の人数(直近で「1」「2」「A」などだけを送った人) */
export const COMMENT_ANSWERS_MIN_PEOPLE = 5;
/** 質問の一覧に出す数と、一文として出す長さの上限(長い質問は話題の語でまとめても一文は切って出す) */
export const COMMENT_QUESTIONS_MAX_SHOW = 2;
export const COMMENT_QUESTION_MAX_LEN = 40;
export const COMMENT_TOPICS_RECENT_MIN = 20;
/** 質問・弾幕の1つに載せる「書いた人」の数の上限(鏡を重くしない)。一文がそのまま出る人は必ず先頭に入れる。 */
export const COMMENT_TOPIC_AUTHORS_MAX = 40;
/**
 * 2026-12-25: 質問・弾幕の1つ → 書いた人(コメントの userId・一文がそのまま出る人が先頭)。
 *   スマホで隠した人の一文を「話題・質問」から抜くために鏡へ載せる(serializeCommentTopics の uids)。
 *   結果の形(text・people)は変えないので、横で持つ。
 * @type {WeakMap<object, string[]>}
 */
const _topicAuthors = new WeakMap();
/** @template {object} T @param {T} item @param {string} by 一文がそのまま出る人 @param {Set<string>} all @returns {T} */
function rememberTopicAuthors(item, by, all) {
  const list = [...new Set([by, ...all].filter(Boolean))].slice(0, COMMENT_TOPIC_AUTHORS_MAX);
  if (list.length) _topicAuthors.set(item, list);
  return item;
}
/** @param {object} item */
function topicAuthorsField(item) {
  const uids = _topicAuthors.get(item);
  return uids ? { uids } : {};
}
/** 本文→語、語→除外か、の記憶の上限（超えたら作り直す）。 */
export const COMMENT_TOPICS_TOKEN_MEMO_MAX = 4000;
/** @type {Map<string, readonly string[]>} */
const _tokenMemo = new Map();
/** @type {Map<string, boolean>} */
const _blockedMemo = new Map();
/** 本文 → 弾幕の鍵。コメントが数件増えるたびに500件ぶん2回ずつ作り直していた(2026-12-24 遅い PC の計測)。 @type {Map<string, string | null>} */
const _danmakuKeyMemo = new Map();

export const COMMENT_TOPICS_EMPTY_TITLE = 'まだ話題が見えません';
export const COMMENT_TOPICS_EMPTY_WHY = 'コメントが増えると、よく出る言葉がここに並びます。';

/** @type {Set<string>} */
const STOP = new Set([
  ...STOPWORDS,
  ...STOP_WORDS,
]);

/** 機能語・助詞・切れ端。話題の見出しにしない。 */
const WEAK_WORDS = new Set([
  'から', 'これから', 'それから', 'あれから', 'まで', 'より', 'ので', 'のに', 'ながら', 'について', 'として',
  'になって', 'になる', 'なって', 'くて', 'てる', 'ている', 'してる',
  'して', 'した', 'しま', 'ます', 'ました', 'です', 'でした', 'だよ', 'だね',
  'ですよ', 'ですね', 'ますよ', 'させ', 'され', 'れた', 'れば', 'なら',
  'だから', 'それで', 'そして', 'また', 'など', 'とか', 'ほど', 'だけ',
  'でも', 'ても', 'けど', 'けれど', 'って', 'よう', 'ため', 'かな', 'よね',
  'には', 'では', 'とは', 'への', 'との', 'での', 'のは', 'のが', 'のを',
  'お前', 'おまえ', 'ジャン', 'じゃん', 'じゃ', '自分', 'あんた', '今日', '明日', '昨日', '今回', '何人', '何時', '本当', '一番', '最近', '普通', '大丈夫',
  'おねがい', 'お願い', 'よろしく', 'すること', 'している',
  // TikTok の絵のスタンプは記録で「[スタンプ]」と書く(画面では絵)。話題の言葉ではない(2026-12-05 PC 実測で話題に出た)
  'スタンプ',
  // 動画の感想ならどこでも出る言葉(外国語の機能語は foreignFunctionWords.js)
  'video', 'videos',
  // Instagram の GIF だけのコメントは「[GIF]」と書く(igParse.js)
  'gif',
]);

/** 自傷・自死に関わる言葉。見出しに並べない。 */
const SELF_HARM = /自殺|自死|自傷|自害|リスカ|リストカット|アムカ|首吊|首つり|練炭|オーバードーズ|希死|死に?たい/;

/** @type {Set<string>} */
const REACTIONS = new Set(
  REACTION_TOKENS.map((t) => String(t).normalize('NFKC').toLowerCase()),
);

/** @param {unknown} v */
function str(v) {
  return v == null ? '' : String(v);
}

/** @param {string} w */
function fold(w) {
  return String(w || '').normalize('NFKC').trim().toLowerCase();
}

/** @param {string} w */
function isRepeatedChar(w) {
  return w.length >= 2 && /^(.)\1+$/u.test(w);
}

/** @param {string} w */
function isReactionOnly(w) {
  const f = fold(w);
  if (!f) return true;
  if (REACTIONS.has(f)) return true;
  if (/^[wｗ]{1,24}$/i.test(f)) return true;
  if (/^8{2,24}$/.test(f)) return true;
  if (/^(草|笑)+$/.test(f)) return true;
  return false;
}

/**
 * @param {string} w
 * @returns {boolean}
 */
export function isBlockedTopicWord(w) {
  const k = str(w);
  const hit = _blockedMemo.get(k);
  if (hit !== undefined) return hit;
  const r = isBlockedTopicWordUncached(k);
  if (_blockedMemo.size >= COMMENT_TOPICS_TOKEN_MEMO_MAX * 2) _blockedMemo.clear();
  _blockedMemo.set(k, r);
  return r;
}

/** @param {string} w */
function isBlockedTopicWordUncached(w) {
  const f = fold(w);
  if (!f) return true;
  if (f.length < 2 || f.length > COMMENT_TOPICS_MAX_WORD_LEN) return true;
  if (STOP.has(f) || STOP.has(w) || WEAK_WORDS.has(f) || WEAK_WORDS.has(w)) return true;
  if (isForeignFunctionWord(f)) return true;
  if (/^https?:/i.test(f) || /www\./i.test(f) || /\.(com|net|jp|tv|be)\b/i.test(f)) return true;
  if (isUrlOrVideoIdToken(f)) return true;
  if (/^\d+$/.test(f)) return true;
  if (isRepeatedChar(f)) return true;
  if (isReactionOnly(f)) return true;
  if (isHarshTopicToken(f) || isHarshTopicToken(w)) return true;
  if (isKindnessBlocked(f) || isKindnessBlocked(w)) return true;
  if (SELF_HARM.test(f)) return true;
  if (isAsciiHandleLikeToken(f)) return true;
  return false;
}

/**
 * 英数字のハンドルらしい語（unkochanyaa など）。短い英単語（listening, google）は残す。
 * @param {string} w
 */
export function isAsciiHandleLikeToken(w) {
  const f = fold(w);
  if (!/^[a-z][a-z0-9_]{5,24}$/i.test(f)) return false;
  if (/_/.test(f) || /\d/.test(f)) return true;
  return f === f.toLowerCase() && f.length >= 11;
}

const URL_FRAGMENTS = new Set([
  'http', 'https', 'www', 'com', 'net', 'org', 'co', 'jp', 'tv', 'be', 'html',
  'youtu', 'youtube', 'youtu.be', 'twitch', 'nicovideo', 'nicolive', 'niconico',
  'instagram', 'facebook', 'tiktok', 'twitter', 'kick',
]);

/** YouTube 動画ID（11文字・数字を含む）や URL のかけら。
 * @param {string} w
 */
export function isUrlOrVideoIdToken(w) {
  const f = fold(w).replace(/^https?:\/\//, '').replace(/\/$/, '');
  if (!f) return true;
  if (URL_FRAGMENTS.has(f)) return true;
  if (/^www\./i.test(f) || /[/?&#=]/.test(f)) return true;
  if (/^[A-Za-z0-9_-]{11}$/.test(f) && /\d/.test(f)) return true;
  return false;
}

/** 既存の「やさしく一言」辞書（しね など）。新しい言葉リストは作らない。
 * @param {string} w
 */
function isKindnessBlocked(w) {
  try {
    return !!detectCommentKindnessNudge(w);
  } catch {
    return false;
  }
}

/**
 * @param {string} name
 * @returns {Set<string>}
 */
function nameExcludes(name) {
  /** @type {Set<string>} */
  const out = new Set();
  const raw = str(name).replace(/\s+/g, ' ').trim();
  if (!raw) return out;
  const parts = raw.split(/[\s/@＠]+/).filter(Boolean);
  parts.push(raw);
  for (const p of parts) {
    const f = fold(p.replace(/^[@＠]/, ''));
    if (f.length >= 2) out.add(f);
    const stripped = f.replace(/(さん|ちゃん|くん|様|だよ|だね|だわ|だぞ|ですよ|です)$/u, '');
    if (stripped.length >= 2) out.add(stripped);
  }
  return out;
}

/**
 * @param {string} text
 * @returns {readonly string[]} 記憶を共有するので凍結済み（書き換えない）
 */
export function tokensForTopic(text) {
  const raw = str(text);
  // 同じ本文は毎秒くり返し分かち書きしない(動画は毎秒呼ばれる)。結果は本文だけで決まる。
  const hit = _tokenMemo.get(raw);
  if (hit) return hit;
  const src = raw.normalize('NFKC');
  // ギフトの行の文(「ハイ を送信しました」)は YouTube が付けた物で、その人の言葉ではない
  if (!src.trim() || parseYtJewelGiftText(src).giftName) return [];
  /** @type {Set<string>} */
  const set = new Set();
  const uncut = withoutCutWords(src);
  for (const t of tokenizeComment(uncut)) set.add(fold(t) || t);
  for (const t of tokenizeSimple(uncut)) set.add(fold(t) || t);
  try {
    for (const t of segmentJapaneseWords(src)) set.add(fold(t) || t);
  } catch {
    // Segmenter が無くても、上の2つで足りる
  }
  const out = Object.freeze([...set].filter(Boolean));
  if (_tokenMemo.size >= COMMENT_TOPICS_TOKEN_MEMO_MAX) _tokenMemo.clear();
  _tokenMemo.set(raw, out);
  return out;
}


/**
 * @param {import('./atmosphereBalance.js').AtmosphereComment[]} comments
 * @param {number | null | undefined} playbackVposMs
 * @returns {import('./atmosphereBalance.js').AtmosphereComment[]}
 */
function applyPlaybackWindow(comments, playbackVposMs) {
  const vpos = typeof playbackVposMs === 'number' && Number.isFinite(playbackVposMs) && playbackVposMs >= 0
    ? playbackVposMs
    : null;
  if (vpos == null) return comments;
  const windowMs = 2 * 60 * 1000;
  const near = comments.filter((c) => (
    c.timeAxis === 'elapsed' && typeof c.atMs === 'number' && Number.isFinite(c.atMs)
      ? Math.abs(c.atMs - vpos) <= windowMs
      : false
  ));
  const withText = near.filter((c) => c.text);
  return withText.length >= COMMENT_TOPICS_MIN_COMMENTS ? near : comments;
}

/**
 * @typedef {{ word: string, comments: number, people: number, phrase: boolean }} CommentTopic
 * @typedef {{ text: string, people: number }} CommentDanmaku
 * @typedef {{ label: string, people: number }} CommentAnswer
 * @typedef {{ text: string, people: number }} CommentQuestion
 * @typedef {{
 *   topics: CommentTopic[],
 *   danmaku: CommentDanmaku[],
 *   answers: CommentAnswer[],
 *   questions: CommentQuestion[],
 *   status: 'ready' | 'few',
 *   emptyTitle: string,
 *   emptyWhy: string,
 *   honest: string,
 *   loaded: number,
 *   usedPlaybackWindow: boolean,
 *   sig: string
 * }} CommentTopicsResult
 */

/**
 * 記録のスナップショットに載った話題（本文なし・語だけ）を読む。無ければ null。
 * @param {unknown} source
 * @returns {CommentTopicsResult | null}
 */
export function peekPrecomputedTopics(source) {
  try {
    const list = Array.isArray(source) ? source.slice(0, 6) : [source];
    for (const item of list) {
      const o = item && typeof item === 'object' ? /** @type {any} */ (item) : null;
      const snap = o && o.atmosphere && typeof o.atmosphere === 'object' ? o.atmosphere : (o && o.v && o.topics ? o : null);
      const raw = snap && snap.topics && typeof snap.topics === 'object' ? snap.topics : (o && o.topics && o.topics.sig ? o.topics : null);
      if (!raw || typeof raw.sig !== 'string') continue;
      const status = raw.status === 'ready' ? 'ready' : 'few';
      const topics = Array.isArray(raw.topics)
        ? raw.topics
          .filter((/** @type {any} */ x) => x && typeof x.word === 'string' && x.word)
          .map((/** @type {any} */ x) => ({
            word: String(x.word),
            comments: Number(x.comments) || 0,
            people: Number(x.people) || 0,
            phrase: x.phrase === true,
          }))
        : [];
      const danmaku = Array.isArray(raw.danmaku)
        ? raw.danmaku
          .filter((/** @type {any} */ x) => x && typeof x.text === 'string' && x.text && !isNegativeHidden(x.text))
          .slice(0, COMMENT_DANMAKU_MAX_SHOW)
          .map((/** @type {any} */ x) => ({ text: String(x.text), people: Number(x.people) || 0 }))
        : [];
      const answers = Array.isArray(raw.answers)
        ? raw.answers
          .filter((/** @type {any} */ x) => x && typeof x.label === 'string' && answerKeyOf(x.label) === x.label)
          .map((/** @type {any} */ x) => ({ label: String(x.label), people: Number(x.people) || 0 }))
        : [];
      const questions = Array.isArray(raw.questions)
        ? raw.questions
          .filter((/** @type {any} */ x) => x && typeof x.text === 'string' && x.text && !isNegativeHidden(x.text))
          .slice(0, COMMENT_QUESTIONS_MAX_SHOW)
          .map((/** @type {any} */ x) => ({ text: String(x.text), people: Number(x.people) || 0 }))
        : [];
      return {
        topics,
        danmaku,
        answers,
        questions,
        status: status === 'ready' && topics.length >= COMMENT_TOPICS_MIN_SHOW ? 'ready' : 'few',
        emptyTitle: String(raw.emptyTitle || COMMENT_TOPICS_EMPTY_TITLE),
        emptyWhy: String(raw.emptyWhy || COMMENT_TOPICS_EMPTY_WHY),
        honest: String(raw.honest || ''),
        loaded: Number(raw.loaded) || 0,
        usedPlaybackWindow: raw.usedPlaybackWindow === true,
        sig: raw.sig,
      };
    }
  } catch {
    return null;
  }
  return null;
}

/**
 * 横の欄と会場が同じ結果を使うための入口。スナップショットがあれば再計算しない。
 * @param {unknown} source
 * @param {{ maxTexts?: number, playbackVposMs?: number, officialTotal?: number, extraNames?: unknown }} [opts]
 * @returns {CommentTopicsResult}
 */
export function topicsFromAtmosphereSource(source, opts = {}) {
  return peekPrecomputedTopics(source) || extractCommentTopics(source, opts);
}

/** @param {CommentTopicsResult} result */
export function serializeCommentTopics(result) {
  if (!result || typeof result.sig !== 'string') return null;
  return {
    topics: (result.topics || []).map((t) => ({
      word: t.word,
      comments: t.comments,
      people: t.people,
      phrase: !!t.phrase,
    })),
    // uids: 書いた人(スマホで隠した人の一文を抜く・古いスマホは読まない)
    danmaku: (result.danmaku || []).map((d) => ({ text: d.text, people: d.people, ...topicAuthorsField(d) })),
    answers: (result.answers || []).map((a) => ({ label: a.label, people: a.people })),
    questions: (result.questions || []).map((q) => ({ text: q.text, people: q.people, ...topicAuthorsField(q) })),
    status: result.status,
    emptyTitle: result.emptyTitle,
    emptyWhy: result.emptyWhy,
    honest: result.honest,
    loaded: result.loaded,
    usedPlaybackWindow: !!result.usedPlaybackWindow,
    sig: result.sig,
  };
}

/**
 * 配信者名・チャンネル名など、コメント行以外から拾う除外語。
 * @param {unknown} source
 * @returns {Set<string>}
 */
export function topicNameHintsFrom(source) {
  /** @type {Set<string>} */
  const out = new Set();
  const keys = [
    'broadcasterName', 'streamerName', 'channelName', 'ownerName', 'channelTitle',
    'displayName', 'handle', 'authorName', 'creatorName', 'hostName',
    'channelLogin', 'streamerLogin', 'login',
  ];
  const nests = ['channel', 'live', 'facts', 'board', 'meta', 'page', 'video', 'owner', 'streamer', 'broadcaster'];
  /** @param {unknown} v */
  const addVal = (v) => {
    if (typeof v !== 'string') return;
    for (const n of nameExcludes(v)) out.add(n);
  };
  /** @param {any} obj @param {number} depth */
  const scan = (obj, depth) => {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj) || depth > 2) return;
    for (const k of keys) addVal(/** @type {any} */ (obj)[k]);
    if (depth < 2) {
      for (const nest of nests) {
        const child = /** @type {any} */ (obj)[nest];
        if (child && typeof child === 'object' && !Array.isArray(child)) scan(child, depth + 1);
      }
    }
  };
  const list = Array.isArray(source) ? source.slice(0, 6) : [source];
  for (const item of list) scan(item, 0);
  return out;
}

/**
 * @param {unknown} source
 * @returns {number | undefined}
 */
function playbackVposFromSource(source) {
  const list = Array.isArray(source) ? source.slice(0, 6) : [source];
  for (const item of list) {
    if (!item || typeof item !== 'object') continue;
    const o = /** @type {any} */ (item);
    const v = Number(o.playbackVposMs ?? o.board?.playbackVposMs);
    if (v > 0) return v;
  }
  return undefined;
}

/**
 * 話題用に読む本文を、末尾の上限までに抑える（全部を歩かない）。
 * @param {unknown} source
 * @param {number} maxTexts
 * @returns {unknown}
 */
function capTopicSource(source, maxTexts) {
  const cap = Math.max(4, Math.floor(Number(maxTexts) || COMMENT_TOPICS_MAX_TEXTS) * 2);
  if (source == null) return source;
  if (Array.isArray(source)) {
    const mapped = source.map((item) => capTopicSource(item, maxTexts));
    return mapped.length > cap ? mapped.slice(-cap) : mapped;
  }
  if (typeof source !== 'object') return source;
  const o = /** @type {any} */ (source);
  if (Array.isArray(o.rows) && o.rows.length > cap) return { ...o, rows: o.rows.slice(-cap) };
  if (Array.isArray(o.comments) && o.comments.length > cap) return { ...o, comments: o.comments.slice(-cap) };
  if (Array.isArray(o.recentTexts) && o.recentTexts.length > cap) return { ...o, recentTexts: o.recentTexts.slice(-cap) };
  if (Array.isArray(o.storageRowsForCurrentLive) && o.storageRowsForCurrentLive.length > cap) {
    return { ...o, storageRowsForCurrentLive: o.storageRowsForCurrentLive.slice(-cap) };
  }
  return source;
}

/** @type {Map<string, Set<string>>} */
const _nameExcludesCache = new Map();
// ★2026-12-06: 2,000人で全部捨てていたので、3,000人以上が書く配信(Kick 実配信は6,500人)では読み直しのたびに
//   ほぼ全員の名前を作り直していた(遅い PC の計測で割り当ての1位)。8,000人まで持ち、あふれたら古い4分の1だけ捨てる。
export const NAME_EXCLUDES_CACHE_MAX = 8000;

/** @param {string} raw @returns {Set<string>} */
function cachedNameExcludes(raw) {
  const hit = _nameExcludesCache.get(raw);
  if (hit) return hit;
  const res = nameExcludes(raw);
  if (_nameExcludesCache.size >= NAME_EXCLUDES_CACHE_MAX) {
    let drop = Math.ceil(NAME_EXCLUDES_CACHE_MAX / 4);
    for (const k of _nameExcludesCache.keys()) {
      _nameExcludesCache.delete(k);
      drop -= 1;
      if (drop <= 0) break;
    }
  }
  _nameExcludesCache.set(raw, res);
  return res;
}

/** @type {WeakMap<object, readonly string[]>} */
const _harvestRowTokenCache = new WeakMap();
/** 名前の元の値 → ID の元の値 → 除外する語(harvestRowTokens の答え)。人数ぶんだけ増える。 @type {Map<unknown, Map<unknown, readonly string[]>>} */
const _rowTokensByValue = new Map();
let _rowTokensByValueSize = 0;
const ROW_TOKENS_BY_VALUE_MAX = 30000;
/** @type {WeakMap<unknown[], { len: number, start: number, first: unknown, last: unknown, tokens: Set<string> }>} */
const _harvestArrCache = new WeakMap();

/** @param {Record<string, any>} o @returns {readonly string[]} */
function harvestRowTokens(o) {
  const cached = _harvestRowTokenCache.get(o);
  if (cached) return cached;
  // ★2026-12-06: 横の欄は読み直しのたびに行の物を作り直すので、行ごとの控えがほぼ効かなかった(遅い PC の計測で
  //   話題の計算の半分)。答えは名前と ID の値だけで決まるので、その値(元の値のまま)でも引く。
  const rawName = o.name ?? o.nickname ?? o.nameLine ?? o.meta?.nameLine ?? '';
  const rawHandle = o.userId ?? o.uid ?? o.login ?? o.entry?.userId ?? '';
  const byValue = isPrimitiveKey(rawName) && isPrimitiveKey(rawHandle);
  if (byValue) {
    const hit = _rowTokensByValue.get(rawName)?.get(rawHandle);
    if (hit) {
      _harvestRowTokenCache.set(o, hit);
      return hit;
    }
  }
  /** @type {string[]} */
  const out = [];
  const name = str(o.name ?? o.nickname ?? o.nameLine ?? o.meta?.nameLine ?? '').replace(/\s+/g, ' ').trim();
  if (name) {
    for (const n of cachedNameExcludes(name)) out.push(n);
  }
  const handle = str(o.userId ?? o.uid ?? o.login ?? o.entry?.userId ?? '').trim().replace(/^[a-z]{2,3}:/i, '').replace(/^[@＠]/, '');
  if (handle.length >= 2) out.push(fold(handle));
  _harvestRowTokenCache.set(o, out);
  if (byValue) {
    if (_rowTokensByValueSize >= ROW_TOKENS_BY_VALUE_MAX) {
      _rowTokensByValue.clear();
      _rowTokensByValueSize = 0;
    }
    let inner = _rowTokensByValue.get(rawName);
    if (!inner) {
      inner = new Map();
      _rowTokensByValue.set(rawName, inner);
    }
    inner.set(rawHandle, out);
    _rowTokensByValueSize += 1;
  }
  return out;
}

/** @param {unknown} v */
function isPrimitiveKey(v) {
  return typeof v === 'string' || typeof v === 'number';
}

/**
 * 話題の採用窓より前に出た人の名前も除外する（本文の分かち書きはしない）。
 * 行オブジェクト単位のキャッシュと追記配列の差分走査で、結果を変えずに再走査を省く。
 * @param {unknown} source
 * @param {Set<string>} into
 * @param {number} [depth]
 */
function harvestNamesFromSource(source, into, depth = 0) {
  if (source == null || depth > 4) return;
  if (Array.isArray(source)) {
    const start = source.length > 2000 ? source.length - 2000 : 0;
    const prev = _harvestArrCache.get(source);
    if (
      prev &&
      start === prev.start &&
      source.length >= prev.len &&
      (prev.len === start || (source[start] === prev.first && source[prev.len - 1] === prev.last))
    ) {
      for (let i = prev.len; i < source.length; i += 1) harvestNamesFromSource(source[i], prev.tokens, depth + 1);
      prev.len = source.length;
      if (source.length > start) {
        prev.first = source[start];
        prev.last = source[source.length - 1];
      }
      for (const tok of prev.tokens) into.add(tok);
      return;
    }
    /** @type {Set<string>} */
    const fresh = new Set();
    for (let i = start; i < source.length; i += 1) harvestNamesFromSource(source[i], fresh, depth + 1);
    _harvestArrCache.set(source, {
      len: source.length,
      start,
      first: source.length > start ? source[start] : undefined,
      last: source.length > start ? source[source.length - 1] : undefined,
      tokens: fresh,
    });
    for (const tok of fresh) into.add(tok);
    return;
  }
  if (typeof source !== 'object') return;
  const o = /** @type {any} */ (source);
  for (const tok of harvestRowTokens(o)) into.add(tok);
  if (Array.isArray(o.rows)) harvestNamesFromSource(o.rows, into, depth + 1);
  else if (Array.isArray(o.comments)) harvestNamesFromSource(o.comments, into, depth + 1);
  else if (Array.isArray(o.storageRowsForCurrentLive)) harvestNamesFromSource(o.storageRowsForCurrentLive, into, depth + 1);
  else if (o.link || o.gift || o.konta || o.tanu || o.ad) {
    for (const tier of ['link', 'gift', 'ad', 'konta', 'tanu']) {
      if (Array.isArray(o[tier])) harvestNamesFromSource(o[tier], into, depth + 1);
    }
  }
}

/** @param {string} text @param {Set<string>} into */
function harvestUrlIds(text, into) {
  const src = str(text);
  if (!src) return;
  const re = /https?:\/\/[^\s<>"']+/gi;
  let m;
  re.lastIndex = 0;
  while ((m = re.exec(src)) !== null) {
    const url = fold(m[0]);
    into.add(url);
    const yt = m[0].match(/(?:youtu\.be\/|v=|\/shorts\/|\/live\/|\/embed\/)([A-Za-z0-9_-]{11})/i);
    if (yt) into.add(fold(yt[1]));
    const tw = m[0].match(/twitch\.tv\/(?:videos|clip)\/([A-Za-z0-9_-]+)/i);
    if (tw) into.add(fold(tw[1]));
    const nico = m[0].match(/\b((?:sm|lv)\d{2,})\b/i);
    if (nico) into.add(fold(nico[1]));
  }
}

/** @param {{ userId?: unknown, name?: unknown }} c @param {number} i */
function personOf(c, i) {
  return str(c.userId).trim() || (str(c.name).trim() ? `name:${fold(str(c.name))}` : `i:${i}`);
}

/**
 * 弾幕として数える一文の鍵(空白を詰めて畳んだ本文)。笑いや拍手だけ・長すぎる・きつい言葉の一文は対象外で null。
 * @param {unknown} rawText
 * @returns {string | null}
 */
function danmakuKeyOf(rawText) {
  const raw = str(rawText);
  const hit = _danmakuKeyMemo.get(raw);
  if (hit !== undefined) return hit;
  const key = danmakuKeyUncached(raw);
  if (_danmakuKeyMemo.size >= COMMENT_TOPICS_TOKEN_MEMO_MAX) _danmakuKeyMemo.clear();
  _danmakuKeyMemo.set(raw, key);
  return key;
}

/** 絵の代わりの印([スタンプ]・[GIF])だけの行か。中身は別々なので、同じ一文・同じ話題と数えない @param {string} text */
function isPictureMarkOnly(text) {
  return /^(?:\[(?:スタンプ|GIF)\] ?)+$/.test(text);
}

/** @param {string} raw */
function danmakuKeyUncached(raw) {
  const text = raw.replace(/\s+/g, ' ').trim();
  if (isPictureMarkOnly(text)) return null;
  if (text.length < 2 || text.length > COMMENT_DANMAKU_MAX_LEN) return null;
  const key = fold(text);
  if (isReactionOnly(key) || isRepeatedChar(key) || isHarshTopicToken(key)) return null;
  return key;
}

/**
 * 答えとして数える本文なら選択肢の札(「1」〜「9」「A」〜「D」)。①・全角・「1番」「a!」も同じ札。それ以外は null。
 * @param {unknown} rawText
 * @returns {string | null}
 */
export function answerKeyOf(rawText) {
  const t = fold(str(rawText)).replace(/\s+/g, '').replace(/(?:番|です|[!?。ーw~])+$/u, '');
  if (/^[1-9]$/.test(t)) return t;
  if (/^[a-d]$/.test(t)) return t.toUpperCase();
  return null;
}

let _topicCacheSig = '';
/** @type {CommentTopicsResult | null} */
let _topicCache = null;

/** 本文 → 話題の鍵。 @type {Map<string, { phraseKey: string | null, tokKeys: readonly string[] }>} */
const _topicKeysMemo = new Map();

/**
 * 本文1件から、話題として数える鍵(言い回しの鍵と、語の鍵を出てくる順・重なりなし)を作る。本文だけで決まる。
 * @param {unknown} rawText
 * @returns {{ phraseKey: string | null, tokKeys: readonly string[] }}
 */
function topicKeysForText(rawText) {
  const raw = str(rawText);
  const hit = _topicKeysMemo.get(raw);
  if (hit) return hit;
  const text = raw.replace(/\s+/g, ' ').trim();
  const phrase = fold(text);
  const phraseKey = !isPictureMarkOnly(text) && phrase.length >= 2 && phrase.length <= COMMENT_TOPICS_MAX_WORD_LEN ? fold(phrase) : null;
  /** @type {Set<string>} */
  const seen = new Set();
  /** @type {string[]} */
  const tokKeys = [];
  for (const tok of tokensForTopic(text)) {
    const f = fold(tok);
    if (!f || seen.has(f)) continue;
    seen.add(f);
    tokKeys.push(fold(f));
  }
  const out = { phraseKey, tokKeys: Object.freeze(tokKeys) };
  if (_topicKeysMemo.size >= COMMENT_TOPICS_TOKEN_MEMO_MAX) _topicKeysMemo.clear();
  _topicKeysMemo.set(raw, out);
  return out;
}

/**
 * @param {unknown} source
 * @param {{
 *   maxTexts?: number,
 *   playbackVposMs?: number | null,
 *   officialTotal?: number | null,
 *   extraNames?: unknown,
 * }} [opts]
 * @returns {CommentTopicsResult}
 */
export function extractCommentTopics(source, opts = {}) {
  const pre = peekPrecomputedTopics(source);
  if (pre) return pre;

  const maxTexts = Number.isFinite(Number(opts.maxTexts)) && Number(opts.maxTexts) > 0
    ? Math.floor(Number(opts.maxTexts))
    : COMMENT_TOPICS_MAX_TEXTS;

  /** @type {import("./atmosphereBalance.js").AtmosphereComment[]} */
  let rows = [];
  try {
    rows = normalizeAtmosphereComments(capTopicSource(source, maxTexts));
  } catch {
    rows = [];
  }

  /** @type {number | undefined} */
  const vposOpt = Number(opts.playbackVposMs) > 0
    ? Number(opts.playbackVposMs)
    : playbackVposFromSource(source);
  const beforeWindow = rows;
  rows = applyPlaybackWindow(rows, vposOpt);
  const usedPlaybackWindow = rows !== beforeWindow;

  // ギフト等の行(本文はギフトの名前・hammer など)は話題にしない(2026-12-05 TikTok 実ページ)
  const withTextAll = rows.filter((c) => str(c.text).trim() && c.paid !== true && !isNegativeHidden(c.text));
  const start = withTextAll.length > maxTexts ? withTextAll.length - maxTexts : 0;
  const used = withTextAll.slice(start);
  const loaded = used.length;

  // 再生位置は毎秒変わるので鍵に入れない。窓で選んだ本文(used)が同じなら結果も同じ。シークで本文が変われば鍵も変わる。
  const cacheKey = `${maxTexts}|${usedPlaybackWindow ? 'w' : ''}|${rows.length}|${used.map((c) => `${c.userId}\t${c.name}\t${c.text}`).join('\n')}`;
  if (_topicCache && _topicCacheSig === cacheKey) return _topicCache;

  /** @type {Set<string>} */
  const blockedNames = new Set(topicNameHintsFrom(source));
  harvestNamesFromSource(source, blockedNames);
  for (const c of rows) {
    for (const n of cachedNameExcludes(c.name)) blockedNames.add(n);
    const handle = str(c.userId).trim().replace(/^[a-z]{2,3}:/i, '').replace(/^[@＠]/, '');
    if (handle.length >= 2) blockedNames.add(fold(handle));
  }
  const extra = opts.extraNames;
  if (typeof extra === 'string') {
    for (const n of cachedNameExcludes(extra)) blockedNames.add(n);
  } else if (Array.isArray(extra) || extra instanceof Set) {
    for (const n of extra) {
      for (const x of cachedNameExcludes(n)) blockedNames.add(x);
    }
  }
  const handleRe = /[@＠]([A-Za-z0-9_]+|[ぁ-んァ-ヴー一-龥]{2,12})/gu;
  for (const c of used) {
    for (const n of cachedNameExcludes(c.name)) blockedNames.add(n);
    const handle = str(c.userId).trim().replace(/^[a-z]{2,3}:/i, '').replace(/^[@＠]/, '');
    if (handle.length >= 2) blockedNames.add(fold(handle));
    const body = str(c.text);
    harvestUrlIds(body, blockedNames);
    handleRe.lastIndex = 0;
    let hm;
    while ((hm = handleRe.exec(body)) !== null) {
      const f = fold(hm[1]);
      if (f.length >= 2) blockedNames.add(f);
    }
  }

  const honest = usedPlaybackWindow
    ? `再生位置の近くのコメントから（このPCの中だけ）`
    : `${loaded >= maxTexts ? '上限の' : '読み込んだ'} ${loaded.toLocaleString('ja-JP')} 件から（このPCの中だけ。公式の全件ではありません）`;

  // 弾幕: 同じ一文を何人もが送ったもの。話題の数えから外し、別に返す(ニコ生では盛り上がりの印なので捨てない)。
  /** @type {Map<string, { text: string, people: Set<string>, by: string, uids: Set<string> }>} */
  const lines = new Map();
  // 直近: 新しい側の一部。話題の並べ方と答えの集計で使う。
  const recentFrom = loaded - Math.min(loaded, Math.max(COMMENT_TOPICS_RECENT_MIN, Math.ceil(loaded * COMMENT_TOPICS_RECENT_SHARE)));

  // 答えの集計: 直近で「1」「2」「A」などだけを送った人を、1人1票(あとから変えたらあとの答え)で数える。
  /** @type {Map<string, string>} */
  const answerOf = new Map();
  for (let i = recentFrom; i < loaded; i += 1) {
    const label = answerKeyOf(used[i].text);
    if (label) answerOf.set(personOf(used[i], i), label);
  }
  /** @type {Map<string, number>} */
  const answerCounts = new Map();
  for (const label of answerOf.values()) answerCounts.set(label, (answerCounts.get(label) || 0) + 1);
  /** @type {CommentAnswer[]} */
  const answers = answerOf.size >= COMMENT_ANSWERS_MIN_PEOPLE && answerCounts.size >= 2
    ? [...answerCounts.entries()].map(([label, people]) => ({ label, people })).sort((a, b) => a.label.localeCompare(b.label))
    : [];
  const answersSig = answers.map((a) => `${a.label}:${a.people}`).join(',');

  // 質問: 直近の「？」「〜ですか」で終わる文。同じ話題の語を含む質問は1つにまとめて人数を数える(新しい一文を代表に)。
  //   配信者が口で答えたかは記録に残らないので、流れて拾いにくい直近の質問を並べる。
  /** @type {Map<string, { text: string, people: Set<string>, last: number, by: string, uids: Set<string> }>} */
  const asked = new Map();
  for (let i = recentFrom; i < loaded; i += 1) {
    const c = used[i];
    if (answerKeyOf(c.text) || !isVoiceQuestionText(c.text)) continue;
    const text = str(c.text).replace(/\s+/g, ' ').trim();
    const k = topicKeysForText(text);
    // まとめる鍵は話題の語(文まるごとの語は、中に別の語を含むので使わない)
    const words = k.tokKeys.filter((t) => t.length >= 2 && !isBlockedTopicWord(t) && !blockedNames.has(t));
    const key = words.find((t) => !words.some((o) => o !== t && t.includes(o))) || fold(text);
    let cur = asked.get(key);
    if (!cur) {
      if (asked.size >= COMMENT_TOPICS_MAX_KEYS) continue;
      cur = { text, people: new Set(), last: i, by: '', uids: new Set() };
      asked.set(key, cur);
    }
    cur.text = text;
    cur.last = i;
    cur.people.add(personOf(c, i));
    cur.by = str(c.userId).trim(); // 出る一文は新しい人のもの
    if (cur.by) cur.uids.add(cur.by);
  }
  /** @type {CommentQuestion[]} */
  const questions = [...asked.values()]
    .sort((a, b) => b.people.size - a.people.size || b.last - a.last)
    .slice(0, COMMENT_QUESTIONS_MAX_SHOW)
    .map((q) => rememberTopicAuthors({
      text: q.text.length > COMMENT_QUESTION_MAX_LEN ? `${safeSlice(q.text, COMMENT_QUESTION_MAX_LEN - 1)}…` : q.text,
      people: q.people.size,
    }, q.by, q.uids));
  const questionsSig = questions.map((q) => `${q.text}:${q.people}`).join(',');

  used.forEach((c, i) => {
    if (answerKeyOf(c.text)) return;
    const key = danmakuKeyOf(c.text);
    if (!key) return;
    let cur = lines.get(key);
    if (!cur) {
      if (lines.size >= COMMENT_TOPICS_MAX_KEYS) return;
      cur = { text: str(c.text).replace(/\s+/g, ' ').trim(), people: new Set(), by: str(c.userId).trim(), uids: new Set() };
      lines.set(key, cur);
    }
    cur.people.add(personOf(c, i));
    const uid = str(c.userId).trim();
    if (uid) cur.uids.add(uid);
  });
  /** @type {Set<string>} */
  const danmakuKeys = new Set();
  /** @type {CommentDanmaku[]} */
  const danmakuAll = [];
  for (const [key, v] of lines) {
    if (v.people.size < COMMENT_DANMAKU_MIN_PEOPLE) continue;
    danmakuKeys.add(key);
    danmakuAll.push(rememberTopicAuthors({ text: v.text, people: v.people.size }, v.by, v.uids));
  }
  danmakuAll.sort((a, b) => b.people - a.people || a.text.localeCompare(b.text, 'ja'));
  const danmaku = danmakuAll.slice(0, COMMENT_DANMAKU_MAX_SHOW);
  const danmakuSig = danmaku.map((d) => `${d.text}:${d.people}`).join(',');

  const few = (sigExtra = '') => {
    const r = /** @type {CommentTopicsResult} */ ({
      topics: [],
      danmaku,
      answers,
      questions,
      status: 'few',
      emptyTitle: COMMENT_TOPICS_EMPTY_TITLE,
      emptyWhy: COMMENT_TOPICS_EMPTY_WHY,
      honest: loaded > 0 ? honest : '',
      loaded,
      usedPlaybackWindow,
      sig: `few|${loaded}|${sigExtra}|d:${danmakuSig}|a:${answersSig}|q:${questionsSig}`,
    });
    _topicCacheSig = cacheKey;
    _topicCache = r;
    return r;
  };

  if (loaded < COMMENT_TOPICS_MIN_COMMENTS) return few('short');

  // 直近で使う人が多い言葉ほど上にする(配信全体で多い言葉より「いま」の話題)。
  /**
   * @type {Map<string, { comments: number, people: Set<string>, recent: Set<string>, phrase: boolean }>}
   */
  const map = new Map();
  /** 語の鍵(fold 済み)を数える。人数は1人1回(連投しても増えない) */
  const addKey = (/** @type {string} */ key, /** @type {string} */ person, /** @type {boolean} */ phrase, /** @type {boolean} */ isRecent) => {
    if (!key || isBlockedTopicWord(key) || blockedNames.has(key)) return;
    let cur = map.get(key);
    if (!cur) {
      if (map.size >= COMMENT_TOPICS_MAX_KEYS) return;
      cur = { comments: 0, people: new Set(), recent: new Set(), phrase: false };
      map.set(key, cur);
    }
    cur.comments += 1;
    cur.people.add(person);
    if (isRecent) cur.recent.add(person);
    if (phrase) cur.phrase = true;
  };

  used.forEach((c, i) => {
    if (answerKeyOf(c.text)) return; // 答えだけの一文は話題に数えない
    const dk = danmakuKeyOf(c.text);
    if (dk && danmakuKeys.has(dk)) return; // 弾幕の一文は話題に数えない
    const person = personOf(c, i);
    // ★2026-12-06: 本文ごとの鍵(言い回し・語)は本文だけで決まるので覚えておく(遅い PC の計測)。
    const k = topicKeysForText(c.text);
    const isRecent = i >= recentFrom;
    if (k.phraseKey !== null) addKey(k.phraseKey, person, true, isRecent);
    for (const key of k.tokKeys) addKey(key, person, false, isRecent);
  });

  // 並べ方: 人数(直近の人数を足して重くする)→ 人数 → 件数。長さや言い回しかどうかでは決めない
  //   (旧版は言い回し優先・長い順で、短い一文のコピペが人数に関係なく上に来た・2026-12-20)。
  const rankedAll = [...map.entries()]
    .map(([word, v]) => ({
      word,
      comments: v.comments,
      people: v.people.size,
      phrase: v.phrase,
      score: v.people.size + v.recent.size,
    }))
    .filter((t) => t.people >= COMMENT_TOPICS_MIN_PEOPLE)
    .sort((a, b) => (
      b.score - a.score
      || b.people - a.people
      || b.comments - a.comments
      || b.word.length - a.word.length
      || a.word.localeCompare(b.word, 'ja')
    ));
  /** @type {CommentTopic[]} */
  const ranked = [];
  for (const t of rankedAll) {
    if (ranked.some((k) => k.word.includes(t.word) || t.word.includes(k.word))) continue;
    ranked.push({ word: t.word, comments: t.comments, people: t.people, phrase: t.phrase });
    if (ranked.length >= COMMENT_TOPICS_MAX_SHOW) break;
  }

  if (ranked.length < COMMENT_TOPICS_MIN_SHOW) return few('thin');

  const sig = `ready|${loaded}|${usedPlaybackWindow ? 1 : 0}|${ranked.map((t) => `${t.word}:${t.people}:${t.comments}`).join(',')}|d:${danmakuSig}|a:${answersSig}|q:${questionsSig}`;
  const ready = {
    topics: ranked,
    danmaku,
    answers,
    questions,
    status: /** @type {const} */ ('ready'),
    emptyTitle: COMMENT_TOPICS_EMPTY_TITLE,
    emptyWhy: COMMENT_TOPICS_EMPTY_WHY,
    honest,
    loaded,
    usedPlaybackWindow,
    sig,
  };
  _topicCacheSig = cacheKey;
  _topicCache = ready;
  return ready;
}

/**
 * @param {unknown} source
 * @param {{ maxTexts?: number, normalized?: import("./atmosphereBalance.js").AtmosphereComment[] | null }} [opts]
 *   normalized: 同じ source をそろえ済みの行(本文だけ読む。時刻の基準つきでそろえた行でもよい)
 * @returns {{ id: string, label: string, comments: number }[]}
 */
export function keywordCategoryCommentCounts(source, opts = {}) {
  const maxTexts = Number.isFinite(Number(opts.maxTexts)) && Number(opts.maxTexts) > 0
    ? Math.floor(Number(opts.maxTexts))
    : COMMENT_TOPICS_MAX_TEXTS;
  /** @type {import("./atmosphereBalance.js").AtmosphereComment[]} */
  let rows = [];
  try {
    rows = (Array.isArray(opts.normalized) ? opts.normalized : normalizeAtmosphereComments(source)).filter((c) => str(c.text).trim());
  } catch {
    rows = [];
  }
  const start = rows.length > maxTexts ? rows.length - maxTexts : 0;
  const used = rows.slice(start);
  /** @type {Record<string, number>} */
  const counts = {};
  for (const k of KEYWORD_BAR_KINDS) counts[k.id] = 0;
  for (const c of used) {
    const kinds = cueKindsInText(c.text);
    /** @type {Set<string>} */
    const once = new Set(kinds);
    for (const id of once) {
      if (counts[id] != null) counts[id] += 1;
    }
  }
  return KEYWORD_BAR_KINDS.map((k) => ({ id: k.id, label: k.label, comments: counts[k.id] || 0 }));
}

/**
 * @param {CommentTopicsResult} result
 * @param {{ theme?: 'light' | 'dark', danmaku?: boolean, answers?: boolean, questions?: boolean }} [opts] false で弾幕・答えの集計・質問の行を出さない
 * @returns {string}
 */
export function commentTopicsInnerHtml(result, opts = {}) {
  const theme = opts.theme === 'dark' ? 'dark' : 'light';
  const wrap = `nlsb-topics nlsb-topics--${theme}`;
  const honest = result.honest
    ? `<p class="nlsb-topics__honest">${escapeHtml(result.honest)}</p>`
    : '';
  // 弾幕は一文そのものなので、本文を埋め込まない場所(マーケ分析レポート)では出さない
  const danmaku = opts.danmaku !== false && result && Array.isArray(result.danmaku) && result.danmaku.length
    ? `<p class="nlsb-topics__danmaku"><span class="nlsb-topics__dk">弾幕</span>${result.danmaku.map((d) => `「${escapeHtml(d.text)}」${Number(d.people) || 0}人`).join('　')}</p>`
    : '';
  // 答えの集計は配信中の「いま」の数なので、配信のあとのレポートでは出さない
  const tally = opts.answers !== false && result ? formatAnswerTally(result.answers) : '';
  const answers = tally
    ? `<p class="nlsb-topics__answers"><span class="nlsb-topics__ak">答えの集計</span>${escapeHtml(tally)}</p>`
    : '';
  // 質問は一文そのものなので、本文を埋め込まない場所(マーケ分析レポート)では出さない
  const qs = opts.questions !== false && result && Array.isArray(result.questions) ? result.questions : [];
  const questions = qs.length
    ? `<p class="nlsb-topics__questions"><span class="nlsb-topics__qk">質問</span>${qs.map((q) => `「${escapeHtml(q.text)}」${q.people >= 2 ? `${q.people}人` : ''}`).join('　')}</p>`
    : '';
  if (!result || result.status !== 'ready' || result.topics.length < COMMENT_TOPICS_MIN_SHOW) {
    const why = result && result.emptyWhy && !danmaku && !answers && !questions
      ? `<p class="nlsb-topics__why">${escapeHtml(result.emptyWhy)}</p>`
      : '';
    return (
      `<div class="${wrap}" data-topics="few">` +
      answers +
      questions +
      `<div class="nlsb-topics__k">いまの話題</div>` +
      `<p class="nlsb-topics__empty">${escapeHtml((result && result.emptyTitle) || COMMENT_TOPICS_EMPTY_TITLE)}</p>` +
      why +
      danmaku +
      `</div>`
    );
  }
  const chips = result.topics.map((t) => (
    `<span class="nlsb-topics__chip">${escapeHtml(t.word)}</span>`
  )).join('');
  return (
    `<div class="${wrap}" data-topics="ready">` +
    answers +
    questions +
    `<div class="nlsb-topics__k">いまの話題</div>` +
    `<div class="nlsb-topics__chips">${chips}</div>` +
    danmaku +
    honest +
    `</div>`
  );
}

/** @param {unknown} value */
function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const COMMENT_TOPICS_CSS = `
  .nlsb-topics{margin:0 0 8px;padding:8px 10px 9px;border-radius:12px;background:#fffaf3;border:1px solid #e0d0b0;color:#3a2a18}
  .nlsb-topics__k{font-size:11px;font-weight:800;letter-spacing:.04em;color:#8a5a00;margin:0 0 6px}
  .nlsb-topics__chips{display:flex;flex-wrap:wrap;gap:6px}
  .nlsb-topics__chip{display:inline-flex;align-items:center;padding:5px 10px;border-radius:999px;background:#fff;border:1px solid #e4ddd2;font-size:13px;font-weight:800;color:#1d2330}
  .nlsb-topics__empty{font-size:13px;font-weight:800;color:#3a2a18;margin:0 0 4px}
  .nlsb-topics__why{font-size:11px;color:#5a4a32;margin:0;line-height:1.45}
  .nlsb-topics__honest{margin:6px 0 0;font-size:10px;color:#7a6a58}
  .nlsb-topics__danmaku{margin:6px 0 0;font-size:12px;font-weight:700;color:#3a2a18}
  .nlsb-topics__answers{margin:0 0 8px;font-size:14px;font-weight:800;color:#1d2330}
  .nlsb-topics__questions{margin:0 0 8px;font-size:13px;font-weight:700;color:#1d2330}
  .nlsb-topics__dk,.nlsb-topics__ak,.nlsb-topics__qk{margin-right:6px;font-size:11px;font-weight:800;color:#8a5a00}
  .nlsb-topics--dark .nlsb-topics__danmaku,.nlsb-topics--dark .nlsb-topics__answers,.nlsb-topics--dark .nlsb-topics__questions{color:#ffe7b0}
  .nlsb-topics--dark .nlsb-topics__dk,.nlsb-topics--dark .nlsb-topics__ak,.nlsb-topics--dark .nlsb-topics__qk{color:#ffd88a}
  .nlsb-topics--dark{background:rgba(255,255,255,.06);border-color:rgba(255,216,138,.28);color:#f4f1ea}
  .nlsb-topics--dark .nlsb-topics__k{color:#ffd88a}
  .nlsb-topics--dark .nlsb-topics__chip{background:rgba(255,216,138,.14);border-color:rgba(255,216,138,.4);color:#ffe7b0;font-size:15px;padding:6px 14px}
  .nlsb-topics--dark .nlsb-topics__empty{color:#ffe7b0}
  .nlsb-topics--dark .nlsb-topics__why,.nlsb-topics--dark .nlsb-topics__honest{color:#cbb894}
`;

registerAtmosphereTopicsAttach((rows, state) => {
  const extra = new Set(topicNameHintsFrom(state));
  harvestNamesFromSource(state, extra);
  const topics = extractCommentTopics(rows, { extraNames: extra });
  return serializeCommentTopics(topics);
});
