// recordingConsentUi.js — 記録の説明と「同意して始める」ボタン。はじめにページと横の欄が同じものを出す。
import { RECORDING_CONSENT_TEXT, RECORDING_KEYS, recordingConsentAgreeItems } from '../lib/recordingConsent.js';
import { KEY_RECORDING_CONSENT } from '../lib/storageKeys.js';

/** 配信ページの中に出すときの見た目(.nlsb-consent)。拡張の画面は popup.html と welcome.html が持つ。 */
export const PAGE_CONSENT_CSS = `
.nlsb-consent{box-sizing:border-box;max-width:560px;padding:12px 14px;border-radius:12px;background:#fff;color:#2b2b38;font:13px/1.6 system-ui,sans-serif;text-align:left}
.nlsb-consent[hidden]{display:none}
.nlsb-consent h2{margin:0 0 4px;font-size:15px;color:#d6336c}
.nlsb-consent p{margin:0 0 6px}
.nlsb-consent div{display:flex;flex-wrap:wrap;align-items:center;gap:12px}
.nlsb-consent div button{padding:8px 18px;border:0;border-radius:999px;background:#d6336c;color:#fff;font:inherit;font-weight:700;cursor:pointer}
.nlsb-consent a{color:#0b6aa8}
`;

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

/** 「同意して始める」を押した。同意待ちなら、同意済みと両方のスイッチ ON を同じ1回で書く。 @param {any} storage */
export async function agreeToRecording(storage) {
  const items = await recordingConsentAgreeItems((keys) => storage.local.get(keys));
  if (!items) return;
  // 他サービス版の保存はキーを仕切るので、ボタンで両方 ON にするときだけ本来のキーへ書く
  const both = storage.local[Symbol.for('nls.agreeRecordingBoth')];
  if (typeof both === 'function' && RECORDING_KEYS.every((k) => items[k] === true)) {
    await both();
    return;
  }
  await storage.local.set(items);
}

/**
 * @param {HTMLElement|null} box
 * @param {{ storage?: any, onAgreed?: () => void }} [opts]
 */
export async function mountRecordingConsent(box, { storage = globalThis.chrome?.storage, onAgreed } = {}) {
  if (!box || !storage?.local) return;
  const agree = () => agreeToRecording(storage);
  storage.onChanged.addListener((/** @type {any} */ changes, /** @type {string} */ area) => {
    const change = area === 'local' && changes[KEY_RECORDING_CONSENT];
    if (!change) return;
    renderRecordingConsent(box, change.newValue, agree);
    if (change.oldValue === 'pending' && change.newValue === 'agreed') onAgreed?.();
  });
  const bag = await storage.local.get(KEY_RECORDING_CONSENT);
  renderRecordingConsent(box, bag[KEY_RECORDING_CONSENT], agree);
}
