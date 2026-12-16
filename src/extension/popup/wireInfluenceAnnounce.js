/**
 * 影響力のある視聴者の人数を読み上げるか。既定はオフ。
 * 会場の読み上げは、保存値の変化を見て次の声から効かせる。
 */
import { INFLUENCE_ANNOUNCE_KEY, influenceAnnounceEnabled } from '../../lib/influentialViewer.js';

/**
 * @param {Document|null|undefined} root
 * @param {{
 *   get: (key: string) => Promise<Record<string, unknown>|null|undefined>,
 *   set: (items: Record<string, unknown>) => Promise<unknown>
 * }} storage
 */
export function wireInfluenceAnnounce(root, storage) {
  if (!root || typeof root.getElementById !== 'function') return;
  const box = /** @type {HTMLInputElement|null} */ (root.getElementById('influenceAnnounceToggle'));
  if (!box || box.dataset.nlWired === '1') return;
  box.dataset.nlWired = '1';
  box.checked = false;

  box.addEventListener('change', () => {
    void Promise.resolve(storage.set({ [INFLUENCE_ANNOUNCE_KEY]: box.checked === true })).catch(() => {});
  });

  void Promise.resolve(storage.get(INFLUENCE_ANNOUNCE_KEY))
    .then((bag) => { box.checked = influenceAnnounceEnabled(bag?.[INFLUENCE_ANNOUNCE_KEY]); })
    .catch(() => { box.checked = false; });
}
