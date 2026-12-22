// recordingConsentUi.js — 記録の説明と「同意して始める」ボタン。はじめにページと横の欄が同じものを出す。
import { RECORDING_CONSENT_TEXT } from '../lib/recordingConsent.js';
import { KEY_RECORDING_CONSENT } from '../lib/storageKeys.js';

const PRIVACY_URL = 'https://tsuioku-no-kirameki.com/privacy.html';

/**
 * 状態に合わせて box の中身を描く。案内が要らない状態なら隠す。
 * @param {HTMLElement} box
 * @param {unknown} state
 * @param {() => void} onAgree
 */
export function renderRecordingConsent(box, state, onAgree) {
  const text = state === 'pending' || state === 'notice' ? RECORDING_CONSENT_TEXT[state] : null;
  box.hidden = !text;
  if (!text) return box.replaceChildren();
  const doc = box.ownerDocument;
  const make = (/** @type {string} */ tag, /** @type {string} */ content) => Object.assign(doc.createElement(tag), { textContent: content });
  const button = make('button', text.button);
  button.addEventListener('click', onAgree);
  const link = Object.assign(doc.createElement('a'), { textContent: 'プライバシーポリシー', href: PRIVACY_URL, target: '_blank', rel: 'noopener noreferrer' });
  const actions = doc.createElement('div');
  actions.append(button, link);
  box.replaceChildren(make('h2', text.title), ...text.body.map((t) => make('p', t)), actions);
}

/**
 * @param {HTMLElement|null} box
 * @param {{ storage?: any, onAgreed?: () => void }} [opts]
 */
export async function mountRecordingConsent(box, { storage = globalThis.chrome?.storage, onAgreed } = {}) {
  if (!box || !storage?.local) return;
  const agree = () => { void storage.local.set({ [KEY_RECORDING_CONSENT]: 'agreed' }); };
  storage.onChanged.addListener((/** @type {any} */ changes, /** @type {string} */ area) => {
    const change = area === 'local' && changes[KEY_RECORDING_CONSENT];
    if (!change) return;
    renderRecordingConsent(box, change.newValue, agree);
    if (change.oldValue === 'pending' && change.newValue === 'agreed') onAgreed?.();
  });
  const bag = await storage.local.get(KEY_RECORDING_CONSENT);
  renderRecordingConsent(box, bag[KEY_RECORDING_CONSENT], agree);
}
