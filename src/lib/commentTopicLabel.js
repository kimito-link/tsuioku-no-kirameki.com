/**
 * コメント1件ごとに「何の話題か」を小さな1語で返す純関数(v0.1.2369)。
 * 既存の commentTopics.js の分かち書き(tokensForTopic)と除外(isBlockedTopicWord)を再利用する。
 * 外の AI・通信・タイマー・Observer は使わない。このPCがすでに読んだ本文だけで決める。
 * 同じ語を 2 件以上のコメントが使っているときだけ「話題」とみなす(1回きりの語は出さない=根拠のない印を付けない)。
 *
 * @module commentTopicLabel
 */
import { commentTopicTagHtml } from './commentTopicTag.js';
import { tokensForTopic, isBlockedTopicWord, COMMENT_TOPICS_MAX_TEXTS } from './commentTopics.js';

/** 見出しにする語の最大の長さ(長い文は小さな印にならない) */
export const COMMENT_TOPIC_LABEL_MAX_LEN = 10;
/** 話題とみなす最小の出現コメント数 */
export const COMMENT_TOPIC_LABEL_MIN_COMMENTS = 2;
/** 見る本文の上限(新しい側)。動画は毎秒描き直すので、同じ並びなら作り直さない */
export const COMMENT_TOPIC_LABEL_MAX_TEXTS = Math.min(400, COMMENT_TOPICS_MAX_TEXTS);

/** 小さな印の暗い会場での色(印の見た目そのものは commentTopicTag.js の属性) */
export const COMMENT_TOPIC_TAG_CSS = `
  .nlsb-speech-panel .nlsb-topic-tag { color: #ffd98a !important; }
`;

/** @param {unknown} v */
function str(v) {
  return v == null ? '' : String(v);
}

/** @param {string} w */
function fold(w) {
  return String(w || '').normalize('NFKC').trim().toLowerCase();
}

/** @type {{ sig: string, df: Map<string, number> } | null} */
let _memo = null;

/**
 * @param {readonly unknown[]} texts
 * @param {Iterable<unknown>} [names] 話題にしない名前(投稿者名・ID)
 * @returns {(text: unknown) => string} 本文 → 話題の語(無ければ '')
 */
export function buildCommentTopicLabeler(texts, names) {
  const list = (Array.isArray(texts) ? texts : []).map(str).map((t) => t.trim()).filter(Boolean);
  const used = list.length > COMMENT_TOPIC_LABEL_MAX_TEXTS ? list.slice(list.length - COMMENT_TOPIC_LABEL_MAX_TEXTS) : list;
  /** @type {Set<string>} */
  const blocked = new Set();
  if (names) for (const n of names) { const f = fold(str(n)); if (f.length >= 2) blocked.add(f); }
  const sig = `${used.length}|${used[0] || ''}|${used[used.length - 1] || ''}|${used[Math.floor(used.length / 2)] || ''}|${blocked.size}`;
  let df;
  if (_memo && _memo.sig === sig) {
    df = _memo.df;
  } else {
    df = new Map();
    for (const t of used) {
      /** @type {Set<string>} */
      const seen = new Set();
      for (const tok of tokensForTopic(t)) {
        const f = fold(tok);
        if (!f || f.length < 2 || f.length > COMMENT_TOPIC_LABEL_MAX_LEN || seen.has(f)) continue;
        if (isBlockedTopicWord(f) || blocked.has(f)) continue;
        seen.add(f);
        df.set(f, (df.get(f) || 0) + 1);
      }
    }
    _memo = { sig, df };
  }
  /** @type {Map<string, string>} */
  const cache = new Map();
  return (text) => {
    const raw = str(text).trim();
    if (!raw) return '';
    const hit = cache.get(raw);
    if (hit !== undefined) return hit;
    let best = '';
    let bestN = 0;
    for (const tok of tokensForTopic(raw)) {
      const f = fold(tok);
      const n = df.get(f) || 0;
      if (n < COMMENT_TOPIC_LABEL_MIN_COMMENTS) continue;
      if (n > bestN || (n === bestN && f.length > best.length)) { best = f; bestN = n; }
    }
    cache.set(raw, best);
    return best;
  };
}

/**
 * 動画の席の材料(board.rows[].comments[].text)から本文を集める。会場の発言パネルが、記録の箱に本文が無い動画で使う。
 * @param {any} board
 * @returns {string[]}
 */
export function boardCommentTexts(board) {
  /** @type {string[]} */
  const out = [];
  for (const r of Array.isArray(board?.rows) ? board.rows : []) {
    for (const c of Array.isArray(r?.comments) ? r.comments : []) if (c && c.text) out.push(String(c.text));
  }
  return out;
}

export { commentTopicTagHtml };
