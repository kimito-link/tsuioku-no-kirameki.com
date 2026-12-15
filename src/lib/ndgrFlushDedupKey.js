import { normalizeCommentText } from './commentRecord.js';
import { anonymousNicknameFallback } from './nicoAnonymousDisplay.js';
import { parseArrivalCommentText } from './parseArrivalComment.js';
import { toEpochMs } from './timeAuthority.js';

/**
 * ndgrFlushDedupKey.js — NDGR フラッシュ時の重複排除キーを作る純関数(v0.1.836)。
 *
 * 背景(匿名救済): flushNdgrChatRowsBatch の旧キーは `${commentNo}\t${text}` で commentNo 依存。
 * 匿名(184)コメントは番号が付かないことがあり、番号無し行を救うと旧キーでは別人の同一本文
 * (「w」「888」等)が全部衝突して1件に潰れる=せっかく救った匿名コメントを大量ロストする。
 *
 * 行種で分岐:
 *  - 番号あり → `n:${commentNo}\t${text}`(従来と同値の重複排除=既存挙動不変)。
 *  - 番号無し → `a:${userId}\t${text}\t${vpos}`(同一人物=同一 hashedUserId が 同一本文 を 同一位置
 *    で=真の重複だけ潰す。vpos が違えば別コメントとして残す)。
 *
 * 受理は呼び出し側で別途行う(本関数はキー生成のみ・null を返したら受理不可)。
 * userId も番号も無い行は識別不能なので null(=受理しない)。設計正本=council/anon-comment-rescue-SYNTHESIS.md。
 * 来場通知だけは番号も userId も無い公式の人数まとめなので、本文と取り込み時刻で受理する。
 * 時刻が違えば別の来場。同じ時刻だけをここで1つにする。
 */
/**
 * 来場行の取り込み元と公式メッセージIDを、フラッシュで作り直す行へ残す。
 * @param {object|null|undefined} row
 * @param {object|null|undefined} [prev]
 * @returns {{ arrivalCapture?: 'ndgr'|'dom', ndgrMessageId?: string }}
 */
export function arrivalCaptureExtras(row, prev) {
  const fromRow = /** @type {{ arrivalCapture?: unknown, ndgrMessageId?: unknown }} */ (row || {});
  const fromPrev = /** @type {{ arrivalCapture?: unknown, ndgrMessageId?: unknown }} */ (prev || {});
  const capture = fromRow.arrivalCapture === 'ndgr' || fromRow.arrivalCapture === 'dom'
    ? fromRow.arrivalCapture
    : (fromPrev.arrivalCapture === 'ndgr' || fromPrev.arrivalCapture === 'dom' ? fromPrev.arrivalCapture : '');
  const mid = String(fromRow.ndgrMessageId ?? fromPrev.ndgrMessageId ?? '').trim();
  return {
    ...(capture ? { arrivalCapture: capture } : {}),
    ...(mid ? { ndgrMessageId: mid } : {})
  };
}

/**
 * @param {{ commentNo?: unknown, text: string, userId?: unknown, vpos?: unknown, capturedAt?: unknown }} row
 * @returns {string|null} 重複排除キー。識別子が無い番号無し行は null。
 */
export function ndgrFlushDedupKey(row) {
  if (!row || typeof row !== 'object') return null;
  const no = String(row.commentNo ?? '').trim();
  const text = typeof row.text === 'string' ? row.text : '';
  if (no) return `n:${no}\t${text}`;
  // 番号無し: 識別子(userId=rawUserId||hashedUserId)が無ければ重複排除も受理もできない。
  const uid = String(row.userId ?? '').trim();
  if (!uid) {
    if (!parseArrivalCommentText(text)) return null;
    const cap = toEpochMs(row.capturedAt);
    if (cap > 0) return `v:${text}\t${cap}`;
    return `v:${text}\t0`;
  }
  const vpos =
    row.vpos == null || row.vpos === '' ? '' : String(row.vpos).trim();
  return `a:${uid}\t${text}\t${vpos}`;
}

/**
 * アカウント種別(NDGR field 4)は 0 以上の整数だけ残す。ページから届く行なので型を確かめる。
 * @param {unknown} v
 * @returns {number|null}
 */
function pickAccountStatus(v) {
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : null;
}

/**
 * flushNdgrChatRowsBatch の畳み込み(重複を1行にし、保存に渡す形へ作り直す)。
 * 作り直すときに 184(is184)とアカウント種別(accountStatus)を落としていたので、ここで残す。
 * 保存の形は createCommentEntry と同じ(is184 は true のときだけ、accountStatus は付いているときだけ)。
 * @param {unknown[]} batch
 * @returns {{ commentNo: string, text: string, userId: string|null, nickname?: string, vpos?: number|null, accountStatus?: number, is184?: true, capturedAt?: number, arrivalCapture?: 'ndgr'|'dom', ndgrMessageId?: string }[]}
 */
export function foldNdgrFlushRows(batch) {
  /** @type {Map<string, any>} */
  const byKey = new Map();
  for (const raw of Array.isArray(batch) ? batch : []) {
    if (!raw || typeof raw !== 'object') continue;
    const r = /** @type {any} */ (raw);
    const no = String(r.commentNo ?? '').trim();
    const text = normalizeCommentText(r.text);
    const uid = String(r.userId || '').trim();
    // v0.1.836 匿名(184)救済: 本文必須は維持しつつ、番号無しでも識別子(userId)があれば通す。
    //   重複排除キーは行種で分岐(番号あり=従来と同値・番号無し=識別子+本文+位置)。
    //   識別不能(番号も識別子も無い)行はキー null=受理しない。来場通知だけ本文と時刻で受理する。
    if (!text) continue;
    const capNum = Number(r.capturedAt);
    const hasCap = Number.isFinite(capNum) && capNum > 0;
    const k = ndgrFlushDedupKey({ commentNo: no, text, userId: uid, vpos: r.vpos, capturedAt: hasCap ? capNum : undefined });
    if (!k) continue;
    const nick = String(r.nickname || '').trim();
    const prev = byKey.get(k);
    const mUid = uid || String(prev?.userId || '').trim();
    const mNick = nick || String(prev?.nickname || '').trim();
    const vpos = prev && prev.vpos != null ? prev.vpos : r.vpos;
    const prevCap = Number(prev?.capturedAt);
    const keepCap = Number.isFinite(prevCap) && prevCap > 0 ? prevCap : (hasCap ? capNum : 0);
    const prevStatus = pickAccountStatus(prev?.accountStatus);
    const accountStatus = prevStatus != null ? prevStatus : pickAccountStatus(r.accountStatus);
    const is184 = r.is184 === true || prev?.is184 === true;
    byKey.set(k, {
      commentNo: no,
      text,
      userId: mUid || null,
      ...(mNick ? { nickname: mNick } : {}),
      ...(vpos != null ? { vpos } : {}),
      ...(accountStatus != null ? { accountStatus } : {}),
      ...(is184 ? { is184: true } : {}),
      ...(keepCap > 0 ? { capturedAt: keepCap } : {}),
      ...arrivalCaptureExtras(r, prev)
    });
  }
  return [...byKey.values()].map((r) => {
    const nick = anonymousNicknameFallback(String(r.userId || '').trim(), r.nickname);
    return nick ? { ...r, nickname: nick } : r;
  });
}
