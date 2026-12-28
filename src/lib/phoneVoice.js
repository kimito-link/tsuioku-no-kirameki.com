/**
 * v0.1.1740: スマホの読み上げ(PC の VOICEVOX の声を届ける)の決まりごと(純関数)。
 *   サーバー(api/status.js)・PC(status-entry.js)・スマホ(app/live-view-voice.js)が同じ値を使う。
 *   計画: /mnt/project-files/smartphone/plan-5-phone-voice.md
 *
 * ■ 流れ
 *   スマホで 🗣 を ON → 声を取りに行く(action=voice)こと自体が「声がほしい」目印(30秒)。
 *   PC は送信の返事 voiceWanted:true の間だけ、新しいコメントを VOICEVOX で声にして送る。
 *   サーバーは最新20件を2分だけ預かる。スマホは「この番号より後」を受け取って順に鳴らす。
 *
 * @module phoneVoice
 */

import { VOICE_BACKLOG_NO_MARGIN, advanceOpenState, isOldComment, isWrittenBeforeOpen } from './commentBeforeOpen.js';

/** 声を預かる時間(秒)。読み上げは「いま」のためのもの=長く残さない。 */
export const PHONE_VOICE_TTL_SEC = 120;
/** 預かる件数(新しい順)。スマホは5秒ごとに取りに来るので20件あれば取りこぼさない。 */
export const PHONE_VOICE_KEEP = 20;
/** 1件の大きさの上限(base64 の文字数・約64KB)。ふつうのコメントは 3〜10KB。 */
export const PHONE_VOICE_MAX_B64 = 88_000;
/** 「声がほしい」目印の寿命(秒)。スマホは取りに来るたびに置き直す。 */
export const VOICE_WANT_TTL_SEC = 30;
/** 鍵ごとの1日の声の送信上限(スマホの更新とは別枠)。1件約8KB×3,000=約24MB/日。 */
export const DEFAULT_PHONE_VOICE_DAILY_LIMIT = 3_000;
/** スマホで溜めておく上限(これより溜まったら古い方を捨てる=遅れて読むより、いまを読む)。 */
export const PHONE_VOICE_QUEUE_MAX = 5;

const NO_RE = /^\d{1,10}$/;
const B64_RE = /^[A-Za-z0-9+/]+={0,2}$/;

/** Redis のキー名。 */
export const phoneVoiceKeys = {
  /** @param {string} token */
  list: (token) => `voice:list:${token}`,
  /** @param {string} token */
  want: (token) => `voice:want:${token}`,
  /** @param {string} id @param {string} day YYYYMMDD */
  quota: (id, day) => `quota:voice:${id}:${day}`
};

/**
 * PC から届いた声1件を確かめる。
 * @param {unknown} body
 * @returns {{ no: string, b64: string }|null}
 */
export function validateVoiceClip(body) {
  const b = body && typeof body === 'object' ? /** @type {Record<string, unknown>} */ (body) : null;
  if (!b) return null;
  const no = String(b.no ?? '');
  const b64 = typeof b.ogg === 'string' ? b.ogg : '';
  if (!NO_RE.test(no) || !b64 || b64.length > PHONE_VOICE_MAX_B64 || !B64_RE.test(b64)) return null;
  return { no, b64 };
}

/** 番組の印(lv…・ch… など)。英数字と _ . : - だけ・64文字まで。 */
const LIVE_ID_RE = /^[a-z0-9_.:-]{1,64}$/;

/**
 * 2026-12-28: 声に付いてきた番組の印をそろえる(小文字)。無い・形が違うなら ''(=番組なし。声そのものは受ける)。
 * @param {unknown} v
 * @returns {string}
 */
export function normalizeVoiceLiveId(v) {
  if (typeof v !== 'string') return '';
  const s = v.trim().toLowerCase();
  return LIVE_ID_RE.test(s) ? s : '';
}

/**
 * 預かっている声(Redis のリスト・新しい順の JSON 文字列)から、after より後の番号を古い順に返す。
 *   壊れた1件は捨てて残りを返す。
 *   2026-12-28: 声の列はトークンごとに1本で、番組の区別が無かった(PC が次の番組へ移ると前の番組の声が混ざる)。
 *     いちばん新しい声に番組の印があれば、その番組(スマホが lv を言えばその番組)の声だけを返す。
 *     いちばん新しい声に印が無い(印を付けない古い拡張が送っている)なら、今までどおり番組で分けない。
 * @param {unknown} raw LRANGE の結果
 * @param {unknown} after スマホが最後に受け取った番号('' なら全部)
 * @param {unknown} [lv] スマホが映している番組(言わなければ '')
 * @returns {{ no: string, ogg: string }[]}
 */
export function pickVoiceClipsAfter(raw, after, lv) {
  const list = Array.isArray(raw) ? raw : [];
  const a = NO_RE.test(String(after ?? '')) ? Number(after) : -1;
  /** @type {{ no: string, b64: string, lv: string }[]} */
  const clips = [];
  for (const item of list) {
    let v = null;
    try { v = JSON.parse(String(item)); } catch { v = null; }
    const clip = validateVoiceClip(v);
    if (clip) clips.push({ ...clip, lv: normalizeVoiceLiveId(v.lv) });
  }
  const newestLv = clips.length ? clips[0].lv : '';
  const only = newestLv ? normalizeVoiceLiveId(lv) || newestLv : '';
  /** @type {{ no: string, ogg: string }[]} */
  const out = [];
  const seen = new Set();
  for (const clip of clips) {
    if ((only && clip.lv !== only) || Number(clip.no) <= a || seen.has(clip.no)) continue;
    seen.add(clip.no);
    out.push({ no: clip.no, ogg: clip.b64 });
  }
  return out.sort((x, y) => Number(x.no) - Number(y.no));
}

/**
 * PC 側: コメント鏡の行から、まだ声にしていない新しいコメントを選ぶ(古い順)。
 *   ★最初の1回は覚えるだけ(スマホで ON にした瞬間に、過去のコメントをまとめて読まない)。
 *   ★番号の無い行・ギフト・本文の無い行は読まない。1回に読むのは新しい方から最大 max 件。
 *   ★ON にしたあとで届いた過去のコメントも読まない(会場・コメビュと同じ決まり)。
 * @param {{ rows: any[], seen: Set<string>|null, open?: import('./commentBeforeOpen.js').OpenState|null, now?: number, max?: number }} a
 *   open=前回の返り値の open / now=今の時刻
 * @returns {{ picks: { no: string, userId: string, name: string, text: string }[], seen: Set<string>, open: import('./commentBeforeOpen.js').OpenState }}
 */
export function pickNewVoiceRows(a) {
  const rows = Array.isArray(a && a.rows) ? a.rows : [];
  const first = !(a && a.seen instanceof Set);
  const seen = first ? new Set() : new Set(a.seen);
  const max = Number(a && a.max) > 0 ? Math.floor(Number(a.max)) : PHONE_VOICE_QUEUE_MAX;
  const now = Number(a && a.now) || 0;
  const open = advanceOpenState(first ? null : a.open, rows.filter((row) => row && row.kind !== 'gift'), now);
  /** @type {{ no: string, userId: string, name: string, text: string }[]} */
  const picks = [];
  for (const row of rows) {
    if (!row || typeof row !== 'object' || row.kind === 'gift') continue;
    const no = String(row.no ?? '');
    const text = String(row.text ?? '').trim();
    if (!NO_RE.test(no) || !text || seen.has(no)) continue;
    seen.add(no);
    if (first || isOldComment(row, Number(a.open?.hiNo) || 0, VOICE_BACKLOG_NO_MARGIN)) continue;
    if (Number(row.at) > 0 && isWrittenBeforeOpen(row, open, now)) continue;
    picks.push({ no, userId: String(row.userId ?? ''), name: String(row.name ?? ''), text });
  }
  while (seen.size > 400) seen.delete(/** @type {string} */ (seen.values().next().value));
  return { picks: picks.slice(-max), seen, open };
}

/**
 * スマホ側: 鳴らす順番の列に新しい声を足す(番号の重複は足さない・溜まりすぎたら古い方を捨てる)。
 * @param {{ no: string }[]} queue
 * @param {{ no: string }[]} incoming
 * @param {number} [max]
 */
export function enqueuePhoneVoice(queue, incoming, max = PHONE_VOICE_QUEUE_MAX) {
  const have = new Set(queue.map((c) => c.no));
  const next = queue.slice();
  for (const c of incoming) {
    if (!c || have.has(c.no)) continue;
    have.add(c.no);
    next.push(c);
  }
  return next.slice(-max);
}

/**
 * v0.1.1745: 読み上げ中は「最新コメント」欄に、いま声で読んでいるコメントを出す(声と画面をそろえる)。
 *   番号が鏡の行に無い(鏡から流れ落ちた・番号なし)なら null=呼び出し側は従来の選び方に戻る。
 * @param {any[]} rows 鏡の行(古→新)
 * @param {string} spokenNo いま鳴っている声のコメント番号('' なら鳴っていない)
 * @returns {any|null}
 */
export function pickSpokenTickerRow(rows, spokenNo) {
  const no = String(spokenNo ?? '');
  if (!NO_RE.test(no) || !Array.isArray(rows)) return null;
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const r = rows[i];
    if (r && typeof r === 'object' && r.kind !== 'gift' && String(r.no ?? '') === no) return r;
  }
  return null;
}
