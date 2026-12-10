/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】よく出る定型文の答え表を引いて、辞書の判定を直す
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】答え表と辞書の判定の合わせ方はこのファイルのみ
 *
 * emotionAnswerTable.js — 先生役(PC の中の大きなモデル)が付けた答えを、よく出る文にだけ使う。
 * 辞書と答えの向き(赤・青・灰)が同じなら辞書の細かい種類を残し、違うときだけ答えに合わせる。
 */
import {
  ANSWER_TABLE_NEGATIVE,
  ANSWER_TABLE_NEUTRAL,
  ANSWER_TABLE_POSITIVE,
} from './emotionAnswerTable.data.js';

const TABLE = new Map();
for (const [label, joined] of [
  ['positive', ANSWER_TABLE_POSITIVE],
  ['negative', ANSWER_TABLE_NEGATIVE],
  ['neutral', ANSWER_TABLE_NEUTRAL],
]) {
  for (const key of joined.split('\n')) if (key) TABLE.set(key, label);
}

const POSITIVE_KINDS = new Set(['cheer', 'moved', 'wow', 'fun']);
const NEGATIVE_KINDS = new Set(['sad', 'harsh']);

/** @param {string} kind */
export function directionOfKind(kind) {
  if (POSITIVE_KINDS.has(kind)) return 'positive';
  if (NEGATIVE_KINDS.has(kind)) return 'negative';
  return 'neutral';
}

/**
 * @param {string} foldedKey foldReading 済みの文
 * @returns {'positive'|'negative'|'neutral'|null}
 */
export function lookupAnswer(foldedKey) {
  return TABLE.get(foldedKey) ?? null;
}

/**
 * 辞書の種類を答え表で直す。疑問(ask)は答えが青でも青にしない(疑問はマイナスにしない)。
 * @param {string} kind 辞書の判定
 * @param {string} foldedKey foldReading 済みの文
 * @returns {string} 直したあとの種類
 */
export function kindWithAnswer(kind, foldedKey) {
  const answer = lookupAnswer(foldedKey);
  if (!answer || answer === directionOfKind(kind)) return kind;
  if (kind === 'ask' && answer === 'negative') return kind;
  if (answer === 'positive') return 'cheer';
  if (answer === 'negative') return 'harsh';
  return kind === 'ask' ? 'ask' : 'plain';
}

export const ANSWER_TABLE_SIZE = TABLE.size;
