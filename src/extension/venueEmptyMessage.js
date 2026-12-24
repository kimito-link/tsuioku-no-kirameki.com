// venueEmptyMessage.js — 会場にまだ誰もいないときの案内。同意がまだなら、その場で「同意して始める」を出す。
//   記録が止まっている理由が書かれていないと、初めての人には壊れているように見える(2026-12-24)。
import { KEY_RECORDING, KEY_RECORDING_CONSENT } from '../lib/storageKeys.js';
import { renderRecordingConsent, agreeToRecording } from './recordingConsentUi.js';

/**
 * 同意の前は記録の説明(recordingConsentUi.js)だけを出す。
 * @param {unknown} consent
 * @param {unknown} recording
 */
export function venueEmptyText(consent, recording) {
  if (consent === 'pending') return '';
  if (recording === false) return 'コメントの記録を止めています。横の欄の「詳細設定」を開くと、先頭のスイッチで再開できます。';
  return 'コメントした人が、ここに並びます';
}

/**
 * @param {Document} doc
 * @param {any} [storage]
 * @returns {HTMLElement}
 */
export function createVenueEmptyMessage(doc, storage = globalThis.chrome?.storage) {
  const el = doc.createElement('div');
  el.className = 'nlsb-empty-message';
  const text = doc.createElement('p');
  const box = doc.createElement('section');
  box.className = 'nlsb-consent';
  el.append(text, box);
  /** @type {Record<string, unknown>} */
  const state = {};
  const paint = () => {
    // 記録していないときは、待ってもコメントは出ない(venueLoadingSign.js が見る)
    el.dataset.paused = String(state[KEY_RECORDING_CONSENT] === 'pending' || state[KEY_RECORDING] === false);
    text.textContent = venueEmptyText(state[KEY_RECORDING_CONSENT], state[KEY_RECORDING]);
    renderRecordingConsent(box, state[KEY_RECORDING_CONSENT] === 'pending' ? 'pending' : null, () => agreeToRecording(storage));
  };
  paint();
  const keys = [KEY_RECORDING_CONSENT, KEY_RECORDING];
  storage?.onChanged?.addListener((/** @type {any} */ changes, /** @type {string} */ area) => {
    if (area !== 'local' || !keys.some((k) => changes[k])) return;
    for (const k of keys) if (changes[k]) state[k] = changes[k].newValue;
    paint();
  });
  storage?.local?.get(keys)?.then((/** @type {any} */ bag) => { Object.assign(state, bag); paint(); }, () => {});
  return el;
}
