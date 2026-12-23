/**
 * 会場の吹き出しへ、影響力の印を付ける。初めて付いた5秒だけ色を濃くし、読み上げは設定がオンのときだけ。
 * 読み上げるのは人数の印だけ。コメント本文は渡さない。
 */
import {
  INFLUENCE_ANNOUNCE_KEY,
  INFLUENCE_CACHE_KEY,
  applyPopInfluenceLabels,
  followerCountMark,
  formatInfluenceCount,
  influenceAnnounceEnabled,
  influenceAnnounceText,
  influenceKeysForPerson,
  influenceMissingText,
  isInfluentialViewer,
  normalizeInfluenceCache,
  noteInfluenceHighlight,
  readInfluenceCount,
} from '../lib/influentialViewer.js';
import { syncPersonTileInfluence } from '../lib/personTileDom.js';
import { followerCountForDisplay } from '../lib/platform/followerCountSample.js';
import { followerSamplesStorageKey } from '../lib/platform/followerSampleStore.js';
import { installInfluenceFaceAudit } from './influenceFaceAuditHook.js';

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
  }
  .nlsb-speech-count {
    margin-left: 6px;
    font-size: 12px;
    font-weight: 500;
    color: inherit;
  }
  .nlsb-speech-count.is-gold {
    padding: 0 4px;
    border-radius: 3px;
    background: #8a6410;
    color: #fff8e6;
    font-weight: 700;
  }`;

/**
 * @param {unknown} value
 */
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => {
    if (ch === '&') return '&amp;';
    if (ch === '<') return '&lt;';
    if (ch === '>') return '&gt;';
    if (ch === '"') return '&quot;';
    return '&#39;';
  });
}

/**
 * @param {ParentNode | null | undefined} panel
 * @param {string} uid
 * @param {(entry: unknown) => { label: string, gold: boolean } | null} markFor
 * @param {unknown} entry
 */
function refreshSpeechCount(panel, uid, markFor, entry) {
  if (!panel || !uid || typeof panel.querySelector !== 'function') return;
  const root = /** @type {HTMLElement} */ (panel);
  if (root.hidden) return;
  const title = panel.querySelector('.nlsb-roster-title');
  if (!title) return;
  const mark = markFor(entry && typeof entry === 'object' ? entry : { userId: uid, channelId: uid });
  let el = title.querySelector('.nlsb-speech-count');
  if (!mark) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = root.ownerDocument.createElement('span');
    const nameLink = title.querySelector('a, span');
    if (nameLink) nameLink.insertAdjacentElement('afterend', el);
    else title.prepend(el);
  }
  el.className = mark.gold ? 'nlsb-speech-count is-gold' : 'nlsb-speech-count';
  if (el.textContent !== mark.label) el.textContent = mark.label;
}

/**
 * @param {Array<{ tile?: HTMLElement, person?: { entry?: unknown } }> | null | undefined} refs
 * @param {(entry: unknown) => { label: string, gold: boolean } | null} markFor
 */
function patchInfluenceTiles(refs, markFor) {
  if (!Array.isArray(refs)) return;
  for (const ref of refs) {
    const tile = ref?.tile;
    if (!(tile instanceof HTMLElement)) continue;
    const person = ref?.person;
    const source = person && typeof person === 'object' && /** @type {{ entry?: unknown }} */ (person).entry
      ? /** @type {{ entry?: unknown }} */ (person).entry
      : person;
    const mark = markFor(source);
    syncPersonTileInfluence(tile, mark
      ? { influenceLabel: mark.label, influenceGold: mark.gold }
      : { influenceLabel: '', influenceGold: false }, source);
  }
}

/**
 * @param {{
 *   getVoicePlayer?: () => { enabled?: boolean, enqueue?: (items: unknown[]) => void },
 *   getLiveId?: () => unknown,
 *   onCounts?: () => void
 * }} hooks
 */
export function createVenueInfluenceMark(hooks) {
  /** @type {Record<string, { count: number | null, at: number }>} */
  let influenceCountMap = {};
  let influenceCacheRevision = 0;
  /** @type {number | null} */
  let influenceStreamerCount = null;
  let influenceAnnounceOn = false;
  /** @type {Record<string, number>} */
  let influenceHighlightMem = {};
  let speechUid = '';
  /** @type {unknown} */
  let speechEntry = null;
  /** @type {{ tile: HTMLElement, person: unknown }[]} */
  let tileRefs = [];
  /** @type {Array<{ tile: HTMLElement, person: unknown }>} */
  let topTileRefs = [];
  /** レーンの行は YouTube の UC… などの ID を持つ。応援者トップの人は持たないので、同じ人の行から借りる */
  /** @type {Map<string, unknown>} */
  let laneEntryByUid = new Map();
  const topRefsWithLaneIds = () => topTileRefs.map((ref) => {
    const p = /** @type {{ userId?: unknown } | null} */ (ref.person && typeof ref.person === 'object' ? ref.person : null);
    const fromLane = p ? laneEntryByUid.get(String(p.userId || '')) : undefined;
    return fromLane ? { tile: ref.tile, person: fromLane } : ref;
  });

  /**
   * タップした席の本人。仮の数字だけに戻すと、他サービスの人数をニコニコの番号で引く。
   * @param {string} uid
   */
  const entryForSpeech = (uid) => {
    if (!uid) return null;
    for (const ref of tileRefs) {
      const person = ref?.person;
      const source = person && typeof person === 'object' && /** @type {{ entry?: unknown }} */ (person).entry
        ? /** @type {{ entry?: unknown }} */ (person).entry
        : person;
      const row = source && typeof source === 'object' ? /** @type {{ userId?: unknown }} */ (source) : null;
      if (row && String(row.userId || '') === uid) return row;
    }
    return laneEntryByUid.get(uid) || null;
  };

  /**
   * @param {{ userId?: unknown, channelId?: unknown, ytChannelId?: unknown, login?: unknown, id?: unknown } | null | undefined} entry
   * @returns {{ label: string, gold: boolean } | null}
   */
  const markFor = (entry) => {
    const keys = influenceKeysForPerson(entry);
    for (const key of keys) {
      const n = readInfluenceCount(influenceCountMap, key, Date.now());
      if (typeof n === 'number') return followerCountMark(n, influenceStreamerCount);
    }
    return null;
  };

  /**
   * @param {any} speech
   * @param {number} now
   */
  const labelFor = (speech, now) => {
    if (!Number.isInteger(influenceStreamerCount)) return '';
    const keys = influenceKeysForPerson({
      userId: speech?.userId,
      channelId: speech?.channelId,
      ytChannelId: speech?.ytChannelId,
      login: speech?.login,
      handle: speech?.handle,
    });
    for (const key of keys) {
      const n = readInfluenceCount(influenceCountMap, key, now);
      if (typeof n === 'number' && isInfluentialViewer(n, influenceStreamerCount)) return formatInfluenceCount(n);
    }
    return '';
  };

  return {
    /**
     * @param {Record<string, { newValue?: unknown }> | null | undefined} changes
     * @returns {boolean} 人数の控えか配信者の人数が変わった
     */
    noteStorage(changes) {
      if (!changes) return false;
      let dirty = false;
      if (changes[INFLUENCE_CACHE_KEY]) {
        influenceCacheRevision += 1;
        influenceCountMap = normalizeInfluenceCache(changes[INFLUENCE_CACHE_KEY].newValue);
        dirty = true;
      }
      if (Object.prototype.hasOwnProperty.call(changes, INFLUENCE_ANNOUNCE_KEY)) {
        influenceAnnounceOn = influenceAnnounceEnabled(changes[INFLUENCE_ANNOUNCE_KEY]?.newValue);
      }
      const lid = String(hooks.getLiveId?.() || '').trim().toLowerCase();
      const sampleKey = lid ? followerSamplesStorageKey(lid) : '';
      if (sampleKey && changes[sampleKey]) {
        const shown = followerCountForDisplay(changes[sampleKey].newValue);
        influenceStreamerCount = shown && Number.isInteger(shown.count) ? shown.count : null;
        dirty = true;
      }
      return dirty;
    },
    /** 席のタイルへ、控えにある人数を付ける。新しい通信はしない。 @param {unknown[]} items */
    stamp(items) {
      laneEntryByUid = new Map();
      for (const item of Array.isArray(items) ? items : []) {
        const entry = item && typeof item === 'object' && /** @type {{ entry?: unknown }} */ (item).entry;
        const uid = entry && typeof entry === 'object' ? String(/** @type {{ userId?: unknown }} */ (entry).userId || '') : '';
        if (uid) laneEntryByUid.set(uid, entry);
      }
      applyPopInfluenceLabels(
        items,
        (key) => readInfluenceCount(influenceCountMap, key, Date.now()),
        influenceStreamerCount
      );
      patchInfluenceTiles(topRefsWithLaneIds(), markFor); // 応援者トップは、いま入れ替えたレーンの行から ID を借りる
    },
    /** タップした人の人数。控えに無ければ null。 */
    markFor,
    /** 席の人を uid から引いた人数(席の本人の欄を優先)。 @param {unknown} uid */
    markForUid(uid) {
      const id = String(uid || '');
      return id ? markFor(entryForSpeech(id) || { userId: id, channelId: id }) : null;
    },
    /** @param {unknown} uid */
    missingForUid(uid) {
      const id = String(uid || '');
      return id ? influenceMissingText(entryForSpeech(id) || { userId: id, channelId: id }, influenceCountMap, Date.now()) : '';
    },
    /** @param {unknown} uid */
    noteSpeechUid(uid) {
      speechUid = String(uid || '');
      speechEntry = speechUid ? entryForSpeech(speechUid) : null;
    },
    /**
     * 発言パネルの見出しに足す人数。控えに無ければ空。
     * @param {unknown} uid
     */
    speechCountHtml(uid) {
      const id = String(uid || '');
      const entry = id && id === speechUid && speechEntry ? speechEntry : { userId: id, channelId: id };
      const mark = markFor(entry);
      if (!mark) return '';
      const cls = mark.gold ? 'nlsb-speech-count is-gold' : 'nlsb-speech-count';
      return `<span class="${cls}">${escapeHtml(mark.label)}</span>`;
    },
    beginTiles() {
      tileRefs = [];
    },
    /** @param {Array<{ tile: HTMLElement, person: unknown }>} refs 応援者トップの顔(席とは別に作り直される) */
    setTopTiles(refs) {
      topTileRefs = Array.isArray(refs) ? refs : [];
      patchInfluenceTiles(topRefsWithLaneIds(), markFor);
    },
    /**
     * 席を覚え、その席にだけ控えの人数を付ける(次の控えの変化を待たない)。
     * ★ここで全席を塗り直さない。席の数だけ呼ばれるので、全席を塗ると席数の2乗になる
     *   (2026-12-23 の計測で、にぎわう放送の会場の処理の約45%がこれだった)。
     * @param {HTMLElement} tile
     * @param {unknown} person
     */
    noteTile(tile, person) {
      if (!(tile instanceof HTMLElement)) return;
      const ref = { tile, person };
      tileRefs.push(ref);
      patchInfluenceTiles([/** @type {any} */ (ref)], markFor);
    },
    /**
     * 開いている発言パネルと、覚えている席の数字だけを追従する。
     * @param {ParentNode | null | undefined} panel
     */
    paintCounts(panel) {
      refreshSpeechCount(panel, speechUid, markFor, speechEntry);
      patchInfluenceTiles(tileRefs, markFor);
      patchInfluenceTiles(topRefsWithLaneIds(), markFor);
    },
    /**
     * 既にある席の数字だけを追従する。席の作り直しはしない。
     * @param {Array<{ tile?: HTMLElement, person?: { entry?: unknown } }> | null | undefined} refs
     */
    patchTiles(refs) {
      patchInfluenceTiles(refs, markFor);
    },
    load() {
      const lid = String(hooks.getLiveId?.() || '').trim().toLowerCase();
      const keys = [INFLUENCE_CACHE_KEY, INFLUENCE_ANNOUNCE_KEY];
      const sampleKey = lid ? followerSamplesStorageKey(lid) : '';
      if (sampleKey) keys.push(sampleKey);
      const revision = influenceCacheRevision;
      try {
        chrome.storage.local.get(keys).then((bag) => {
          if (revision === influenceCacheRevision) {
            influenceCacheRevision += 1;
            influenceCountMap = normalizeInfluenceCache(bag?.[INFLUENCE_CACHE_KEY]);
          }
          influenceAnnounceOn = influenceAnnounceEnabled(bag?.[INFLUENCE_ANNOUNCE_KEY]);
          if (sampleKey) {
            const shown = followerCountForDisplay(bag?.[sampleKey]);
            influenceStreamerCount = shown && Number.isInteger(shown.count) ? shown.count : null;
          }
          try { hooks.onCounts?.(); } catch { /* 画面が無い */ }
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

const INFLUENCE_STYLE_ID = 'nlsb-influence-style';
/** @type {WeakMap<object, any>} */
const SPEECH_ON_BUBBLE = new WeakMap();
/** @type {{ listener: (changes: any, areaName: string) => void, load: () => void } | null} */
let wiredInfluence = null;
/** @type {{ getVoicePlayer?: () => any, getLiveId?: () => unknown, speechPanel?: ParentNode | null }} */
const influenceHooks = {};
/** @type {ReturnType<typeof createVenueInfluenceMark> | null} */
let sharedMark = null;

function venueMark() {
  if (!sharedMark) {
    sharedMark = createVenueInfluenceMark({
      getVoicePlayer: () => influenceHooks.getVoicePlayer?.(),
      getLiveId: () => influenceHooks.getLiveId?.(),
      onCounts: () => sharedMark?.paintCounts(influenceHooks.speechPanel),
    });
  }
  return sharedMark;
}

/** @param {unknown} uid */
export function noteVenueSpeechUid(uid) {
  venueMark().noteSpeechUid(uid);
}

/** @param {unknown} uid */
export function venueSpeechCountHtml(uid) {
  return venueMark().speechCountHtml(uid);
}

/**
 * 読み終えて人数が無いと分かった人の一言(ホバーカード用)。それ以外は ''。
 * @param {unknown} uid
 * @returns {string}
 */
export function venueInfluenceMissingFor(uid) {
  return venueMark().missingForUid(uid);
}

/**
 * 控えにある、その人の人数の札。無ければ null。
 * @param {unknown} entry
 * @returns {{ label: string, gold: boolean } | null}
 */
export function venueInfluenceMarkFor(entry) {
  if (typeof entry === 'string') return venueMark().markForUid(entry);
  if (!entry || typeof entry !== 'object') return null;
  // 読み上げの枠の行は userId だけのことがある(YouTube などは仮の数字)。席の本人の行から引き直す
  const uid = String(/** @type {{ userId?: unknown }} */ (entry).userId || '');
  return venueMark().markFor(entry) || (uid ? venueMark().markForUid(uid) : null);
}

/**
 * PICK UP の名前の横に、その人の人数を出す(無ければ消す)。
 * @param {HTMLElement | null | undefined} nameEl
 * @param {unknown} entry
 */
export function markVenuePickup(nameEl, entry) {
  if (!nameEl || !nameEl.parentElement) return;
  const mark = venueInfluenceMarkFor(entry);
  let el = nameEl.nextElementSibling?.classList.contains('nlsb-speech-count') ? /** @type {HTMLElement} */ (nameEl.nextElementSibling) : null;
  if (!mark) {
    if (el) el.remove();
    return;
  }
  if (!el) {
    el = nameEl.ownerDocument.createElement('span');
    nameEl.insertAdjacentElement('afterend', el);
  }
  el.className = mark.gold ? 'nlsb-speech-count is-gold' : 'nlsb-speech-count';
  if (el.textContent !== mark.label) el.textContent = mark.label;
}

/** @param {unknown[]} items */
export function stampVenueLane(items) {
  venueMark().stamp(items);
}

/** @param {Array<{ tile: HTMLElement, person: unknown }>} refs */
export function noteVenueTopTiles(refs) {
  venueMark().setTopTiles(refs);
}

export function beginVenueTiles() {
  venueMark().beginTiles();
}

/**
 * @param {HTMLElement} tile
 * @param {unknown} person
 */
export function noteVenueTile(tile, person) {
  venueMark().noteTile(tile, person);
}

/**
 * 吹き出しに発言者を覚えて、層へ足した瞬間に印を付けられるようにする。
 * 受け取った要素をそのまま返す(会場側の appendChild の型を保つ)。
 * @template {object} T
 * @param {T} element
 * @param {any} speech
 * @returns {T}
 */
export function noteVenueBubbleSpeech(element, speech) {
  SPEECH_ON_BUBBLE.set(element, speech);
  return element;
}

function ensureInfluenceStyle() {
  const doc = typeof document !== 'undefined' ? document : null;
  if (!doc || doc.getElementById(INFLUENCE_STYLE_ID)) return;
  const style = doc.createElement('style');
  style.id = INFLUENCE_STYLE_ID;
  style.textContent = VENUE_INFLUENCE_CSS;
  (doc.head || doc.documentElement).appendChild(style);
}

/**
 * 会場本体に印の処理を置かず、吹き出し層と人数の控えへ配線する。
 * @param {{
 *   bubbleLayer: { appendChild: (node: any) => any },
 *   getVoicePlayer?: () => { enabled?: boolean, enqueue?: (items: unknown[]) => void },
 *   getLiveId?: () => unknown,
 *   speechPanel?: ParentNode | null
 * }} opts
 */
export function wireVenueInfluence(opts) {
  installInfluenceFaceAudit();
  if (typeof opts.getVoicePlayer === 'function') influenceHooks.getVoicePlayer = opts.getVoicePlayer;
  if (typeof opts.getLiveId === 'function') influenceHooks.getLiveId = opts.getLiveId;
  influenceHooks.speechPanel = opts.speechPanel || null;
  const mark = venueMark();
  if (!wiredInfluence) {
    ensureInfluenceStyle();
    const layer = opts.bubbleLayer;
    if (layer) {
      const orig = layer.appendChild.bind(layer);
      layer.appendChild = (node) => {
        const out = orig(node);
        const speech = node ? SPEECH_ON_BUBBLE.get(node) : undefined;
        if (speech) mark.attach(/** @type {HTMLElement} */ (node), speech, Date.now());
        return out;
      };
    }
    wiredInfluence = {
      load: () => mark.load(),
      listener: (changes, areaName) => {
        if (areaName === 'local' && mark.noteStorage(changes)) mark.paintCounts(influenceHooks.speechPanel);
      },
    };
  }
  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.removeListener(wiredInfluence.listener);
      chrome.storage.onChanged.addListener(wiredInfluence.listener);
    }
  } catch { /* 拡張が無い */ }
  wiredInfluence.load();
}

/** 会場の読み上げを止めたとき、人数の控えの購読も外す。 */
export function unwireVenueInfluence() {
  if (!wiredInfluence) return;
  try {
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.onChanged) {
      chrome.storage.onChanged.removeListener(wiredInfluence.listener);
    }
  } catch { /* 拡張が無い */ }
}
