/**
 * ポップアップの「記号・絵文字は読まない」の配線(2026-12-05 聞き分け)。
 *
 * - 起動時に保存値(既定 ON)を読んでチェックに出す。
 * - 変えたら1回だけ保存する。会場(VoicePlayer)・コメビュ・スマホへ送る声は storage の変化を見て、次の声から効かせる。
 *
 * DOM/chrome API に触れるのでここは src/extension/popup 配下。値の決め方は src/lib/voiceReadingNormalize.js。
 */
import { KEY_VOICE_SKIP_SYMBOLS } from '../../lib/voiceKeys.js';
import { isVoiceSymbolSkipEnabled } from '../../lib/voiceReadingNormalize.js';

/**
 * @param {Document|null|undefined} root
 * @param {{
 *   get: (key: string) => Promise<Record<string, unknown>|null|undefined>,
 *   set: (items: Record<string, unknown>) => Promise<unknown>
 * }} storage
 */
export function wireVoiceSkipSymbolsToggle(root, storage) {
  if (!root || typeof root.getElementById !== 'function') return;
  const box = /** @type {HTMLInputElement|null} */ (root.getElementById('voiceSkipSymbolsToggle'));
  if (!box || box.dataset.nlWired === '1') return;
  box.dataset.nlWired = '1';

  box.addEventListener('change', () => {
    void Promise.resolve(storage.set({ [KEY_VOICE_SKIP_SYMBOLS]: box.checked === true })).catch(() => {});
  });

  void Promise.resolve(storage.get(KEY_VOICE_SKIP_SYMBOLS))
    .then((bag) => { box.checked = isVoiceSymbolSkipEnabled(bag?.[KEY_VOICE_SKIP_SYMBOLS]); })
    .catch(() => { box.checked = true; });
}
