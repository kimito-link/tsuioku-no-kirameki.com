/* global NL_YT_MERGED */
// recordingConsentGate.js — 記録のスイッチを見ない控え(動画のカード・フォロワー数・顔)を書く所が、書く前に同意を確かめる(lib/recordingConsent.js)。
//   動画・録画のコメントを記録の箱へ控える所は、同意と横の欄の「記録を ON / OFF」の両方をここで確かめる。
import { KEY_RECORDING, KEY_RECORDING_CONSENT, isRecordingEnabled } from '../lib/storageKeys.js';
import { ytRecordingStorageKey } from '../lib/youtube/ytRecordingSetting.js';
import { STORAGE_MIRROR_WAIT_MS } from '../lib/storageMirror.js';

/** 同意がまだか。 @param {(key: string) => Promise<Record<string, unknown>>} [get] */
export async function isRecordingConsentPending(get = (key) => chrome.storage.local.get(key)) {
  let bag;
  try {
    bag = await get(KEY_RECORDING_CONSENT);
  } catch {
    return true; // 読めなかったときは同意待ちとして扱い、書かない
  }
  if (!bag || typeof bag !== 'object') return true;
  return !isRecordingConsentSettled(bag[KEY_RECORDING_CONSENT]);
}

/** 同意待ちから、通信してよい状態になった変更か。 @param {Record<string, any>} changes */
export function recordingConsentBecameSettled(changes) {
  const c = changes?.[KEY_RECORDING_CONSENT];
  return !!c && !isRecordingConsentSettled(c.oldValue) && isRecordingConsentSettled(c.newValue);
}

/** @param {() => void} fn */
export function onRecordingConsentSettled(fn) {
  try {
    chrome?.storage?.onChanged?.addListener((/** @type {any} */ changes, /** @type {string} */ area) => {
      if (area === 'local' && recordingConsentBecameSettled(changes)) fn();
    });
  } catch {
    /* 拡張の外で開いた画面など */
  }
}

/**
 * 同意が済んでいる(または案内の対象でない)値か。
 *   'agreed'・'notice'・未設定(開発版や、同意の案内より前から使っている人)だけを済んだ側にする。
 *   'pending' と、知らない値(壊れた値・新しい版が入れた値)は済んでいない側にする。
 * @param {unknown} value
 */
export function isRecordingConsentSettled(value) {
  return value === undefined || value === 'agreed' || value === 'notice';
}

/** 本体に同梱した他サービス版か(ニコ生の横の欄とは記録のスイッチの置き場が違う) */
// @ts-ignore -- 他サービス版のビルドだけ esbuild の define で入る(型の上では無い名前)
const YT_MERGED = typeof NL_YT_MERGED !== 'undefined' && NL_YT_MERGED === true;

/**
 * 動画・録画のコメントを記録してよいか。
 *   同意がまだなら記録しない。横の欄の記録のスイッチが OFF なら記録しない(ライブの保存と同じ判定)。
 *   ニコニコ動画はニコ生の横の欄のスイッチ(nls_recording_enabled)、ほかのサービスは他サービス版の横の欄のスイッチを見る。
 *   スイッチを読めなかった・読み出しが失敗したときは記録しない側に倒す(返ってこないときと同じ)。
 * @param {string} platform 動画のサービス('niconico' など)
 * @param {(keys: string[]) => Promise<Record<string, unknown>>} [get]
 */
export async function isVideoRecordingAllowed(platform, get = (keys) => chrome.storage.local.get(keys)) {
  const switchKey = platform === 'niconico' ? KEY_RECORDING : ytRecordingStorageKey(YT_MERGED);
  try {
    // 読み出しが返ってこないときも、控えの順番待ちを止めない(storageMirror.js と同じ待ち時間)
    const TIMED_OUT = Symbol('timed-out');
    /** @type {ReturnType<typeof setTimeout> | undefined} */
    let timer;
    const bag = /** @type {any} */ (await Promise.race([
      Promise.resolve().then(() => get([KEY_RECORDING_CONSENT, switchKey])),
      new Promise((resolve) => { timer = setTimeout(() => resolve(TIMED_OUT), STORAGE_MIRROR_WAIT_MS); }),
    ]).finally(() => clearTimeout(timer)));
    // 返ってこないときは控えない(OFF かどうか分からないまま書かない)
    if (bag === TIMED_OUT) return false;
    if (!bag || typeof bag !== 'object') return false;
    if (!isRecordingConsentSettled(bag[KEY_RECORDING_CONSENT])) return false;
    return isRecordingEnabled(bag?.[switchKey]);
  } catch {
    // 読めなかったときは控えない(同意の前か・OFF かどうか分からないまま書かない)。返ってこないときと同じ側に倒す
    return false;
  }
}
