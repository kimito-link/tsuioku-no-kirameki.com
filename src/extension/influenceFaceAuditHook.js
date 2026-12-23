/**
 * 画面の顔のうち「人数の控えがあるのに札が出ていない顔」を、場所ごとに数える計器の入口。
 * 横の欄・会場・状態ページから `await globalThis.__nlsInfluenceFaceAudit()` で呼べる(e2e と会社 PC の確認で使う)。
 * 数える規則は lib/influenceFaceAudit.js、顔の集め方は lib/personTileDom.js。
 */
import { INFLUENCE_CACHE_KEY } from '../lib/influentialViewer.js';
import { auditInfluenceFaces } from '../lib/influenceFaceAudit.js';
import { collectInfluenceFaces } from '../lib/personTileDom.js';

export function installInfluenceFaceAudit() {
  if (typeof document === 'undefined') return;
  /** @type {any} */ (globalThis).__nlsInfluenceFaceAudit = async () => {
    const bag = await chrome.storage.local.get(INFLUENCE_CACHE_KEY);
    return auditInfluenceFaces(collectInfluenceFaces(document), bag?.[INFLUENCE_CACHE_KEY], Date.now());
  };
}
