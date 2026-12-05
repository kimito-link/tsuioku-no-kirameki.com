/**
 * ライブ中の記録件数を、保存の数え方と画面の数え方のあいだで往復させない。
 *
 * 保存(buildDedupeKey)は「放送|コメント番号|本文」なので、同じ番号でも本文が違うと別件になる。
 * 画面(storedCommentDedupeKey)は番号があるとき番号だけで畳む。約300件なら差は小さく、同じ集まり。
 * 一度その差を見たら、画面の件数(少ない方)を正にして、同じ配信ではそこから減らない。
 * 片側しか無いあいだは大きい方を出す(読み途中の短い配列で正本を潰さない)。ただしその大きい方は
 * 正本として固定しない。あとから両方そろったとき、一度だけ少ない方へ直す。
 *
 * 人数は userId で前の並びと今回の並びを足す。空の今回は前を返す。名前もIDも無い行は足さない。
 */

import { buildDedupeKey } from './commentRecord.js';
import { storedCommentDedupeKey } from './storedCommentDedupeKey.js';
import { normalizeMonotonicLiveId } from './monotonicCommentCount.js';
import { isGenericComeviewName } from './comeviewRows.js';
import { venueParticipantKey, VENUE_FULLSCREEN_MAX_SEATS } from './venueSeats.js';
import { parseDisplayCountText, selectDisplayRecordedCount } from './displayRecordedCount.js';

/** これより長い配列は毎描画でキーを作らない(件数はそのまま使う)。 */
const COUNT_SCAN_MAX_ROWS = 5000;

/**
 * @param {unknown} value
 * @returns {number}
 */
function positiveInt(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/**
 * 保存と同じキーで何件か。番号があっても本文が違えば別件。
 * @param {unknown} liveId
 * @param {unknown} rows
 * @returns {number}
 */
export function countByStorageDedupeKey(liveId, rows) {
  const list = Array.isArray(rows) ? rows : [];
  if (list.length > COUNT_SCAN_MAX_ROWS) return list.length;
  const seen = new Set();
  const lid = String(liveId || '');
  for (const row of list) {
    const rec = row && typeof row === 'object' ? row : {};
    seen.add(buildDedupeKey(lid, rec));
  }
  return seen.size;
}

/**
 * 画面と同じキーで何件か。番号がある行は本文を見ない。
 * @param {unknown} rows
 * @returns {number}
 */
export function countByDisplayDedupeKey(rows) {
  const list = Array.isArray(rows) ? rows : [];
  if (list.length > COUNT_SCAN_MAX_ROWS) return list.length;
  const seen = new Set();
  for (const row of list) {
    const rec = row && typeof row === 'object' ? row : {};
    seen.add(storedCommentDedupeKey(rec));
  }
  return seen.size;
}

/**
 * 差が2割以内なら同じ集まり(302と324は同じ。1と1956、25と324は別)。
 * @param {unknown} a
 * @param {unknown} b
 * @returns {boolean}
 */
export function countsAreSameSet(a, b) {
  const x = positiveInt(a);
  const y = positiveInt(b);
  if (x <= 0 || y <= 0) return false;
  const min = Math.min(x, y);
  const max = Math.max(x, y);
  return min * 5 >= max * 4;
}

/**
 * @returns {{ lv: string, held: number, sawPair: boolean, corrected: boolean }}
 */
export function createLiveCountAgreementState() {
  return { lv: '', held: 0, sawPair: false, corrected: false };
}

/**
 * @param {{ lv: string, held: number, sawPair: boolean, corrected: boolean }} state
 * @param {unknown} liveId
 * @param {unknown} storageCount 保存キー・パネル・索引の件数
 * @param {unknown} displayCount 画面キーで畳んだ件数。無いときは 0
 * @returns {number}
 */
export function holdAgreedLiveCount(state, liveId, storageCount, displayCount) {
  const storage = positiveInt(storageCount);
  const display = positiveInt(displayCount);
  const norm = normalizeMonotonicLiveId(liveId);
  if (!norm) {
    if (state && state.held > 0) return state.held;
    return Math.max(storage, display);
  }
  if (!state || typeof state !== 'object') return Math.max(storage, display);
  if (state.lv !== norm) {
    state.lv = norm;
    state.held = 0;
    state.sawPair = false;
    state.corrected = false;
  }
  if (countsAreSameSet(storage, display)) {
    const collapsed = Math.min(storage, display);
    const disagree = storage !== display;
    if (!state.sawPair) {
      state.sawPair = true;
      state.held = collapsed;
      state.corrected = disagree;
    } else if (!state.corrected && disagree && collapsed < state.held) {
      state.held = collapsed;
      state.corrected = true;
    } else if (collapsed > state.held) {
      state.held = collapsed;
    }
    return state.held;
  }
  if (state.sawPair && state.held > 0) return state.held;
  return Math.max(storage, display, state.held);
}

/**
 * 同じ配信のあいだ、短い並びで人を消さない。空なら前の並び。名前もIDも無い行は足さない。
 * @param {unknown} prev
 * @param {unknown} incoming
 * @param {number} [cap]
 * @returns {any[]}
 */
export function retainVenuePeople(prev, incoming, cap = VENUE_FULLSCREEN_MAX_SEATS) {
  const before = Array.isArray(prev) ? prev : [];
  const next = Array.isArray(incoming) ? incoming : [];
  if (next.length === 0) return before.slice();
  const limit = Number.isFinite(Number(cap)) && Number(cap) > 0
    ? Math.floor(Number(cap))
    : VENUE_FULLSCREEN_MAX_SEATS;
  /** @type {any[]} */
  const out = [];
  const seen = new Set();
  const push = (/** @type {any} */ row) => {
    if (out.length >= limit) return;
    const key = venueParticipantKey(row, isGenericComeviewName);
    if (!key || seen.has(key)) return;
    seen.add(key);
    out.push(row);
  };
  for (const row of next) push(row);
  for (const row of before) push(row);
  return out;
}

/** ポップアップ文書ごとの覚え。横の欄は別の文書なので、同じ関数でも覚えは別。 */
const _popupSession = {
  hold: createLiveCountAgreementState(),
  lastDisplay: 0,
  /** @type {unknown[]|null} */
  cacheArr: null,
  cacheN: 0
};

/** 会場文書ごとの覚え。ポップアップとは別のヒープ。 */
const _venueHold = createLiveCountAgreementState();

/**
 * すでに大きい方を覚えた単調ゲートを、両方がそろって少ない方へ直したときだけ一度下げる。
 * @param {string} norm
 * @param {number} agreed
 * @param {unknown} monotonicState
 * @param {unknown} storyDiagState
 */
function dropLatchedCountOnce(norm, agreed, monotonicState, storyDiagState) {
  const mono = monotonicState && typeof monotonicState === 'object'
    ? /** @type {{ lv?: string, max?: number }} */ (monotonicState)
    : null;
  if (mono && mono.lv === norm && typeof mono.max === 'number' && mono.max > agreed) mono.max = agreed;
  const maps = storyDiagState && typeof storyDiagState === 'object'
    ? /** @type {{ maps?: { total?: Map<string, number> } }} */ (storyDiagState).maps
    : null;
  const totalMap = maps && maps.total;
  if (totalMap instanceof Map) {
    const prev = totalMap.get(norm);
    if (typeof prev === 'number' && prev > agreed) totalMap.set(norm, agreed);
  }
}

/**
 * 画面に出す件数。配信IDが lv でない(動画・空)ときは渡された数をそのまま返す。
 * 行があるときは画面キーで畳む。行が無いときは直前の画面件数を使う。
 * @param {unknown} lv
 * @param {unknown} storageCount
 * @param {unknown[]|null|undefined} rows
 * @param {unknown} [monotonicState]
 * @param {unknown} [storyDiagState]
 * @returns {number}
 */
export function agreeShownLiveCount(lv, storageCount, rows, monotonicState, storyDiagState) {
  const storage = positiveInt(storageCount);
  const norm = normalizeMonotonicLiveId(lv);
  if (!norm) {
    const raw = Number(storageCount);
    return Number.isFinite(raw) ? raw : 0;
  }
  if (_popupSession.hold.lv && _popupSession.hold.lv !== norm) {
    _popupSession.lastDisplay = 0;
    _popupSession.cacheArr = null;
    _popupSession.cacheN = 0;
  }
  let display = 0;
  if (Array.isArray(rows) && rows.length > 0) {
    if (rows.length > COUNT_SCAN_MAX_ROWS) display = rows.length;
    else if (_popupSession.cacheArr === rows) display = _popupSession.cacheN;
    else {
      display = countByDisplayDedupeKey(rows);
      _popupSession.cacheArr = rows;
      _popupSession.cacheN = display;
    }
    if (display > _popupSession.lastDisplay) _popupSession.lastDisplay = display;
  } else if (norm) {
    display = _popupSession.lastDisplay;
  }
  const beforePair = _popupSession.hold.sawPair;
  const beforeCorrected = _popupSession.hold.corrected;
  const agreed = holdAgreedLiveCount(_popupSession.hold, norm, storage, display);
  const correctedNow = _popupSession.hold.sawPair && (!beforePair || (!beforeCorrected && _popupSession.hold.corrected));
  if (correctedNow) dropLatchedCountOnce(norm, agreed, monotonicState, storyDiagState);
  return agreed;
}

/**
 * 会場の記録チップを、保存件数と鏡の件数で揃える。純関数のモデルは触らず、描く直前だけ書き換える。
 * @param {any} model
 * @param {unknown} liveId
 * @param {unknown} storageCount
 * @param {unknown} mirrorSnap
 * @param {unknown} selfSnap
 * @returns {any}
 */
export function agreeVenueStatStripModel(model, liveId, storageCount, mirrorSnap, selfSnap) {
  const mirrorN = parseDisplayCountText(mirrorSnap && /** @type {any} */ (mirrorSnap).recordsText) || 0;
  const selfN = parseDisplayCountText(selfSnap && /** @type {any} */ (selfSnap).recordsText) || 0;
  const display = mirrorN > 0 ? mirrorN : selfN;
  const agreed = holdAgreedLiveCount(_venueHold, liveId, storageCount, display);
  if (!(agreed > 0) || !model || !Array.isArray(model.items)) return model;
  const chip = model.items.find((/** @type {any} */ it) => it && it.key === 'records');
  if (chip && !chip.isPlaceholder) {
    const shown = parseDisplayCountText(chip.text);
    if (shown != null && shown !== agreed) chip.text = agreed.toLocaleString('ja-JP');
  }
  return model;
}

/**
 * 会場の診断鏡へ渡す直前に、同じ集まりのときだけ件数を揃える。鏡関数そのものは純関数のまま。
 * @param {unknown} snap
 * @param {unknown} panel
 * @param {unknown} liveId
 * @returns {{ snap: unknown, panel: unknown }}
 */
export function agreeVenueStoryDiagInputs(snap, panel, liveId) {
  const panelN = panel ? selectDisplayRecordedCount(/** @type {any} */ (panel)) : 0;
  const mirrorTotal = Number(snap && /** @type {any} */ (snap).total);
  const mirrorN = Number.isFinite(mirrorTotal) && mirrorTotal > 0 ? Math.floor(mirrorTotal) : 0;
  const agreed = holdAgreedLiveCount(_venueHold, liveId, panelN, mirrorN);
  let nextSnap = snap;
  let nextPanel = panel;
  if (countsAreSameSet(panelN, mirrorN) && agreed > 0) {
    if (snap && typeof snap === 'object' && Number(/** @type {any} */ (snap).total) !== agreed) {
      nextSnap = { .../** @type {Record<string, unknown>} */ (snap), total: agreed };
    }
    if (panel && typeof panel === 'object' && selectDisplayRecordedCount(/** @type {any} */ (panel)) !== agreed) {
      nextPanel = { .../** @type {Record<string, unknown>} */ (panel), recordedCount: agreed };
    }
  }
  return { snap: nextSnap, panel: nextPanel };
}
