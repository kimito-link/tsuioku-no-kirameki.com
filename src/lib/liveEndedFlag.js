/**
 * 配信終了フラグ。
 *
 * content が watch ページの DOM から「配信終了」を検知したとき、
 * `nls_live_ended_<lv>` に終了時刻を記録する。status / Web版がこれを読み、
 * 「視聴中の配信」に残ったまま更新が止まった終了枠へ ⚠ マークを付けて
 * ノイズと区別する(タブを閉じない限り tabs.query には残るため)。
 *
 * panel_summary(コメント記録の正本)とは独立した小さい別キー。
 *
 * @module liveEndedFlag
 */
import { isBroadcastId } from './broadcastUrl.js';

/** 終了フラグの storage キー接頭辞。 */
export const LIVE_ENDED_PREFIX = 'nls_live_ended_';

/**
 * @param {string} liveId
 * @returns {string}
 */
export function liveEndedStorageKey(liveId) {
  const id = String(liveId || '').trim().toLowerCase();
  return `${LIVE_ENDED_PREFIX}${id}`;
}

/**
 * 番組 ID(lv…)として使える値なら小文字で返す。ch… や不正な値は空文字。
 * @param {unknown} v
 * @returns {string}
 */
function normProgramLv(v) {
  const id = String(v ?? '').trim().toLowerCase();
  return isBroadcastId(id) && !id.startsWith('ch') ? id : '';
}

/**
 * @param {{ liveId?: string, endedAt?: number, elapsedSecAtEnd?: number, programLv?: unknown }} [opts]
 * @returns {{ liveId: string, endedAt: number, elapsedSecAtEnd: number|null, programLv?: string }}
 */
export function buildLiveEndedFlag(opts = {}) {
  const endedAt = Number(opts.endedAt);
  // ★v0.1.1535: 終了した瞬間の経過秒を凍結して持つ。status/Web版はこれを読み、
  //   Date.now()-begin で伸び続ける経過(46時間問題)を止める。begin 不明なら null=従来通り。
  const frozen = Number(opts.elapsedSecAtEnd);
  /** @type {{ liveId: string, endedAt: number, elapsedSecAtEnd: number|null, programLv?: string }} */
  const flag = {
    liveId: String(opts.liveId || '').trim().toLowerCase(),
    endedAt: Number.isFinite(endedAt) && endedAt > 0 ? Math.floor(endedAt) : 0,
    elapsedSecAtEnd: Number.isFinite(frozen) && frozen >= 0 ? Math.floor(frozen) : null
  };
  // 2026-12-14: どの番組(lv…)が終わった印かを持つ。チャンネル放送(ch…)のキーは毎週別の番組を指すので、
  //   これが無いと先週の印と今日の番組を見分けられない(isLiveEndedFlagFromEarlierProgram が読む)。
  const programLv = normProgramLv(opts.programLv);
  if (programLv) flag.programLv = programLv;
  return flag;
}

/**
 * 配信終了を検知したときに storage へ書く印の値を作る。書かない ID(放送 ID でない)なら null。
 *   チャンネル放送(ch…)も lv と同じく印を書く(lv だけだと終了後も「視聴中」と経過時間が伸び続ける)。
 *   キーは liveEndedStorageKey(liveId)。programLv(終わった番組の lv…)が分かれば印に入れる。
 * @param {{ liveId?: unknown, nowMs?: number, programBeginAtMs?: unknown, programLv?: unknown }} [opts]
 * @returns {{ liveId: string, endedAt: number, elapsedSecAtEnd: number|null, programLv?: string }|null}
 */
export function buildLiveEndedFlagOnEnd(opts = {}) {
  const id = String(opts.liveId || '').trim().toLowerCase();
  if (!isBroadcastId(id)) return null;
  const now = Number(opts.nowMs);
  if (!Number.isFinite(now) || now <= 0) return null;
  // ★v0.1.1535: 終了時の経過秒を凍結(begin 既知時のみ)。伸び続ける「配信時間46時間」を止める。
  //   begin 不明は undefined で渡す(null だと Number(null)=0 で「0秒で凍結」になってしまう)。
  const bms = opts.programBeginAtMs;
  const elapsedSecAtEnd =
    typeof bms === 'number' && Number.isFinite(bms) && bms > 0 ? Math.max(0, Math.floor((now - bms) / 1000)) : undefined;
  return buildLiveEndedFlag({ liveId: id, endedAt: now, elapsedSecAtEnd, programLv: opts.programLv });
}

/**
 * @param {unknown} obj
 * @returns {boolean}
 */
export function isLiveEndedFlag(obj) {
  if (!obj || typeof obj !== 'object') return false;
  const o = /** @type {Record<string, unknown>} */ (obj);
  return typeof o.liveId === 'string' && typeof o.endedAt === 'number' && o.endedAt > 0;
}

/**
 * チャンネル放送(ch…)の終了の印が、いま開いている番組より【前の番組】のものか(2026-12-14)。
 *
 * `watch/ch…` はそのチャンネルの【今の】放送を出すので、同じ ch… のキーが毎週別の番組(lv…)を指す。
 * 先週の放送が終わったときの印(nls_live_ended_ch…)が残っていると、今日の放送を開いた瞬間から
 * 状態の画面で「終了」扱いになり、経過時間も先週の値で止まっていた。印の掃除(24h)は
 * 「いま視聴中の配信の印は消さない」ので、毎週見る人ほど印が消えない。
 *
 * - 印に programLv があり、いまの番組の lv と違う → 前の番組(true)。同じ → 今の番組(false)。
 * - 印に programLv が無い(この版より前に書いた印)→ 終了時刻がいまの番組の開始より前なら前の番組。
 * - いまの番組が分からない・印でない値 → false(消さない=従来どおり)。
 * @param {unknown} flag 保存されている印
 * @param {{ programLv?: unknown, programBeginAtMs?: unknown }} [current] いま開いている番組
 * @returns {boolean}
 */
export function isLiveEndedFlagFromEarlierProgram(flag, current = {}) {
  if (!isLiveEndedFlag(flag)) return false;
  const o = /** @type {{ endedAt: number, programLv?: unknown }} */ (flag);
  const curLv = normProgramLv(current?.programLv);
  const flagLv = normProgramLv(o.programLv);
  if (curLv && flagLv) return flagLv !== curLv;
  const begin = Number(current?.programBeginAtMs);
  if (!Number.isFinite(begin) || begin <= 0) return false;
  return o.endedAt < begin;
}

/**
 * 終了の印を書くか。同じ番組の印がもうあれば書かない(書き直すと終了時刻が今の時刻へ動き続ける)。
 * @param {unknown} saved 保存されている印
 * @param {{ programLv?: unknown, programBeginAtMs?: unknown }} current いま終わった番組
 * @returns {boolean}
 */
export function shouldWriteLiveEndedFlag(saved, current) {
  return !isLiveEndedFlag(saved) || isLiveEndedFlagFromEarlierProgram(saved, current);
}
