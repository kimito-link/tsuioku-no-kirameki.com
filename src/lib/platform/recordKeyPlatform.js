/**
 * recordKeyPlatform.js — 記録の鍵(配信キー・録画の鍵) → サービス。横の欄が「いまどのサービスの記録を見せているか」を決める正本。
 *
 * ■ なぜ要るか(2026-12-09 PC 実測・Twitch 録画を再読み込みすると横の欄に「同時視聴者数」)
 *   配信キー(tw.<login>.<id> など)は platformOfStreamKey で分かるが、録画の鍵(twvod:<id>・kkvod:… など・v0.1.2280〜)は分からない。
 *   分からない鍵は「YouTube」として扱われ、Twitch の録画の横の欄に YouTube の見出し(同時視聴者数)と YouTube の札が付いていた。
 *   録画の鍵の形は vodWatchUrl.js の vodIdentityFromPageKey が正本なので、ここで両方を見る。
 */
import { STREAM_PLATFORMS, platformOfStreamKey } from './streamPlatform.js';
import { vodIdentityFromPageKey } from '../videoWatch/vodWatchUrl.js';

/**
 * @param {unknown} key 記録の鍵(配信キー・録画の鍵・YouTube の動画 ID)
 * @returns {(typeof STREAM_PLATFORMS)[keyof typeof STREAM_PLATFORMS] | null} YouTube の動画 ID・分からない鍵は null(呼び出し側の YouTube 扱いのまま)
 */
export function platformOfRecordKey(key) {
  const live = platformOfStreamKey(key);
  if (live) return live;
  const id = vodIdentityFromPageKey(key)?.platform || '';
  return id && Object.prototype.hasOwnProperty.call(STREAM_PLATFORMS, id)
    ? STREAM_PLATFORMS[/** @type {keyof typeof STREAM_PLATFORMS} */ (id)]
    : null;
}
