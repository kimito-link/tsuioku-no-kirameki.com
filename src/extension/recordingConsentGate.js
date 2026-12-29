/* global NL_YT_MERGED */
// recordingConsentGate.js — 記録のスイッチを見ない控え(動画のカード・フォロワー数・顔)を書く所が、書く前に同意を確かめる(lib/recordingConsent.js)。
//   動画・録画のコメントを記録の箱へ控える所は、同意と横の欄の「記録を ON / OFF」の両方をここで確かめる。
import { KEY_RECORDING, KEY_RECORDING_CONSENT, isRecordingEnabled } from '../lib/storageKeys.js';
import { ytRecordingStorageKey } from '../lib/youtube/ytRecordingSetting.js';

/** 同意がまだか。 @param {(key: string) => Promise<Record<string, unknown>>} [get] */
export async function isRecordingConsentPending(get = (key) => chrome.storage.local.get(key)) {
  const bag = await get(KEY_RECORDING_CONSENT);
  return bag?.[KEY_RECORDING_CONSENT] === 'pending';
}

/** 本体に同梱した他サービス版か(ニコ生の横の欄とは記録のスイッチの置き場が違う) */
const YT_MERGED = typeof NL_YT_MERGED !== 'undefined' && NL_YT_MERGED === true;

/**
 * 動画・録画のコメントを記録してよいか。
 *   同意がまだなら記録しない。横の欄の記録のスイッチが OFF なら記録しない(ライブの保存と同じ判定)。
 *   ニコニコ動画はニコ生の横の欄のスイッチ(nls_recording_enabled)、ほかのサービスは他サービス版の横の欄のスイッチを見る。
 *   スイッチを読めなかったときは ON に倒す(readYtRecordingEnabled と同じ)。
 * @param {string} platform 動画のサービス('niconico' など)
 * @param {(keys: string[]) => Promise<Record<string, unknown>>} [get]
 */
export async function isVideoRecordingAllowed(platform, get = (keys) => chrome.storage.local.get(keys)) {
  const switchKey = platform === 'niconico' ? KEY_RECORDING : ytRecordingStorageKey(YT_MERGED);
  try {
    const bag = await get([KEY_RECORDING_CONSENT, switchKey]);
    if (bag?.[KEY_RECORDING_CONSENT] === 'pending') return false;
    return isRecordingEnabled(bag?.[switchKey]);
  } catch {
    return true;
  }
}
