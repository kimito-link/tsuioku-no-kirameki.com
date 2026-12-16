/* global chrome, document, window */
/**
 * 会場の吹き出しへ、影響力の印を付ける。初めて付いた5秒だけ色を濃くし、読み上げは設定がオンのときだけ。
 * 読み上げるのは人数の印だけ。コメント本文は渡さない。
 */
import {
  INFLUENCE_ANNOUNCE_KEY,
  INFLUENCE_CACHE_KEY,
  formatInfluenceCount,
  influenceAnnounceEnabled,
  influenceAnnounceText,
  influenceKeysForPerson,
  isInfluentialViewer,
  normalizeInfluenceCache,
  noteInfluenceHighlight,
  readInfluenceCount,
} from '../lib/influentialViewer.js';
import { followerCountForDisplay } from '../lib/platform/followerCountSample.js';
import { followerSamplesStorageKey } from '../lib/platform/followerSampleStore.js';

export const VENUE_INFLUENCE_CSS = `
  .nlsb-influence-tag {
    position: absolute;
    right: 4px;
    bottom: 3px;
    max-width: 70%;
    overflow: hidden;
    padding: 0 3px;
    border-radius: 3px;
    background: #8a6410;
    color: #fff8e6;
    font-size: 10px;
    line-height: 1.2;
    font-weight: 700;
    pointer-events: none;
  }
  .nlsb-influence-tag.is-fresh {
    background: #c4922a;
    color: #1c1408;
  }`;

/**
 * @param {{
 *   getVoicePlayer?: () => { enabled?: boolean, enqueue?: (items: unknown[]) => void },
 *   getLiveId?: () => unknown
 * }} hooks
 */
export function createVenueInfluenceMark(hooks) {
  /** @type {Record<string, { count: number | null, at: number }>} */
  let influenceCountMap = {};
  /** @type {number | null} */
  let influenceStreamerCount = null;
  let influenceAnnounceOn = false;
  /** @type {Record<string, number>} */
  let influenceHighlightMem = {};

  /**
   * @param {any} speech
   * @param {number} now
   */
  const labelFor = (speech, now) => {
    if (!Number.isInteger(influenceStreamerCount)) return '';
    const keys = influenceKeysForPerson({ userId: speech?.userId, channelId: speech?.channelId, login: speech?.login });
    for (const key of keys) {
      const n = readInfluenceCount(influenceCountMap, key, now);
      if (typeof n === 'number' && isInfluentialViewer(n, influenceStreamerCount)) return formatInfluenceCount(n);
    }
    return '';
  };

  return {
    /** @param {Record<string, { newValue?: unknown }> | null | undefined} changes */
    noteStorage(changes) {
      if (!changes) return;
      if (changes[INFLUENCE_CACHE_KEY]) influenceCountMap = normalizeInfluenceCache(changes[INFLUENCE_CACHE_KEY].newValue);
      if (Object.prototype.hasOwnProperty.call(changes, INFLUENCE_ANNOUNCE_KEY)) {
        influenceAnnounceOn = influenceAnnounceEnabled(changes[INFLUENCE_ANNOUNCE_KEY]?.newValue);
      }
      const lid = String(hooks.getLiveId?.() || '').trim().toLowerCase();
      const sampleKey = lid ? followerSamplesStorageKey(lid) : '';
      if (sampleKey && changes[sampleKey]) {
        const shown = followerCountForDisplay(changes[sampleKey].newValue);
        influenceStreamerCount = shown && Number.isInteger(shown.count) ? shown.count : null;
      }
    },
    load() {
      const lid = String(hooks.getLiveId?.() || '').trim().toLowerCase();
      const keys = [INFLUENCE_CACHE_KEY, INFLUENCE_ANNOUNCE_KEY];
      const sampleKey = lid ? followerSamplesStorageKey(lid) : '';
      if (sampleKey) keys.push(sampleKey);
      try {
        chrome.storage.local.get(keys).then((bag) => {
          influenceCountMap = normalizeInfluenceCache(bag?.[INFLUENCE_CACHE_KEY]);
          influenceAnnounceOn = influenceAnnounceEnabled(bag?.[INFLUENCE_ANNOUNCE_KEY]);
          if (sampleKey) {
            const shown = followerCountForDisplay(bag?.[sampleKey]);
            influenceStreamerCount = shown && Number.isInteger(shown.count) ? shown.count : null;
          }
        }).catch(() => {});
      } catch { /* 拡張が無い */ }
    },
    /**
     * @param {HTMLElement} element
     * @param {any} speech
     * @param {number} now
     */
    attach(element, speech, now) {
      const influenceLabel = labelFor(speech, now);
      if (!influenceLabel) return;
      const tag = document.createElement('span');
      tag.className = 'nlsb-influence-tag';
      tag.textContent = influenceLabel;
      const mark = noteInfluenceHighlight(influenceHighlightMem, speech.userId || speech.channelId || speech.speakerKey, now);
      influenceHighlightMem = mark.memory;
      if (mark.fresh) tag.classList.add('is-fresh');
      if (mark.started) window.setTimeout(() => { tag.classList.remove('is-fresh'); }, 5000);
      element.append(tag);
      element.style.paddingBottom = '18px';
      const phrase = influenceAnnounceText(influenceLabel);
      const voicePlayer = hooks.getVoicePlayer?.();
      if (mark.started && phrase && influenceAnnounceOn && voicePlayer?.enabled && typeof voicePlayer.enqueue === 'function') {
        voicePlayer.enqueue([{
          kind: 'comment',
          text: phrase,
          nickname: '',
          userId: String(speech.userId || ''),
          liveId: String(hooks.getLiveId?.() || ''),
        }]);
      }
    },
  };
}
