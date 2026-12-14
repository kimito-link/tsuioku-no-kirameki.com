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
 * @param {{ liveId?: string, endedAt?: number, elapsedSecAtEnd?: number }} [opts]
 * @returns {{ liveId: string, endedAt: number, elapsedSecAtEnd: number|null }}
 */
export function buildLiveEndedFlag(opts = {}) {
  const endedAt = Number(opts.endedAt);
  // ★v0.1.1535: 終了した瞬間の経過秒を凍結して持つ。status/Web版はこれを読み、
  //   Date.now()-begin で伸び続ける経過(46時間問題)を止める。begin 不明なら null=従来通り。
  const frozen = Number(opts.elapsedSecAtEnd);
  return {
    liveId: String(opts.liveId || '').trim().toLowerCase(),
    endedAt: Number.isFinite(endedAt) && endedAt > 0 ? Math.floor(endedAt) : 0,
    elapsedSecAtEnd: Number.isFinite(frozen) && frozen >= 0 ? Math.floor(frozen) : null
  };
}

/**
 * 配信終了を検知したときに storage へ書く印の値を作る。書かない ID(放送 ID でない)なら null。
 *   チャンネル放送(ch…)も lv と同じく印を書く(lv だけだと終了後も「視聴中」と経過時間が伸び続ける)。
 *   キーは liveEndedStorageKey(liveId)。
 * @param {{ liveId?: unknown, nowMs?: number, programBeginAtMs?: unknown }} [opts]
 * @returns {{ liveId: string, endedAt: number, elapsedSecAtEnd: number|null }|null}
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
  return buildLiveEndedFlag({ liveId: id, endedAt: now, elapsedSecAtEnd });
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
