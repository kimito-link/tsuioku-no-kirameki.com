// wireEmotionColorControls.js — 場の空気の欄で、言葉の色をこのPCだけに覚える。
import { bindEmotionColorOverrideStorage } from '../emotionColorOverrideBind.js';
import {
  KEY_EMOTION_COLOR_OVERRIDE,
  forgetEmotionColor,
  normalizeEmotionColorOverrides,
  rememberEmotionColor,
} from '../../lib/emotionColorOverride.js';

/** @param {string} kind */
function kindLabel(kind) {
  if (kind === 'cheer') return '赤';
  if (kind === 'plain') return '灰';
  if (kind === 'harsh') return '青';
  return '';
}

/**
 * @param {Document} doc
 */
export function wireEmotionColorControls(doc) {
  bindEmotionColorOverrideStorage();
  const phrase = doc.getElementById('emotionColorPhrase');
  const listEl = doc.getElementById('emotionColorRemembered');
  if (!(phrase instanceof HTMLInputElement) || !listEl) return;
  const chromeRef = /** @type {any} */ (globalThis).chrome;
  const store = chromeRef?.storage?.local;
  if (!store || typeof store.get !== 'function') return;

  /** @param {{ text: string, kind: string, at: number }[]} rows */
  const paint = (rows) => {
    listEl.replaceChildren();
    for (const row of [...rows].reverse()) {
      const li = doc.createElement('li');
      const label = kindLabel(row.kind);
      li.textContent = label ? `${row.text}（${label}）` : row.text;
      listEl.append(li);
    }
  };
  const read = () => {
    store.get(KEY_EMOTION_COLOR_OVERRIDE).then((/** @type {Record<string, unknown>} */ bag) => {
      paint(normalizeEmotionColorOverrides(bag?.[KEY_EMOTION_COLOR_OVERRIDE]));
    }, () => {});
  };
  /** @param {string} kind */
  const save = (kind) => {
    store.get(KEY_EMOTION_COLOR_OVERRIDE).then((/** @type {Record<string, unknown>} */ bag) => {
      const prev = bag?.[KEY_EMOTION_COLOR_OVERRIDE];
      const next = kind
        ? rememberEmotionColor(prev, phrase.value, kind)
        : forgetEmotionColor(prev, phrase.value);
      return store.set({ [KEY_EMOTION_COLOR_OVERRIDE]: next }).then(() => paint(next));
    }, () => {});
  };
  doc.getElementById('emotionColorCheer')?.addEventListener('click', () => save('cheer'));
  doc.getElementById('emotionColorPlain')?.addEventListener('click', () => save('plain'));
  doc.getElementById('emotionColorHarsh')?.addEventListener('click', () => save('harsh'));
  doc.getElementById('emotionColorForget')?.addEventListener('click', () => save(''));
  chromeRef.storage.onChanged?.addListener((/** @type {Record<string, { newValue?: unknown }>} */ ch, /** @type {string} */ area) => {
    if (area !== 'local' || !ch || !(KEY_EMOTION_COLOR_OVERRIDE in ch)) return;
    paint(normalizeEmotionColorOverrides(ch[KEY_EMOTION_COLOR_OVERRIDE].newValue));
  });
  read();
}
