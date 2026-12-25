/**
 * 視聴者の行動を、配信モードと同じ数字の帯と、同じ応援アイコン列で描く。
 * タイルは buildPersonTileEl、段の描画は paintStoryUserLaneDomFilled をそのまま使う（似せて自作しない）。
 */
import { paintStoryUserLaneDomFilled } from './story/renderStoryUserLaneDom.js';
import { stampStoryLaneInfluence } from './popup/influenceLane.js';
import { influenceMarks } from './influenceMarks.js';
import { refreshVideoAuthorInfluence, setVideoInfluenceOf } from '../lib/videoWatch/videoReplyAuthor.js';

// 動画の横の欄の席・返信した人の名前にも、顔と同じ控えから人数を付ける
setVideoInfluenceOf((/** @type {unknown} */ person) => influenceMarks().markFor(person));
import { copyPersonIdentityFields } from '../lib/influentialViewer.js';
import { createVenueStatStrip } from '../lib/venueStatStrip.js';
import { VIDEO_TOP_STATS_ATTR } from '../lib/videoWatch/videoTopStats.js';
import { ATMOSPHERE_LIVE_PANEL_LIGHT_CLASS, ensureAtmosphereCompactStyle, ensureAtmosphereHost, paintAtmosphereHost } from '../lib/atmosphereBalanceRender.js';
import { VIEWER_BEHAVIOR_FALLBACK_AVATAR, compareVideoPageAge, resolveViewerBehaviorAvatarUrl, viewerBehaviorGiftBadge, viewerRelationLabel } from '../lib/viewerBehavior.js';
import { createSupportAvatarLoadGuard } from '../lib/supportGrowthAvatarLoad.js';
import { avatarFallbackFaceForUrl, isSiteDefaultSilhouetteUrl } from '../lib/avatarFallbackFromUrl.js';
import { noteFaceName } from '../lib/letterFace.js';
import { anonymousIdenticonDataUrl } from '../lib/anonymousIdenticon.js';
import { applyReactionHeat, createReactionHeatStepper, reactionHeatScore } from '../lib/videoWatch/reactionHeat.js';
import { videoRowReactions } from '../lib/videoVenueGrid.js';
import { likeCountLabel } from '../lib/likeText.js';
import { personFaceKey } from '../lib/personFaceKey.js';

/**
 * v0.1.2247: 顔の読み込みは、ライブの応援アイコン列と同じガード(supportGrowthAvatarLoad.js)と代替顔(avatarFallbackFromUrl.js)を通す。
 *   これまでは何もしない仮のガードで、ニコ動の「アイコン未設定の人」の推測 URL(404)が壊れた画像のまま、
 *   顔の URL が無い人(Twitch の録画チャットなど)は全員同じ灰色の丸だった。
 *   失敗した URL はその人ごとのゆっくり顔(ニコの usericon なら uid から・それ以外は URL から)。必ず何か出る。
 */
const laneAvatarGuard = createSupportAvatarLoadGuard({
  fallbackSrc: VIEWER_BEHAVIOR_FALLBACK_AVATAR,
  fallbackSrcFor: avatarFallbackFaceForUrl,
  sharedMemory: true, // v0.1.2251: 横の欄(POP)と同じ覚え=同じ URL を2回確かめない
});

/**
 * 顔の URL が無い人(公式の既定アイコンしか無い人を含む)は、ライブと同じ その人ごとのゆっくり顔にする。
 * @param {any} row
 * @param {string} [platform]
 * @returns {string}
 */
export function viewerBehaviorLaneFaceSrc(row, platform = '') {
  const resolved = resolveViewerBehaviorAvatarUrl(row?.isAnonymous ? '' : row?.id, row?.avatarUrl, platform);
  const key = String((row?.isAnonymous ? '' : row?.id) || row?.name || '').trim();
  noteFaceName(key, row?.name);
  if (resolved && /^https?:/i.test(resolved) && !isSiteDefaultSilhouetteUrl(resolved)) return resolved;
  return anonymousIdenticonDataUrl(personFaceKey(key), 64) || VIEWER_BEHAVIOR_FALLBACK_AVATAR;
}

const LANE_IO = {
  storyAvatarLoadGuard: {
    pickDisplaySrc: (/** @type {string} */ s, /** @type {string | undefined} */ personKey) => laneAvatarGuard.pickDisplaySrc(s, personKey),
    noteRemoteAttempt: (/** @type {HTMLImageElement} */ img, /** @type {string} */ s, /** @type {string | undefined} */ personKey) => {
      try { laneAvatarGuard.noteRemoteAttempt(img, s, personKey); } catch { /* 確かめられない環境では、最初に出した顔(必ず何か)のまま */ }
    },
  },
  isHttpOrHttpsUrl: (/** @type {unknown} */ u) => /^https?:/i.test(String(u || '')),
  storyTileUsesYukkuriTvStyle: () => false,
  upgradeAnonymousAvatarImage: () => {},
};

const FACES = { faceLink: '', faceGift: '', faceKonta: '', faceTanu: '' };

/**
 * @param {import('../lib/viewerBehavior.js').ViewerBehaviorBoard | null | undefined} board
 * @param {{ pendingOnly?: boolean }} [opts]
 */
export function viewerBehaviorRowsToLaneBuckets(board, opts = {}) {
  const rows = Array.isArray(board?.rows) ? board.rows : [];
  /** @type {{ link: any[], gift: any[], ad: any[], konta: any[], tanu: any[] }} */
  const buckets = { link: [], gift: [], ad: [], konta: [], tanu: [] };
  const videoOrder = board && (board.contentKind === 'video' || /** @type {any} */ (board).kind === 'video');
  /** @type {any[]} */
  const videoItems = [];
  for (const row of rows) {
    if (opts.pendingOnly && !row.pending && !row.isAnonymous) continue;
    if (opts.pendingOnly && row.isAnonymous && !row.pending) continue;
    // v0.1.2245→2246: 動画ページでは「記録がまだない」を顔ごとに出さない(全員に同じ札が並んで読みにくかった)。
    //   なじみ／初めて・匿名・ギフトはそのまま。ライブ(videoOrder でない)は従来どおり。
    const relLabel = videoOrder && row.relationLabel === viewerRelationLabel('unknown') ? '' : String(row.relationLabel || '');
    const badges = [];
    if (row.relation === 'regular' && relLabel) badges.push(relLabel);
    else if (relLabel && relLabel !== '初めて' && relLabel !== 'なじみ') badges.push(relLabel);
    if ((row.giftCount || 0) > 0 || (row.knownAmountJpy || 0) > 0) {
      // v0.1.2297: 札は各サービスの呼び名(viewerBehaviorGiftBadge)。空なら出さない
      const giftBadge = viewerBehaviorGiftBadge(board?.platform);
      if (giftBadge) badges.push(giftBadge);
    }
    if (row.relation === 'regular' && !badges.includes(row.relationLabel || 'なじみ')) badges.unshift(row.relationLabel || 'なじみ');
    const idLine = videoOrder
      ? (badges.length ? badges.join('・') : relLabel)
      : String(row.relationLabel || '');
    const src = viewerBehaviorLaneFaceSrc(row, board?.platform);
    const item = {
      displaySrc: src || VIEWER_BEHAVIOR_FALLBACK_AVATAR,
      title: String(row.name || ''),
      meta: { idLine, nameLine: String(row.name || '') },
      entry: row.isAnonymous
        ? { userId: '', nickname: String(row.name || ''), avatarUrl: src }
        : copyPersonIdentityFields({ userId: String(row.id || ''), nickname: String(row.name || ''), avatarUrl: src }, row),
      commentCount: Number(row.commentCount) || 0,
      pending: row.pending === true,
      factLine: String(row.factLine || ''),
      commentAnchor: String(row.commentAnchor || ''),
      pageAt: Number(row.pageAt) > 0 ? Math.floor(Number(row.pageAt)) : 0,
      pageAgeMs: row.pageAgeMs != null ? row.pageAgeMs : null,
    };
    if (videoOrder) videoItems.push(item);
    else if (row.relation === 'regular') buckets.link.push(item);
    else if ((row.giftCount || 0) > 0 || (row.knownAmountJpy || 0) > 0) buckets.gift.push(item);
    else buckets.tanu.push(item);
  }
  if (videoOrder) {
    // 動画の顔タイル列は全サービス共通で最新順（左が最新・右が古い）に並べる
    videoItems.sort(compareVideoPageAge);
    buckets.link.push(...videoItems);
  }
  return buckets;
}

/** 覚えておく顔の数の上限(超えたら古い順に忘れる)。メモリだけ・保存はしない。 */
export const LIVE_LANE_ORDER_MEMORY_CAP = 2000;

/**
 * v0.1.2297(会議 visitor-display・決まり B): ライブのレーンの中で、一度並んだ顔を動かさない。
 *   レーンに初めて入った顔は、そのレーンの末尾に足す。ギフトを贈って別のレーンへ移った顔は、移った先の末尾。
 *   匿名の1枚は、いつもレーンの最後。覚えるのは呼び出し側が持つ memory(このページのメモリの中)だけ。
 *   いま並んでいる顔が1つも覚えに無いときは、別の配信に切り替わったとみなして覚えを捨てる。
 * @param {{ link: any[], gift: any[], ad: any[], konta: any[], tanu: any[] }} buckets
 * @param {{ seq: number, pos: Map<string, number> }} memory
 */
export function stabilizeLiveLaneOrder(buckets, memory) {
  if (!buckets || !memory || !(memory.pos instanceof Map)) return buckets;
  /** @param {any} item */
  const idOf = (item) => String(item?.entry?.userId || '');
  const lanes = /** @type {const} */ (['link', 'gift', 'ad', 'konta', 'tanu']);
  let known = 0;
  let total = 0;
  for (const lane of lanes) {
    for (const item of buckets[lane] || []) {
      const id = idOf(item);
      if (!id) continue;
      total += 1;
      if (memory.pos.has(`${lane}:${id}`)) known += 1;
    }
  }
  if (total > 0 && known === 0 && memory.pos.size > 0) {
    memory.pos.clear();
    memory.seq = 0;
  }
  for (const lane of lanes) {
    const list = buckets[lane];
    if (!Array.isArray(list) || list.length < 1) continue;
    for (const item of list) {
      const id = idOf(item);
      if (!id) continue;
      const key = `${lane}:${id}`;
      if (!memory.pos.has(key)) memory.pos.set(key, ++memory.seq);
    }
    /** @param {any} item */
    const rank = (item) => {
      const id = idOf(item);
      return id ? /** @type {number} */ (memory.pos.get(`${lane}:${id}`)) : Number.MAX_SAFE_INTEGER;
    };
    // 同じ値(匿名どうし)は元の順のまま(Array.prototype.sort は安定)
    list.sort((a, b) => rank(a) - rank(b));
  }
  while (memory.pos.size > LIVE_LANE_ORDER_MEMORY_CAP) {
    const oldest = memory.pos.keys().next().value;
    if (oldest == null) break;
    memory.pos.delete(oldest);
  }
  return buckets;
}

/** @type {WeakMap<object, { seq: number, pos: Map<string, number> }>} */
const liveLaneOrderMemoryByHost = new WeakMap();

/**
 * @param {import('../lib/viewerBehavior.js').ViewerBehaviorBoard | null | undefined} board
 * @returns {import('../lib/venueStatStrip.js').VenueStatStripModel}
 */
export function viewerBehaviorStatStripModel(board) {
  /** @type {import('../lib/venueStatStrip.js').VenueStatItem[]} */
  const items = [];
  const viewCount = board && board.viewCount != null && Number.isFinite(Number(board.viewCount)) && Number(board.viewCount) >= 0 ? Math.floor(Number(board.viewCount)) : null;
  if (viewCount != null) {
    items.push({ key: 'concurrent', label: '再生', text: viewCount.toLocaleString('ja-JP'), unit: '回', isPlaceholder: false, face: 'konta', title: 'ページに出ている再生回数です。' });
  }
  const comments = board && Number(board.commentsTotal) > 0 ? Math.floor(Number(board.commentsTotal)) : 0;
  items.push({
    key: 'records',
    label: '応援',
    text: comments.toLocaleString('ja-JP'),
    unit: 'コメント',
    isPlaceholder: comments <= 0,
    face: 'link',
    title: 'いまページに読み込まれているコメントの件数です。',
  });
  const gifts = board && Number(board.giftCountTotal) > 0 ? Math.floor(Number(board.giftCountTotal)) : 0;
  const amt = board && Number(board.knownAmountTotal) > 0 ? Math.floor(Number(board.knownAmountTotal)) : 0;
  items.push({
    key: 'gifts',
    label: 'ギフト',
    text: gifts > 0 ? (amt > 0 ? `${gifts.toLocaleString('ja-JP')}（約¥${amt.toLocaleString('ja-JP')}）` : gifts.toLocaleString('ja-JP')) : '—',
    unit: gifts > 0 && amt <= 0 ? '件' : '',
    isPlaceholder: gifts <= 0,
    face: 'tanu',
    title: 'コメントに付いているギフト・投げ銭のうち、いま見えている分です。金額は分かっているときだけ出します。',
  });
  if (board?.spend && board.spend.text) {
    items.push({ key: 'estimatedViewerSpend', label: board.spend.label || '推定（視聴者の購入額）', text: board.spend.text, unit: '', isPlaceholder: !!board.spend.placeholder, face: '', title: board.spend.title || '' });
  }
  if (board?.takeHome && board.takeHome.text) {
    items.push({ key: 'estimatedStreamerTakeHome', label: board.takeHome.label || '推定（配信者の受取）', text: board.takeHome.text, unit: '', isPlaceholder: !!board.takeHome.placeholder, face: '', title: board.takeHome.title || '' });
  }
  return { source: 'self', stale: false, ageMs: 0, items };
}

/**
 * @param {Document} doc
 */
export function createViewerBehaviorLiveLaneEls(doc) {
  const stack = doc.createElement('div');
  stack.className = 'nl-story-userlane-stack nlsb-viewer-behavior-lane-stack';
  const makeLane = (/** @type {string} */ name) => {
    const lane = doc.createElement('div');
    lane.className = name === 'tanu' ? 'nl-story-userlane nl-story-userlane--tanu' : 'nl-story-userlane';
    lane.dataset.laneName = name;
    return lane;
  };
  const makeWrap = (extra = '') => {
    const wrap = doc.createElement('div');
    wrap.className = `nl-story-userlane-tier-wrap${extra ? ` ${extra}` : ''}`;
    return wrap;
  };
  const makeGuide = () => {
    const guide = doc.createElement('div');
    guide.className = 'nl-story-userlane-guide';
    const lines = doc.createElement('div');
    lines.className = 'nl-story-userlane-guide__lines';
    guide.appendChild(lines);
    return { guide, lines };
  };
  const top = makeGuide();
  const giftGuide = makeGuide();
  const adGuide = makeGuide();
  const kontaGuide = makeGuide();
  const tanuGuide = makeGuide();
  const bottom = makeGuide();
  const laneLink = makeLane('link');
  const laneGift = makeLane('gift');
  const laneAd = makeLane('ad');
  const laneKonta = makeLane('konta');
  const laneTanu = makeLane('tanu');
  const hintLink = doc.createElement('div');
  hintLink.className = 'nl-story-userlane-tier-hint';
  hintLink.hidden = true;
  const linkWrap = makeWrap();
  const giftWrap = makeWrap('nl-story-userlane-tier-wrap--gift');
  const adWrap = makeWrap('nl-story-userlane-tier-wrap--ad');
  const kontaWrap = makeWrap();
  const tanuWrap = makeWrap();
  linkWrap.append(laneLink, hintLink);
  giftWrap.append(giftGuide.guide, laneGift);
  adWrap.append(adGuide.guide, laneAd);
  kontaWrap.append(kontaGuide.guide, laneKonta);
  tanuWrap.append(tanuGuide.guide, laneTanu);
  stack.append(top.guide, linkWrap, giftWrap, adWrap, kontaWrap, tanuWrap, bottom.guide);
  return {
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
    guideTop: top.guide,
    guideLinesTop: top.lines,
    guideMidGift: giftGuide.guide,
    guideLinesMidGift: giftGuide.lines,
    guideMidAd: adGuide.guide,
    guideLinesMidAd: adGuide.lines,
    guideMidKonta: kontaGuide.guide,
    guideLinesMidKonta: kontaGuide.lines,
    guideMidTanu: tanuGuide.guide,
    guideLinesMidTanu: tanuGuide.lines,
    guideBottom: bottom.guide,
    guideLinesBottom: bottom.lines,
  };
}

/**
 * カードの器ごとに、顔の段を使い回す。カードの文字(件数など)が変わるたびに段ごと新しくしていたため、
 *   長い録画を読んでいる間、見えている約90人の顔を1回の更新で3〜4回作り直していた(1枚約5ms)。
 *   拡張のページは同じ処理の列を使うので、同時に作っているレポートまで待たされていた。
 * @typedef {{ els: ReturnType<typeof createViewerBehaviorLiveLaneEls>, reactions: Map<string, { replies: number, likes: number }>, heatStep: (score: number) => number }} LaneMount
 * @type {WeakMap<object, LaneMount>}
 */
const laneMountByHost = new WeakMap();

/** 札を足す前の顔の説明(いいね・返信の数が変わったら、ここから作り直す) @type {WeakMap<Element, { sig: string, title: string }>} */
const decoratedTiles = new WeakMap();

/**
 * 顔に、いいね・返信の札と反応の温度を付ける。数が前と同じなら触らない。
 * @param {HTMLElement} tileEl
 * @param {LaneMount} mount
 */
function decorateLaneTile(tileEl, mount) {
  const rx = mount.reactions.get(String(tileEl.getAttribute('data-user-key') || ''));
  const likes = rx ? rx.likes : 0;
  const replies = rx ? rx.replies : 0;
  const heat = rx ? mount.heatStep(reactionHeatScore(rx)) : 0;
  const sig = `${likes}|${replies}|${heat}`;
  const prev = decoratedTiles.get(tileEl);
  if (prev ? prev.sig === sig : !(likes > 0 || replies > 0)) return;
  const doc = tileEl.ownerDocument;
  const baseTitle = prev ? prev.title : String(tileEl.getAttribute('title') || '');
  decoratedTiles.set(tileEl, { sig, title: baseTitle });
  for (const old of tileEl.querySelectorAll('.nl-story-userlane-reactions')) old.remove();
  const wrap = doc.createElement('span');
  wrap.className = 'nl-story-userlane-reactions';
  const parts = [];
  if (likes > 0) {
    const lb = doc.createElement('span');
    lb.className = 'nl-story-userlane-like-badge';
    lb.textContent = `👍${likeCountLabel(likes)}`;
    lb.title = `いいね ${likes.toLocaleString('ja-JP')}`;
    wrap.appendChild(lb);
    parts.push(`いいね ${likes.toLocaleString('ja-JP')}`);
  }
  if (replies > 0) {
    const rb = doc.createElement('span');
    rb.className = 'nl-story-userlane-reply-badge';
    rb.textContent = `💬${replies}`;
    rb.title = `返信 ${replies.toLocaleString('ja-JP')} 件`;
    wrap.appendChild(rb);
    parts.push(`返信 ${replies.toLocaleString('ja-JP')} 件`);
  }
  if (parts.length) tileEl.appendChild(wrap);
  tileEl.setAttribute('title', baseTitle);
  applyReactionHeat(tileEl, heat);
  if (parts.length) tileEl.setAttribute('title', [tileEl.getAttribute('title'), parts.join('・')].filter(Boolean).join(' / '));
}

/**
 * @param {ParentNode} host
 * @param {import('../lib/viewerBehavior.js').ViewerBehaviorBoard | null | undefined} board
 * @param {{ pendingOnly?: boolean, document?: Document }} [opts]
 */
export function hydrateViewerBehaviorLiveLayout(host, board, opts = {}) {
  const doc = opts.document || (host && 'ownerDocument' in host ? host.ownerDocument : null) || (typeof document !== 'undefined' ? document : null);
  if (!host || !doc || !board) return;
  const stripHost = host.querySelector('[data-stat-strip-host]');
  const laneHost = host.querySelector('[data-live-lane-host]');
  if (!laneHost) return;
  if (host instanceof Element) videoLaneHosts.set(host, { board, opts });
  if (stripHost) {
    const strip = createVenueStatStrip(doc, { platform: board.platform || 'youtube' });
    stripHost.replaceChildren(strip.el);
    strip.paint(viewerBehaviorStatStripModel(board), board);
    ensureAtmosphereCompactStyle(doc);
  } else {
    ensureAtmosphereCompactStyle(doc);
    const atm = ensureAtmosphereHost(host, doc);
    if (atm && !atm.classList.contains(ATMOSPHERE_LIVE_PANEL_LIGHT_CLASS)) {
      atm.classList.add(ATMOSPHERE_LIVE_PANEL_LIGHT_CLASS);
    }
    // 話題と場の空気は、一番上の数字のすぐ下(ライブの #liveStatCards と同じ位置)。下まで送らなくても見える
    const topStats = host.querySelector(`[${VIDEO_TOP_STATS_ATTR}]`);
    if (atm && topStats && topStats.nextElementSibling !== atm) topStats.after(atm);
    const vpos = Number(/** @type {any} */ (board).playbackVposMs);
    paintAtmosphereHost(atm, board, { playbackVposMs: vpos > 0 ? vpos : undefined });
  }
  const mount = laneMountByHost.get(host) || { els: createViewerBehaviorLiveLaneEls(doc), reactions: new Map(), heatStep: () => 0 };
  laneMountByHost.set(host, mount);
  const els = mount.els;
  if (els.stack.parentNode !== laneHost) laneHost.replaceChildren(els.stack);
  // v0.1.2320: 動画もライブも名簿は全員渡す。見える行だけ DOM に置く（fillLaneTier の仮想化）。
  //   「続きの顔を見る」は出さない。スクロールすれば全員に届く。顔は名簿から消さない。
  const buckets = viewerBehaviorRowsToLaneBuckets(board, { pendingOnly: opts.pendingOnly === true });
  if (board.contentKind !== 'video' && /** @type {any} */ (board).kind !== 'video') {
    let memory = liveLaneOrderMemoryByHost.get(host);
    if (!memory) {
      memory = { seq: 0, pos: new Map() };
      liveLaneOrderMemoryByHost.set(host, memory);
    }
    stabilizeLiveLaneOrder(buckets, memory);
  }
  const n = buckets.link.length + buckets.gift.length + buckets.tanu.length + buckets.konta.length;
  /** @type {Map<string, { replies: number, likes: number }>} */
  const reactionsByUserKey = new Map();
  for (const r of Array.isArray(board.rows) ? board.rows : []) {
    const id = String(r?.id || '').trim();
    if (!id) continue;
    // 2026-12-06: 返信の行がまだ読めていないコメントは、ページが出した返信の数(replyCount)を使う。多い方を採る(足し合わせない)
    // 2026-12-22: 重ね方・数え方は会場の席と同じ videoRowReactions(videoVenueGrid.js)。前はここだけ「id|本文」で重ねていた
    const val = videoRowReactions(r);
    if (val.replies > 0 || val.likes > 0) {
      reactionsByUserKey.set(`u:${id}`, val);
      reactionsByUserKey.set(id, val);
    }
  }
  // 2026-12-06(りんく「サーモグラフィ」): 反応の温度の段は、この画面の人たちの実際の数から決める(reactionHeat.js)
  const heatScores = [];
  for (const [k, v] of reactionsByUserKey) if (k.startsWith('u:')) heatScores.push(reactionHeatScore(v));
  mount.reactions = reactionsByUserKey;
  mount.heatStep = createReactionHeatStepper(heatScores);
  // 2026-12-17: 動画ページの横の欄の顔にも、分かっている登録者数・フォロワー数を付ける（ライブのレーンと同じ控え・同じ札）
  stampStoryLaneInfluence([].concat(buckets.link || [], buckets.gift || [], buckets.ad || [], buckets.konta || [], buckets.tanu || []), '', scheduleVideoLaneInfluencePaint);
  if (host instanceof Element) watchVideoLaneInfluence(host);
  paintStoryUserLaneDomFilled(els, FACES, buckets, n, LANE_IO, {
    guides: false,
    wrapTileEl: (tileEl) => {
      const img = tileEl.querySelector && tileEl.querySelector('img');
      if (img) {
        img.setAttribute('loading', 'lazy');
        img.setAttribute('decoding', 'async');
      }
      decorateLaneTile(tileEl, mount);
      return tileEl;
    },
  });
  // 顔ぶれが同じ段は描き直されないので、変わったいいね・返信の数だけ付け直す
  for (const tile of els.stack.querySelectorAll('.nl-story-userlane-cell[data-user-key]')) decorateLaneTile(/** @type {HTMLElement} */ (tile), mount);
}


/** @type {WeakMap<Element, { board: any, opts: any }>} */
const videoLaneHosts = new WeakMap();
let videoLaneWatchStarted = false;
let videoLaneWatchTimer = 0;

/**
 * 控えが増えたら、動画ページの横の欄を描き直す（控えは入口が少しずつ書く）。
 * @param {Element} host
 */
function watchVideoLaneInfluence(host) {
  if (!host) return;
  if (videoLaneWatchStarted) return;
  videoLaneWatchStarted = true;
  influenceMarks().subscribe(scheduleVideoLaneInfluencePaint);
}

/** @type {Set<() => void>} 控えが増えたときに、レーンと同じまとめで呼ぶ(動画の横の欄のカード全体の描き直し) */
const videoInfluenceRepaints = new Set();

/**
 * 2026-12-25: 動画の横の欄のカード(会場の席・返信した人)も、あとから届いた人数で描き直す。
 *   新しいタイマーは足さず、レーンの描き直しと同じ 1.2 秒まとめに乗せる。
 * @param {() => void} fn
 */
export function onVideoInfluenceChange(fn) {
  if (typeof fn !== 'function') return;
  videoInfluenceRepaints.add(fn);
  if (videoLaneWatchStarted) return;
  videoLaneWatchStarted = true;
  influenceMarks().subscribe(scheduleVideoLaneInfluencePaint);
}

function scheduleVideoLaneInfluencePaint() {
  if (videoLaneWatchTimer) return;
  videoLaneWatchTimer = setTimeout(() => {
    videoLaneWatchTimer = 0;
    for (const fn of videoInfluenceRepaints) {
      try { fn(); } catch { /* 次の描き直し */ }
    }
    // カードの文字が同じで描き直されなかった返信した人の行にも、届いた人数の札を付ける
    refreshVideoAuthorInfluence(document);
    for (const h of Array.from(document.querySelectorAll('[data-live-lane-host]'))) {
      let box = h;
      while (box && !videoLaneHosts.has(box)) box = box.parentElement;
      const saved = box && videoLaneHosts.get(box);
      if (saved) {
        try { hydrateViewerBehaviorLiveLayout(box, saved.board, saved.opts); } catch { /* 次の描き直し */ }
      }
    }
  }, 1200);
}
