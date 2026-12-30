/**
 * 会場の吹き出しへ、影響力の印を付ける。初めて付いた5秒だけ色を濃くし、読み上げは設定がオンのときだけ。
 * 読み上げるのは人数の印だけ。コメント本文は渡さない。
 */
import {
  INFLUENCE_ANNOUNCE_KEY,
  influenceAnnounceEnabled,
  influenceAnnounceText,
  noteInfluenceHighlight,
} from '../lib/influentialViewer.js';
import { influenceFaceAttr, noteInfluenceFace, syncPersonTileInfluence } from '../lib/personTileDom.js';
import { influenceMarks } from './influenceMarks.js';
import { createInfluenceBadge, influenceBadgeHtml, syncInfluenceBadge, syncNameInfluenceBadge } from '../lib/influenceBadge.js';
import { installInfluenceFaceAudit } from './influenceFaceAuditHook.js';
import { refreshVideoAuthorInfluence, setVideoInfluenceOf } from '../lib/videoWatch/videoReplyAuthor.js';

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
  const el = /** @type {HTMLElement | null} */ (title.querySelector('.nlsb-speech-count'));
  const nameLink = title.querySelector('a, span');
  syncInfluenceBadge(el, mark, 'name', (made) => {
    if (nameLink) nameLink.insertAdjacentElement('afterend', made);
    else title.prepend(made);
  }, root.ownerDocument);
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
 *   marks?: ReturnType<typeof influenceMarks>
 * }} hooks
 */
export function createVenueInfluenceMark(hooks) {
  // 人数の読み出しは画面に1つの口(influenceMarks.js)。ここは席・吹き出し・発言パネルへの付け方だけ
  const marks = hooks.marks || influenceMarks();
  let influenceAnnounceOn = false;
  /** @type {Record<string, number>} */
  let influenceHighlightMem = {};
  let speechUid = '';
  /** @type {unknown} */
  let speechEntry = null;
  /** いま PICK UP に出ている人。人数はあとから届くので覚えておく @type {{ nameEl: HTMLElement, entry: unknown } | null} */
  let pickup = null;
  /** 開いているホバーカード @type {{ card: HTMLElement, uid: string } | null} */
  let hover = null;
  // 席の持ち主ごとの控え。ライブの席と動画の席は別々に描き直すので、片方の作り直しでもう片方を捨てない
  // (2026-12-24 本物の YouTube 動画で、人数が後から届いた 14 人の札が出なかった真因)
  /** @type {Map<string, { tile: HTMLElement, person: unknown }[]>} */
  const tileRefsByOwner = new Map();
  const allTileRefs = () => [...tileRefsByOwner.values()].flat();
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
  const syncLiveId = () => marks.setLiveId(hooks.getLiveId?.());

  /**
   * タップした席の本人。仮の数字だけに戻すと、他サービスの人数をニコニコの番号で引く。
   * @param {string} uid
   */
  const entryForSpeech = (uid) => {
    if (!uid) return null;
    for (const ref of allTileRefs()) {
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
   * @param {unknown} entry
   * @returns {{ label: string, gold: boolean } | null}
   */
  const markFor = (entry) => marks.markFor(entry);

  /**
   * 吹き出しの札は影響力のある人(金色)だけ。
   * @param {any} speech
   */
  const labelFor = (speech) => marks.goldLabelFor({
    userId: speech?.userId,
    channelId: speech?.channelId,
    ytChannelId: speech?.ytChannelId,
    login: speech?.login,
    handle: speech?.handle,
  });

  const api = {
    /**
     * @param {Record<string, { newValue?: unknown }> | null | undefined} changes
     * @returns {boolean} 人数の控えか配信者の人数が変わった
     */
    noteStorage(changes) {
      if (!changes) return false;
      if (Object.prototype.hasOwnProperty.call(changes, INFLUENCE_ANNOUNCE_KEY)) {
        influenceAnnounceOn = influenceAnnounceEnabled(changes[INFLUENCE_ANNOUNCE_KEY]?.newValue);
      }
      syncLiveId();
      return marks.noteChanges(changes);
    },
    /** 席のタイルへ、控えにある人数を付ける。新しい通信はしない。 @param {unknown[]} items */
    stamp(items) {
      laneEntryByUid = new Map();
      for (const item of Array.isArray(items) ? items : []) {
        const entry = item && typeof item === 'object' && /** @type {{ entry?: unknown }} */ (item).entry;
        const uid = entry && typeof entry === 'object' ? String(/** @type {{ userId?: unknown }} */ (entry).userId || '') : '';
        if (uid) laneEntryByUid.set(uid, entry);
      }
      marks.stampPeople(/** @type {any} */ (items));
      patchInfluenceTiles(topRefsWithLaneIds(), markFor); // 応援者トップは、いま入れ替えたレーンの行から ID を借りる
    },
    /** タップした人の人数。控えに無ければ null。 */
    markFor,
    /** 席の人を uid から引いた人数(席の本人の欄を優先)。 @param {unknown} uid */
    markForUid(uid) {
      const id = String(uid || '');
      return id ? markFor(entryForSpeech(id) || { userId: id, channelId: id }) : null;
    },
    /** 行から引いた人数。読み上げの枠の行は userId だけのことがある(YouTube などは仮の数字)ので、席の本人の行からも引く @param {unknown} entry */
    markForEntry(entry) {
      if (!entry || typeof entry !== 'object') return null;
      return markFor(entry) || api.markForUid(/** @type {{ userId?: unknown }} */ (entry).userId);
    },
    /** PICK UP の名前の横に人数を出す(無ければ消す)。 @param {HTMLElement | null | undefined} nameEl @param {unknown} entry */
    setPickup(nameEl, entry) {
      pickup = nameEl ? { nameEl, entry } : null;
      syncNameInfluenceBadge(nameEl, api.markForEntry(entry));
    },
    /** ホバーカードの名前の横の人数。人数があとから届いたときも付く(paintCounts)。閉じたら card に null @param {HTMLElement | null} card @param {unknown} uid */
    setHoverCard(card, uid) {
      // 閉じたカードは前の人の顔を持ったまま残るので、計器が数えないように人の印を外す
      if (!card && hover) noteInfluenceFace(hover.card, null);
      hover = card ? { card, uid: String(uid || '') } : null;
      api.paintHoverCard();
    },
    paintHoverCard() {
      if (!hover) return;
      const { card, uid } = hover;
      const mark = api.markForUid(uid);
      noteInfluenceFace(card, api.personForUid(uid));
      const name = card.querySelector('.nlsb-hover-card__name');
      if (name) syncInfluenceBadge(/** @type {HTMLElement | null} */ (name.querySelector('.nlsb-speech-count')), mark, 'name', (made) => name.append(made), card.ownerDocument);
      card.querySelector('.nlsb-hover-card__none')?.remove(); // カードは使い回すので前の人の一言を消す
      const missing = mark ? '' : api.missingForUid(uid);
      const id = missing ? card.querySelector('.nlsb-hover-card__id') : null;
      if (!id) return;
      const none = card.ownerDocument.createElement('div');
      none.className = 'nlsb-hover-card__id nlsb-hover-card__none';
      none.textContent = missing;
      id.after(none);
    },
    /** @param {unknown} uid その uid の札を引くときの人(席の本人の行・無ければ uid だけ) */
    personForUid(uid) {
      const id = String(uid || '');
      if (!id) return null;
      if (id === speechUid && speechEntry) return speechEntry;
      return entryForSpeech(id) || { userId: id, channelId: id };
    },
    /** @param {unknown} uid */
    missingForUid(uid) {
      const id = String(uid || '');
      return id ? marks.missingText(entryForSpeech(id) || { userId: id, channelId: id }) : '';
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
      return influenceBadgeHtml(id ? markFor(api.personForUid(id)) : null, 'name');
    },
    /** @param {string} [owner] 席を作り直す側(ライブの席 'seats'・動画の席 'video') */
    beginTiles(owner = 'seats') {
      tileRefsByOwner.set(owner, []);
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
     * @param {string} [owner]
     */
    noteTile(tile, person, owner = 'seats') {
      if (!(tile instanceof HTMLElement)) return;
      const ref = { tile, person };
      const refs = tileRefsByOwner.get(owner);
      if (refs) refs.push(ref);
      else tileRefsByOwner.set(owner, [ref]);
      patchInfluenceTiles([/** @type {any} */ (ref)], markFor);
    },
    /**
     * 開いている発言パネルと、覚えている席の数字だけを追従する。
     * @param {ParentNode | null | undefined} panel
     */
    paintCounts(panel) {
      refreshSpeechCount(panel, speechUid, markFor, speechEntry);
      patchInfluenceTiles(allTileRefs(), markFor);
      patchInfluenceTiles(topRefsWithLaneIds(), markFor);
      if (pickup) syncNameInfluenceBadge(pickup.nameEl, api.markForEntry(pickup.entry));
      api.paintHoverCard();
      // 動画の席の返信した人(行は HTML で描くので、席のように覚えていない)
      if (typeof document !== 'undefined') refreshVideoAuthorInfluence(document.querySelector('.nlsb-root') || document);
    },
    /**
     * 既にある席の数字だけを追従する。席の作り直しはしない。
     * @param {Array<{ tile?: HTMLElement, person?: { entry?: unknown } }> | null | undefined} refs
     */
    patchTiles(refs) {
      patchInfluenceTiles(refs, markFor);
    },
    load() {
      syncLiveId();
      try {
        chrome.storage.local.get([INFLUENCE_ANNOUNCE_KEY]).then((bag) => {
          influenceAnnounceOn = influenceAnnounceEnabled(bag?.[INFLUENCE_ANNOUNCE_KEY]);
        }).catch(() => {});
      } catch { /* 拡張が無い */ }
    },
    /**
     * @param {HTMLElement} element
     * @param {any} speech
     * @param {number} now
     */
    attach(element, speech, now) {
      const influenceLabel = labelFor(speech);
      if (!influenceLabel) return;
      const tag = createInfluenceBadge(document, { label: influenceLabel, gold: true }, 'bubble');
      if (!tag) return;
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
  return api;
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
    });
  }
  return sharedMark;
}

/** @param {unknown} uid */
export function noteVenueSpeechUid(uid) {
  venueMark().noteSpeechUid(uid);
}

/** 発言一覧の見出しの箱に付ける印(札と同じ人で、計器が数える) @param {unknown} uid */
export function venueSpeechFaceAttr(uid) {
  return influenceFaceAttr(venueMark().personForUid(uid));
}

/**
 * @param {unknown} uid
 * @returns {string}
 */
export function venueSpeechCountHtml(uid) {
  return venueMark().speechCountHtml(uid);
}

/** 開いたホバーカード(閉じたら null)に、その人の人数か「無い」の一言を出す。 @param {HTMLElement | null} card @param {unknown} uid */
export function setVenueHoverCard(card, uid) {
  venueMark().setHoverCard(card, uid);
}

/**
 * 札を引くときの人(venueInfluenceMarkFor と同じ選び方)。計器が顔に覚えさせる。
 * @param {unknown} entry
 * @returns {unknown}
 */
export function venueInfluencePersonFor(entry) {
  if (typeof entry === 'string') return venueMark().personForUid(entry);
  if (!entry || typeof entry !== 'object') return null;
  if (venueMark().markFor(entry)) return entry;
  const uid = String(/** @type {{ userId?: unknown }} */ (entry).userId || '');
  return uid ? venueMark().personForUid(uid) : entry;
}

/**
 * 控えにある、その人の人数の札。無ければ null。
 * @param {unknown} entry
 * @returns {{ label: string, gold: boolean } | null}
 */
export function venueInfluenceMarkFor(entry) {
  if (typeof entry === 'string') return venueMark().markForUid(entry);
  return venueMark().markForEntry(entry);
}

/**
 * PICK UP の名前の横に、その人の人数を出す(無ければ消す)。人数があとから届いたときも付く。
 * @param {HTMLElement | null | undefined} nameEl
 * @param {unknown} entry
 */
export function markVenuePickup(nameEl, entry) {
  noteInfluenceFace(nameEl?.closest('.nlsb-pickup'), venueInfluencePersonFor(entry));
  venueMark().setPickup(nameEl, entry);
}

/** @param {unknown[]} items */
export function stampVenueLane(items) {
  venueMark().stamp(items);
}

/** @param {Array<{ tile: HTMLElement, person: unknown }>} refs */
export function noteVenueTopTiles(refs) {
  venueMark().setTopTiles(refs);
}

/** @param {string} [owner] */
export function beginVenueTiles(owner) {
  venueMark().beginTiles(owner);
}

/**
 * @param {HTMLElement} tile
 * @param {unknown} person
 * @param {string} [owner]
 */
export function noteVenueTile(tile, person, owner) {
  venueMark().noteTile(tile, person, owner);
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
  // 2026-12-30: 会場は動画の返信した人の札の人数を引く関数を登録していなかった。行を描くときも付け直すときも札が付かず、YouTube 動画の会場で返信した人の札が出なかった
  setVideoInfluenceOf((person) => influenceMarks().markFor(person));
  if (typeof document !== 'undefined' && typeof document.querySelector === 'function') refreshVideoAuthorInfluence(document.querySelector('.nlsb-root') || document);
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
    // 控え・配信者の人数が変わったら、覚えている席と発言パネルだけ塗り直す(読み出しの口が知らせる)
    influenceMarks().subscribe(() => mark.paintCounts(influenceHooks.speechPanel));
    wiredInfluence = {
      load: () => mark.load(),
      listener: (changes, areaName) => {
        // 人数の変化は読み出しの口が知らせる。ここは読み上げの設定だけ
        if (areaName === 'local' && changes && changes[INFLUENCE_ANNOUNCE_KEY]) mark.noteStorage({ [INFLUENCE_ANNOUNCE_KEY]: changes[INFLUENCE_ANNOUNCE_KEY] });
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

/**
 * 応援者トップの帯を「影響力」に切り替えたときの並び。順位の付け方はレポート・横の欄と同じ(influenceRanking.js)。
 * @template {{ userId?: unknown, count?: unknown }} P
 * @param {readonly P[]} participants 会場に来た人(配信者は入れない)
 * @param {number} max
 * @returns {Array<{ rank: number, participant: P }>}
 */
export function venueInfluenceTop(participants, max) {
  const mark = venueMark();
  return influenceMarks()
    .rankPeople(participants, { personsOf: (p) => [p, mark.personForUid(p.userId)], commentsOf: (p) => Number(p.count) || 0, uidOf: (p) => p.userId })
    .slice(0, max)
    .map((r) => ({ rank: r.rank, participant: r.item }));
}

/** 控えか配信者の人数が変わったら呼ぶ。 @param {() => void} fn @returns {() => void} 止める */
export function onVenueInfluenceChange(fn) {
  return influenceMarks().subscribe(fn);
}
