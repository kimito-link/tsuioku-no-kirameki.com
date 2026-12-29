/**
 * v0.1.1740: PC 側の「スマホへ声を送る係」。status.html?publisher=1 の送信の返事が voiceWanted:true の間だけ動く。
 *   新しいコメント → PC と同じ声の割り当てで VOICEVOX 合成 → Ogg Opus → 送信。
 *   VOICEVOX・合成・送信の部品は差し込み(テストで本物を使わない)。どれかが失敗しても、その1件を捨てるだけ。
 *
 * @module phoneVoiceSender
 */
import { createDailyStop } from './dailyStop.js';
import { pickNewVoiceRows } from './phoneVoice.js';
import { resolveVoiceForUser, voiceSpeakerKeyForItem } from './voiceAssignment.js';
import { buildVoiceReadingText } from './voicevoxClient.js';
import { isNegativeHidden } from './negativeVisibility.js';
import { isVoiceItemNgMuted } from './voiceNgMute.js';
import { voicePersonModeForItem } from './voicePersonMode.js';
import { setVoiceSymbolSkip } from './voiceReadingNormalize.js';
import { isUnvoicedVisitNotice } from './visitNoticeVoice.js';

/** 声の一覧(styleIds)を取り直す間隔。VOICEVOX を後から起動しても拾えるように。 */
const STYLE_RETRY_MS = 30_000;

/**
 * v0.1.1743: 声にする順番待ちの上限。PC の会場の読み上げの列(voiceLagBudget の最大8)と同じ。
 *   以前は1回の送信で新着の新しい5件だけを読み、残りは「読んだ」扱いで二度と読まなかった
 *   (実機で3分にコメント約60件・声19本)。今は合成中に来た分も列に残し、溢れたときだけ古い方を捨てる。
 */
export const PHONE_VOICE_BACKLOG_MAX = 8;

/**
 * 失敗を既定値にたたむ(部品の失敗でその1件を捨てるだけにする)。
 * @template T
 * @param {() => Promise<T>} fn
 * @param {T} fallback
 * @returns {Promise<T>}
 */
async function safe(fn, fallback) {
  try {
    return await fn();
  } catch {
    return fallback;
  }
}

/** @param {Uint8Array} u8 */
export function bytesToBase64(u8) {
  let bin = '';
  for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(bin);
}

/**
 * 鏡の行のうち、コメントなのに番号が無い行の数(番号が無いと声にできない)。来場のお知らせは元から読まないので数えない。
 * @param {unknown} rows
 */
function countRowsWithoutNumber(rows) {
  if (!Array.isArray(rows)) return 0;
  let n = 0;
  for (const r of rows) {
    if (!r || typeof r !== 'object' || isUnvoicedVisitNotice(r)) continue;
    if (/** @type {any} */ (r).kind !== 'gift' && !/^\d{1,10}$/.test(String(/** @type {any} */ (r).no ?? ''))) n += 1;
  }
  return n;
}

/**
 * 声の預かり所(phoneVoiceApi.js)の返事。'quota' = きょうの分は終わり。ほかの失敗では止めない。
 * @param {{ status: number, json: any }} a
 * @returns {boolean|'quota'}
 */
export function readVoicePostReply(a) {
  if (a.status === 429 && a.json?.error === 'voice_quota') return 'quota';
  return a.status >= 200 && a.status < 300;
}

/**
 * スマホに見せる読み上げの状態。
 *   'ok' = 声を作れている / 'voicevox_down' = PC の VOICEVOX が起動していない / 'no_encoder' = この Chrome で声を縮められない
 * @typedef {'ok'|'voicevox_down'|'no_encoder'} PhoneVoiceState
 */

/**
 * @param {{
 *   listStyleIds: () => Promise<number[]>,
 *   loadSettings: () => Promise<{ assignments?: unknown, readName?: boolean, ngKeys?: Set<string>, personModes?: Map<string, 'mute'|'first'>, skipSymbols?: unknown }>,
 *   synth: (text: string, voice: { styleId: number, pitchOffset: number, speedOffset: number }) => Promise<ArrayBuffer|null>,
 *   encode: (wav: ArrayBuffer) => Promise<Uint8Array|null>,
 *   post: (clip: { no: string, ogg: string, lv?: string }) => Promise<boolean|'quota'>,
 *   quotaId?: () => string,
 *   now?: () => number
 * }} deps
 */
export function createPhoneVoiceSender(deps) {
  const now = deps.now || (() => Date.now());
  /** @type {Set<string>|null} */
  let seen = null;
  /** @type {import('./commentBeforeOpen.js').OpenState|null} */
  let open = null;
  let liveId = '';
  let busy = false;
  /** 止められた回数。合成しているあいだに増えたら、その1件も送らない。 */
  let stops = 0;
  /** 1日の上限で断られた枠。日付が変わるまで、声を作らず送らない。 */
  const quota = createDailyStop();
  const quotaId = () => String(deps.quotaId?.() ?? '');
  const overQuota = () => quota.isStopped(now(), quotaId());
  /** @type {{ no: string, userId: string, name: string, text: string, lv: string }[]} */
  let pending = [];
  /** @type {number[]} */
  let styleIds = [];
  let styleAt = 0;
  /** @type {PhoneVoiceState|''} */
  let state = '';
  /**
   * v0.1.1746: 声にならなかったコメントがどこで落ちたかを数える(実機で3分にコメント55件・声28本だったため)。
   *   picked=声にする列に入れた / overflow=列が溢れて捨てた / noNumber=最新の鏡でコメント番号が無い行(声にできない)
   *   failed=合成・縮め・送信のどれかで失敗 / sent=送れた / ticks=呼ばれた回数(送信の返事の回数)
   */
  const counts = { ticks: 0, picked: 0, overflow: 0, noNumber: 0, failed: 0, sent: 0, since: now() };

  /**
   * @param {{ wanted: boolean, liveId?: string, rows?: unknown[], rowsLiveId?: string }} a
   *   rowsLiveId = rows を作ったコメント鏡の配信(commentTimelineMirror.liveId)。liveId(送った配信)より先に見る。
   * @returns {Promise<number>} 送れた件数
   */
  async function tick(a) {
    // 欲しがられていない間は覚えたことを忘れる=次に ON にしたとき過去のコメントをまとめて読まない。
    if (!a || !a.wanted) {
      seen = null;
      pending = [];
      state = '';
      stops += 1;
      return 0;
    }
    counts.ticks += 1;
    // 2026-12-23: 配信の切り替わりはコメント鏡の配信で見る。送った配信の印(北極星などの鏡)とコメント鏡は
    //   別々に更新されるので、印だけで見ると、新しい配信のコメントを前の配信の続きとして最大8件読んでいた。
    const lv = String(a.rowsLiveId || a.liveId || '').trim().toLowerCase();
    if (lv !== liveId) {
      liveId = lv;
      seen = null;
      pending = [];
    }
    // 合成中でも新着は列に足す(以前は合成中の回を丸ごと飛ばし、次の回で新しい5件だけ読んでいた)。
    // 溢れはこの下で数えてから捨てる(pickNewVoiceRows の中で黙って切らない)。
    const r = pickNewVoiceRows({ rows: Array.isArray(a.rows) ? a.rows : [], seen, open, now: now(), max: 1000 });
    // 2026-12-23: 覚えるだけの回は、番号付きのコメントが届いた回にする(切り替え直後の空の鏡で済ませると、
    //   次の回に届いた過去のコメントを新着として読んでいた)。
    if (seen || r.seen.size) ({ seen, open } = r);
    // 来場のお知らせは読まない(会場・コメビュと同じ決まり・visitNoticeVoice.js)。既読には入ったので次の回にも拾わない。
    // 2026-12-28: どの番組のコメントかを覚えておく(送るときにサーバーへ伝える・合成中に番組が変わったら送らない)。
    const picks = r.picks.filter((p) => !isUnvoicedVisitNotice(p)).map((p) => ({ ...p, lv: liveId }));
    counts.picked += picks.length;
    counts.noNumber = countRowsWithoutNumber(a.rows);
    const merged = pending.concat(picks);
    counts.overflow += Math.max(0, merged.length - PHONE_VOICE_BACKLOG_MAX);
    pending = merged.slice(-PHONE_VOICE_BACKLOG_MAX);
    if (overQuota()) {
      counts.failed += pending.length;
      pending = [];
    }
    if (busy || !pending.length) return 0;
    busy = true;
    let sent = 0;
    try {
      if (!styleIds.length && now() - styleAt >= STYLE_RETRY_MS) {
        styleAt = now();
        styleIds = await safe(deps.listStyleIds, /** @type {number[]} */ ([]));
      }
      if (!styleIds.length) {
        state = 'voicevox_down';
        counts.failed += pending.length;
        pending = [];
        return 0;
      }
      const settings = (await safe(deps.loadSettings, null)) || {};
      // 2026-12-05 聞き分け: 記号・絵文字の読み方も PC の会場と同じ設定にする。
      setVoiceSymbolSkip(settings.skipSymbols);
      // 合成している間に次の回が列へ足した分も、この回のうちに続けて読む。
      while (pending.length) {
        const p = /** @type {{ no: string, userId: string, name: string, text: string, lv: string }} */ (pending.shift());
        // v0.1.1812: コメビュで NG にした人は声にしない(PC の会場・コメビュと同じ)。
        if (isVoiceItemNgMuted(p, settings.ngKeys)) continue;
        if (isNegativeHidden(p.text)) continue;
        // 2026-12-05 聞き分け: 「読まない」にした人も声にしない(PC の会場・コメビュと同じ)。
        if (voicePersonModeForItem(p, settings.personModes) === 'mute') continue;
        const voice = resolveVoiceForUser(voiceSpeakerKeyForItem(p), settings.assignments, styleIds) // 会場・コメビュと同じ人=同じ声;
        const text = buildVoiceReadingText({ name: settings.readName ? p.name : '', text: p.text });
        // v0.1.1810: 絵文字・記号だけのコメントは読む文字が無い('')。合成に失敗した扱い(=VOICEVOX 停止)にしない。
        if (!text) continue;
        const stopsAtStart = stops;
        const wav = await safe(() => deps.synth(text, voice), null);
        if (!wav) {
          // 合成できない=VOICEVOX が止まった可能性。次の回に声の一覧から確かめ直す。
          counts.failed += 1 + pending.length;
          styleIds = [];
          state = 'voicevox_down';
          pending = [];
          break;
        }
        const ogg = await safe(() => deps.encode(wav), null);
        if (!ogg) {
          counts.failed += 1 + pending.length;
          state = 'no_encoder';
          pending = [];
          break;
        }
        state = 'ok';
        // 2026-12-28: 合成している間に次の番組へ移っていたら、前の番組の声は送らない(スマホで読ませない)。
        if (p.lv !== liveId || stopsAtStart !== stops) continue;
        const clip = { no: p.no, ogg: bytesToBase64(ogg) };
        const slot = quotaId();
        const sentAt = now();
        const r = await safe(() => deps.post(p.lv ? { ...clip, lv: p.lv } : clip), false);
        if (r === true) sent += 1;
        else counts.failed += 1;
        if (r === 'quota') quota.stop(sentAt, slot);
        if (overQuota()) {
          counts.failed += pending.length;
          pending = [];
        }
      }
    } finally {
      busy = false;
    }
    counts.sent += sent;
    return sent;
  }

  return {
    tick,
    /** スマホに見せる状態(まだ1件も試していなければ '')。 */
    state: () => state,
    /** v0.1.1746: 声にならなかったコメントの内訳(スナップショットの phoneVoiceStats で読める)。 */
    stats: () => ({ ...counts, pending: pending.length })
  };
}
