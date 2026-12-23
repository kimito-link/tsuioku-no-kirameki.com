/**
 * ポップアップの顔レーンへ、影響力の印を付ける。
 * 人数の控えは保存の変化で覚え、描画のたびに保存は読まない。
 */
import { wireInfluenceAnnounce } from './wireInfluenceAnnounce.js';
import {
  INFLUENCE_CACHE_KEY,
  applyPopInfluenceLabels,
  normalizeInfluenceCache,
  readInfluenceCount,
} from '../../lib/influentialViewer.js';
import { followerCountForDisplay } from '../../lib/platform/followerCountSample.js';
import { followerSamplesStorageKey } from '../../lib/platform/followerSampleStore.js';
import { installInfluenceFaceAudit } from '../influenceFaceAuditHook.js';

export { wireInfluenceAnnounce };

/** @type {Record<string, { count: number | null, at: number }>} */
let influenceCountMap = {};
/** @type {number | null} */
let influenceStreamerCount = null;
let influenceLiveSeen = '';
let influenceCacheLoadedOnce = false;
let influenceCacheRevision = 0;
let influencePaintTimer = 0;
/** @type {() => unknown} */
let getLiveId = () => '';
/** @type {() => void} */
let renderLane = () => {};
let watchStarted = false;
let faceAuditInstalled = false;

/**
 * @param {Array<{ entry?: unknown, influenceLabel?: string }> | null | undefined} picked
 * @param {unknown} liveId
 * @param {() => void} [onLoaded]
 */
export function stampStoryLaneInfluence(picked, liveId, onLoaded) {
  if (!faceAuditInstalled) {
    faceAuditInstalled = true;
    installInfluenceFaceAudit();
  }
  const lid = String(liveId || '').trim().toLowerCase();
  // 2026-12-17: 動画ページの横の欄は配信 ID を渡さない。そのときも人数の控えは 1 度読む
  if (!lid && !influenceCacheLoadedOnce) {
    influenceCacheLoadedOnce = true;
    const revision = influenceCacheRevision;
    try {
      chrome.storage.local.get([INFLUENCE_CACHE_KEY]).then((bag) => {
        if (revision === influenceCacheRevision) updateStoryLaneInfluenceCache(bag?.[INFLUENCE_CACHE_KEY]);
        if (onLoaded) onLoaded();
        else scheduleInfluencePaint();
      }).catch(() => {});
    } catch { /* 拡張が無い */ }
  }
  if (lid && lid !== influenceLiveSeen) {
    influenceLiveSeen = lid;
    influenceStreamerCount = null;
    const sampleKey = followerSamplesStorageKey(lid);
    const revision = influenceCacheRevision;
    try {
      chrome.storage.local.get([sampleKey, INFLUENCE_CACHE_KEY]).then((bag) => {
        if (influenceLiveSeen !== lid) return;
        if (revision === influenceCacheRevision) updateStoryLaneInfluenceCache(bag?.[INFLUENCE_CACHE_KEY]);
        const shown = followerCountForDisplay(bag?.[sampleKey]);
        influenceStreamerCount = shown && Number.isInteger(shown.count) ? shown.count : null;
        scheduleInfluencePaint();
      }).catch(() => {});
    } catch { /* 拡張が無い */ }
  }
  applyPopInfluenceLabels(
    picked,
    (key) => readInfluenceCount(influenceCountMap, key, Date.now()),
    influenceStreamerCount
  );
}

/** @param {unknown} value */
export function updateStoryLaneInfluenceCache(value) {
  influenceCacheRevision += 1;
  influenceCountMap = normalizeInfluenceCache(value);
}

function scheduleInfluencePaint() {
  if (influencePaintTimer) return;
  influencePaintTimer = setTimeout(() => {
    influencePaintTimer = 0;
    try { renderLane(); } catch { /* 画面が無い */ }
  }, 1000);
}

/**
 * @param {{ getLiveId?: () => unknown, renderLane?: () => void }} [hooks]
 */
export function startInfluenceMarkWatch(hooks = {}) {
  if (typeof hooks.getLiveId === 'function') getLiveId = hooks.getLiveId;
  if (typeof hooks.renderLane === 'function') renderLane = hooks.renderLane;
  if (watchStarted) return;
  watchStarted = true;
  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local') return;
      let dirty = false;
      if (changes[INFLUENCE_CACHE_KEY]) {
        updateStoryLaneInfluenceCache(changes[INFLUENCE_CACHE_KEY].newValue);
        dirty = true;
      }
      const lid = String(getLiveId() || influenceLiveSeen || '').trim().toLowerCase();
      const sampleKey = lid ? followerSamplesStorageKey(lid) : '';
      if (sampleKey && changes[sampleKey]) {
        const shown = followerCountForDisplay(changes[sampleKey].newValue);
        influenceStreamerCount = shown && Number.isInteger(shown.count) ? shown.count : null;
        influenceLiveSeen = lid;
        dirty = true;
      }
      if (dirty) scheduleInfluencePaint();
    });
  } catch { /* 拡張が無い */ }
}
