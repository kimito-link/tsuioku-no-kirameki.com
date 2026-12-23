import { makeDiagTabToken, shouldSkipDiagWrite } from '../../src/lib/platform/diagTabShare.js';

/**
 * 計器を2秒ごとにまとめて保存する関数を作る(サービスのページの読み取り役の共通部品)。
 * @param {string} key 置き場の鍵(yt_diag_*_chat)
 * @param {{ streamKey?: string, updatedAt: number }} diag そのページの計器
 * @param {() => boolean} [isGone] 拡張が入れ替わって書けなくなったか
 */
export function createSharedDiagSaver(key, diag, isGone = () => false) {
  const tab = makeDiagTabToken();
  let waiting = false;
  const save = async () => {
    waiting = false;
    if (isGone()) return;
    diag.updatedAt = Date.now();
    const snap = { ...structuredClone(diag), tab };
    const bag = snap.streamKey ? null : await chrome.storage.local.get(key);
    if (shouldSkipDiagWrite(bag?.[key], { tab, streamKey: snap.streamKey, now: Date.now() })) return;
    await chrome.storage.local.set({ [key]: snap });
  };
  return () => {
    if (waiting) return;
    waiting = true;
    setTimeout(() => {
      save().catch(() => {}); // 保存できなくても記録は続ける
    }, 2000);
  };
}
