/**
 * 画面の顔のうち「人数の控えがあるのに札が出ていない顔」「人数を取りに行けていない顔」を、場所ごとに数える計器の入口。
 * 横の欄・会場・コメビュから `await globalThis.__nlsInfluenceFaceAudit()` で呼べる(e2e と会社 PC の確認で使う)。
 * 数える規則は lib/influenceFaceAudit.js、顔の集め方は lib/personTileDom.js(タイル)と、各画面が足す集め方(コメビュの行など)。
 */
import { INFLUENCE_CACHE_KEYS, influenceMapFromBag } from '../lib/influentialViewer.js';
import { PERSON_FACE_IMG_SELECTOR, auditInfluenceFaces } from '../lib/influenceFaceAudit.js';
import { collectInfluenceFaces, collectUnregisteredFaces } from '../lib/personTileDom.js';
import { influenceMarks } from './influenceMarks.js';

/** @type {Set<() => Array<{ where: string, keys: string, hasBadge: boolean }>>} */
const extraSources = new Set();
/** 前に数えたときに札が付いていた人・人数があった人(「一度出た数字が消えた」を見つける) */
const memory = { badged: new Set(), counted: new Set() };

/**
 * タイル以外の顔(コメビュの行など)を計器に足す。
 * @param {() => Array<{ where: string, keys: string, hasBadge: boolean }>} collect
 */
export function addInfluenceFaceSource(collect) {
  if (typeof collect === 'function') extraSources.add(collect);
  installInfluenceFaceAudit();
}

export function installInfluenceFaceAudit() {
  if (typeof document === 'undefined') return;
  /** @type {any} */ (globalThis).__nlsInfluenceFaceAudit = async () => {
    const bag = await chrome.storage.local.get([...INFLUENCE_CACHE_KEYS]);
    /** @type {Array<{ where: string, keys: string, hasBadge: boolean }>} */
    const extra = [];
    // 先に足す側を呼ぶ(行に人数の鍵を覚えさせる画面がある=コメビュ)
    for (const collect of extraSources) {
      try { extra.push(...collect()); } catch { /* 計器は画面を止めない */ }
    }
    const faces = [...collectInfluenceFaces(document), ...extra];
    return auditInfluenceFaces(faces, influenceMarks().withBotsUncounted(influenceMapFromBag(bag)), Date.now(), collectUnregisteredFaces(document, PERSON_FACE_IMG_SELECTOR), memory);
  };
}
