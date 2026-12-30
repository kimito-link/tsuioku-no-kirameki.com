import { KEY_VOICE_PERSON_MODES, setVoicePersonMode } from '../lib/voicePersonMode.js';

/**
 * 「この人の読み上げ」を1人分だけ変えて保存する。
 * 表は全員分をまとめて書き戻すので、読めなかったときは書かずに失敗を返す(空とみなすと他の人の設定が消える)。
 * @param {{ userId?: unknown, name?: unknown }} who
 * @param {string} mode
 * @param {{ storageGet?: (key: string) => Promise<any>, storageSet?: (items: Record<string, unknown>) => Promise<unknown> }} [deps]
 */
export async function saveVoicePersonMode(who, mode, deps = {}) {
  const storageGet = deps.storageGet || ((key) => chrome.storage.local.get(key));
  const storageSet = deps.storageSet || ((items) => chrome.storage.local.set(items));
  const bag = await storageGet(KEY_VOICE_PERSON_MODES);
  const next = setVoicePersonMode(bag?.[KEY_VOICE_PERSON_MODES], who, mode);
  if (next.key && next.changed) await storageSet({ [KEY_VOICE_PERSON_MODES]: next.value });
  return next;
}

/** @param {Element|null|undefined} box 「この人の読み上げ」の枠 */
export function showVoicePersonSaveFailed(box) {
  if (!box || box.querySelector('[data-voice-save-failed]')) return;
  const note = box.ownerDocument.createElement('span');
  note.setAttribute('data-voice-save-failed', '');
  note.textContent = '保存できませんでした。もう一度押してください';
  box.append(note);
}
