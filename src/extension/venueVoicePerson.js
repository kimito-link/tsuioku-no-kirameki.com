import { createVoicePersonSelect } from './voicePersonSelect.js';
/**
 * venueVoicePerson.js — 会場の発言パネル(席のアイコンを押すと開く)の「この人の読み上げ ふつう/読まない/先に読む」。
 *
 * 2026-12-05 りんく「読み上げの聞き分け」。決まり(保存の形・人の見分け方)は src/lib/voicePersonMode.js。
 *   今の値は読み上げ(VoicePlayer)が持っている表(storage の変化で追従)から出す=パネルを開くたびの読み込みを増やさない。
 *   押したら storage に1回書く。会場・コメビュ・スマホの声は storage の変化を見て次の1件から効かせる。
 *   venueBar.js は行数の上限があるので、見た目(CSS)と押したときの処理はここに置く。
 */
import {
  KEY_VOICE_PERSON_MODES,
  setVoicePersonMode,
  voicePersonModeControlHtml,
  voicePersonModeForItem,
  voicePersonModeMap
} from '../lib/voicePersonMode.js';
import { escapeHtml } from '../lib/htmlText.js';
import { safeStorageLocalGet, safeStorageLocalSet } from '../lib/safeStorageLocal.js';

export const VENUE_VOICE_PERSON_CSS = `
  /* 2026-12-05 聞き分け: 発言パネルの「この人の読み上げ ふつう/読まない/先に読む」。 */
  .nlsb-voice-person {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
    padding: 6px 10px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    font-size: 12px;
  }
  .nlsb-voice-person__label { opacity: 0.8; margin-right: 2px; }
  .nlsb-voice-person__btn {
    border: 1px solid rgba(255, 255, 255, 0.25);
    background: transparent;
    color: inherit;
    border-radius: 999px;
    padding: 3px 10px;
    font: inherit;
    cursor: pointer;
  }
  .nlsb-voice-person__btn:hover { background: rgba(255, 255, 255, 0.08); }
  .nlsb-voice-person__btn.is-on { background: #fbbf24; border-color: #fbbf24; color: #1f2937; font-weight: 700; }
  .nlsb-voice-person__btn[data-voice-person-mode="mute"].is-on { background: #9ca3af; border-color: #9ca3af; }
`;

/**
 * @param {{
 *   panel: HTMLElement,
 *   getPlayer: () => any,
 *   storageGet: (key: string) => Promise<Record<string, unknown>|null|undefined>,
 *   storageSet: (items: Record<string, unknown>) => Promise<unknown>,
 *   voiceSelectDeps?: Parameters<typeof createVoicePersonSelect>[1],
 *   escapeHtml: (s: string) => string
 * }} deps
 * @returns {{ setWho: (uid: string, name: string) => void, html: () => string }}
 */
export function wireVenueVoicePerson(deps) {
  let who = { uid: '', name: '' };
  let renderSerial = 0;
  const html = () => {
    /** @type {Map<string, 'mute'|'first'>|null} */
    let modes = null;
    try { modes = deps.getPlayer()?.personModes || null; } catch { /* 読み上げの用意前でも「ふつう」で出す */ }
    const target = { userId: who.uid, nickname: who.name };
    const serial = ++renderSerial;
    queueMicrotask(() => {
      if (serial !== renderSerial) return;
      const slot = deps.panel.querySelector('[data-voice-select-slot]');
      if (slot) slot.replaceWith(createVoicePersonSelect(target, deps.voiceSelectDeps));
    });
    return voicePersonModeControlHtml(voicePersonModeForItem(target, modes), deps.escapeHtml).replace('</div>', '<span data-voice-select-slot></span></div>');
  };
  deps.panel.addEventListener('click', (e) => {
    const btn = /** @type {HTMLElement|null} */ (/** @type {any} */ (e.target)?.closest?.('[data-voice-person-mode]'));
    if (!btn) return;
    e.preventDefault();
    const mode = String(btn.getAttribute('data-voice-person-mode') || 'normal');
    const target = { userId: who.uid, name: who.name };
    void Promise.resolve(deps.storageGet(KEY_VOICE_PERSON_MODES)).then((bag) => {
      const next = setVoicePersonMode(bag?.[KEY_VOICE_PERSON_MODES], target, mode);
      if (!next.key) return;
      try { const p = deps.getPlayer(); if (p) p.personModes = voicePersonModeMap(next.value); } catch { /* 読み上げが無くても保存はする */ }
      const box = deps.panel.querySelector('.nlsb-voice-person');
      if (box) box.outerHTML = html();
      if (next.changed) void Promise.resolve(deps.storageSet({ [KEY_VOICE_PERSON_MODES]: next.value })).catch(() => {});
    }).catch(() => {});
  });
  return {
    setWho: (uid, name) => { who = { uid: String(uid || '').trim(), name: String(name || '').trim() }; },
    html
  };
}

/** @type {WeakMap<HTMLElement, ReturnType<typeof wireVenueVoicePerson>>} */
const wiredPanels = new WeakMap();

/**
 * 発言パネルに入れる「この人の読み上げ」の HTML。初めて呼ばれたパネルには押したときの処理を1回だけ付ける。
 * @param {HTMLElement} panel
 * @param {string} uid
 * @param {string} name
 * @param {() => any} getPlayer 会場の VoicePlayer
 * @returns {string}
 */
export function venueVoicePersonHtml(panel, uid, name, getPlayer) {
  let w = wiredPanels.get(panel);
  if (!w) {
    w = wireVenueVoicePerson({ panel, getPlayer, storageGet: safeStorageLocalGet, storageSet: safeStorageLocalSet, escapeHtml });
    wiredPanels.set(panel, w);
    // 見た目は会場の CSS と同じ場所(影の中なら影の中・無ければ head)に1回だけ足す(venueBar.js の行数を増やさない)。
    try {
      const root = /** @type {any} */ (panel.getRootNode?.());
      const host = root && root !== panel.ownerDocument && typeof root.appendChild === 'function' ? root : panel.ownerDocument?.head;
      if (host && !host.querySelector?.('style[data-nlsb-voice-person]')) {
        const style = panel.ownerDocument.createElement('style');
        style.setAttribute('data-nlsb-voice-person', '1');
        style.textContent = VENUE_VOICE_PERSON_CSS;
        host.appendChild(style);
      }
    } catch { /* 見た目が付かなくてもボタンは押せる */ }
  }
  w.setWho(uid, name);
  return w.html();
}
