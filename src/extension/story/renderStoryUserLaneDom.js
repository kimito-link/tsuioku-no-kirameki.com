// @ts-nocheck — DOM 専用; 候補行は popup 由来のゆるい形をそのまま渡す
/**
 * 応援ユーザーレーン DOM の同期（popup-entry から切り出し・状態は引数で受け取る）。
 */

import { srcCompareKey } from '../../lib/srcKeyFingerprint.js';
import { mayBuildNewLaneTileNow, shouldFillLaneProgressively } from '../../lib/laneProgressiveFill.js';
import {
  buildStoryUserLaneEmptyNoteGiftHtml,
  buildStoryUserLaneEmptyNoteKontaHtml,
  buildStoryUserLaneEmptyNoteLinkHtml,
  buildStoryUserLaneEmptyNoteTanuHtml,
  buildStoryUserLaneGuideAdHtml,
  buildStoryUserLaneGuideFootAndRecordedHtml,
  buildStoryUserLaneGuideGiftHtml,
  buildStoryUserLaneGuideKontaHtml,
  buildStoryUserLaneGuideTanuHtml,
  buildStoryUserLaneGuideTopHtml,
  buildStoryUserLaneStatsLegendHtml
} from '../../lib/storyUserLaneGuideHtml.js';
// v0.1.1562: タイル 3 行目(🎁📣💬)の文字列化(純関数・葉lib)。値の合成は popup 側で 1 回だけ行い鏡で運ぶ。
import { formatLaneTilePulse, formatLaneTileStats } from '../../lib/laneTileStats.js';
import { buildStoryUserLaneStackAriaLabel } from '../../lib/supportVisualStoryCopy.js';
import { buildPersonTileEl, syncPersonTileInfluence } from '../../lib/personTileDom.js';
import { setHiddenIfChanged } from '../../lib/domWriteIfChanged.js';
import { createViewportGate } from '../../lib/avatarPartsComposer.js';
import { judgeLaneWindow } from '../../lib/laneWindowVerdict.js';
import {
  VIRTUAL_FACE_MIN_TILES,
  visibleRange,
  gridMetrics,
  laneItemsLookLikeVenue,
} from '../../lib/virtualFaceGrid.js';
import {
  measureVirtualLaneGeometry,
  fallbackVirtualLaneGeometry,
  applyLaneWindowPadding,
  clearLaneWindowPadding,
  markLaneItemCount,
  clearLaneItemCount,
  bindVirtualLaneListeners,
  laneScrollOffset,
  laneElLooksLikeVenue,
} from './virtualFaceLaneDom.js';
import { compactLaneAvatarUrl } from '../../lib/compactLaneAvatarUrl.js';
// v0.1.1113 実DOM census(Tri-Parity): タイルへ照合キーを恒久刻印するための純関数(葉lib同士=循環なし)。
import { venueLaneParityKey } from '../../lib/venueLaneParity.js';
import { laneThumbFlag } from '../../lib/faceImg.js';
// 2026-07-20 診断先行(①POP「クリック不能な手カーソル」実害確定): タイル実体(span)なのに
//   computed cursor が pointer になっている個体を数えるだけの計器(観測のみ・修正はしない)。
import {
  createStoryUserLaneClickAffordanceParityState,
  observeStoryUserLaneClickAffordance
} from '../../lib/storyUserLaneClickAffordanceParity.js';
// 2026-07-20 診断先行(①POP「名前ありゆっくり顔」実害確定): 会場専用だった計器を①POPにも適用
//   (観測のみ・修正はしない)。
import {
  createVenueYukkuriNamedCensusState,
  observeVenueYukkuriNamedTile
} from '../../lib/venueYukkuriNamedCensus.js';
// ★2026-08-18 中身LOD(枠は残す・中身だけ空にする): DOM要素数が業界基準の9倍(実測13,682)
//   だったことへの対処。判定・枠ビルダー・IO管理は laneContentLod.js に集約する
//   (ここは「どこで呼ぶか」だけ=ちらつき対策の鍵 storyLaneTierBodyKey には一切触れない)。
import {
  buildHollowTileEl,
  countHollowTiles,
  forgetLaneContentLod,
  isAlreadyFilled,
  observeHollowTile,
  shouldRenderHollow
} from './laneContentLod.js';

/**
 * @typedef {{
 *   stack: HTMLElement,
 *   laneLink: HTMLElement,
 *   laneGift: HTMLElement,
 *   laneKonta: HTMLElement,
 *   laneTanu: HTMLElement,
 *   hintLink: HTMLElement | null,
 *   linkWrap: HTMLElement | null,
 *   giftWrap: HTMLElement | null,
 *   guideTop: HTMLElement | null,
 *   guideLinesTop: HTMLElement | null,
 *   guideMidGift: HTMLElement | null,
 *   guideLinesMidGift: HTMLElement | null,
 *   guideMidKonta: HTMLElement | null,
 *   guideLinesMidKonta: HTMLElement | null,
 *   guideMidTanu: HTMLElement | null,
 *   guideLinesMidTanu: HTMLElement | null,
 *   guideBottom: HTMLElement | null,
 *   guideLinesBottom: HTMLElement | null
 * }} StoryUserLaneDomElements
 */

/**
 * @typedef {{
 *   storyAvatarLoadGuard: { pickDisplaySrc: (s: string, personKey?: string) => string, noteRemoteAttempt: (img: HTMLImageElement, requested: string, personKey?: string) => void },
 *   isHttpOrHttpsUrl: (u: unknown) => boolean,
 *   storyTileUsesYukkuriTvStyle: (requested: string, display: string) => boolean,
 *   upgradeAnonymousAvatarImage?: (img: HTMLImageElement, userKey: string, sizePx?: number) => unknown,
 *   cachedAnonymousFace?: (userKey: string) => string
 * }} StoryUserLaneDomIo
 */

/**
 * ★v0.1.1039(応援レーン churn 根治): 段(lane el)ごとに「前回描いた items の body key」を覚え、同一なら DOM を
 *   一切触らずスキップする。北極星 paintTopSupportRankStyleIntoElement の WeakMap ブロック diff-skip を per-lane に踏襲。
 *   真因: syncStorySourceEntries が毎 poll で gift/ad picks を [] にリセット→2段paint で全 fillLaneTier が無条件 innerHTML=''
 *   →内容同一の段(りんく/こん太/たぬ姉)まで img 破棄→再ロードして「出たり消えたり」churn。key 一致で温存すれば img が生き churn 消滅。
 * @type {WeakMap<HTMLElement, string>}
 */
const _laneTierLastKey = new WeakMap();

/**
 * 段を「前回と同じ」とみなさせない(次の描画で必ず貼り替える)。
 * 会場で席の持ち主が段をまたいで変わったとき、前後の段を作り直させるために使う(venueBar.js・2026-10-13)。
 * @param {HTMLElement|null|undefined} laneEl
 */
export function invalidateStoryUserLaneTierKey(laneEl) {
  if (laneEl) {
    _laneTierLastKey.delete(laneEl);
    _laneTierTileKeys.delete(laneEl); // v0.1.1692: 作り直しを求められた段は、タイルも使い回さない
  }
}

/**
 * ★v0.1.1562: 段(lane el)ごとに「いま描いているタイル本体の控え(items と同じ並び)」を持つ。
 *   diff-skip で DOM を触らない回でも、stats(data-stats)だけを【その場で】更新するため(DOM query ゼロ)。
 *   diff-skip が成立する=body key 一致=items の並びが同一、なので index で引いてよい(uid 衝突に強い)。
 *   ★storyLaneTierBodyKey には stats を入れない(ちらつき対策 6 版の鍵を揺らさない)。
 * @type {WeakMap<HTMLElement, Array<HTMLElement|null>>}
 */
const _laneTileNodes = new WeakMap();

/**
 * v0.1.1692: 段(lane el)ごとに「前回描いた人ごとの見た目の鍵(items と同じ並び)」を持つ。
 *   段の貼り替えで、鍵が同じ人のタイル(=_laneTileNodes の同じ並びの要素)をそのまま使い回すため。
 * @type {WeakMap<HTMLElement, string[]>}
 */
const _laneTierTileKeys = new WeakMap();

/**
 * タイル本体の meta に data-stats を付け外しする。値が同じなら DOM に書かない。
 *   枠だけ(hollow)のタイルには meta が無い=何もしない(中身が詰まった後の sync / 置換時に付く)。
 * @param {HTMLElement|null|undefined} tileEl
 * @param {unknown} p PersonTileItem(stats? を持つ)
 */
function applyLaneTileStatsAttr(tileEl, p) {
  const metaEl = tileEl && tileEl.lastElementChild;
  if (!metaEl || !metaEl.classList || !metaEl.classList.contains('nl-story-userlane-meta')) return;
  // v0.1.2226 LANE_TILE_WRITE_MEMO: 書く中身を決める元の値(stats 3つ・pulse 4つ)が、このタイルに前回書いたときと同じなら何もしない。
  //   描かない経路(sig-same)は描き直しのたびに全タイルへ来る(箱の実測: 横の欄の描き直しの約1割)。属性の読み・整形・比較を省く。
  //   この属性(data-stats / data-pulse / data-pulse-tier / is-gifted / is-hot)を書くのはこの関数だけ。
  //   タイルや meta を作り直したら別の要素=控えは無い=従来どおり書く。
  const writeKey = laneTileWriteKey(p);
  const prev = _laneTileWriteMemo.get(metaEl);
  if (prev && prev.tileEl === tileEl && prev.key === writeKey) return;
  const text = formatLaneTileStats(p && /** @type {any} */ (p).stats);
  const cur = metaEl.getAttribute('data-stats');
  if (text) {
    if (cur !== text) metaEl.setAttribute('data-stats', text);
  } else if (cur !== null) {
    metaEl.removeAttribute('data-stats');
  }
  applyLaneTilePulseAttr(tileEl, p);
  _laneTileWriteMemo.set(metaEl, { tileEl, key: writeKey });
}

/** @type {WeakMap<Element, { tileEl: Element, key: string }>} */
const _laneTileWriteMemo = new WeakMap();

/**
 * タイルに書く stats / pulse を決める元の値だけを並べた鍵(整形はしない=安い)。
 * @param {unknown} p PersonTileItem
 * @returns {string}
 */
function laneTileWriteKey(p) {
  const s = /** @type {any} */ (p)?.stats;
  const u = /** @type {any} */ (p)?.pulse;
  return s || u
    ? `${s?.giftPt}\u0001${s?.adPt}\u0001${s?.commentCount}\u0001${u?.giftDelta}\u0001${u?.giftTier}\u0001${u?.heat}\u0001${u?.heatTier}`
    : '';
}

/** 属性を「値が変わったときだけ」書く/消す(同値の再書き込みは style 再計算とアニメ再発火の元)。 */
function setAttrIfChanged(el, name, value) {
  const cur = el.getAttribute(name);
  if (value) {
    if (cur !== value) el.setAttribute(name, value);
  } else if (cur !== null) {
    el.removeAttribute(name);
  }
}

/**
 * v0.1.1565/1566: 増分バッジ(ギフト +N pt / 熱い人 +N件)。タイル本体(cell)に data-pulse / data-pulse-tier /
 *   is-gifted / is-hot を付け外しする。
 *   クラスは状態が変わるときだけ触る=CSS の一発アニメは「付いた瞬間」に 1 回だけ走り、同値の再描画では再発火しない。
 *   値は鏡で運ばれた pulse を読むだけ(会場・別窓は計算しない)。
 * @param {HTMLElement} tileEl
 * @param {unknown} p
 */
function applyLaneTilePulseAttr(tileEl, p) {
  const { text, kind, tier } = formatLaneTilePulse(p && /** @type {any} */ (p).pulse);
  setAttrIfChanged(tileEl, 'data-pulse', text);
  setAttrIfChanged(tileEl, 'data-pulse-tier', text ? tier : '');
  const gifted = kind === 'gift';
  if (tileEl.classList.contains('is-gifted') !== gifted) tileEl.classList.toggle('is-gifted', gifted);
  const hot = kind === 'hot'; // v0.1.1566: 直近60秒にコメントが増えた人(gift と同時には出さない)
  if (tileEl.classList.contains('is-hot') !== hot) tileEl.classList.toggle('is-hot', hot);
}

/**
 * 控え済みタイルへ stats だけを反映する(貼り替えない)。控えと items の件数が食い違う段は触らない。
 *   人の多い段は見えている行のタイルしか無い(仮想化)ので、タイルの laneIndex で相手を引く。
 *   ここで件数の食い違いとして飛ばしていたため、静かな配信で札が1分を過ぎても残った(2026-12-23)。
 * @param {HTMLElement|null|undefined} laneEl
 * @param {unknown[]} items
 */
function syncLaneTierStatsInPlace(laneEl, items) {
  const nodes = laneEl ? _laneTileNodes.get(laneEl) : null;
  if (!nodes || !Array.isArray(items)) return;
  const virtual = _laneVirtual.get(/** @type {HTMLElement} */ (laneEl));
  if (virtual) virtual.setItems(items);
  else if (nodes.length !== items.length) return;
  for (let i = 0; i < nodes.length; i += 1) {
    const node = nodes[i];
    // v0.1.1568: 控えは index 対応なので、縮小ガード・鏡 skip のように「DOM は旧のまま・供給だけ新しい」経路で
    //   別人の値を貼らないよう、タイルに刻んだ照合キー(dataset.userKey)と一致するときだけ書く。
    //   (laneContentLod.wiring.test.js が「最初の continue;」までを文字列スキャンするので、ここでは continue を使わない)
    const item = items[virtual ? Number(node?.dataset?.laneIndex) : i];
    const sameWho = !node || !node.dataset || node.dataset.userKey === venueLaneParityKey(item);
    if (sameWho) { applyLaneTileStatsAttr(node, item); syncPersonTileInfluence(node, item); }
  }
}

/** buckets のどこかに表示できる stats があるか(脚注の出し分け用)。 */
function bucketsHaveTileStats(buckets) {
  for (const tier of ['link', 'gift', 'ad', 'konta', 'tanu']) {
    const arr = buckets && Array.isArray(buckets[tier]) ? buckets[tier] : [];
    for (const p of arr) if (p && p.stats && formatLaneTileStats(p.stats)) return true;
  }
  return false;
}

/** 描かない経路の理由(skipStoryUserLanePaint の第3引数)。件数は診断用に数える。 */
const SKIP_REASONS = ['sig-same', 'shrink-guard', 'mirror-sig-same'];
const _paintSkipCount = { 'sig-same': 0, 'shrink-guard': 0, 'mirror-sig-same': 0 };

/** 計器の現在値(描かずに属性だけ追従した回数・理由別)。 */
export function getStoryLanePaintSkipCounts() {
  return { ..._paintSkipCount };
}

/**
 * ★v0.1.1572: 「描かない経路」の【唯一の入口】。paint を呼ばずに return する経路は、必ずこれを通す。
 *   以前は popup-entry の3つの return の直前に syncStoryUserLaneStatsInPlace を手で書き、足し忘れは
 *   実機でだけ「数字が更新されない」になった(テストは paint 経路しか通らない)。入口を1つにして
 *   wiring テストが呼び出し件数(3)で固定する。理由は SKIP_REASONS のどれか(未知の理由は throw=打ち間違いを通さない)。
 * @param {StoryUserLaneDomElements} els
 * @param {{ link?: unknown[], gift?: unknown[], ad?: unknown[], konta?: unknown[], tanu?: unknown[] }} buckets
 * @param {'sig-same'|'shrink-guard'|'mirror-sig-same'} reason
 */
export function skipStoryUserLanePaint(els, buckets, reason) {
  if (!SKIP_REASONS.includes(reason)) throw new Error('skipStoryUserLanePaint: unknown reason ' + String(reason));
  _paintSkipCount[reason] += 1;
  syncStoryUserLaneStatsInPlace(els, buckets);
}

/**
 * ★v0.1.1562: 「描かない経路」(popup の sig 一致・縮小ガード・鏡 skip)から呼ぶ。
 *   DOM は貼り替えず、各段の data-stats と脚注の注記だけを最新の buckets に合わせる。
 *   テストは paint 経路しか通らないので、呼び忘れると実機でだけ「件数が更新されない」になる
 *   (laneTilePresentation.wiring.test.js が呼び出し件数で固定)。
 * @param {StoryUserLaneDomElements} els
 * @param {{ link?: unknown[], gift?: unknown[], ad?: unknown[], konta?: unknown[], tanu?: unknown[] }} buckets
 */
export function syncStoryUserLaneStatsInPlace(els, buckets) {
  if (!els || !buckets) return;
  syncLaneTierStatsInPlace(els.laneLink, buckets.link || []);
  syncLaneTierStatsInPlace(els.laneGift, buckets.gift || []);
  syncLaneTierStatsInPlace(els.laneAd, buckets.ad || []);
  syncLaneTierStatsInPlace(els.laneKonta, buckets.konta || []);
  syncLaneTierStatsInPlace(els.laneTanu, buckets.tanu || []);
  const bottom = els.guideLinesBottom;
  if (!bottom || typeof bottom.querySelector !== 'function') return;
  const foot = bottom.querySelector('.nl-story-userlane-guide__foot');
  if (!foot) return; // 脚注自体が無い(会場の guides:false 等)なら注記も足さない
  const legend = bottom.querySelector('.nl-story-userlane-guide__legend');
  const want = bucketsHaveTileStats(buckets);
  if (want && !legend) foot.insertAdjacentHTML('afterend', buildStoryUserLaneStatsLegendHtml());
  else if (!want && legend) legend.remove();
}

/**
 * ★v0.1.1040(計器・観測のみ): 段(lane名)ごとに「実際に replaceChildren した回数(=DOM churn)」を数える。
 *   ちらつきの真因(どの段が・何回・どの経路で貼り替わるか)を状態速報から確定するため。件数のみ・PIIなし。
 *   lane 名は el.id 由来(sceneStoryUserLane{Link,Gift,Ad,Konta,Tanu})。read path は変えない=paint 直後に +1 するだけ。
 * @type {Record<string, number>}
 */
const _laneTierRepaintCount = { link: 0, gift: 0, ad: 0, konta: 0, tanu: 0, unknown: 0 };

/** el.id から段名を引く(sceneStoryUserLaneKonta → konta)。会場DOMは data-lane-name を使う。 */
function laneNameOfEl(el) {
  const id = String((el && el.id) || '');
  const m = /sceneStoryUserLane(Link|Gift|Ad|Konta|Tanu)/.exec(id);
  if (m) return m[1].toLowerCase();
  const dataLaneName = String((el && el.dataset && el.dataset.laneName) || '').trim().toLowerCase();
  return Object.prototype.hasOwnProperty.call(_laneTierRepaintCount, dataLaneName)
    ? dataLaneName
    : 'unknown';
}

/** 計器の現在値(状態速報が読む・スナップショット)。 */
export function getStoryLaneRepaintCounts() {
  return { ...(_laneTierRepaintCount) };
}

/**
 * ★2026-08-18 計器(観測のみ): いま各段に「枠だけ(hollow)」のタイルが何枚あるか。
 *   中身LOD が実際に効いているかを状態速報の数字で判定するため。
 *   ★DOM を読むが、既存の計器バッチ(getStoryLaneRepaintCounts と同じ場所)に
 *     相乗りさせる=read を1本増やさない([[instrument-can-kill-the-page-it-measures]])。
 * ★引数は document(または任意の root)。els を持ち回らずに済むよう root 起点で数える。
 * @param {Document|HTMLElement|null} root
 * @returns {{ tanu: number, total: number } | null}
 */
export function getStoryLaneHollowCounts(root) {
  if (!root || typeof root.querySelector !== 'function') return null;
  try {
    const tanuEl = root.querySelector('#sceneStoryUserLaneTanu');
    return { tanu: countHollowTiles(tanuEl), total: countHollowTiles(root) };
  } catch {
    return null; // 計器失敗は描画も速報も止めない
  }
}

/**
 * ★2026-07-20(計器・観測のみ): ①POP応援レーンのタイル実体(span)なのにcomputed cursorがpointerに
 *   なっている個体を数える。venueYukkuriNamedCensus.js と同じ掟(数えるだけ・DOM/データ不変)。
 * @type {ReturnType<typeof createStoryUserLaneClickAffordanceParityState>}
 */
const _clickAffordanceParity = createStoryUserLaneClickAffordanceParityState();

/** 計器の現在値(状態速報が読む・スナップショット)。 */
export function getStoryUserLaneClickAffordanceParityState() {
  return _clickAffordanceParity;
}

/**
 * ★2026-07-20(計器・観測のみ): ①POP応援レーンの「名前ありゆっくり顔」実害を数える
 *   (venueYukkuriNamedCensus.js を会場専用から①POPにも拡張)。
 * @type {ReturnType<typeof createVenueYukkuriNamedCensusState>}
 */
const _yukkuriNamedCensus = createVenueYukkuriNamedCensusState();

/** 計器の現在値(状態速報が読む・スナップショット)。 */
export function getStoryUserLaneYukkuriNamedCensusState() {
  return _yukkuriNamedCensus;
}

/**
 * ★v0.1.1041: 「picked/entries が一瞬空になったとき、既存タイルを畳まず残すべきか」を判定する。
 *   同一配信(liveId が最後にタイルを描いた lid と一致)で、かつ現在レーンに実タイルがあるときだけ true。
 *   backfill の谷間で候補が一瞬0になっても前回タイルを残す=「タイルが出たり消えたり」の根治
 *   (v1026 の広告列「一度実データを描いたら一瞬の空では畳まない」と同戦略)。配信切替や一度も描いていない時は false=畳む。
 * @param {StoryUserLaneDomElements} els
 * @param {unknown} currentLiveId
 * @param {unknown} lastTiledLid 最後に実タイルを描いた liveId
 * @param {boolean} [provisional=false] 読み込み中（heavy 未完了）なら別配信への切替直後でも既存タイルを保持
 * @returns {boolean}
 */
export function shouldKeepStoryUserLaneTilesOnEmpty(els, currentLiveId, lastTiledLid, provisional = false) {
  const cur = String(currentLiveId || '').trim().toLowerCase();
  const last = String(lastTiledLid || '').trim().toLowerCase();
  // ★v0.1.1233(穴3): cur が空('')は「配信切替」ではなく「URL不明」。
  //   popup-entry.js の `if (!hasWatch) syncStorySourceEntries('', [])` で空になる窓が実在し、
  //   ここで畳むと同一配信なのにタイルが消える(lane-tiles-vanish-MAP.md §1.4)。
  if (!last) return false; // 一度も描いていない=守るものが無い
  if (cur && cur !== last && !provisional) return false; // 本物の配信切替かつ読み込み済み=畳んでよい
  const lanes = els ? [els.laneLink, els.laneGift, els.laneAd, els.laneKonta, els.laneTanu] : [];
  for (const lane of lanes) {
    if (lane && typeof lane.childElementCount === 'number' && lane.childElementCount > 0) return true;
  }
  return false; // 実タイルが1つも無い=畳んでよい(真の空)
}

/**
 * keep が続きすぎたときの非常口(出口4)。同一配信で keep がこの時間だけ連続したら、
 * 縮小でも描く(永久 stale を防ぐ)。
 * ★10分の根拠: 大配信の backfill は分単位で続く(実測: 取り込み20%・残640件)ため短すぎると
 *   症状が再発する。不変条件は「stale > 縮小」を選好するので長めに倒す。
 */
export const STORY_USER_LANE_SHRINK_KEEP_MAX_MS = 10 * 60 * 1000;

/**
 * keep 連続時間を測る時計の初期状態。
 * @returns {{ lid: string, firstKeptAtMs: number }}
 */
export function makeLaneShrinkKeepClock() {
  // keeping=false のとき firstKeptAtMs は無意味。0 を「未計測」の番兵にすると
  // nowMs=0 で時計が始まらないため、明示フラグで持つ(番兵値を使わない)。
  return { lid: '', firstKeptAtMs: 0, keeping: false };
}

/**
 * keep 判定のたびに呼ぶ。同一配信で keep が MAX_MS を超えて連続したら true(=非常口を開く)。
 *   - wouldKeep=false(描けた) → 時計リセット。
 *   - lid が変わった → 仕切り直し(前配信の経過を持ち込まない)。
 * @param {{ lid: string, firstKeptAtMs: number }} clock
 * @param {{ liveId?: unknown, wouldKeep: boolean, nowMs: number }} args
 * @returns {boolean} true=期限切れ(keep を解除して描く)
 */
export function laneShrinkKeepExpired(clock, args) {
  if (!clock || typeof clock !== 'object') return false;
  const lid = String(args?.liveId ?? '').trim().toLowerCase();
  const now = Number(args?.nowMs) || 0;
  if (args?.wouldKeep !== true) {
    // 描けた=守る必要が無くなった。次の keep から測り直す。
    clock.lid = lid;
    clock.firstKeptAtMs = 0;
    clock.keeping = false;
    return false;
  }
  if (lid !== clock.lid || clock.keeping !== true) {
    // keep の始まり(または配信切替で仕切り直し)。
    clock.lid = lid;
    clock.firstKeptAtMs = now;
    clock.keeping = true;
    return false;
  }
  return now - clock.firstKeptAtMs > STORY_USER_LANE_SHRINK_KEEP_MAX_MS;
}

/**
 * 描画単調性ガード(HANDOFF-heavyrace-backfill-IMPL.md A・heavyRace再発の即効対策)。
 *   大配信+backfill進行中は heavy read が race で未settleになり、応援レーンが「暫定(summary+tail 由来の
 *   短い候補)」で描かれ続ける。その暫定 paint が「一度出た完全な描画(200+タイル)」を74件等に上書きして
 *   退化する(=たぬ姉段固着に見える)。これを防ぐため:
 *   「同一配信 かつ supply が暫定(heavy未settle) かつ 今回描く総タイル数が前回 DOM 実タイル数を
 *    大幅に下回る」なら paint を見送り、前回の完全描画を守る。
 *
 * ★settled(provisional=false)な正当減少(配信中の contamination フィルタ等)は必ず描く=false を返す。
 * ★配信切替(lid 不一致)は必ず描く=false(OnEmpty と同一の正規化)。
 * ★前回タイル 0(初回)は守るものが無い=false。
 *
 * @param {StoryUserLaneDomElements} els
 * @param {unknown} currentLiveId
 * @param {unknown} lastTiledLid 最後に実タイルを描いた liveId
 * @param {number} nextTileCount 今回描こうとしている総タイル数(picked + gift + ad の 5段合計相当)
 * @param {boolean} entriesProvisional supply が暫定(heavy 未settle)か
 * @returns {boolean} true=見送って前回描画を守る / false=描いてよい
 */
export function shouldKeepStoryUserLaneTilesOnShrink(
  els,
  currentLiveId,
  lastTiledLid,
  nextTileCount,
  entriesProvisional
) {
  if (entriesProvisional !== true) return false; // settled な正当減少は必ず描く
  const cur = String(currentLiveId || '').trim().toLowerCase();
  const last = String(lastTiledLid || '').trim().toLowerCase();
  // ★v0.1.1233(穴3): cur が空('')は「配信切替」ではなく「URL不明」(OnEmpty と同じ理由)。
  if (!last) return false; // 一度も描いていない=守るものが無い
  if (cur && cur !== last) return false; // 本物の配信切替=描いてよい
  const lanes = els ? [els.laneLink, els.laneGift, els.laneAd, els.laneKonta, els.laneTanu] : [];
  let prev = 0;
  for (const lane of lanes) {
    if (lane && typeof lane.childElementCount === 'number') prev += lane.childElementCount;
  }
  if (prev <= 0) return false; // 前回タイル無し=守るものが無い
  const next = Math.max(0, Math.floor(Number(nextTileCount) || 0));
  // ★v0.1.1233 契約変更: 旧「前回の60%未満なら見送る」→「1枚でも減ったら見送る」。
  //   根拠: 名簿キーパー(v0.1.1232)でユーザー段 picked は同一配信内で単調増加になったため、
  //   暫定供給の縮小は「正当な減少」ではなく常に「供給が不完全」を意味する。
  //   同数・増加は描く(内容更新を止めない)。永久 stale は laneShrinkKeepExpired が防ぐ。
  return next < prev;
}

/**
 * 段の items から「見た目が同じなら再描画不要」を判定する安定 key。
 *   ★時刻や guard 非同期差替後の src は入れない(v1022 型の毎回変化回避)= item 由来の確定フィールドのみ。
 * @param {Array<{ displaySrc?: any, title?: any, meta?: { idLine?: any, nameLine?: any }, entry?: { userId?: any } }>} items
 * @returns {string}
 */
function storyLaneTierBodyKey(items) {
  return items.map(storyLaneTileKey).join('');
}

/**
 * 段の中の1人ぶんの「見た目の鍵」(storyLaneTierBodyKey の1要素と同じ出力)。v0.1.1692
 *   段の貼り替え時に「前回と同じ見た目の人のタイルは作り直さず、そのまま使う」ための照合に使う。
 * @param {{ displaySrc?: any, title?: any, meta?: { idLine?: any, nameLine?: any }, entry?: { userId?: any } }} p
 * @returns {string}
 */
function storyLaneTileKey(p) {
  const it = p && typeof p === 'object' ? p : {};
  return [
    String(it.entry?.userId || ''),
    srcCompareKey(it.displaySrc || ''), // 2026-12-05: 長い data: の顔は短い鍵に(500席で1回 約1.5MB の捨て文字列を作らない)
    String(it.meta?.idLine || ''),
    String(it.meta?.nameLine || ''),
    String(it.title || '')
  ].join('');
}

/** @param {HTMLElement | null} root */
/**
 * ★v0.1.1475: たぬ姉段が多人数のとき【窓】にする(高さを絞ってスクロール)。
 *
 * ★1枚も消さない。class を付け外しするだけで、DOM の枚数は一切変えない。
 *   判定は laneWindowVerdict.js(純関数)が正本。ここは付け外しするだけ。
 *   ★件数だけで決める＝DOM read ゼロ([[instrument-can-kill-the-page-it-measures]])。
 *
 * @param {HTMLElement|null|undefined} laneEl
 * @param {number} tileCount buckets の件数(★DOM から数えない)
 * @param {unknown} wrapTileEl 会場モードのラッパ(あれば会場＝対象外)
 */
function applyStoryUserLaneWindow(laneEl, tileCount, wrapTileEl) {
  if (!laneEl || !laneEl.classList) return;
  const { windowed } = judgeLaneWindow({ tileCount, isVenue: !!wrapTileEl });
  if (laneEl.classList.contains('nl-story-userlane--windowed') === windowed) return;
  laneEl.classList.toggle('nl-story-userlane--windowed', windowed);
  // 窓の余白は窓かどうかで置き場所が変わる(padding ⇄ ::before/::after)。今の値を新しい置き場所へ移す
  const st = laneEl.style;
  const px = (/** @type {string} */ a, /** @type {string} */ b) => Number.parseFloat(a || b) || 0;
  applyLaneWindowPadding(laneEl, px(st.paddingTop, st.getPropertyValue('--nl-vpad-top')), px(st.paddingBottom, st.getPropertyValue('--nl-vpad-bottom')));
}

function removeStoryUserLaneEmptyNotesUnder(root) {
  if (!root) return;
  root.querySelectorAll('.nl-story-userlane__empty-note').forEach((n) => {
    n.remove();
  });
}

/**
 * 段の直下に空状態ノートを付け外しする（display:none は使わない）。
 * @param {HTMLElement} laneEl
 * @param {boolean} show
 * @param {string} innerHtml trusted HTML from storyUserLaneGuideHtml
 */
/**
 * 案内帯(段見出し・脚注)の「同じ HTML なら書かない」(v0.1.1579)。
 *   /live/ が安定して見えるのは、更新が遅く 1人1行で、見出しの作り直しが目に入らないから。拡張は件数やバッジが
 *   数秒ごとに変わるたびに paint が走り、同じ文言の見出し(キャラ画像つき)を innerHTML で毎回作り直していた。
 *   ★外から中身を消された(resetStoryUserLaneDom 等)ときは子ノードが無いので、同じ HTML でも書き直す。
 *   ★案内帯への【空でない書き込み】は必ずここを通す(paintStoryUserLaneDomEmptyGuides も)。別経路が直接 innerHTML を
 *     書くと前回値と実 DOM がズレ、同じ内容の paint が skip されて古い見出しが残る(reality-checker 実測)。
 * @type {WeakMap<Element, string>}
 */
const _guideHtmlLast = new WeakMap();
/** 空段ノート要素 → 書いた HTML(同じ文言なら付け替えない)。 @type {WeakMap<Element, string>} */
const _emptyNoteHtml = new WeakMap();
/**
 * @param {HTMLElement} el
 * @param {string} html
 */
function setGuideHtmlIfChanged(el, html) {
  const next = String(html);
  const hasChild = !!el.firstChild;
  if (_guideHtmlLast.get(el) === next && (next === '' ? !hasChild : hasChild)) return;
  el.innerHTML = next;
  _guideHtmlLast.set(el, next);
}

function syncStoryUserLaneTierEmptyNote(laneEl, show, innerHtml) {
  const next = laneEl.nextElementSibling;
  const isNote = !!(next && next.classList.contains('nl-story-userlane__empty-note'));
  // ★v0.1.1579: 同じ文言のノートが既にあれば付け替えない(毎 paint で消して作り直すと、数秒ごとに点滅して見える)。
  if (isNote && show && innerHtml && _emptyNoteHtml.get(next) === innerHtml) return;
  if (isNote) next.remove();
  if (!show || !innerHtml) return;
  const box = document.createElement('div');
  box.className = 'nl-story-userlane__empty-note';
  box.innerHTML = innerHtml;
  _emptyNoteHtml.set(box, innerHtml);
  laneEl.insertAdjacentElement('afterend', box);
}

/** @param {StoryUserLaneDomElements} els */
export function resetStoryUserLaneDom(els) {
  const {
    stack,
    laneLink,
    laneGift,
    laneAd,
    laneKonta,
    laneTanu,
    hintLink,
    linkWrap,
    giftWrap,
    adWrap,
    guideTop,
    guideLinesTop,
    guideMidGift,
    guideLinesMidGift,
    guideMidAd,
    guideLinesMidAd,
    guideMidKonta,
    guideLinesMidKonta,
    guideMidTanu,
    guideLinesMidTanu,
    guideBottom,
    guideLinesBottom
  } = els;
  removeStoryUserLaneEmptyNotesUnder(stack);
  // ★diff-skip の整合: 直接 innerHTML を消す段は cache key も無効化する(消したのに次回 key 一致で skip され
  //   空のまま残る事故を防ぐ)。fillLaneTier 以外で DOM を消す経路がここ。
  for (const laneEl of [laneLink, laneGift, laneAd, laneKonta, laneTanu]) {
    // ★中身LOD: DOM を消す前に観測を解く(IO がターゲット参照を握る=リーク防止)。
    if (laneEl) forgetLaneContentLod(laneEl);
    if (laneEl) { destroyVirtualFaceLane(laneEl); if (laneEl.childNodes.length) laneEl.innerHTML = ''; _laneTierLastKey.delete(laneEl); _laneTileNodes.delete(laneEl); _laneTierTileKeys.delete(laneEl); }
  }
  setHiddenIfChanged(laneLink, true);
  setHiddenIfChanged(laneGift, true);
  if (laneAd) setHiddenIfChanged(laneAd, true);
  setHiddenIfChanged(laneKonta, true);
  setHiddenIfChanged(laneTanu, true);
  if (hintLink) setHiddenIfChanged(hintLink, true);
  if (linkWrap) setHiddenIfChanged(linkWrap, true);
  if (giftWrap) setHiddenIfChanged(giftWrap, true);
  if (adWrap) setHiddenIfChanged(adWrap, true);
  if (guideMidGift) setHiddenIfChanged(guideMidGift, true);
  if (guideLinesMidGift && guideLinesMidGift.childNodes.length) guideLinesMidGift.innerHTML = '';
  if (guideMidAd) setHiddenIfChanged(guideMidAd, true);
  if (guideLinesMidAd && guideLinesMidAd.childNodes.length) guideLinesMidAd.innerHTML = '';
  if (guideMidKonta) setHiddenIfChanged(guideMidKonta, true);
  if (guideLinesMidKonta && guideLinesMidKonta.childNodes.length) guideLinesMidKonta.innerHTML = '';
  if (guideMidTanu) setHiddenIfChanged(guideMidTanu, true);
  if (guideLinesMidTanu && guideLinesMidTanu.childNodes.length) guideLinesMidTanu.innerHTML = '';
  setHiddenIfChanged(stack, true);
  if (guideTop) setHiddenIfChanged(guideTop, true);
  if (guideLinesTop && guideLinesTop.childNodes.length) guideLinesTop.innerHTML = '';
  if (guideBottom) setHiddenIfChanged(guideBottom, true);
  if (guideLinesBottom && guideLinesBottom.childNodes.length) guideLinesBottom.innerHTML = '';
}

/**
 * v0.1.2217: 前の回のタイルを使い回してよいか。段の直下(①パネル)か、段の直下の包み(会場の席)の中に居るものだけ。
 *   席を片付けて外れたタイル・別の段へ移ったタイル・枠だけ(hollow)の後で消えたタイルは使わない(新しく作る)。
 * @param {Node | null | undefined} n
 * @param {Element} el 段
 * @returns {boolean}
 */
export function isReusableLaneTile(n, el) {
  if (!n || !el) return false;
  const parent = n.parentNode;
  if (!parent) return false;
  if (parent === el) return true;
  return parent.parentNode === el;
}

/**
 * v0.1.1967: 段の子を nodes の並びにそろえる。同じ場所にあるものは触らず、要らないものを外し、
 *   足りないもの・場所が変わったものだけ insertBefore で動かす(結果の並びは replaceChildren(...nodes) と同じ)。
 *   1人が順位を上げた/下げた・新しい人が入った、のどれも数回の移動で済む。
 * @param {Element} el
 * @param {Node[]} nodes
 */
export function reconcileLaneChildren(el, nodes) {
  const want = new Set(nodes);
  for (let c = el.firstChild; c; ) {
    const next = c.nextSibling;
    if (!want.has(c)) el.removeChild(c);
    c = next;
  }
  let cur = el.firstChild;
  for (const n of nodes) {
    if (n === cur) {
      cur = cur.nextSibling;
      continue;
    }
    // cur が後ろへ下がった人なら、そのまま残して先へ進む(その人の番が来たときに動かす)
    if (cur && cur.nextSibling === n) {
      cur = n.nextSibling;
      continue;
    }
    el.insertBefore(n, cur);
  }
}

/** 遠いマスの画像を待たせる門(画面の上下 600px に入ったら通す)。IntersectionObserver が無い環境では待たせない(v0.1.2010)。 */
const _laneFarImageGate = createViewportGate({ marginPx: 600 });
try { /** @type {any} */ (globalThis).__laneFarImageDiag = { pending: () => _laneFarImageGate.pendingCount() }; } catch { /* 計器だけ */ }
/**
 * @param {any} io
 * @returns {any} deferFarImages と whenNearViewport を足した io(元の io は書き換えない)
 */

/** @type {WeakMap<HTMLElement, { unbind?: () => void, paint: () => void, setItems: (next: any[]) => void, scrollParent?: Element | null }>} */
const _laneVirtual = new WeakMap();

/**
 * @param {import('../../lib/personTileDom.js').PersonTileIo} io
 * @returns {import('../../lib/personTileDom.js').PersonTileIo}
 */
function withCompactLaneAvatars(io) {
  if (!io) return io;
  const guard = io.storyAvatarLoadGuard;
  if (!guard || typeof guard.pickDisplaySrc !== 'function') return io;
  return {
    ...io,
    storyAvatarLoadGuard: {
      ...guard,
      pickDisplaySrc: (/** @type {string} */ s, /** @type {string | undefined} */ personKey) => guard.pickDisplaySrc(compactLaneAvatarUrl(s), personKey),
    },
  };
}

/** @param {HTMLElement | null | undefined} el */
function destroyVirtualFaceLane(el) {
  if (!el) return;
  const wait = typeof _laneVirtualWait !== 'undefined' ? _laneVirtualWait.get(el) : null;
  if (wait && typeof wait.unbind === 'function') {
    try { wait.unbind(); } catch { /* 解除失敗は握る */ }
    _laneVirtualWait.delete(el);
  }
  const st = _laneVirtual.get(el);
  if (!st) return;
  if (typeof st.unbind === 'function') {
    try { st.unbind(); } catch { /* 解除失敗は握る */ }
  }
  _laneVirtual.delete(el);
  clearLaneWindowPadding(el);
  clearLaneItemCount(el);
}

/**
 * CSS 窓を付けたあとなど、スクロール枠が変わったときに見える行を測り直す。
 * @param {HTMLElement | null | undefined} el
 */
export function refreshVirtualFaceLane(el) {
  const st = el ? _laneVirtual.get(el) : null;
  if (st && typeof st.paint === 'function') st.paint();
}

/** @type {WeakMap<HTMLElement, { unbind: () => void, items: any[], io: any, wrapTileEl?: any, onSettled?: any }>} */
const _laneVirtualWait = new WeakMap();

/**
 * 最初の描画で幅が 0（折りたたみの中など）でも、測れるようになったら窓描画へ切り替える。
 * @param {HTMLElement} el
 * @param {any[]} items
 * @param {import('../../lib/personTileDom.js').PersonTileIo} io
 * @param {(tileEl: HTMLElement, item: unknown, index: number) => HTMLElement} [wrapTileEl]
 * @param {() => void} [onSettled]
 */
function scheduleVirtualFaceLaneWhenMeasurable(el, items, io, wrapTileEl, onSettled) {
  if (!el || _laneVirtual.get(el)) return;
  const prev = _laneVirtualWait.get(el);
  if (prev && typeof prev.unbind === 'function') {
    // 最新の items に付け替える
    prev.items = items;
    prev.io = io;
    prev.wrapTileEl = wrapTileEl;
    prev.onSettled = onSettled;
    return;
  }
  const host = (typeof el.closest === 'function' && el.closest('.nl-main')) || el;
  /** @type {{ unbind: () => void, items: any[], io: any, wrapTileEl?: any, onSettled?: any }} */
  const st = { unbind: () => {}, items, io, wrapTileEl, onSettled };
  st.unbind = bindVirtualLaneListeners(host, el, () => {
    if (!el.isConnected) return;
    const cur = _laneVirtualWait.get(el);
    if (_laneVirtual.get(el)) {
      if (cur && cur.unbind) { try { cur.unbind(); } catch { /* */ } }
      _laneVirtualWait.delete(el);
      return;
    }
    if (measureVirtualLaneGeometry(el) && cur) {
      if (cur.unbind) { try { cur.unbind(); } catch { /* */ } }
      _laneVirtualWait.delete(el);
      fillLaneTierVirtual(el, cur.items, cur.io, cur.wrapTileEl, cur.onSettled, storyLaneTierBodyKey(cur.items));
    }
  });
  _laneVirtualWait.set(el, st);
}

/**
 * @param {any} p
 * @param {number} i
 * @param {import('../../lib/personTileDom.js').PersonTileIo} io
 * @param {(tileEl: HTMLElement, item: unknown, index: number) => HTMLElement} [wrapTileEl]
 * @param {Map<string, HTMLElement[]> | null} reusePool
 * @param {string} tileKey
 * @param {HTMLElement} el
 * @returns {HTMLElement}
 */
function makeOrReuseLaneTile(p, i, io, wrapTileEl, reusePool, tileKey, _el) {
  const reuseList = reusePool ? reusePool.get(tileKey) : undefined;
  const reused = reuseList && reuseList.length ? reuseList.shift() : null;
  /** @type {HTMLElement} */
  let tileEl;
  if (reused) {
    applyLaneTileStatsAttr(reused, p);
    syncPersonTileInfluence(reused, p);
    tileEl = reused;
  } else {
    tileEl = buildPersonTileEl(p, io);
    try {
      observeStoryUserLaneClickAffordance(_clickAffordanceParity, { tileEl, title: p && p.title });
    } catch { /* 計器失敗は描画を止めない */ }
    try {
      observeVenueYukkuriNamedTile(_yukkuriNamedCensus, {
        uid: p && p.entry && p.entry.userId,
        rawName: p && p.title,
        displaySrc: p && p.displaySrc
      });
    } catch { /* 計器失敗は描画を止めない */ }
    try {
      const userKey = venueLaneParityKey(p);
      tileEl.dataset.thumb = laneThumbFlag(userKey, p && p.displaySrc);
      tileEl.dataset.userKey = userKey;
    } catch { /* io 未注入等でも描画は止めない */ }
    applyLaneTileStatsAttr(tileEl, p);
    const img = tileEl.querySelector && tileEl.querySelector('img');
    if (img) {
      try {
        if (!img.getAttribute('decoding')) img.setAttribute('decoding', 'async');
        img.setAttribute('loading', 'lazy');
      } catch { /* 属性は必須ではない */ }
    }
  }
  try {
    const idxStr = String(i);
    if (tileEl.dataset.laneIndex !== idxStr) tileEl.dataset.laneIndex = idxStr;
  } catch { /* 属性が書けなくても描画は続ける */ }
  return typeof wrapTileEl === 'function' ? wrapTileEl(tileEl, p, i) : tileEl;
}

/**
 * 見える行だけを段に置く。名簿は items に全員残る。
 * @param {HTMLElement} el
 * @param {any[]} items
 * @param {import('../../lib/personTileDom.js').PersonTileIo} io
 * @param {(tileEl: HTMLElement, item: unknown, index: number) => HTMLElement} [wrapTileEl]
 * @param {() => void} [onSettled]
 * @param {string} key
 */
/** @type {WeakMap<HTMLElement, { raf: number, pending: (() => void) | null, inFrame: boolean }>} */
const _laneFrameGate = new WeakMap();

/**
 * 連続で来た更新を 1 フレームに 1 回へまとめる（そのフレームの初回は即実行し、2回目以降を次フレームへ束ねる）。
 * @param {HTMLElement} el
 * @param {() => void} fn
 */
function runOrCoalesceLanePaint(el, fn) {
  const win = el && el.ownerDocument && el.ownerDocument.defaultView;
  const rAF = win && typeof win.requestAnimationFrame === 'function' ? win.requestAnimationFrame.bind(win) : null;
  if (!rAF) { fn(); return; }
  let gate = _laneFrameGate.get(el);
  if (!gate) {
    gate = { raf: 0, pending: null, inFrame: false };
    _laneFrameGate.set(el, gate);
  }
  if (gate.inFrame) {
    gate.pending = fn;
    return;
  }
  gate.inFrame = true;
  gate.pending = null;
  fn();
  gate.raf = rAF(() => {
    const g = _laneFrameGate.get(el);
    if (!g) return;
    g.raf = 0;
    g.inFrame = false;
    const next = g.pending;
    g.pending = null;
    if (next) next();
  });
}

/**
 * 段ごとに、実際に並んだタイルから測った1行の人数と行の高さ(幅が同じ間だけ使う)。
 *   段の要素ではなく「どの画面のどの段か」で覚える。動画の横の欄はコメントが届くたびに段を作り直すので、
 *   要素に覚えさせると毎回見積もり(先頭の顔1枚の高さ)からやり直しになり、段が数百px 縮んで1〜2秒後に戻っていた
 *   (2026-12-13 実 YouTube 動画で 100〜1,171px の縮み)。
 * @type {Map<string, { width: number, cols: number, rowH: number }>}
 */
const _laneGridMeasured = new Map();

/** @param {HTMLElement} el */
function laneGridKey(el) {
  const surface = typeof el.closest === 'function' && el.closest('.nlsb-viewer-behavior') ? 'video' : 'story';
  return `${surface}:${laneNameOfEl(el)}`;
}

/**
 * 窓の範囲と上下の余白を決める行の人数・行の高さ。並べたあとに実測した値があればそれを使う。
 *   見積もり(既定のタイル幅52px・先頭タイル1枚の高さ)は、名前つきの広いタイルや小さい顔の段で実際と2倍ほど違い、
 *   上へ戻るたびに上の段が伸びて押し戻された(2026-12-07 りんく「上に行けない」・模擬ページでりんく段 1,694→3,394px)。
 * @param {HTMLElement} el
 * @param {number} itemCount
 * @param {{ width: number, rowH: number }} geo
 */
function laneGridMetrics(el, itemCount, geo) {
  const m = _laneGridMeasured.get(laneGridKey(el));
  if (!m || m.width !== geo.width) return gridMetrics(itemCount, geo.width, { rowH: geo.rowH });
  const rows = itemCount > 0 ? Math.ceil(itemCount / m.cols) : 0;
  return { cols: m.cols, rows, rowH: m.rowH, totalHeight: rows * m.rowH };
}

/**
 * 並べたタイルを行に分け、1行の人数(いちばん多い行)と行の高さ(行の頭の間隔の平均)を測って控える。
 *   行は「縦に重なるタイルどうし」でまとめる。上ぞろえ(動画の顔の列・align-items:flex-start)でも中央ぞろえでも、
 *   同じ行のタイルは縦に重なり、次の行は前の行の下端より下から始まる。
 *   2026-12-10(YouTube 動画の横の欄が振動): 中心の高さで行を分けていたため、上ぞろえの段で 👍・💬 の札が折り返して
 *   背の高い顔が混ざると1行が2〜3行に数えられ、行の高さを 8px と測った。窓と余白が 3,300⇄500px と往復して揺れた。
 * @param {HTMLElement} el
 * @param {Array<HTMLElement|null>} tiles
 * @param {number} width
 */
function noteLaneGridFromTiles(el, tiles, width) {
  const boxes = [];
  for (const t of tiles) {
    if (!t || !(t.offsetHeight > 0)) continue;
    boxes.push({ top: t.offsetTop, bottom: t.offsetTop + t.offsetHeight });
  }
  boxes.sort((a, b) => a.top - b.top);
  /** @type {{ top: number, bottom: number, n: number }[]} */
  const rows = [];
  for (const b of boxes) {
    const row = rows[rows.length - 1];
    if (row && b.top < row.bottom) {
      row.n += 1;
      if (b.bottom > row.bottom) row.bottom = b.bottom;
    } else {
      rows.push({ top: b.top, bottom: b.bottom, n: 1 });
    }
  }
  if (rows.length < 3) return;
  // 行の高さは最初の行の頭から最後の行の頭までの平均(位置は整数なので、間隔の中央値だと 82⇄83 と行き来して余白が揺れた)
  const rowH = (rows[rows.length - 1].top - rows[0].top) / (rows.length - 1);
  const cols = Math.max(...rows.slice(0, -1).map((r) => r.n));
  if (!(rowH > 0) || !(cols > 0)) return;
  const key = laneGridKey(el);
  const prev = _laneGridMeasured.get(key);
  // 同じ幅・同じ人数の間は、行の高さは大きい方だけを採る。見える行によって 👍・💬 の札の折り返しが違い、
  //   測るたびに行の高さが上下すると、余白→見える範囲→測り直し が往復して段が揺れた(実 YouTube 動画で 40〜80ms おきに 385px)。
  if (prev && prev.width === width && prev.cols === cols && rowH < prev.rowH + 1) return;
  _laneGridMeasured.set(key, { width, cols, rowH });
}

/**
 * 窓描画した段の高さを、見えている範囲によらず同じに保つ(下の余白で合わせる)。
 *   顔の大きさは段の中の並び順(先頭24枚は大きい・nth-child)で変わるため、行数×行の高さの見積もりと実際に並んだ高さが
 *   窓をずらすたびに違った。段の高さが 387⇄542px と伸び縮みし、外側の枠のスクロール(下端合わせ・顔を押したときの自動スクロール)
 *   が動いて範囲を計算し直し、また顔を捨てて作り直す往復になった(2026-12-07 実配信 3秒おきに135枚・YouTube で顔を押すと揺れる)。
 * @param {HTMLElement} el
 * @param {{ padTop: number, padBottom: number }} range
 * @param {number} totalHeight
 */
function holdLaneWindowHeight(el, range, totalHeight) {
  if (!(totalHeight > 0) || !(range.padTop > 0 || range.padBottom > 0)) return;
  const withoutBottom = el.scrollHeight - range.padBottom;
  const padBottom = Math.max(0, totalHeight - withoutBottom);
  if (Math.abs(padBottom - range.padBottom) >= 1) applyLaneWindowPadding(el, range.padTop, padBottom);
}

function fillLaneTierVirtual(el, items, io, wrapTileEl, onSettled, key, tileKeys) {
  const compactIo = withCompactLaneAvatars(io);
  const keys = Array.isArray(tileKeys) && tileKeys.length === items.length ? tileKeys : items.map(storyLaneTileKey);

  let lastGeo = null;
  const paint = () => {
    const geo = measureVirtualLaneGeometry(el) || fallbackVirtualLaneGeometry(el);
    lastGeo = geo;
    const metrics = laneGridMetrics(el, items.length, geo);
    const scrollTop = geo.scrollParent ? laneScrollOffset(el, geo.scrollParent) : geo.scrollTop;
    const range = visibleRange({
      scrollTop,
      viewHeight: geo.viewHeight,
      itemCount: items.length,
      cols: metrics.cols,
      rowH: metrics.rowH,
    });
    const paintSig = `${items.length}|${geo.width}|${metrics.cols}|${metrics.rowH}|${range.startIndex}|${range.endIndex}|${range.padTop}|${range.padBottom}`;
    const curVirtual = _laneVirtual.get(el);
    if (curVirtual && curVirtual.paintSig === paintSig && el.firstChild) {
      const nodes = _laneTileNodes.get(el) || [];
      for (let i = 0; i < nodes.length; i += 1) {
        const node = nodes[i];
        const idx = node && node.dataset ? Number(node.dataset.laneIndex) : NaN;
        if (Number.isInteger(idx) && idx >= 0 && idx < items.length) applyLaneTileStatsAttr(node, items[idx]);
      }
      markLaneItemCount(el, items.length);
      return;
    }
    // 末尾に人が増えただけで見えている窓の顔ぶれが全く同じなら、DOM 並べ替えとタイル再構成を丸ごと省く
    const prevNodesCheck = _laneTileNodes.get(el);
    const prevKeysCheck = _laneTierTileKeys.get(el);
    const visLen = range.endIndex - range.startIndex;
    if (
      el.firstChild &&
      prevNodesCheck &&
      prevKeysCheck &&
      prevNodesCheck.length === visLen &&
      prevKeysCheck.length === visLen
    ) {
      let sameSlice = true;
      for (let j = 0; j < visLen; j += 1) {
        if (prevKeysCheck[j] !== keys[range.startIndex + j] || !isReusableLaneTile(prevNodesCheck[j], el)) {
          sameSlice = false;
          break;
        }
      }
      if (sameSlice) {
        for (let j = 0; j < visLen; j += 1) {
          const idx = range.startIndex + j;
          const node = prevNodesCheck[j];
          if (node) {
            applyLaneTileStatsAttr(node, items[idx]);
            try {
              const idxStr = String(idx);
              if (node.dataset.laneIndex !== idxStr) node.dataset.laneIndex = idxStr;
            } catch { /* ignore */ }
          }
        }
        applyLaneWindowPadding(el, range.padTop, range.padBottom);
        holdLaneWindowHeight(el, range, metrics.totalHeight);
        markLaneItemCount(el, items.length);
        if (curVirtual) curVirtual.paintSig = paintSig;
        return;
      }
    }
    /** @type {Map<string, HTMLElement[]> | null} */
    let reusePool = null;
    {
      const prevNodes = _laneTileNodes.get(el);
      const prevKeys = _laneTierTileKeys.get(el);
      if (prevNodes && prevKeys && prevNodes.length === prevKeys.length) {
        reusePool = new Map();
        for (let j = 0; j < prevNodes.length; j += 1) {
          const n = prevNodes[j];
          if (!isReusableLaneTile(n, el)) continue;
          const list = reusePool.get(prevKeys[j]);
          if (list) list.push(n);
          else reusePool.set(prevKeys[j], [n]);
        }
      }
    }
    /** @type {Node[]} */
    const order = [];
    /** @type {Array<HTMLElement|null>} */
    const tileNodes = [];
    /** @type {string[]} */
    const visibleKeys = [];
    for (let i = range.startIndex; i < range.endIndex; i += 1) {
      const p = items[i];
      const tileEl = makeOrReuseLaneTile(p, i, compactIo, wrapTileEl, reusePool, keys[i], el);
      order.push(tileEl);
      tileNodes.push(/** @type {HTMLElement} */ (tileEl));
      visibleKeys.push(keys[i]);
    }
    applyLaneWindowPadding(el, range.padTop, range.padBottom);
    markLaneItemCount(el, items.length);
    reconcileLaneChildren(el, order);
    noteLaneGridFromTiles(el, tileNodes, geo.width);
    holdLaneWindowHeight(el, range, metrics.totalHeight);
    setHiddenIfChanged(el, false);
    _laneTileNodes.set(el, tileNodes);
    _laneTierTileKeys.set(el, visibleKeys);
    const after = _laneVirtual.get(el);
    if (after) after.paintSig = paintSig;
  };

  // 顔ぶれが同じまま件数・札だけ変わったとき、次にスクロールで描く分も新しい値にする
  const setItems = (/** @type {any[]} */ next) => {
    if (next.length === items.length && next.every((p, i) => venueLaneParityKey(p) === venueLaneParityKey(items[i]))) items = next;
  };

  const prev = _laneVirtual.get(el);
  runOrCoalesceLanePaint(el, paint);
  const bindGeo = lastGeo || measureVirtualLaneGeometry(el) || fallbackVirtualLaneGeometry(el);
  const scrollParent = bindGeo.scrollParent;
  if (prev && prev.scrollParent === scrollParent && typeof prev.unbind === 'function') {
    prev.paint = paint;
    prev.setItems = setItems;
    _laneVirtual.set(el, prev);
  } else {
    if (prev && typeof prev.unbind === 'function') {
      try { prev.unbind(); } catch { /* 解除失敗は握る */ }
    }
    const unbind = bindVirtualLaneListeners(scrollParent, el, () => {
      const cur = _laneVirtual.get(el);
      if (cur && typeof cur.paint === 'function') cur.paint();
    });
    _laneVirtual.set(el, { paint, setItems, unbind, scrollParent });
  }
  _laneTierLastKey.set(el, key);
  if (typeof onSettled === 'function') {
    try { onSettled(); } catch { /* 知らせの失敗で描画を止めない */ }
  }
  const laneName = laneNameOfEl(el);
  _laneTierRepaintCount[laneName] = (_laneTierRepaintCount[laneName] || 0) + 1;
}

function laneFarImageIo(io) {
  if (!io || typeof io !== 'object') return io;
  return { ...io, deferFarImages: true, whenNearViewport: (/** @type {any} */ img) => _laneFarImageGate.whenNear(img) };
}

/**
 * ★v0.1.2008: 大きな段を分けて足している途中の予約(段ごと)。新しい描画が来たら古い予約は捨てる。
 * @type {WeakMap<HTMLElement, { timer: ReturnType<typeof setTimeout> }>}
 */
const _laneProgressivePending = new WeakMap();
/** 計器: 分けて足した回数・足し終えた回数 */
const _laneProgressiveDiag = { passes: 0, settled: 0, cancelled: 0 };
try { /** @type {any} */ (globalThis).__laneProgressiveDiag = _laneProgressiveDiag; } catch { /* 計器だけ */ }

/**
 * @param {HTMLElement} el
 * @param {Array<{ displaySrc: string, title: string, meta: { idLine: string, nameLine: string }, entry: { userId?: string } }>} items
 * @param {StoryUserLaneDomIo} io
 * @param {(tileEl: HTMLElement, item: unknown, index: number) => HTMLElement} [wrapTileEl]
 * @param {() => void} [onSettled] 分けて足した段が最後まで足し終わったときに1回呼ぶ(1回で作れた段では呼ばない)
 * @param {{ key: string, tileKeys: string[] }} [carry] 続きの回だけ: 同じ items について前の回で作った鍵(作り直さない)
 */
function fillLaneTier(el, items, io, wrapTileEl, onSettled, carry) {
  // ★v0.1.2008: 前の「続きを足す」予約は、新しい描画が来た時点で捨てる(古い並びで足さない)
  const pendingProg = _laneProgressivePending.get(el);
  if (pendingProg) {
    clearTimeout(pendingProg.timer);
    _laneProgressivePending.delete(el);
    _laneProgressiveDiag.cancelled += 1;
  }
  if (!items.length) {
    // 空段は毎回同じ結末(key='')。既に空(前回も空)なら DOM を触らない=無駄な再描画/巻き添えを避ける。
    if (_laneTierLastKey.get(el) === '' && !el.firstChild) { el.hidden = true; return; }
    destroyVirtualFaceLane(el);
    clearLaneItemCount(el);
    el.innerHTML = '';
    setHiddenIfChanged(el, true);
    _laneTierLastKey.set(el, '');
    _laneTileNodes.delete(el);
    _laneTierTileKeys.delete(el);
    return;
  }
  // ★diff-skip: 前回と同一 items(見た目の body key 一致)なら DOM を一切触らない=img 温存で churn 消滅。
  const tileKeys = carry ? carry.tileKeys : items.map(storyLaneTileKey);
  const key = carry ? carry.key : tileKeys.join('');
  // 会場（席に包む・wrap がある段）は仮想化しない。視聴ページのコメント欄スクロールに巻き込まれない。
  // wrapTileEl だけでは会場と見なさない。横の欄は画像の遅延読みのためだけに包みを渡す。
  // 会場は席番号（-1 も含む）か、会場の段の器の中にあるときだけ仮想化しない。
  const allowVirtual = !laneItemsLookLikeVenue(items)
    && !laneElLooksLikeVenue(el)
    && items.length >= VIRTUAL_FACE_MIN_TILES;
  if (allowVirtual) {
    if (_laneTierLastKey.get(el) === key && _laneVirtual.get(el) && el.firstChild) {
      setHiddenIfChanged(el, false);
      syncLaneTierStatsInPlace(el, items);
      markLaneItemCount(el, items.length);
      return;
    }
    fillLaneTierVirtual(el, items, io, wrapTileEl, onSettled, key, tileKeys);
    // 仮の寸法で描いたときは、測れるようになったら聞き取りを付け直す
    if (el.isConnected && !measureVirtualLaneGeometry(el)) {
      scheduleVirtualFaceLaneWhenMeasurable(el, items, io, wrapTileEl, onSettled);
    }
    return;
  }
  if (_laneVirtual.get(el)) destroyVirtualFaceLane(el);
  if (_laneTierLastKey.get(el) === key && el.firstChild) {
    el.hidden = false; // 温存(再描画しない)。hidden だけ念のため確実に外す(レイアウトは不変)。
    syncLaneTierStatsInPlace(el, items); // v0.1.1562: 貼り替えずに stats(data-stats)だけ追従させる
    markLaneItemCount(el, items.length);
    return;
  }
  // ★中身LOD: 段を貼り替える前に前回の観測を解く(IO がターゲット参照を握る=リーク防止)。
  //   filledKeys(一度詰めた人)は保持される=戻さない(一方通行)。
  forgetLaneContentLod(el);
  const laneNameForLod = laneNameOfEl(el);
  // ★v0.1.2008: 大きな段は、新しく作るマスを1回に決まった数までにして、残りは次の仕事で足す(lib/laneProgressiveFill.js)
  const progressive = shouldFillLaneProgressively({
    itemCount: items.length,
    hasWrap: typeof wrapTileEl === 'function',
    canSchedule: typeof setTimeout === 'function'
  });
  // v0.1.2010: 人の多い段は、遠いマスの画像を近くに来てから読む(会場=wrap ありは progressive が偽なので対象外)。
  const tileIo = progressive ? laneFarImageIo(io) : io;
  let newBuilt = 0;
  let deferred = 0;
  /** @type {Node[]} 段に並べる順(0.1.1967: 断片に移すと使い回すタイルが一度外れるので、配列に集める) */
  const order = [];
  /** @type {Array<HTMLElement|null>} */
  const tileNodes = new Array(items.length).fill(null);
  // v0.1.1692: 前回と見た目の鍵が同じ人のタイルは作り直さず使い回す(1人変わるたびに段の全員の <img> が新品になり、
  //   合成済みの顔が仮の顔に戻る=ちらつきを止める)。
  // v0.1.2217: 会場(wrapTileEl あり)も使い回す。会場だけ毎回全員のタイルを作り直していたため、コメント1件ごとに
  //   段の全員の <img> が新品になり(画像の読み直し)、「熱い人」の弾むアニメも毎回最初から鳴り直して、
  //   会場の描き直しが止まらなかった(2026-11-25 箱の実測: GPU 切りで拡張だけで CPU 約1.2コア・lane の付け直し 1,200回/8秒)。
  //   会場のタイルは席(段の直下の包み)の中に居るので、「段の直下か、段の直下の包みの中」に居るタイルだけを使い回す。
  //   包み直し(wrapTileEl)は毎回呼ぶ=席の持ち主・並びの決まりは今までどおり。
  // tileKeys は上で1回だけ作る（仮想化と同じ名簿の鍵を使い回す）。
  /** @type {Map<string, HTMLElement[]> | null} */
  let reusePool = null;
  {
    const prevNodes = _laneTileNodes.get(el);
    const prevKeys = _laneTierTileKeys.get(el);
    if (prevNodes && prevKeys && prevNodes.length === prevKeys.length) {
      reusePool = new Map();
      for (let j = 0; j < prevNodes.length; j += 1) {
        const n = prevNodes[j];
        if (!isReusableLaneTile(n, el)) continue; // 枠だけ(hollow)・外れたタイルは使い回さない
        const list = reusePool.get(prevKeys[j]);
        if (list) list.push(n);
        else reusePool.set(prevKeys[j], [n]);
      }
    }
  }
  for (let i = 0; i < items.length; i += 1) {
    const p = items[i];
    // ★中身LOD(枠は残す・中身だけ空にする): 後列の匿名は「枠だけ」を作り、
    //   可視域に入ってから中身を詰める。★枠は必ず frag に入る=childElementCount は不変
    //   =幕(シェード)の解除条件 countStoryUserLaneDomTiles(els) > 0 は無傷(C2)。
    const lodUserKey = String((p && p.entry && p.entry.userId) || '');
    if (
      shouldRenderHollow({
        laneName: laneNameForLod,
        index: i,
        hasRealThumb: io.isHttpOrHttpsUrl(String((p && p.displaySrc) || '')),
        hasWrap: typeof wrapTileEl === 'function',
        alreadyFilled: isAlreadyFilled(el, lodUserKey)
      })
    ) {
      const hollowEl = buildHollowTileEl(p);
      // 既存 CSS(密度LOD)と実DOM census が読む属性は枠のうちから付ける
      //   (中身の有無で見た目・照合が揺れないように)。
      try {
        hollowEl.dataset.thumb = '0'; // hollow になるのは実サムネ無しのときだけ(判定は上の hasRealThumb)
        hollowEl.dataset.userKey = venueLaneParityKey(p);
      } catch { /* io 未注入等でも描画は止めない */ }
      observeHollowTile(el, hollowEl, lodUserKey, () => {
        // ★同一位置で置換する(順序を変えない)。親が変わっていたら何もしない
        //   (段が貼り替わった後の遅れたコールバック=捨てる)。
        if (!hollowEl.parentNode) return;
        const realEl = buildPersonTileEl(p, io);
        try {
          const userKey = venueLaneParityKey(p);
          realEl.dataset.thumb = laneThumbFlag(userKey, p && p.displaySrc);
          realEl.dataset.userKey = userKey;
        } catch { /* 描画は止めない */ }
        applyLaneTileStatsAttr(realEl, p); // 置換時点の値(以後の更新は次の sync が追いつく)
        tileNodes[i] = realEl;
        hollowEl.replaceWith(realEl);
      });
      order.push(hollowEl);
      continue;
    }
    // v0.1.1692: 前回と見た目の鍵が同じ人のタイルがあれば、新しく作らずそれを入れる(stats だけ追従)。
    const reuseList = reusePool ? reusePool.get(tileKeys[i]) : undefined;
    const reused = reuseList && reuseList.length ? reuseList.shift() : null;
    if (reused) {
      applyLaneTileStatsAttr(reused, p);
      syncPersonTileInfluence(reused, p);
      tileNodes[i] = reused;
      order.push(typeof wrapTileEl === 'function' ? wrapTileEl(reused, p, i) : reused);
      continue;
    }
    // ★v0.1.2008: この回で作る数を超えた「新しく作るマス」は次の回へ回す(既に出ているマスは上で使い回し済み)
    if (!mayBuildNewLaneTileNow({ progressive, newBuiltSoFar: newBuilt })) {
      deferred += 1;
      continue;
    }
    newBuilt += 1;
    // タイル本体の生成は人物タイル正本(buildPersonTileEl)に集約。
    // ループ・hidden 制御(=レイアウト)はここに残す。全消しでなく変化時だけ replaceChildren で一括差替。
    const tileEl = buildPersonTileEl(p, tileIo);
    // 2026-07-20 計器(観測のみ・新規生成タイルのみ対象=diff-skip温存分は対象外): span実体なのに
    //   computed cursor が pointer になっている個体を数える。失敗は握る(描画を止めない)。
    try {
      observeStoryUserLaneClickAffordance(_clickAffordanceParity, { tileEl, title: p && p.title });
    } catch {
      /* 計器失敗は描画を止めない */
    }
    // 2026-07-20 計器(観測のみ・新規生成タイルのみ対象=diff-skip温存分は対象外): 「名前ありゆっくり顔」
    //   実害を数える(会場専用だった計器を①POPにも適用)。失敗は握る(描画を止めない)。
    try {
      observeVenueYukkuriNamedTile(_yukkuriNamedCensus, {
        uid: p && p.entry && p.entry.userId,
        rawName: p && p.title,
        displaySrc: p && p.displaySrc
      });
    } catch {
      /* 計器失敗は描画を止めない */
    }
    // ★v0.1.1049: サムネ持ち=大 / 匿名=小(ぎゅうぎゅう詰め)の CSS 出し分け用フラグ。
    //   判定は faceImg.js の laneThumbFlag(3か所共通)。thumbScore は匿名でも 2 になり得る(identicon 顔なのに大タイル)ため使わない。
    //   一度本物の顔を出した人は '0' に戻さない(displaySrc が本物⇔仮で揺れて顔が 22px/27px を往復していた)。
    //   personTileDom.js(タイル正本・凍結)は不触=ここ(呼び出し側)で属性を付ける。
    try {
      // v0.1.1113 実DOM census(Tri-Parity): 実DOMをキー単位で突合するための恒久刻印。
      //   タイル正本(personTileDom)は凍結のため呼び出し側で付ける。''=無鍵(census が unkeyed に数える)。
      //   ★storyLaneTierBodyKey には入れない(diff-skip の key 揺れを作らない)。
      const userKey = venueLaneParityKey(p);
      tileEl.dataset.thumb = laneThumbFlag(userKey, p && p.displaySrc);
      tileEl.dataset.userKey = userKey;
    } catch { /* io 未注入等でも描画は止めない */ }
    applyLaneTileStatsAttr(tileEl, p);
    tileNodes[i] = tileEl;
    order.push(typeof wrapTileEl === 'function' ? wrapTileEl(tileEl, p, i) : tileEl);
  }
  // v0.1.1967: 全員を外して付け直す(replaceChildren)のをやめ、変わった所だけ動かす。
  //   Kick 2万4千行・りんく段 3,700人で、描き直しのたびに全員分が外れて付き直り、21秒で 11,167個の付け直しになっていた
  //   (PC 実測・MutationObserver)。使い回したタイルは同じ場所にあれば触らない。最後の DOM の並びは前と同じ。
  reconcileLaneChildren(el, order);
  markLaneItemCount(el, items.length);
  setHiddenIfChanged(el, false);
  _laneTileNodes.set(el, tileNodes);
  _laneTierTileKeys.set(el, tileKeys);
  if (deferred > 0) {
    // まだ足りない: 「前回と同じ」とみなさせず、続きを次の仕事で足す(出ているマスは次の回で使い回される)
    _laneTierLastKey.delete(el);
    _laneProgressiveDiag.passes += 1;
    const timer = setTimeout(() => {
      const cur = _laneProgressivePending.get(el);
      if (!cur || cur.timer !== timer) return;
      _laneProgressivePending.delete(el);
      if (!el.isConnected) return;
      fillLaneTier(el, items, io, wrapTileEl, onSettled, { key, tileKeys });
    }, 0);
    _laneProgressivePending.set(el, { timer });
    return;
  }
  _laneTierLastKey.set(el, key);
  if (progressive && typeof onSettled === 'function') {
    _laneProgressiveDiag.settled += 1;
    try { onSettled(); } catch { /* 知らせの失敗で描画を止めない */ }
  }
  // 計器(観測のみ): 実際に貼り替えた段を数える=churn の実測。
  const laneName = laneNameOfEl(el);
  _laneTierRepaintCount[laneName] = (_laneTierRepaintCount[laneName] || 0) + 1;
}

/**
 * @param {StoryUserLaneDomElements} els
 * @param {{ faceLink: string, faceGift: string, faceKonta: string, faceTanu: string }} faces
 * @param {{ link: unknown[], gift: unknown[], konta: unknown[], tanu: unknown[] }} buckets
 * @param {number} pickedLength
 * @param {StoryUserLaneDomIo} io
 * @param {{ recordedCommentRowsTotal?: number, totalCandidates?: number, guides?: boolean, onTiersSettled?: () => void, wrapTileEl?: (tileEl: HTMLElement, item: unknown, index: number) => HTMLElement, emptyTextOverrides?: { gift?: string } }} [opts] 診断の total と同じ記録件数
 *   emptyTextOverrides: 空段ノートの差し替え(★会場の fallback 専用。①③は渡さない)
 *   （省略時はレーン直下の第2文なし）。totalCandidates=素性が取れた候補総数（cap 前）で「ほか M人」併記用。
 *   guides=false(v0.1.1120 会場用): キャラ案内帯・空段説明ノート・りんくヒント・フッター
 *   (「ほかN人は会場モードで…」=会場内では自己言及)を描画パスから除外する。省略時 true=①③status 完全不変。
 */
export function paintStoryUserLaneDomFilled(
  els,
  faces,
  buckets,
  pickedLength,
  io,
  opts
) {
  const {
    stack,
    laneLink,
    laneGift,
    laneAd,
    laneKonta,
    laneTanu,
    hintLink,
    linkWrap,
    giftWrap,
    adWrap,
    guideTop,
    guideLinesTop,
    guideMidGift,
    guideLinesMidGift,
    guideMidAd,
    guideLinesMidAd,
    guideMidKonta,
    guideLinesMidKonta,
    guideMidTanu,
    guideLinesMidTanu,
    guideBottom,
    guideLinesBottom
  } = els;

  const wrapTileEl = opts && typeof opts.wrapTileEl === 'function' ? opts.wrapTileEl : undefined;
  // v0.1.1120: guides=false は案内帯/空段ノート/hint/フッターを【描画パスから除外】する(CSS隠しでない
  //   =構造依存driftなし)。省略時 true=①③status のDOMはバイト一致で不変(reference_venue_cleanup §C-1)。
  const showGuides = !(opts && opts.guides === false);
  // ★v0.1.2008: 大きな段を分けて足し終えたときの知らせ(呼び出し側が実DOMを測り直すため)
  const onTiersSettled = opts && typeof opts.onTiersSettled === 'function' ? opts.onTiersSettled : undefined;
  fillLaneTier(laneLink, buckets.link, io, wrapTileEl, onTiersSettled);
  fillLaneTier(laneGift, buckets.gift, io, wrapTileEl, onTiersSettled);
  if (laneAd) fillLaneTier(laneAd, buckets.ad || [], io, wrapTileEl, onTiersSettled);
  fillLaneTier(laneKonta, buckets.konta, io, wrapTileEl, onTiersSettled);
  fillLaneTier(laneTanu, buckets.tanu, io, wrapTileEl, onTiersSettled);

  /*
   * ★v0.1.1475: たぬ姉段が多人数のとき【窓】にする(高さを絞ってスクロール)。
   *   ★1枚も消さない。DOM には全員が居たままで、スクロールすれば全員に到達できる。
   *   判定は buckets の【件数だけ】= DOM read ゼロ(計器がページを殺さないため)。
   *   ★会場(wrapTileEl あり)は対象外。会場は元々スクロールする器を持っている。
   */
  applyStoryUserLaneWindow(laneTanu, buckets.tanu.length, wrapTileEl);
  // 窓 class を付けたあと、たぬ姉段のスクロール枠が段自身になることがあるので測り直す
  refreshVirtualFaceLane(laneTanu);
  refreshVirtualFaceLane(laneLink);
  refreshVirtualFaceLane(laneGift);
  if (laneAd) refreshVirtualFaceLane(laneAd);
  refreshVirtualFaceLane(laneKonta);

  // 空段ノートは lane el 直付け(:188-198)のため、非表示は必ずこの関数の show=false 経由で
  //   【能動的に除去】する(guide 要素の null 化では消えない=設計正本の地雷#5)。
  syncStoryUserLaneTierEmptyNote(
    laneLink,
    showGuides && buckets.link.length === 0,
    buildStoryUserLaneEmptyNoteLinkHtml()
  );
  /*
   * ★v0.1.1280: 空ノートの差し替え口(会場の fallback 専用)。
   *   会場は鏡が無い/古すぎると fallback 経路に落ちるが、fallback は【構造上 gift/ad 段を
   *   作れない】(①の gift/ad は tier 判定を通さない後付けなので席から導出できない)。
   *   それなのに「いまの記録では該当者がいません」と断定するのは【嘘】だった
   *   (知らないことを、知っているかのように言っている)。
   *   ★①③の描画は1バイトも変えない: overrides を渡すのは venueBar だけ。
   */
  const emptyOverrides =
    opts && opts.emptyTextOverrides && typeof opts.emptyTextOverrides === 'object'
      ? opts.emptyTextOverrides
      : null;
  syncStoryUserLaneTierEmptyNote(
    laneGift,
    showGuides && buckets.gift.length === 0,
    emptyOverrides && typeof emptyOverrides.gift === 'string'
      ? emptyOverrides.gift
      : buildStoryUserLaneEmptyNoteGiftHtml()
  );
  syncStoryUserLaneTierEmptyNote(
    laneKonta,
    showGuides && buckets.konta.length === 0,
    buildStoryUserLaneEmptyNoteKontaHtml()
  );
  syncStoryUserLaneTierEmptyNote(
    laneTanu,
    showGuides && buckets.tanu.length === 0,
    buildStoryUserLaneEmptyNoteTanuHtml()
  );

  if (hintLink) {
    const showLinkHint =
      showGuides &&
      buckets.link.length === 0 &&
      (buckets.konta.length > 0 || buckets.tanu.length > 0);
    setHiddenIfChanged(hintLink, !showLinkHint);
  }
  if (linkWrap) {
    const showLinkWrap = !laneLink.hidden || (hintLink && !hintLink.hidden);
    setHiddenIfChanged(linkWrap, !showLinkWrap);
  }
  if (giftWrap) {
    const showGiftWrap =
      !laneGift.hidden ||
      (guideMidGift && !guideMidGift.hidden) ||
      Boolean(
        laneGift.nextElementSibling?.classList?.contains('nl-story-userlane__empty-note')
      );
    setHiddenIfChanged(giftWrap, !showGiftWrap);
  }
  // 広告段: 広告投稿者がいるときだけ出す(いなければ wrap ごと隠す=空段で場所を取らない)。
  if (laneAd && adWrap) {
    const hasAd = (buckets.ad || []).length > 0;
    if (hasAd) setHiddenIfChanged(laneAd, false);
    setHiddenIfChanged(adWrap, !hasAd);
    if (guideMidAd) guideMidAd.hidden = !(showGuides && hasAd);
    if (guideLinesMidAd) {
      setGuideHtmlIfChanged(
        guideLinesMidAd,
        showGuides && hasAd ? buildStoryUserLaneGuideAdHtml(faces.faceAd, buckets.ad.length) : ''
      );
    }
  }

  stack.setAttribute('aria-label', buildStoryUserLaneStackAriaLabel(pickedLength));
  setHiddenIfChanged(stack, false);

  // ガイド帯: 非表示側も hidden=true + innerHTML='' を【能動的に】書く(モード遷移で残骸ゼロ)。
  //   showGuides=true 側は従来と同文=①③の diff ゼロ。
  if (guideLinesTop) {
    // v0.1.1563: 各段の見出しに表示人数「N人」(=その段の DOM 枚数)。会場は同じ paint なので自動で一致する。
    setGuideHtmlIfChanged(
      guideLinesTop,
      showGuides ? buildStoryUserLaneGuideTopHtml(faces.faceLink, buckets.link.length) : ''
    );
  }
  if (guideTop) setHiddenIfChanged(guideTop, !showGuides);
  if (guideLinesMidGift) {
    setGuideHtmlIfChanged(
      guideLinesMidGift,
      showGuides ? buildStoryUserLaneGuideGiftHtml(faces.faceGift, buckets.gift.length) : ''
    );
  }
  if (guideMidGift) setHiddenIfChanged(guideMidGift, !showGuides);
  if (guideLinesMidKonta) {
    setGuideHtmlIfChanged(
      guideLinesMidKonta,
      showGuides ? buildStoryUserLaneGuideKontaHtml(faces.faceKonta, buckets.konta.length) : ''
    );
  }
  if (guideMidKonta) setHiddenIfChanged(guideMidKonta, !showGuides);
  if (guideLinesMidTanu) {
    setGuideHtmlIfChanged(
      guideLinesMidTanu,
      showGuides ? buildStoryUserLaneGuideTanuHtml(faces.faceTanu, buckets.tanu.length) : ''
    );
  }
  if (guideMidTanu) setHiddenIfChanged(guideMidTanu, !showGuides);
  if (guideLinesBottom) {
    setGuideHtmlIfChanged(
      guideLinesBottom,
      showGuides
        ? buildStoryUserLaneGuideFootAndRecordedHtml(
            pickedLength,
            opts && typeof opts.recordedCommentRowsTotal === 'number'
              ? opts.recordedCommentRowsTotal
              : undefined,
            opts && typeof opts.totalCandidates === 'number'
              ? opts.totalCandidates
              : undefined,
            bucketsHaveTileStats(buckets)
          )
        : ''
    );
  }
  if (guideBottom) setHiddenIfChanged(guideBottom, !showGuides);
}

/**
 * 候補ゼロだがエントリはあるときのガイドのみ表示。
 * @param {StoryUserLaneDomElements} els
 * @param {{ faceLink: string, faceGift: string, faceKonta: string, faceTanu: string }} faces
 * @param {{ recordedCommentRowsTotal?: number }} [opts]
 */
export function paintStoryUserLaneDomEmptyGuides(els, faces, opts) {
  const {
    stack,
    laneLink,
    laneGift,
    laneAd,
    laneKonta,
    laneTanu,
    hintLink,
    linkWrap,
    giftWrap,
    adWrap,
    guideTop,
    guideLinesTop,
    guideMidGift,
    guideLinesMidGift,
    guideMidKonta,
    guideLinesMidKonta,
    guideMidTanu,
    guideLinesMidTanu,
    guideBottom,
    guideLinesBottom
  } = els;
  removeStoryUserLaneEmptyNotesUnder(stack);
  // ★diff-skip の整合: 直接 innerHTML を消す段は cache key も無効化する(消したのに次回 key 一致で skip され
  //   空のまま残る事故を防ぐ)。fillLaneTier 以外で DOM を消す経路がここ。
  for (const laneEl of [laneLink, laneGift, laneAd, laneKonta, laneTanu]) {
    // ★中身LOD: DOM を消す前に観測を解く(IO がターゲット参照を握る=リーク防止)。
    if (laneEl) forgetLaneContentLod(laneEl);
    if (laneEl) { destroyVirtualFaceLane(laneEl); if (laneEl.childNodes.length) laneEl.innerHTML = ''; _laneTierLastKey.delete(laneEl); _laneTileNodes.delete(laneEl); _laneTierTileKeys.delete(laneEl); }
  }
  setHiddenIfChanged(laneLink, true);
  setHiddenIfChanged(laneGift, true);
  if (laneAd) setHiddenIfChanged(laneAd, true);
  setHiddenIfChanged(laneKonta, true);
  setHiddenIfChanged(laneTanu, true);
  if (hintLink) setHiddenIfChanged(hintLink, true);
  if (linkWrap) setHiddenIfChanged(linkWrap, true);
  if (giftWrap) setHiddenIfChanged(giftWrap, false);
  // 広告段: picked が空のガイド状態では出さない(広告主がいないので段ごと畳む)。
  if (adWrap) setHiddenIfChanged(adWrap, true);
  setHiddenIfChanged(stack, false);
  if (guideLinesTop) {
    setGuideHtmlIfChanged(guideLinesTop, buildStoryUserLaneGuideTopHtml(faces.faceLink));
  }
  if (guideTop) setHiddenIfChanged(guideTop, false);
  if (guideLinesMidGift) {
    setGuideHtmlIfChanged(guideLinesMidGift, buildStoryUserLaneGuideGiftHtml(faces.faceGift));
  }
  if (guideMidGift) setHiddenIfChanged(guideMidGift, false);
  if (guideLinesMidKonta) {
    setGuideHtmlIfChanged(guideLinesMidKonta, buildStoryUserLaneGuideKontaHtml(faces.faceKonta));
  }
  if (guideMidKonta) setHiddenIfChanged(guideMidKonta, false);
  if (guideLinesMidTanu) {
    setGuideHtmlIfChanged(guideLinesMidTanu, buildStoryUserLaneGuideTanuHtml(faces.faceTanu));
  }
  if (guideMidTanu) setHiddenIfChanged(guideMidTanu, false);
  if (guideLinesBottom) {
    setGuideHtmlIfChanged(
      guideLinesBottom,
      buildStoryUserLaneGuideFootAndRecordedHtml(
        0,
        opts && typeof opts.recordedCommentRowsTotal === 'number'
          ? opts.recordedCommentRowsTotal
          : undefined
      )
    );
  }
  if (guideBottom) setHiddenIfChanged(guideBottom, false);
}
