// voiceBusyPriority.js
// v0.1.1861: 読み上げが混んでいる時は「大事なもの」だけ読む(ニコ生版・会場とコメビュで共用)。
//
// りんくの決定(2026-11-04・YouTube 版と同じ): 混雑=読み上げ待ちが2件以上。そのとき大事でない
//   コメントは読まない(吹き出しは出す)。大事なもの=ギフト・ニコニ広告・配信者・その配信で初めての
//   コメント。モデレーターは今の受信データに印が無いので判定できない(印が来たら isModerator で足す)。
//   性能は GPU に頼らず、ふつうの CPU の PC を基準にする=「速くする」より「どれを読むか選ぶ」。
//
// DOM/chrome.* 非依存の純関数(テスト対象)。

import { parseGiftCommentText, parseNicoadCommentText } from './parseGiftComment.js';
import { voiceSpeakerKeyForItem } from './voiceAssignment.js';
import { isNoticeRecordRow } from './commentRecordBreakdown.js';

/** 読み上げ待ちがこの件数以上なら「混雑」。 */
export const VOICE_BUSY_QUEUE_MIN = 2;

/** 「その配信で初めて」を覚える人数の上限(長い配信でも記憶を有界にする)。 */
export const VOICE_FIRST_SPEAKER_CAP = 20000;

/**
 * @typedef {'gift'|'ad'|'broadcaster'|'moderator'|'first'|'favorite'|''} VoiceImportance
 *   favorite = 2026-12-05 聞き分けで「先に読む」にした人(voicePersonMode.js)
 */

/**
 * 1件が「大事なもの」かを判定する。大事でなければ ''。
 * @param {{
 *   kind?: unknown,
 *   text?: unknown,
 *   userId?: unknown,
 *   isModerator?: unknown,
 *   broadcasterUid?: unknown,
 *   firstInLive?: boolean
 * }} input
 * @returns {VoiceImportance}
 */
export function classifyVoiceImportance(input) {
  const o = input && typeof input === 'object' ? input : {};
  if (o.kind === 'gift') return 'gift';
  const text = typeof o.text === 'string' ? o.text : '';
  if (text) {
    // ニコ生はギフト・広告もコメント本文で届く(「○○さんがギフト「…（10pt）」を贈りました」等)。
    if (parseGiftCommentText(text)) return 'gift';
    if (parseNicoadCommentText(text)) return 'ad';
  }
  const uid = String(o.userId ?? '').trim();
  const caster = String(o.broadcasterUid ?? '').trim();
  if (uid && caster && uid === caster) return 'broadcaster';
  if (o.isModerator === true) return 'moderator';
  if (o.firstInLive === true) return 'first';
  return '';
}

/**
 * 2026-11-12(会議の第3段): 混雑中の「大事でない」コメントの点数。
 *   視聴者委員の決まり: 課金・ランキング・常連は足さない(ギフトは既に必ず読むので二重の優遇になる)。
 *   上げるのは「配信者への質問」と「この配信でまだ一度も声で読まれていない人」だけ。
 * @param {{ text?: unknown, neverVoiced?: boolean }} input
 * @returns {number}
 */
export function scoreVoiceWhenBusy(input) {
  let score = 0;
  if (isVoiceQuestionText(input?.text)) score += VOICE_BUSY_SCORE_QUESTION;
  if (input?.neverVoiced === true) score += VOICE_BUSY_SCORE_NEVER_VOICED;
  return score;
}

/** 質問の点。 */
export const VOICE_BUSY_SCORE_QUESTION = 2;
/** まだ一度も読まれていない人の点。 */
export const VOICE_BUSY_SCORE_NEVER_VOICED = 2;
/** 待ちがこの件数以上なら、両方そろった件(4点)だけ読む。それ未満の混雑なら2点で読む。 */
export const VOICE_BUSY_DEEP_QUEUE_MIN = 4;

/**
 * 配信者に聞いている文か(？で終わる・「〜ですか」等で終わる)。
 * @param {unknown} text
 * @returns {boolean}
 */
export function isVoiceQuestionText(text) {
  if (typeof text !== 'string') return false;
  const t = text.trim().replace(/[\s\u3000!！。、…~〜wｗ笑]+$/u, '');
  if (!t) return false;
  if (/[?？]$/u.test(text.trim().replace(/[\s\u3000]+$/u, ''))) return true;
  return /(ですか|ますか|でしょうか|ません?か|かな|なに|何|なんで|どこ|いつ|だれ|誰|どう|どれ)$/u.test(t);
}

/**
 * 混雑していて、かつ大事でないなら読まない。
 *   2026-11-12: score(scoreVoiceWhenBusy)を渡すと、混雑が浅い間(待ち2〜3件)は2点以上、
 *   深い間(待ち4件以上)は4点以上の件も読む。score を渡さなければ従来どおり。読む順番は変えない。
 * @param {{ queueLength?: unknown, importance?: VoiceImportance, score?: unknown }} input
 * @returns {boolean} true=読まない(吹き出しだけ)
 */
export function shouldSkipVoiceWhenBusy(input) {
  const n = Number(input?.queueLength);
  const busy = Number.isFinite(n) && n >= VOICE_BUSY_QUEUE_MIN;
  if (!busy || input?.importance) return false;
  const score = Number(input?.score);
  if (!Number.isFinite(score) || score <= 0) return true;
  const need = n >= VOICE_BUSY_DEEP_QUEUE_MIN
    ? VOICE_BUSY_SCORE_QUESTION + VOICE_BUSY_SCORE_NEVER_VOICED
    : Math.min(VOICE_BUSY_SCORE_QUESTION, VOICE_BUSY_SCORE_NEVER_VOICED);
  return score < need;
}

/** @returns {{ liveId: string, voiced: Set<string> }} */
export function createVoiceVoicedState() {
  return { liveId: '', voiced: new Set() };
}

/**
 * この配信で声で読まれた人を覚える(配信が変わったら数え直す・人数は有界)。
 * @param {{ liveId: string, voiced: Set<string> }} state
 * @param {unknown} liveId
 * @param {unknown} userKey
 */
export function noteVoiceVoiced(state, liveId, userKey) {
  if (!state || !(state.voiced instanceof Set)) return;
  syncVoicedLive(state, liveId);
  const key = String(userKey ?? '').trim();
  if (!key || state.voiced.has(key)) return;
  if (state.voiced.size >= VOICE_FIRST_SPEAKER_CAP) {
    const oldest = state.voiced.values().next().value;
    if (oldest !== undefined) state.voiced.delete(oldest);
  }
  state.voiced.add(key);
}

/**
 * この配信でまだ一度も声で読まれていない人か。
 * @param {{ liveId: string, voiced: Set<string> }} state
 * @param {unknown} liveId
 * @param {unknown} userKey
 * @returns {boolean}
 */
export function isVoiceNeverVoiced(state, liveId, userKey) {
  if (!state || !(state.voiced instanceof Set)) return false;
  syncVoicedLive(state, liveId);
  const key = String(userKey ?? '').trim();
  return !!key && !state.voiced.has(key);
}

/** @param {{ liveId: string, voiced: Set<string> }} state @param {unknown} liveId */
function syncVoicedLive(state, liveId) {
  const lv = String(liveId ?? '').trim().toLowerCase();
  if (lv && lv !== state.liveId) {
    state.liveId = lv;
    state.voiced.clear();
  }
}

/**
 * ギフト・広告・「先に読む」の人は待ち行列の前に入れる(従来の kind:'gift' と同じ扱い)。配信者・初コメは順番を変えない。
 * @param {VoiceImportance} importance
 * @returns {'high'|'normal'}
 */
export function voicePriorityForImportance(importance) {
  return importance === 'gift' || importance === 'ad' || importance === 'favorite' ? 'high' : 'normal';
}

/**
 * 2026-12-05 聞き分け: 人ごとの読み上げを大事さに重ねる。「先に読む」の人はギフト・広告と同じく前に入れる
 *   (ギフト・広告はそのまま=理由の数え方を変えない)。ほかはそのまま。
 * @param {VoiceImportance} importance
 * @param {unknown} personMode 'normal'|'mute'|'first'
 * @returns {VoiceImportance}
 */
export function applyVoicePersonModeImportance(importance, personMode) {
  if (personMode !== 'first') return importance;
  return importance === 'gift' || importance === 'ad' ? importance : 'favorite';
}

/** @returns {{ liveId: string, seen: Set<string>, seededLiveId?: string }} */
export function createVoiceFirstSpeakerState() {
  return { liveId: '', seen: new Set(), seededLiveId: '' };
}

/**
 * この配信でその人の初めてのコメントかを返し、覚える(state を書き換える)。
 * 配信が変わったら数え直す。人のキーが空なら「初めて」とは言わない。
 * @param {{ liveId: string, seen: Set<string>, seededLiveId?: string }} state
 * @param {unknown} liveId
 * @param {unknown} userKey
 * @returns {boolean}
 */
export function noteVoiceSpeakerInLive(state, liveId, userKey) {
  if (!state || !(state.seen instanceof Set)) return false;
  const lv = String(liveId ?? '').trim().toLowerCase();
  if (lv !== state.liveId) {
    state.liveId = lv;
    state.seen.clear();
    state.seededLiveId = '';
  }
  const key = String(userKey ?? '').trim();
  if (!key) return false;
  if (state.seen.has(key)) return false;
  if (state.seen.size >= VOICE_FIRST_SPEAKER_CAP) {
    // 古い順に1件忘れる(Set は入れた順)。
    const oldest = state.seen.values().next().value;
    if (oldest !== undefined) state.seen.delete(oldest);
  }
  state.seen.add(key);
  return true;
}

/**
 * 記録にもう居る人を「この配信で初めて」から外す(覚えるだけ)。決まりは noteVoiceSpeakerInLive のまま。
 *   読み上げに回した件でしか覚えていなかったので、ページを読み直す・会場やコメビュを開き直すと、
 *   前からコメントしている人の次の1件を「初めてのコメント」とみなし、混雑中も読んでいた。
 * @param {{ liveId: string, seen: Set<string> }} state
 * @param {unknown} liveId
 * @param {Iterable<unknown>|null|undefined} userKeys 記録にいる人の鍵(読み上げと同じ voiceSpeakerKeyForItem の鍵)
 * @returns {number} 新しく覚えた人数
 */
export function seedVoiceSpeakersInLive(state, liveId, userKeys) {
  let added = 0;
  for (const key of userKeys || []) if (noteVoiceSpeakerInLive(state, liveId, key)) added += 1;
  return added;
}

/**
 * コメビュ: 記録を全部読めて覚えたら印を付ける(seedVoiceSpeakersInLive のあとに呼ぶ)。
 *   遅い PC で開いた直後の全体読みが時間切れになると、テールの人しか覚えられない。そのまま
 *   前からコメントしている人の次の1件を「初めて」とみなし、混雑中も読んでいた。
 * @param {{ liveId: string, seen: Set<string>, seededLiveId?: string }} state
 * @param {unknown} liveId
 */
export function markVoiceSpeakersSeededInLive(state, liveId) {
  if (!state || !(state.seen instanceof Set)) return;
  const lv = String(liveId ?? '').trim().toLowerCase();
  if (!lv) return;
  if (lv !== state.liveId) {
    // 記録が空の配信(覚える人が0人)でも、全部読めたなら印を付ける
    state.liveId = lv;
    state.seen.clear();
  }
  state.seededLiveId = lv;
}

/**
 * noteVoiceSpeakerInLive と同じく覚えるが、記録を全部読んで覚える前(markVoiceSpeakersSeededInLive の前)は
 *   誰も「初めて」とは言わない(読み上げそのものは止めない・大事扱いにしないだけ)。
 * @param {{ liveId: string, seen: Set<string>, seededLiveId?: string }} state
 * @param {unknown} liveId
 * @param {unknown} userKey
 * @returns {boolean}
 */
export function noteVoiceFirstInLiveAfterSeed(state, liveId, userKey) {
  const first = noteVoiceSpeakerInLive(state, liveId, userKey);
  return first && !!state.seededLiveId && state.seededLiveId === state.liveId;
}

/**
 * 知らせの件か(Twitch のレイド・連続視聴の記念・フォロー等・記録の行では isNoticeRecordRow)。
 *   会場の発言(venueSpeech.js)とコメビュの一覧の件(supportActivityTimeline.js)が印 notice を付ける。
 *   知らせはその人の発言ではないので「この配信で初めてのコメント」にせず、覚えもしない
 *   (前はレイドの件を初めてとして大事扱いにし、レイドした人が次に書いた本当のコメントは2回目になっていた)。
 * @param {unknown} item
 * @returns {boolean}
 */
export function isVoiceNoticeItem(item) {
  return !!item && typeof item === 'object' && /** @type {{ notice?: unknown }} */ (item).notice === true;
}

/**
 * 記録の行(コメビュの記録の行・会場の参加者)から人の鍵を並べる。知らせの行(isNoticeRecordRow)の人は入れない。鍵は読み上げと同じ(人の ID・無ければ名前)。
 *   人の ID も名前も無い行は入れない(読み上げでは行ごとの鍵になり、人として覚えられない)。
 * @param {Iterable<unknown>|null|undefined} rows
 * @param {Iterable<unknown>} [voicing] これから読み上げに回す行。同じ行・同じコメント番号の行は入れない(その行で初めてかを決める)
 * @returns {string[]}
 */
export function voiceSpeakerKeysOfRows(rows, voicing = []) {
  const skipRows = new Set(voicing);
  const skipNos = new Set([...skipRows].map(commentNoOf).filter(Boolean));
  /** @type {string[]} */
  const keys = [];
  for (const row of rows || []) {
    if (!row || typeof row !== 'object' || skipRows.has(row) || isNoticeRecordRow(row)) continue;
    const no = commentNoOf(row);
    if (no && skipNos.has(no)) continue;
    const r = /** @type {{ userId?: unknown, nickname?: unknown }} */ (row);
    const userId = String(r.userId ?? '').trim();
    const nickname = String(r.nickname ?? '').trim();
    if (userId || nickname) keys.push(voiceSpeakerKeyForItem({ userId, nickname }));
  }
  return keys;
}

/** @param {unknown} row */
function commentNoOf(row) {
  return row && typeof row === 'object' ? String(/** @type {{ commentNo?: unknown }} */ (row).commentNo ?? '').trim() : '';
}

/**
 * 会場の参加者(記録から集めた人)のうち、rows に自分の行(知らせ isNoticeRecordRow ではない行)がある人の鍵。
 *   参加者には行の種類が無い(差分の集計 mergeUserLaneAggregates は ytKind を落とし、全件の集計は最初の行の ytKind を写すだけ)。
 *   参加者だけで覚えると、レイドだけした人を「もうコメントした人」とし、開き直したあとの本当の1件目が初めてにならなかった。
 * @param {Iterable<unknown>|null|undefined} participants 参加者(userLaneCandidatesFromStorage・mergeUserLaneAggregates)
 * @param {Iterable<unknown>|null|undefined} rows 今回読んだ記録の行(参加者を集めた行)
 * @returns {string[]}
 */
export function voiceSpeakerKeysOfParticipants(participants, rows) {
  const spoke = new Set();
  for (const row of rows || []) {
    if (row && typeof row === 'object' && !isNoticeRecordRow(row)) spoke.add(String(/** @type {{ userId?: unknown }} */ (row).userId ?? '').trim());
  }
  /** @type {string[]} */
  const keys = [];
  for (const p of participants || []) {
    const r = /** @type {{ userId?: unknown, nickname?: unknown }} */ (p || {});
    const userId = String(r.userId ?? '').trim();
    if (userId && spoke.has(userId)) keys.push(voiceSpeakerKeyForItem({ userId, nickname: String(r.nickname ?? '').trim() }));
  }
  return keys;
}
