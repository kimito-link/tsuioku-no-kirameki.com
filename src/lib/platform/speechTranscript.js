/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】配信で話した内容(自動の文字起こし)の保存の形・並べ方・コメントと応援との突き合わせ
 * 【この箱に入らないもの】音声認識の実行 / storage / DOM / chrome.*
 * 【書けるstorageキー】なし(鍵の名前の正本だけ持つ: nls_speech_<lid>)
 * 【正本宣言】話した内容の形と集計はここ1か所。全サービス共通。
 *
 * 文字はコメントの行に混ぜない(記録件数の正本を汚さない・AGENTS §12.8)。別の入れ物に持つ。
 * 音そのものは持たない。文字だけ。
 */
import { safeSlice } from '../htmlText.js';

export const SPEECH_STORAGE_PREFIX = 'nls_speech_';
/** 文字にしている最中の状態(差し込んだ側が書き、横の欄が読む)。 */
export const SPEECH_STATE_KEY = `${SPEECH_STORAGE_PREFIX}state`;
/** 1配信に残す発言の上限(古い方から捨てる)。1時間でおよそ数百件。 */
export const SPEECH_SEGMENT_CAP = 6000;
/** 1件の文字数の上限。 */
export const SPEECH_TEXT_MAX = 200;
/** 文字にしていた時間の記録の上限。 */
export const SPEECH_SESSION_CAP = 200;
export const SPEECH_BUCKET_MS = 5 * 60_000;
export const SPEECH_SILENCE_MS = 30_000;
export const SPEECH_BEFORE_WINDOW_MS = 60_000;

/**
 * @typedef {{ at: number, text: string, src: 'page' | 'mic', pos?: number }} SpeechSegment
 * @typedef {{ from: number, to: number, src: 'page' | 'mic' }} SpeechSession
 * @typedef {{ segments: SpeechSegment[], sessions: SpeechSession[] }} SpeechLog
 */

/** @param {unknown} liveId */
export function speechStorageKey(liveId) {
  return SPEECH_STORAGE_PREFIX + String(liveId == null ? '' : liveId).trim().toLowerCase();
}

/** @param {unknown} v */
function posMs(v) {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/** @param {unknown} v @returns {'page' | 'mic'} */
function srcOf(v) {
  return v === 'mic' ? 'mic' : 'page';
}

/**
 * @param {unknown} raw
 * @returns {SpeechSegment | null}
 */
export function normalizeSpeechSegment(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const r = /** @type {Record<string, unknown>} */ (raw);
  const at = posMs(r.at);
  const text = safeSlice(String(r.text ?? '').replace(/\s+/g, ' ').trim(), SPEECH_TEXT_MAX);
  if (!at || !text) return null;
  /** @type {SpeechSegment} */
  const seg = { at, text, src: srcOf(r.src) };
  const pos = Number(r.pos);
  if (Number.isFinite(pos) && pos >= 0) seg.pos = Math.round(pos * 10) / 10;
  return seg;
}

/**
 * 保存値を形から確かめて読む。壊れた1件だけ捨てる。
 * @param {unknown} stored
 * @returns {SpeechLog}
 */
export function readSpeechLog(stored) {
  const s = stored && typeof stored === 'object' ? /** @type {Record<string, unknown>} */ (stored) : {};
  const segments = (Array.isArray(s.segments) ? s.segments : [])
    .map(normalizeSpeechSegment)
    .filter((x) => x !== null);
  segments.sort((a, b) => a.at - b.at);
  /** @type {SpeechSession[]} */
  const sessions = [];
  for (const raw of Array.isArray(s.sessions) ? s.sessions : []) {
    if (!raw || typeof raw !== 'object') continue;
    const from = posMs(/** @type {{ from?: unknown }} */ (raw).from);
    const to = posMs(/** @type {{ to?: unknown }} */ (raw).to);
    if (from && to >= from) sessions.push({ from, to, src: srcOf(/** @type {{ src?: unknown }} */ (raw).src) });
  }
  sessions.sort((a, b) => a.from - b.from);
  return { segments: /** @type {SpeechSegment[]} */ (segments), sessions };
}

/**
 * 発言を足し、文字にしていた時間を延ばす(入力は変えない)。
 * 同じ時刻・同じ文の重複は1件にする。上限を超えたら古い方から捨てる。
 * @param {unknown} stored
 * @param {unknown[]} adds
 * @param {{ sessionFrom?: number, now?: number, src?: 'page' | 'mic' }} [opts]
 * @returns {SpeechLog}
 */
export function appendSpeechSegments(stored, adds, opts = {}) {
  const log = readSpeechLog(stored);
  const seen = new Set(log.segments.map((s) => `${s.at}\u0000${s.text}`));
  for (const raw of Array.isArray(adds) ? adds : []) {
    const seg = normalizeSpeechSegment(raw);
    if (!seg) continue;
    const k = `${seg.at}\u0000${seg.text}`;
    if (seen.has(k)) continue;
    seen.add(k);
    log.segments.push(seg);
  }
  log.segments.sort((a, b) => a.at - b.at);
  if (log.segments.length > SPEECH_SEGMENT_CAP) log.segments = log.segments.slice(-SPEECH_SEGMENT_CAP);
  const from = posMs(opts.sessionFrom);
  const now = posMs(opts.now);
  if (from && now >= from) {
    const same = log.sessions.find((s) => s.from === from);
    if (same) same.to = Math.max(same.to, now);
    else log.sessions.push({ from, to: now, src: srcOf(opts.src) });
    log.sessions.sort((a, b) => a.from - b.from);
    if (log.sessions.length > SPEECH_SESSION_CAP) log.sessions = log.sessions.slice(-SPEECH_SESSION_CAP);
  }
  return log;
}

/**
 * ページの動画の中から、文字にする1本を選ぶ。
 * 広告・別ドメイン(音を取れない)・止まっている小窓を除き、いちばん大きいもの。
 * @param {{ area: number, playing: boolean, adLike: boolean, hasMedia: boolean }[]} videos
 * @returns {number} 選んだ添字。無ければ -1
 */
export function pickSpeechVideoIndex(videos) {
  let best = -1;
  let bestScore = -1;
  (Array.isArray(videos) ? videos : []).forEach((v, i) => {
    if (!v || v.adLike || !v.hasMedia) return;
    const score = (v.playing ? 1e12 : 0) + Math.max(0, Number(v.area) || 0);
    if (score > bestScore) {
      bestScore = score;
      best = i;
    }
  });
  return best;
}

/**
 * ある時刻の直前に話していたこと(新しい方の数件)。
 * @param {SpeechSegment[]} segments 時刻順
 * @param {number} at
 * @param {{ windowMs?: number, max?: number }} [opts]
 * @returns {string[]}
 */
export function speechBefore(segments, at, opts = {}) {
  const windowMs = opts.windowMs ?? SPEECH_BEFORE_WINDOW_MS;
  const max = opts.max ?? 2;
  /** @type {string[]} */
  const out = [];
  if (!Array.isArray(segments) || !(at > 0)) return out;
  for (let i = segments.length - 1; i >= 0 && out.length < max; i -= 1) {
    const s = segments[i];
    if (s.at > at) continue;
    if (s.at < at - windowMs) break;
    out.push(s.text);
  }
  return out.reverse();
}

/**
 * その時刻に文字にしていたか。
 * @param {SpeechSession[]} sessions
 * @param {number} at
 */
export function speechCovered(sessions, at) {
  return (Array.isArray(sessions) ? sessions : []).some((s) => at >= s.from && at <= s.to);
}

/** @param {unknown} row */
function rowAt(row) {
  const n = Number(/** @type {{ capturedAt?: unknown }} */ (row || {}).capturedAt);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/**
 * 5分ごとに「話したこと・コメント数・応援数・30秒以上の無言」を並べる。
 * 文字にしていた時間の枠だけを出す(していない時間を「無言」と言わない)。
 * @param {{ log: SpeechLog, comments?: unknown[], supportAts?: number[], bucketMs?: number, silenceMs?: number }} input
 * @returns {{ startAt: number, speech: string[], speechCount: number, commentCount: number, supportCount: number, silences: { from: number, to: number }[] }[]}
 */
export function buildSpeechReactionBuckets(input) {
  const log = input?.log || { segments: [], sessions: [] };
  const bucketMs = input?.bucketMs ?? SPEECH_BUCKET_MS;
  const silenceMs = input?.silenceMs ?? SPEECH_SILENCE_MS;
  if (!log.sessions.length) return [];
  /** @type {Map<number, { startAt: number, speech: string[], speechCount: number, commentCount: number, supportCount: number, silences: { from: number, to: number }[] }>} */
  const map = new Map();
  const bucketOf = (/** @type {number} */ at) => {
    const k = Math.floor(at / bucketMs) * bucketMs;
    let b = map.get(k);
    if (!b) {
      b = { startAt: k, speech: [], speechCount: 0, commentCount: 0, supportCount: 0, silences: [] };
      map.set(k, b);
    }
    return b;
  };
  for (const s of log.sessions) {
    for (let k = Math.floor(s.from / bucketMs) * bucketMs; k <= s.to; k += bucketMs) bucketOf(k);
  }
  for (const seg of log.segments) {
    if (!speechCovered(log.sessions, seg.at)) continue;
    const b = bucketOf(seg.at);
    b.speechCount += 1;
    if (b.speech.length < 3) b.speech.push(seg.text.slice(0, 60));
  }
  for (const row of Array.isArray(input?.comments) ? input.comments : []) {
    const at = rowAt(row);
    if (!at) continue;
    const b = map.get(Math.floor(at / bucketMs) * bucketMs);
    if (b) b.commentCount += 1;
  }
  for (const at of Array.isArray(input?.supportAts) ? input.supportAts : []) {
    const b = map.get(Math.floor(at / bucketMs) * bucketMs);
    if (b) b.supportCount += 1;
  }
  for (const s of log.sessions) {
    let last = s.from;
    const inSession = log.segments.filter((x) => x.at >= s.from && x.at <= s.to);
    for (const seg of [...inSession, { at: s.to }]) {
      if (seg.at - last >= silenceMs) bucketOf(last).silences.push({ from: last, to: seg.at });
      last = Math.max(last, seg.at);
    }
  }
  return [...map.values()].sort((a, b) => a.startAt - b.startAt);
}
