/**
 * live-ranking-entry.js — `/live/`「追憶のきらめき ランキング」(tsuioku-no-kirameki/live/index.html)の描画。
 *
 * ★2026-09-14: ページ内 inline JS を廃止してここへ。純ロジックは src/lib/liveRankingView.js、
 *   HTML/URL の検疫は src/lib/htmlText.js(★どちらも他の画面と共有。ここで同じ関数を書き直さない)。
 *   esbuild で app/dist/live-ranking.js にまとまり、ページは <script src="../../app/dist/live-ranking.js">
 *   で読む(app/ は vercel.json の rewrite 対象外＝主ドメインでもそのまま配信される)。
 *
 * ■ このファイルに残るのは DOM だけ: 取得(fetch)・組み立て(innerHTML)・画像失敗時の差し替え・再取得の間隔。
 */

import { escapeHtml as esc, safeHttpUrl, formatNumberJa as num } from '../lib/htmlText.js';
import {
  watchUrlOf, jstWhen, elapsedText, freshness, estimateConcurrentForLive, sortByEstimatedConcurrent,
  cacheBust, supporterRows, commentRows, isBlankIcon, createRowChangeTracker, rowKey,
  LIVE_ID_RE, pinLiveFirst, mergePinnedLive, liveShareText, minutesAgoText
} from '../lib/liveRankingView.js';
import { buildXIntentUrl } from '../lib/xIntentUrl.js';
import { buildRecentCardHtml } from '../lib/liveRecentHoverCard.js';
import { createGiftPulseRegistry, pulseRowKey, spanText } from '../lib/liveGiftPulse.js';
import { supportAmountText, supportDeltaText, supportRowText } from '../lib/supportAmount.js';
import { giftBreakdownHeadHtml, giftBreakdownListHtml } from '../lib/giftBreakdown.js';
import { LOADING_MARK_CSS, createLoadingMark } from '../lib/loadingMark.js';
import { laneBuckets, laneTileKey, laneMoreText, LANES } from '../lib/liveLaneBuckets.js';
import {
  createMotionRegistry, sampleFromLive, lifetimeCommentRatePerMin, pulseIntervalMs, pulseIsBand, formatRatePerMin,
  createSupporterFeedRegistry, supporterChipsFromLive, tierForCommentDelta
} from '../lib/liveMotion.js';
import { toEpochMs } from '../lib/timeAuthority.js';
import { buildPlatformSectionHtml, platformsErrorHtml } from '../lib/livePlatformsHtml.js';
import { mountDirectComments, nativeHttpOf } from './liveDirectComments.js';
import { NICONICO_OFFICIAL_DEFAULT_USERICON_HTTPS as NICO_BLANK_ICON } from '../lib/supportGrowthTileSrc.js';
import { ShownError, shownErrorMessage } from '../lib/shownError.js';
import { pickMovers, buildMoversHtml, recentCommentPulse } from '../lib/liveMovers.js';
import { applyPhoneBlocklistToLiveRanking } from '../lib/phoneBlocklist.js';
import { readBlocklist } from '../../app/live-view-block.js';

const elList = /** @type {HTMLElement} */ (document.getElementById('list'));
const elMeta = /** @type {HTMLElement} */ (document.getElementById('meta'));
/** ★2026-10-01: ほかの配信サービス(Kick・後で YouTube)の別セクション。ニコ生の #list とは混ぜない。 */
const elPlatforms = /** @type {HTMLElement|null} */ (document.getElementById('platforms'));

/** キャラ画像(正本は extension/images/。ページからの相対 = LP index.html と同じ実体)。 */
const IMG_BASE = '../../extension/images/yukkuri-charactore-english/';
const FACE = {
  linkBlink: IMG_BASE + 'link/link-yukkuri-blink-mouth-closed.thumb128.png',
  linkNormal: IMG_BASE + 'link/link-yukkuri-normal-mouth-closed.thumb128.png',
  linkSmile: IMG_BASE + 'link/link-yukkuri-smile-mouth-open.thumb128.png',
  kontaSmile: IMG_BASE + 'konta/kitsune-yukkuri-smile-mouth-open.thumb128.png',
  kontaHalf: IMG_BASE + 'konta/kitsune-yukkuri-half-eyes-mouth-closed.thumb128.png',
  tanuNormal: IMG_BASE + 'tanunee/tanuki-yukkuri-normal-mouth-open.thumb128.png',
  tanuHalf: IMG_BASE + 'tanunee/tanuki-yukkuri-half-eyes-mouth-closed.thumb128.png'
};

const tracker = createRowChangeTracker();
const giftPulse = createGiftPulseRegistry();
const laneTracker = createRowChangeTracker();
const motion = createMotionRegistry();
const supporterFeeds = createSupporterFeedRegistry();
const commentPulse = createGiftPulseRegistry(tierForCommentDelta);
/**
 * 「⚡ いま動いた人」用: 配信ごとに、この画面で最初に見た収集時刻(epoch ms)。
 * それと今の収集時刻が同じ=まだ比べる前回が無い(「次の取得と比べる」と出す)。
 * @type {Map<string, number>}
 */
const firstSeenAt = new Map();

/** 本体(Chrome 拡張)のストア URL。★LP index.html と同じ ID(AGENTS.md §2 の拡張 ID)。 */
const STORE_URL = 'https://chromewebstore.google.com/detail/cjbabignmmodaickpeckiojjabnlogdb';

/**
 * ★シェアされる URL は本番 canonical に固定する(プレビューや app. から押しても本番 URL が投稿される)。
 *   本文・URL の組み立ては純関数(liveShareText / buildXIntentUrl)。ここには DOM と location だけ残す。
 */
const SHARE_PAGE_URL = 'https://tsuioku-no-kirameki.com/live/';
const SHARE_HASHTAGS = ['ニコ生'];

/** 起動時に 1 回だけ ?lv= を読む。形が違えば ''(エラーを出さずに通常表示へ倒す)。 */
function liveIdFromQuery() {
  try {
    const lv = String(new URLSearchParams(location.search).get('lv') || '').trim().toLowerCase();
    return LIVE_ID_RE.test(lv) ? lv : '';
  } catch {
    return '';
  }
}
const PINNED_LV = liveIdFromQuery();
/** アプリの中(コメントを直接受け取れる)なら、配信ごとに「会場を開く」を出す。 */
const CAN_OPEN_VENUE = Boolean(nativeHttpOf(/** @type {any} */ (globalThis).Capacitor));
// iPhone アプリの中だけ: その配信のコメントを端末が直接受け取って流す欄(アプリの外では何も出さない)。
/** アプリの中で ?lv= を開いたときだけ中身がある(会場をつなぐのは app/live-app.js)。 */
export const directComments = mountDirectComments({ lv: PINNED_LV, mountBefore: document.getElementById('list') });

/** @type {((live: any, capturedAt: number) => void)|null} */
let onPinnedLive = null;
/**
 * 貼られた配信(?lv=)の情報が届くたびに呼ぶ。
 * @param {(live: any, capturedAt: number) => void} fn
 */
export function watchPinnedLive(fn) {
  onPinnedLive = fn;
}

/**
 * 1 配信ぶんの「X でシェア」リンクの href。空なら呼び出し側はリンクを描かない。
 * @param {any} l
 * @returns {string}
 */
function shareHref(l) {
  const id = String((l && l.liveId) || '').trim().toLowerCase();
  const url = LIVE_ID_RE.test(id) ? `${SHARE_PAGE_URL}?lv=${id}` : SHARE_PAGE_URL;
  return buildXIntentUrl({ text: liveShareText(l), url, hashtags: SHARE_HASHTAGS });
}

/** @param {import('../lib/liveLaneBuckets.js').LaneTile} t @param {string} cls @param {string} hoverAttr */
function tileHtml(t, cls, hoverAttr) {
  const img = t.identicon
    ? `<img class="tava-identicon" src="${esc(t.avatar)}" alt="" loading="lazy" decoding="async">`
    : `<img class="tava" src="${esc(t.avatar)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
  const body = `${img}<span class="tname">${esc(t.name)}</span><span class="tid">${esc(t.url ? t.uid : '')}</span><span class="tpt">${esc(t.pts)}</span>`;
  const a = t.url
    ? `<a class="tile${t.identicon ? ' tile-identicon' : ''}" href="${esc(t.url)}" target="_blank" rel="noopener noreferrer" title="${esc(t.name)}（ID ${esc(t.uid)}）">${body}</a>`
    : `<span class="tile tile-identicon tile-anon" title="${esc(t.name)}">${body}</span>`;
  return `<li${cls ? ` class="${cls}"` : ''}${hoverAttr}>${a}</li>`;
}

const LANE_HEAD = {
  link: { face: FACE.linkSmile, label: 'サムネ付きで応援した人', hint: 'ログインしていて、アイコンがある人' },
  konta: { face: FACE.kontaSmile, label: '名前で応援した人', hint: '名前は分かるが、アイコンが届いていない人' },
  gift: { face: FACE.kontaHalf, label: 'ギフトを投げた人', hint: 'ニコ生公開の上位10人' },
  tanu: { face: FACE.tanuNormal, label: '匿名で応援した人', hint: '匿名（184）のコメント。番組内だけの番号と似顔絵' }
};

/** @param {import('../lib/liveLaneBuckets.js').LaneBuckets} b @param {string} liveId @param {import('../lib/liveGiftPulse.js').PulseResult} gp */
function renderLanes(b, liveId, gp) {
  const pick = '';
  return `<div class="lanes">${LANES.map((lane) => {
    const tiles = b[lane];
    const h = LANE_HEAD[lane];
    const cnt = lane === 'tanu' ? `${num(b.counts.tanu)}人` : `${num(tiles.length)}人`;
    const more = laneMoreText(lane, b.counts);
    const hint = lane === 'tanu' && b.counts.partial ? `${h.hint}・直近ぶん` : h.hint;
    const head = `<h3 class="lane-${lane}"><img src="${esc(h.face)}" alt="" loading="lazy" decoding="async">${esc(h.label)} `
      + `<span class="cnt">${cnt}</span>${more ? `<span class="lane-more">${esc(more)}</span>` : ''}<span class="hint">${esc(hint)}</span>`
      + (lane === 'gift' ? pick : '') + '</h3>';
    if (!tiles.length) return head;
    return head + `<ul class="tiles">${tiles.map((t) => {
      const rp = lane === 'gift' && gp ? gp.byKey.get(`u:${t.uid}`) : undefined;
      const cls = [laneTracker.classFor(laneTileKey(liveId, lane, t), t.point), rp ? `is-gifted tier-${rp.tier}` : ''].filter(Boolean).join(' ');
      const hoverAttr = t.hover ? ` data-uid="${esc(t.uid)}" data-lv="${esc(liveId)}"` : '';
      const tile = tileHtml({ ...t, pts: rp ? `${t.pts} ${supportDeltaText('gift', rp.delta)}` : t.pts }, cls, hoverAttr);
      return tile;
    }).join('')}</ul>`;
  }).join('')}</div>`;
}

/** 空のときに出す顔。★3 枠目(コメント)はりんく。 */
const EMPTY_FACE = { gift: FACE.kontaHalf, ad: FACE.tanuHalf, comment: FACE.linkBlink };

/**
 * ★1 行を「1 つのリンク」にまとめる(2026-09-15 ユーザー要望「アンカーはサムネ+テキストで1つに」)。
 *   数値 uid の行は 行全体を `<a class="rank-link">`(順位・サムネ・名前・件数を内包)にして
 *   ニコ生ユーザーページへ。url が無い行(匿名・comment の匿名)は `<a>` にせず素の中身のまま
 *   (匿名にはリンク先が無い=pointer カーソルも付けない。第3段のホバー対象)。
 *   ★`tracker.classFor`(is-bumped/is-new)は従来どおり `<li>` に付ける(演出の対象を壊さない)。
 *   ★comment 列は `<li>` に data-uid/data-lv を付け、ホバーで直近発言を出す(第3段)。
 * @param {import('../lib/liveRankingView.js').SupporterRow[]} rows
 * @param {string} liveId
 * @param {'gift'|'ad'|'comment'} kind
 * @param {import('../lib/liveGiftPulse.js').PulseResult|null} [pulse]
 */
function renderRows(rows, liveId, kind, pulse = null) {
  if (!rows.length) {
    return `<p class="empty"><img src="${esc(EMPTY_FACE[kind] || FACE.tanuHalf)}" alt="" loading="lazy" decoding="async">まだいません</p>`;
  }
  const html = rows.map((r) => {
    const n = Number(r.rank) || 0;
    const rp = pulse ? pulse.byKey.get(pulseRowKey(r)) : undefined;
    const pulseCls = kind === 'comment' ? 'is-talking' : 'is-gifted';
    const cls = [tracker.classFor(rowKey(liveId, kind, r), Number(r.point) || 0), rp ? `${pulseCls} tier-${rp.tier}` : '']
      .filter(Boolean).join(' ');
    // ★inline onerror は使わない(このリポの既存ページに1件も無く、CSP を足したときに黙って壊れる)。
    //   読み込み失敗の面倒は bindImgFallback が見る。
    // アイコン未設定の人は本家と同じ灰色の未設定アイコン(空の丸にしない)。
    const ava = `<img class="ava" src="${esc(r.avatar && !isBlankIcon(r.avatar) ? r.avatar : NICO_BLANK_ICON)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
    const deltaText = supportDeltaText(kind, rp?.delta);
    const inner = `<span class="no${n > 0 && n <= 3 ? ' top' : ''}">${n || '-'}</span>`
      + `${ava}<span class="nm">${esc(r.name)}</span>`
      + `<span class="pt">${supportRowText(kind, r.point)}</span>`
      + (rp ? `<span class="delta" title="前回の取得（${esc(spanText(pulse.spanMs))}）からの増分">${esc(deltaText)}</span>` : '');
    // ★comment 列だけ data-uid/data-lv を付ける(数値 uid・匿名 uid とも=ホバー対象)。
    const hoverAttr = (kind === 'comment' && r.uid) ? ` data-uid="${esc(r.uid)}" data-lv="${esc(liveId)}"` : '';
    // 行全体を 1 つのリンクに(url があるときだけ)。無い行は素の中身のまま。
    const rowHtml = r.url
      ? `<a class="rank-link" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${inner}</a>`
      : inner;
    return `<li${cls ? ` class="${cls}"` : ''}${hoverAttr}>${rowHtml}</li>`;
  }).join('');
  return `<ol class="rank">${html}</ol>`;
}

/**
 * 読み込みに失敗した画像を代替へ落とす(壊れた画像アイコンを出さない)。
 * 応援者アイコン → 素の丸 / 配信者アイコン → りんくの顔 / 配信サムネ → キャラの幕。
 * @param {HTMLElement} root
 */
function bindImgFallback(root) {
  const imgs = root.querySelectorAll('img.ava, img.sicon, img.tava, .shot img.shotimg');
  for (const img of imgs) {
    img.addEventListener('error', function () {
      const el = /** @type {HTMLImageElement} */ (this);
      if (!el.parentNode) return;
      if (el.classList.contains('tava')) {
        // ★「サムネ付き」の枠なのにサムネが読めない(CDN 404)→ その人はこの枠から外す(嘘の枠にしない)。
        const li = el.closest('li');
        if (li && li.parentNode) li.parentNode.removeChild(li);
      } else if (el.classList.contains('ava')) {
        // アイコン未設定(CDN 404)は空の丸でなく、ニコニコ本家と同じ未設定の灰色アイコン。
        el.src = NICO_BLANK_ICON;
      } else if (el.classList.contains('sicon')) {
        el.src = FACE.linkNormal;
      } else {
        const box = document.createElement('span'); box.className = 'noimg';
        box.innerHTML = `<img src="${esc(FACE.linkBlink)}" alt="">`;
        el.parentNode.replaceChild(box, el);
      }
    }, { once: true });
  }
}

/**
 * 3 枠目「💬 コメントで応援した人」。
 *
 * ★ギフト・広告は「ニコ生が公開している値そのまま」だが、ここは【当サイトが数えた件数】。
 *   集計は別ジョブ(2026-11-21 から約 1 分ごと・GitHub の起動が遅れると数分あく)なので、
 *   まだ来ていない配信がある(そのときは黙らず「待ち」と出す)。
 * ★上限に当たった配信は「直近ぶんの集計」と正直に添える(全部を数えたふりをしない)。
 * @param {any} l
 * @param {import('../lib/liveGiftPulse.js').PulseResult|null} [pulse] 直近の実測2点間のコメント増分
 */
function renderCommentCol(l, pulse = null) {
  const c = (l && l.comment && typeof l.comment === 'object') ? l.comment : null;
  const sum = c ? `<span class="sum">${num(c.commenters)}人</span>` : '';
  const head = `<h3><img src="${esc(FACE.linkSmile)}" alt="" loading="lazy" decoding="async">💬 コメントで応援した人 ${sum}</h3>`;
  if (!c) {
    return `<div class="col">${head}<p class="empty"><img src="${esc(FACE.linkBlink)}" alt="" loading="lazy" decoding="async">コメント集計待ち（ふだんは 1〜3 分で入ります）</p></div>`;
  }
  const note = c.partial ? '<p class="col-note">直近ぶんの集計です（古い側は順次さかのぼり中）</p>' : '';
  return `<div class="col">${head}${renderRows(commentRows(l), l.liveId, 'comment', pulse)}${note}</div>`;
}

/**
 * 配信カードの頭(順位・サムネ・配信者・時間・URL・推定同時視聴)。
 * @param {any} l 収集ペイロードの 1 配信(形は liveRankingView.js の冒頭コメント)
 * @param {number} rankNo
 * @param {unknown} capturedAt
 * @param {number} nowMs
 */
function renderHead(l, rankNo, capturedAt, nowMs) {
  // ★(v0.1.2177) 貼られた配信(?lv=)が終わっているとき(onAir:false)は「放送中」に見せない。
  //   LIVE・伸び続ける経過・推定同時視聴を出すと、昨夜の配信が「いま」に見える(2026-11-22 りんくさん「データが古い」)。
  const ended = l.onAir === false;
  const wurl = watchUrlOf(l.liveId);
  const th = (l.thumbnail && typeof l.thumbnail === 'object') ? l.thumbnail : {};
  // ★サムネはニコ生が定期的に差し替える画像。収集時刻を付けてキャッシュを割る。
  const shotSrc = cacheBust(th.small || th.middle || th.large || th.micro, capturedAt);
  const shotImg = shotSrc
    ? `<img class="shotimg" src="${esc(shotSrc)}" width="352" height="198" alt="配信画面のサムネイル" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : `<span class="noimg"><img src="${esc(FACE.linkBlink)}" alt=""></span>`;
  const rankCls = rankNo <= 3 ? ` r${rankNo}` : '';
  const shot = `<a class="shot" href="${esc(wurl)}" target="_blank" rel="noopener noreferrer" aria-label="配信ページを開く（新しいタブ）">`
    + `${shotImg}<span class="rankno${rankCls}">${rankNo}</span>`
    + (ended ? '<span class="onair onair--ended">終了</span></a>' : '<span class="onair">LIVE</span></a>');

  const s = (l.streamer && typeof l.streamer === 'object') ? l.streamer : {};
  const sIcon = safeHttpUrl(s.icon50 || s.icon150);
  const sPage = safeHttpUrl(s.pageUrl);
  const sName = String(s.name || '').trim() || '配信者';
  const iconHtml = (sIcon && !isBlankIcon(sIcon))
    ? `<img class="sicon" src="${esc(sIcon)}" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : `<img class="sicon" src="${esc(FACE.linkNormal)}" alt="">`;
  const nameHtml = sPage
    ? `<a class="sname" href="${esc(sPage)}" target="_blank" rel="noopener noreferrer">${esc(sName)}</a>`
    : `<span class="sname">${esc(sName)}</span>`;

  const begin = jstWhen(l.beginTime, nowMs);
  const end = jstWhen(l.endTime, nowMs);
  const endSec = Number(l.endTime) || 0;
  const elapsed = elapsedText(l.beginTime, ended && endSec ? endSec * 1000 : nowMs);
  const times = '<div class="times">'
    + (begin ? `<span>▶ ${esc(begin)} 開始</span>` : '')
    + (ended
      ? (end ? `<span>■ ${esc(end)} 終了</span>` : '') + (elapsed ? `<span>配信 <b>${esc(elapsed)}</b></span>` : '')
      : (elapsed ? `<span>経過 <b>${esc(elapsed)}</b></span>` : '') + (end ? `<span>〜${esc(end)} 予定</span>` : ''))
    + '</div>';
  const urlHtml = wurl ? `<a class="url" href="${esc(wurl)}" target="_blank" rel="noopener noreferrer">${esc(wurl.replace(/^https?:\/\//, ''))}</a>` : '';

  const now = ended ? 0 : estimateConcurrentForLive(l, nowMs);
  const nowHtml = ended
    ? '<div class="now now--ended"><b>終了</b><span>この配信は終わっています</span></div>'
    : `<div class="now"><b>${now ? `約${num(now)}人` : '—'}</b><span>推定同時視聴</span></div>`;

  // ★2026-12-13 その配信者の応援者順位(/live/total/?streamer=)へ。ID が数字の配信者だけ。
  const sid = String(s.id || '');
  const toTotal = !CAN_OPEN_VENUE && /^[1-9]\d{0,17}$/.test(sid)
    ? `<a class="to-total" href="/live/total/?streamer=${esc(sid)}">応援者順位</a>`
    : '';
  return `<div class="live__head">${shot}<div class="live__info"><div class="streamer">${iconHtml}${nameHtml}${toTotal}</div>`
    + `<h2><a href="${esc(wurl)}" target="_blank" rel="noopener noreferrer">${esc(l.title || l.liveId)}</a></h2>`
    + `${times}${urlHtml}${CAN_OPEN_VENUE && !ended && l.liveId !== PINNED_LV ? `<a class="btn btn--primary" href="/live?lv=${esc(l.liveId)}">会場を開く</a>` : ''}</div>${nowHtml}</div>`;
}

/** @param {any} data /api/live-ranking の応答 */
function render(data) {
  _lastData = data;
  const lives = (data && Array.isArray(data.lives)) ? data.lives : [];
  if (!lives.length) {
    elMeta.innerHTML = `<img class="face" src="${esc(FACE.tanuHalf)}" alt="">いま表示できる配信がありません。`;
    elList.innerHTML = '';
    return;
  }
  const nowMs = Date.now();
  // ★合成順序は「賑わい順を作ってから 1 件を先頭へ」(逆だと sort が pin を壊す)。
  const { lives: ordered, found } = pinLiveFirst(sortByEstimatedConcurrent(lives, nowMs), PINNED_LV);
  // ★一覧が取れず貼った配信だけのときは「放送中 N 配信」と数えない(何も放送していないように見せない)。鮮度は貼った配信の収集時刻。
  const pinnedOnly = !!data.listUnavailable && found;
  const f = freshness(pinnedOnly ? ordered[0].capturedAt : data.capturedAt, nowMs);
  const missing = !!PINNED_LV && !found;
  if (found) onPinnedLive?.(ordered[0], toEpochMs(ordered[0].capturedAt ?? data.capturedAt));
  // ★v0.1.1822: 貼られた配信は終わっていても出す(onAir:false)。放送中の数には入れない。
  const pinnedEnded = found && ordered[0] && ordered[0].onAir === false;
  const onAirCount = lives.filter((/** @type {any} */ l) => !(l && l.onAir === false)).length;
  // ★コメントの集計は別ジョブ(約 1 分ごと・GitHub の起動待ちで数分あくことがある)。ギフト/広告の鮮度とは別に、いつ数えた値かを添える。
  const cf = freshness(data.commentsCapturedAt, nowMs);
  const cMin = cf.text ? cf.text.replace(/^⚠ /, '').replace(/ 更新$/, '').replace(/の情報です.*$/, '') : '';
  elMeta.innerHTML = `<img class="face" src="${esc(f.stale ? FACE.tanuNormal : (missing ? FACE.tanuHalf : FACE.kontaSmile))}" alt="">`
    + (pinnedOnly ? '放送中の一覧はまだ集計されていません' : `放送中 <b>${onAirCount}</b> 配信`)
    + (f.text ? `・<span${f.stale ? ' class="stale"' : ''}>${pinnedOnly ? '貼った配信 ' : ''}${esc(f.text)}</span>` : '')
    + (cMin ? `・<span${cf.stale ? ' class="stale"' : ''}>コメント集計 ${esc(cMin)}</span>` : '')
    + (pinnedEnded ? '・<span class="pin-missing">貼った配信は放送が終わっています。最後の順位表を出しているわ</span>' : '')
    + (missing ? '・<span class="pin-missing">その配信の情報は取れなかったわ。URL を確かめてね。いま支えている人の一覧は、そのまま見られるわ</span>' : '');

  tracker.begin();
  giftPulse.begin();
  laneTracker.begin();
  motion.begin();
  supporterFeeds.begin();
  commentPulse.begin();
  const receivedAt = Date.now();
  /** @type {Set<string>} この描画に居る配信(居なくなった配信の firstSeenAt を捨てる) */
  const seenNow = new Set();
  elList.innerHTML = ordered.map((l, i) => {
    const rows = supporterRows(l);
    const gp = giftPulse.pulseFor(l.liveId, rows.gift, data.capturedAt);
    const buckets = laneBuckets(l);
    const track = motion.trackFor(l.liveId);
    track.push(sampleFromLive(l, data.capturedAt), receivedAt);
    // ★partial(まだ部分集計)の収集は増分を信じない(part→full切替時の見かけの大増分を防ぐ)。
    // ★コメントの増分は【コメント集計の時刻】どうしで比べる(2026-11-21)。ギフトの収集時刻で比べると、
    //   集計が変わっていない間も「前回」が進み、間隔(直近 N 秒)が実際の集計の間隔とずれるため。
    const cp = (l.comment && l.comment.partial) ? null : commentPulse.pulseFor(l.liveId, commentRows(l), data.commentsCapturedAt);
    const capAt = toEpochMs(data.capturedAt);
    if (!firstSeenAt.has(l.liveId) && capAt) firstSeenAt.set(l.liveId, capAt);
    seenNow.add(l.liveId);
    // ★(v0.1.2174) コメントは集計側が「前回の集計より新しい側だけ」数えた件数(comment.recent)を優先する。
    //   partial(直近ぶんの集計)の配信でも正直に出せる。無い古いデータだけ従来の 2 点差(cp)に戻る。
    const rc = recentCommentPulse(l.comment, nowMs, tierForCommentDelta);
    const cMoverRows = rc ? commentRows({ comment: { rankers: (l.comment.recent || []) } }) : commentRows(l);
    const cMoverPulse = rc ? rc.pulse : cp;
    const moversHtml = buildMoversHtml({
      movers: pickMovers({ giftRows: rows.gift, giftPulse: gp, commentRows: cMoverRows, commentPulse: cMoverPulse }),
      firstSample: !capAt || firstSeenAt.get(l.liveId) === capAt,
      giftAt: data.capturedAt,
      giftSpanMs: gp.spanMs,
      commentAt: rc ? rc.at : data.commentsCapturedAt,
      commentSpanMs: cMoverPulse ? cMoverPulse.spanMs : 0,
      isBlankIcon,
      faceQuiet: FACE.kontaHalf
    });
    supporterFeeds.feedFor(l.liveId).fill(supporterChipsFromLive(l, cp), toEpochMs(data.capturedAt));
    const shownComment = track.valueAt('comment', receivedAt);
    const rate0 = track.ratePerMin('comment') ?? lifetimeCommentRatePerMin(l, receivedAt);
    const sx = shareHref(l);
    const ended = l.onAir === false;
    const end = jstWhen(l.endTime, nowMs); // 前の日に終わった配信は月日も(今日の時刻に読めないように)
    // ★(v0.1.2177) 終わった配信には「いま動いた人」の代わりに、終わったことと「いま放送中」への道を出す。
    const endedNote = ended
      ? `<div class="ended-note"><img src="${esc(FACE.tanuHalf)}" alt="" width="22" height="22" loading="lazy" decoding="async">`
        + `この配信は${end ? ` ${esc(end)} に` : ''}終わっています。下は最後の順位表よ。`
        + ` <a href="${esc(location.pathname)}">いま放送中のランキングを見る</a></div>`
      : '';
    return `<section class="live${ended ? ' is-ended' : ''}${l.liveId === PINNED_LV ? ' is-pinned' : ''}" data-lv="${esc(l.liveId)}">`
      + renderHead(l, i + 1, data.capturedAt, nowMs)
      // ★読む順(いちばん知りたいことを先に): 配信が何かが分かった直後に「いま誰が動いたか」。
      + (ended ? endedNote : moversHtml)
      + '<div class="stats">'
      + `<span>👥 来場 <b>${num(l.watchCount)}</b></span>`
      + (ended
        ? `<span>💬 コメント <b>${num(l.commentCount)}</b></span>`
        : `<span>💬 コメント <b data-motion="comment" aria-hidden="true">${num(shownComment)}</b>`
          + `<span class="visually-hidden">${num(l.commentCount)}</span>`
          + `<span class="rate" data-rate="comment" title="直近の実測 2 回の差から求めた速度">${esc(formatRatePerMin(rate0))}</span></span>`)
      + `<span>🎁 ギフト <b>${supportAmountText('gift', l.giftTotal)}</b></span>`
      + `<span>📣 広告 <b>${supportAmountText('ad', l.adTotal)}</b></span>`
      // ★本体(Chrome 拡張)への導線。配信ごとに「この配信を拡張で記録する」を置く。
      // ★🧩(本体への導線)と X でシェアは一塊で右端へ(.stats が折り返しても離ればなれにならない)。
      + '<span class="stats-actions">'
      + (CAN_OPEN_VENUE ? '' : `<a class="ext-link" href="${esc(STORE_URL)}" target="_blank" rel="noopener noreferrer" title="Chrome 拡張を入れると、この配信の応援コメント・ギフトを配信中にそのまま記録できます">🧩 この配信を拡張で記録する</a>`)
      + (sx ? `<a class="share-x" href="${esc(sx)}" target="_blank" rel="noopener noreferrer" title="X（旧 Twitter）の投稿画面が新しいタブで開くだけよ。押したことも含めて、当サイトは何も記録しないわ">X でシェア</a>` : '')
      + '</span>'
      + '</div>'
      + (l.commentCount > 0 && !ended
        // ★data-fallback-rate: 実測2点が揃う前(開いた直後)は速度が null になり点が流れない。
        //   表示にも使っている rate0(実測 ?? 配信開始からの平均)を控え、motionFrame がそれで代用する。
        ? `<div class="pulse-lane${pulseIsBand(rate0) ? ' is-band' : ''}" data-lane="${esc(l.liveId)}" data-fallback-rate="${rate0 ?? ''}" aria-hidden="true"></div>`
        : '')
      + renderLanes(buckets, l.liveId, gp)
      + '<div class="cols">'
      + `<div class="col"><h3><img src="${esc(FACE.kontaSmile)}" alt="" loading="lazy" decoding="async">ギフトで支えた人 <span class="sum">${supportAmountText('gift', l.giftTotal)}${gp.sum > 0 ? ` <span class="sum-delta">${esc(supportDeltaText('gift', gp.sum))}</span>` : ''}</span></h3>${renderRows(rows.gift, l.liveId, 'gift', gp)}`
      + (rows.gift.length ? `<button type="button" class="gift-open" data-gifts="${esc(l.liveId)}">届いたギフトの内訳を見る</button>` : '') + '</div>'
      + `<div class="col"><h3><img src="${esc(FACE.tanuNormal)}" alt="" loading="lazy" decoding="async">広告で支えた人 <span class="sum">${supportAmountText('ad', l.adTotal)}</span></h3>${renderRows(rows.ad, l.liveId, 'ad')}</div>`
      + renderCommentCol(l, cp)
      + '</div></section>';
  }).join('');
  tracker.end();
  giftPulse.end();
  laneTracker.end();
  motion.end();
  supporterFeeds.end();
  commentPulse.end();
  for (const k of Array.from(firstSeenAt.keys())) if (!seenNow.has(k)) firstSeenAt.delete(k);
  _motionEls = collectMotionEls();
  bindImgFallback(elList);
}

/** @param {string} msg */
function showState(msg) {
  elMeta.innerHTML = `<img class="face" src="${esc(FACE.tanuHalf)}" alt="">${esc(msg)}`;
  if (!elList.children.length) {
    elList.innerHTML = `<div class="state"><img src="${esc(FACE.linkBlink)}" alt="">${esc(msg)}</div>`;
  }
}

/*
 * ★リアルタイム取得(2026-09-14 ユーザー要望「リアルタイム取得を売りにしたい」「リロード機能もつけて」)
 *   - 自動: 60 秒ごとに ?refresh=1 で【サーバに集め直させる】(サーバ側は前回から 60 秒未満なら保存済みを返す=ニコ生を乱打しない)
 *   - 手動: 「いま更新」ボタン。押した瞬間に ?refresh=1(同じ throttle)
 *   - 画面には「最終更新 N 秒前」と「次の自動更新まで N 秒」を出す(止まっているときに黙らない)
 */
const AUTO_REFRESH_MS = 60000;
const OFFLINE_MSG = '読み込めませんでした。電波のよい所で少し待つと、次の自動更新でもう一度読み込みます。';
const elRefreshBtns = /** @type {NodeListOf<HTMLButtonElement>} */ (document.querySelectorAll('[data-refresh]'));
const elCountdown = /** @type {HTMLElement|null} */ (document.getElementById('refreshCountdown'));
let _loading = false;
let _nextAutoAt = Date.now() + AUTO_REFRESH_MS;
let _lastCapturedAt = 0;
/** @type {any|null} 最新の /api/live-ranking 応答。dwell 先読みの uid 解決に使う。 */
let _lastData = null;

const PREWARM_DWELL_MS = 400;
const PREWARM_TTL_MS = 60000;
/** @type {Map<string, number>} lv → 先読みを投げた時刻 */
const _prewarmedAt = new Map();
/** @type {ReturnType<typeof setTimeout>|null} */
let _dwellTimer = null;
/** @type {HTMLElement|null} */
let _dwellSection = null;
let _prewarmBusy = false;

/** @param {boolean} busy */
function setBusy(busy) {
  _loading = busy;
  for (const b of elRefreshBtns) {
    b.disabled = busy;
    b.classList.toggle('is-busy', busy);
    b.setAttribute('aria-busy', busy ? 'true' : 'false');
  }
}

const PINNED_RETRY_MS = 2000;
const PINNED_TRIES = 3;
/**
 * v0.1.1822: ?lv= の配信が一覧(放送中の上位)に無いとき、その1配信だけ取って足す。
 *   PC の拡張が無い人が開始画面で「放送の URL を貼る」とここへ来る。
 *   取れなければ一覧だけを出す(貼った配信が見つからない旨は render が出す)。
 * @param {any} data /api/live-ranking の応答(一覧がまだ無ければ null)
 * @returns {Promise<any>}
 */
async function withPinnedLive(data) {
  if (!PINNED_LV) return data;
  if (pinLiveFirst((data && data.lives) || [], PINNED_LV).found) return data;
  for (let i = 0; i < PINNED_TRIES; i++) {
    try {
      const r = await fetch(`/api/live-ranking?lv=${encodeURIComponent(PINNED_LV)}`, { cache: 'no-store' });
      // ★他の人が取りに行っている最中(503)。少し待てば置き場から返る。
      if (r.status === 503) { await new Promise((ok) => setTimeout(ok, PINNED_RETRY_MS)); continue; }
      if (!r.ok) break;
      const one = await r.json();
      // 一覧とは別の時刻に取った値なので、いつの値かを付ける(会場が、入っているギフトをもう一度足さないように)。
      const merged = mergePinnedLive(data, one?.live && { ...one.live, capturedAt: one.capturedAt });
      // 一覧が無い(404)ときは印を付ける(render が「放送中 0 配信」と数えず、貼った配信の収集時刻を出す)。
      return data ? merged : { ...merged, listUnavailable: true };
    } catch {
      break;
    }
  }
  if (!data) throw new ShownError('この配信の情報を取れませんでした。URL を確かめて、少し待ってから「いま更新」を押してください。');
  return data;
}

/**
 * @param {{ refresh?: boolean }} [opts]
 * @returns {Promise<void>}
 */
function load(opts) {
  if (_loading) return Promise.resolve();
  const refresh = !!(opts && opts.refresh);
  setBusy(true);
  return fetch(refresh ? '/api/live-ranking?refresh=1' : '/api/live-ranking', { cache: 'no-store' })
    .then((r) => {
      // ★v0.1.1822: 貼られた配信(?lv=)だけは、一覧がまだ無くても出す。
      if (r.status === 404 && PINNED_LV) return null;
      if (r.status === 404) throw new ShownError('まだ集計されていません。しばらくお待ちください。');
      if (!r.ok) throw new ShownError(`読み込みに失敗しました (${r.status})`);
      return r.json();
    })
    .then(withPinnedLive)
    // アプリで 🚩 隠した人は、どの欄にも出さない(この端末の画面だけ・届いた応答は書き換えない)。
    .then((data) => applyPhoneBlocklistToLiveRanking(data, readBlocklist()))
    .then((data) => { _lastCapturedAt = Number(data && data.capturedAt) || (data?.listUnavailable && toEpochMs(data.lives?.[0]?.capturedAt)) || _lastCapturedAt; render(data); prewarmRecent(data); })
    // 電波が無いと「Failed to fetch」など英語が出ていた。こちらで書いた文言だけ出し、ほかは日本語で案内する。
    .catch((e) => showState(shownErrorMessage(e, OFFLINE_MSG)))
    .finally(() => { setBusy(false); _nextAutoAt = Date.now() + AUTO_REFRESH_MS; });
}

let _platformsLoading = false;
/** ★ニコ生の _nextAutoAt は load() の完了まで更新されないので相乗りしない(毎秒叩かないよう別に持つ)。 */
let _nextPlatformsAt = 0;
/**
 * ★2026-10-01: Kick(・後で YouTube)の別セクションを取る。ニコ生の load() とは【別 fetch】
 *   (片方が落ちてももう片方は出る)。収集は Actions の cron 専任なので ?refresh は付けない
 *   (Kick のレート制限が未確認のうちは、閲覧者の操作で Kick へ問い合わせない)。
 * @returns {Promise<void>}
 */
function loadPlatforms() {
  if (!elPlatforms || _platformsLoading) return Promise.resolve();
  _platformsLoading = true;
  return fetch('/api/live-platforms', { cache: 'no-store' })
    .then((r) => {
      if (!r.ok) throw new ShownError(`ほかの配信サービスの一覧を読み込めませんでした (${r.status})。次の自動更新でもう一度試します。`);
      return r.json();
    })
    .then((data) => {
      const p = data && data.platforms && typeof data.platforms === 'object' ? data.platforms : {};
      const nowMs = Date.now();
      elPlatforms.innerHTML = ['kick', 'youtube'].map((k) => buildPlatformSectionHtml(p[k], { nowMs, faces: FACE })).join('');
      bindImgFallback(elPlatforms);
    })
    // ★前回の表示が残っているなら消さない(一時的な失敗で空にしない)。
    .catch((e) => { if (!elPlatforms.children.length) elPlatforms.innerHTML = platformsErrorHtml(shownErrorMessage(e, 'ほかの配信サービスの一覧を読み込めませんでした。次の自動更新でもう一度試します。'), FACE.tanuHalf); })
    .finally(() => { _platformsLoading = false; _nextPlatformsAt = Date.now() + AUTO_REFRESH_MS; });
}

/**
 * ★ホバーの初回待ち(実測 3.5 秒・主犯は NDGR の遡り)を消すための先読み。
 *   ページを開いた【最初の 1 回だけ】、いま見えている上位数配信の代表 uid で
 *   /api/live-recent-comments を投げ、サーバのメモリキャッシュ(60 秒)を温める。
 *   ★60 秒ごとの再読み込みでは温め直さない=視聴WS 握手(来場者+1)を増やさない。
 *   ★本文は保存しない(現行と同じエンドポイントを叩くだけ・privacy §14)。応答はページ内キャッシュへ入れる。
 *   会議の裁定=council/hover-latency-SYNTHESIS.md(先読み上位3・逐次・スケルトン併用)。
 * @param {any} data 収集ペイロード
 */
let _didPrewarm = false;
/** @param {string} lv @returns {string} */
function firstRankerUidOf(lv) {
  const lives = _lastData && Array.isArray(_lastData.lives) ? _lastData.lives : [];
  const live = lives.find((/** @type {any} */ l) => String((l && l.liveId) || '').trim() === lv);
  const rankers = live && live.comment && Array.isArray(live.comment.rankers) ? live.comment.rankers : [];
  return rankers[0] ? String(rankers[0].uid || '').trim() : '';
}

async function prewarmRecent(/** @type {any} */ data) {
  if (_didPrewarm) return;
  _didPrewarm = true;
  _prewarmBusy = true;
  try {
    const lives = data && Array.isArray(data.lives) ? data.lives : [];
    // 画面と同じ並び(賑わい順・pin 先頭)の上位 3 配信だけ温める。
    const nowMs = Date.now();
    const { lives: ordered } = pinLiveFirst(sortByEstimatedConcurrent(lives, nowMs), PINNED_LV);
    const targets = ordered.slice(0, 3);
    for (const l of targets) {
      const lv = String((l && l.liveId) || '').trim();
      const uid = l && l.comment && Array.isArray(l.comment.rankers) && l.comment.rankers[0]
        ? String(l.comment.rankers[0].uid || '').trim()
        : '';
      if (!lv || !uid) continue;
      const cached = _recentCache.get(lv);
      if (cached && Date.now() - cached.at < HOVER_CACHE_TTL_MS) continue;
      const prewarmedAt = _prewarmedAt.get(lv);
      if (prewarmedAt && Date.now() - prewarmedAt < PREWARM_TTL_MS) continue;
      _prewarmedAt.set(lv, Date.now());
      try {
        // 逐次(並列にしない=Vercel Hobby の同時実行を圧迫しない)。応答はページ内キャッシュへ入れる。
        await fetchRecentInto(lv, uid, null);
      } catch { /* 温めの失敗は無視(ホバー時に通常取得へフォールバック) */ }
    }
  } catch { /* 先読み全体の失敗は無視 */ }
  finally { _prewarmBusy = false; }
}

function tickCountdown() {
  if (!elCountdown) return;
  const left = Math.max(0, Math.ceil((_nextAutoAt - Date.now()) / 1000));
  const ago = _lastCapturedAt ? Math.max(0, Math.round((Date.now() - _lastCapturedAt) / 1000)) : null;
  elCountdown.textContent = (_loading ? '更新中…' : `次の自動更新まで ${left} 秒`) + (ago != null ? `・データは ${ago < 60 ? `${ago}秒前` : minutesAgoText(ago / 60)}の収集` : '');
}

for (const b of elRefreshBtns) b.addEventListener('click', () => load({ refresh: true }));
/*
 * ★初回だけ「まず保存済みをすぐ見せる」(2026-09-26 ユーザー要望「最初の読み込みだけ速く」)。
 *   従来は初回から refresh:1 を投げており、スロットル(PUBLIC_REFRESH_MIN_MS=60秒)が
 *   切れているタイミングの訪問者は、サーバ側の実収集(watch並列プローブ+koken/nicoad、
 *   コード内実測コメントで1.2〜5秒)が終わるまで「読み込み中…」のまま待たされていた。
 *   保存済みデータ(GET、Redis 読み出しのみ＝数十〜数百ms)を先に描画し、
 *   その直後に refresh:1 を投げて裏で新鮮化する。表示が一度も出ない待ち時間を無くす。
 *   2回目以降(60秒ごとの自動更新・タブ復帰)は従来どおり refresh:1 のみ(挙動不変)。
 */
load().finally(() => { load({ refresh: true }); });
loadPlatforms();
// ★見ていないときは止める(無駄に叩かない)。裏タブから戻った瞬間に取り直す。
setInterval(() => { if (!document.hidden && Date.now() >= _nextAutoAt) load({ refresh: true }); }, 1000);
setInterval(() => { if (!document.hidden && Date.now() >= _nextPlatformsAt) loadPlatforms(); }, 1000);
setInterval(tickCountdown, 1000);
// ★裏タブから戻ったら、次の自動更新の時刻を過ぎているものだけすぐ取り直す。数秒の切り替えのたびに
//   refresh=1(サーバーで集め直す・1〜5秒)を投げない=サーバーの手間も「次の自動更新まで」の数字も守る。
document.addEventListener('visibilitychange', () => { if (document.hidden) return; const now = Date.now(); if (now >= _nextAutoAt) load({ refresh: true }); if (now >= _nextPlatformsAt) loadPlatforms(); });

/*
 * ★ホバーで「その時点の発言」(2026-09-15 ユーザー要望「live はホバーしたときだけその時の発言を出す」)
 *   - comment 列の行(li[data-uid])にマウスを乗せると、250ms 後に POST /api/live-recent-comments へ問い合わせ、
 *     その人の直近発言(最大 5 件)を小さなカードで出す。本文はサーバに保存しない(privacy §14)。
 *   - ★委譲は render() の外で 1 回だけ張る(render は 60 秒ごとに innerHTML を全置換するので、
 *     行ごとにリスナーを張ると消える)。elList に mouseover/mouseout を委譲する。
 *   - カードは body 直下に 1 個だけ(position:fixed・使い回し)。
 *   - 連打・戻りホバーはページ内キャッシュ(60 秒)で POST を抑える(サーバ側も 60 秒キャッシュ)。
 */
const HOVER_DELAY_MS = 250;
const HOVER_CACHE_TTL_MS = 60000;
const RECENT_RETRY_MS = 800;
const RECENT_RETRY_MAX = 12;
/** @type {Map<string, { at: number, byUid: Record<string, string[]>, partial: boolean }>} lv 単位の短命キャッシュ。 */
const _recentCache = new Map();
/** @type {HTMLElement|null} 使い回すカード要素。 */
let _card = null;
/** @type {ReturnType<typeof setTimeout>|null} */
let _hoverTimer = null;
/** @type {AbortController|null} */
let _hoverAbort = null;
/** @type {HTMLElement|null} いま表示対象にしている行(mouseout の判定用)。 */
let _hoverLi = null;

function ensureCard() {
  if (_card) return _card;
  const el = document.createElement('div');
  el.className = 'recent-card';
  el.hidden = true;
  document.body.appendChild(el);
  _card = el;
  return el;
}

/**
 * カードを行(li)の下に置いて表示する。画面右端/下端では左/上へ折り返す。
 * @param {HTMLElement} li
 * @param {string} html
 */
function showCardFor(li, html) {
  const el = ensureCard();
  el.innerHTML = html;
  el.hidden = false;
  const r = li.getBoundingClientRect();
  // まず左下に仮置きしてから寸法を測り、はみ出す側を折り返す。
  el.style.left = '0px';
  el.style.top = '0px';
  const cw = el.offsetWidth;
  const ch = el.offsetHeight;
  let left = r.left;
  let top = r.bottom + 6;
  if (left + cw > window.innerWidth - 8) left = Math.max(8, window.innerWidth - 8 - cw);
  if (top + ch > window.innerHeight - 8) top = Math.max(8, r.top - 6 - ch);
  el.style.left = `${Math.round(left)}px`;
  el.style.top = `${Math.round(top)}px`;
}

function hideCard() {
  if (_card) _card.hidden = true;
  _hoverLi = null;
  if (_hoverTimer) { clearTimeout(_hoverTimer); _hoverTimer = null; }
  if (_hoverAbort) { try { _hoverAbort.abort(); } catch { /* 中断済みは無視 */ } _hoverAbort = null; }
}

/**
 * 直近発言 API を取得し、成功時は lv 単位のページ内キャッシュへ格納する。
 * @param {string} lv
 * @param {string} uid
 * @param {AbortSignal|null} signal
 * @returns {Promise<{status: number, rec: {at: number, byUid: Record<string, string[]>, partial: boolean}|null}>}
 */
async function fetchRecentInto(lv, uid, signal) {
  const resp = await fetch('/api/live-recent-comments', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ lv, uid }),
    cache: 'no-store',
    signal: signal || undefined
  });
  /** @type {{status: number, rec: {at: number, byUid: Record<string, string[]>, partial: boolean}|null}} */
  const result = { status: resp.status, rec: null };
  if (!resp.ok) return result;
  let data = null;
  try { data = await resp.json(); } catch { data = null; }
  if (!data || !data.ok || !data.byUid || typeof data.byUid !== 'object') return result;
  const rec = { at: Date.now(), byUid: data.byUid, partial: !!data.partial };
  _recentCache.set(lv, rec);
  return { status: resp.status, rec };
}

/**
 * その人の直近発言を取得してカードに出す。
 * @param {HTMLElement} li @param {string} lv @param {string} uid @param {number} [attempt]
 */
async function requestRecent(li, lv, uid, attempt = 0) {
  const cached = _recentCache.get(lv);
  if (cached && Date.now() - cached.at < HOVER_CACHE_TTL_MS) {
    renderRecentCard(li, cached, uid);
    return;
  }
  showCardFor(li, buildRecentCardHtml({ phase: 'loading' }));
  const ac = new AbortController();
  _hoverAbort = ac;
  let result;
  try {
    result = await fetchRecentInto(lv, uid, ac.signal);
  } catch {
    if (_hoverLi === li) showCardFor(li, buildRecentCardHtml({ phase: 'error' }));
    return;
  }
  if (_hoverLi !== li) return; // ホバーが別の行へ移った/離れた。
  if (result.status === 501) { showCardFor(li, buildRecentCardHtml({ phase: 'unsupported' })); return; }
  if (result.status === 410) { showCardFor(li, buildRecentCardHtml({ phase: 'empty' })); return; }
  if (result.status === 202) {
    if (attempt >= RECENT_RETRY_MAX) { showCardFor(li, buildRecentCardHtml({ phase: 'error' })); return; }
    showCardFor(li, buildRecentCardHtml({ phase: 'loading' }));
    _hoverTimer = setTimeout(() => { if (_hoverLi === li) requestRecent(li, lv, uid, attempt + 1); }, RECENT_RETRY_MS);
    return;
  }
  if (!result.rec) { showCardFor(li, buildRecentCardHtml({ phase: 'error' })); return; }
  const rec = result.rec;
  if (_hoverLi === li) renderRecentCard(li, rec, uid);
}

/**
 * キャッシュ/応答から、その uid のカードを描く。
 * @param {HTMLElement} li
 * @param {{ at: number, byUid: Record<string, string[]>, partial: boolean }} rec
 * @param {string} uid
 */
function renderRecentCard(li, rec, uid) {
  const texts = rec.byUid && Array.isArray(rec.byUid[uid]) ? rec.byUid[uid] : [];
  const html = texts.length
    ? buildRecentCardHtml({ phase: 'ok', texts, partial: rec.partial })
    : buildRecentCardHtml({ phase: 'empty' });
  showCardFor(li, html);
}

/*
 * 届いたギフトの内訳。押されたときだけ取りに行く(全配信ぶんを先に取らない)。
 *   窓は1つを使い回し、#list の外に置く(60秒ごとの描き直しで閉じないように)。
 */
const giftDialog = document.createElement('dialog');
giftDialog.className = 'gift-dialog';
giftDialog.innerHTML = `<style>${LOADING_MARK_CSS}</style><form method="dialog"><h2></h2><button>閉じる</button></form><div class="gift-dialog__body"></div>`;
giftDialog.addEventListener('click', (ev) => { if (ev.target === giftDialog) giftDialog.close(); });
// 絵が読めなかったギフトは、壊れた絵の印を出さない。
giftDialog.addEventListener('error', (ev) => { /** @type {HTMLElement} */ (ev.target).style.visibility = 'hidden'; }, true);
document.body.appendChild(giftDialog);
/** 開いている配信。先に押した配信の応答が後から届いても、いまの窓に混ぜない。 */
let _giftDialogLv = '';

/** @param {string} lv */
async function openGiftDialog(lv) {
  const live = (_lastData?.lives || []).find((/** @type {any} */ l) => l.liveId === lv);
  const title = /** @type {HTMLElement} */ (giftDialog.querySelector('h2'));
  const body = /** @type {HTMLElement} */ (giftDialog.querySelector('.gift-dialog__body'));
  _giftDialogLv = lv;
  title.textContent = `${String(live?.streamer?.name || '').trim() || '配信者'} に届いたギフト`;
  body.replaceChildren(createLoadingMark(document, 'text', '読み込み中…'));
  giftDialog.showModal();
  let html = '<p>内訳を読み込めませんでした。少し待ってから、もう一度押してください。</p>';
  try {
    const res = await fetch(`/api/live-ranking?gifts=${encodeURIComponent(lv)}`);
    if (res.ok) {
      const { breakdown: b } = await res.json();
      html = b
        ? `${giftBreakdownHeadHtml(b)}<p>支えた人の順位は、この pt ではなく公式の貢献度で決まります。</p>${giftBreakdownListHtml(b.items)}`
        : '<p>内訳に出せるギフトはまだありません。</p>';
    } else if (res.status === 429) {
      const { retryAfterSec } = await res.json();
      html = `<p>続けて開ける回数の上限です。あと約${Math.max(1, Math.ceil(Number(retryAfterSec) / 60) || 1)}分で、また開けます。</p>`;
    }
  } catch { /* 上の案内を出す */ }
  if (_giftDialogLv === lv) body.innerHTML = html;
}

elList.addEventListener('click', (ev) => {
  const btn = /** @type {HTMLElement} */ (ev.target).closest('[data-gifts]');
  if (btn) void openGiftDialog(String(btn.getAttribute('data-gifts')));
});

/** @param {string} lv */
async function prewarmOne(lv) {
  const key = String(lv || '').trim();
  if (!key) return;
  const now = Date.now();
  const cached = _recentCache.get(key);
  if (cached && now - cached.at < HOVER_CACHE_TTL_MS) return;
  const at = _prewarmedAt.get(key);
  if (at && now - at < PREWARM_TTL_MS) return;
  if (_prewarmBusy) return;
  const uid = firstRankerUidOf(key);
  if (!uid) return;
  _prewarmedAt.set(key, Date.now());
  _prewarmBusy = true;
  try { await fetchRecentInto(key, uid, null); } catch { /* ホバー時に通常取得へフォールバック */ }
  finally { _prewarmBusy = false; }
}

elList.addEventListener('mouseover', (ev) => {
  const t = /** @type {HTMLElement} */ (ev.target);
  const sec = /** @type {HTMLElement|null} */ (t && t.closest ? t.closest('section.live[data-lv]') : null);
  if (!sec || sec === _dwellSection) return;
  if (_dwellTimer) { clearTimeout(_dwellTimer); _dwellTimer = null; }
  _dwellSection = sec;
  const lv = String(sec.getAttribute('data-lv') || '').trim();
  _dwellTimer = setTimeout(() => {
    _dwellTimer = null;
    if (_dwellSection !== sec || !sec.isConnected) return;
    void prewarmOne(lv);
  }, PREWARM_DWELL_MS);
});

elList.addEventListener('mouseout', (ev) => {
  const rel = /** @type {HTMLElement|null} */ (ev.relatedTarget);
  if (_dwellSection && !_dwellSection.contains(rel)) {
    if (_dwellTimer) clearTimeout(_dwellTimer);
    _dwellTimer = null;
    _dwellSection = null;
  }
});

elList.addEventListener('mouseover', (ev) => {
  const t = /** @type {HTMLElement} */ (ev.target);
  const li = /** @type {HTMLElement|null} */ (t && t.closest ? t.closest('li[data-uid]') : null);
  if (!li) return;
  if (li === _hoverLi) return;
  hideCard();
  _hoverLi = li;
  const lv = String(li.getAttribute('data-lv') || '').trim();
  const uid = String(li.getAttribute('data-uid') || '').trim();
  if (!lv || !uid) { _hoverLi = null; return; }
  _hoverTimer = setTimeout(() => { if (_hoverLi === li) requestRecent(li, lv, uid); }, HOVER_DELAY_MS);
});
elList.addEventListener('mouseout', (ev) => {
  const rel = /** @type {HTMLElement|null} */ (ev.relatedTarget);
  // 行の内側(サムネ↔名前)を移動しただけなら消さない。カードへ移ったときも消さない。
  if (rel && ((_hoverLi && _hoverLi.contains(rel)) || (_card && _card.contains(rel)))) return;
  hideCard();
});

/** @type {{ counters: {el:HTMLElement, id:string}[], rates: {el:HTMLElement, id:string}[], lanes: Map<string,{el:HTMLElement, nextAt:number, fallbackRate:number|null}> }} */
let _motionEls = { counters: [], rates: [], lanes: new Map() };
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)');
const PULSE_JITTER = 0.3;          // 間隔の ±30%(メトロノームに見せない。平均は実測どおり)
const PULSE_DOTS_MAX_PER_LANE = 12;

/** @returns {{ counters: {el:HTMLElement, id:string}[], rates: {el:HTMLElement, id:string}[], lanes: Map<string,{el:HTMLElement, nextAt:number, fallbackRate:number|null}> }} */
function collectMotionEls() {
  const counters = []; const rates = []; const lanes = new Map();
  for (const sec of elList.querySelectorAll('section.live')) {
    const lane = /** @type {HTMLElement|null} */ (sec.querySelector('.pulse-lane'));
    const id = lane ? String(lane.getAttribute('data-lane') || '') : '';
    const b = /** @type {HTMLElement|null} */ (sec.querySelector('[data-motion="comment"]'));
    const r = /** @type {HTMLElement|null} */ (sec.querySelector('[data-rate="comment"]'));
    if (lane) {
      const fr = Number(lane.getAttribute('data-fallback-rate'));
      lanes.set(id, { el: lane, nextAt: performance.now() + 300, fallbackRate: Number.isFinite(fr) && fr > 0 ? fr : null });
    }
    if (b && lane) counters.push({ el: b, id });
    if (r && lane) rates.push({ el: r, id });
  }
  return { counters, rates, lanes };
}

const KIND_LABEL = { comment: '💬', gift: '🎁', ad: '📣' };

/**
 * 脈拍レーンに「丸いサムネ＋名前」の1枚を流す。★本文(発言内容)は出さない
 * (AGENTS.md §3.3・council-fable D-3②)。誰が(名前・サムネ)・何で(💬/🎁/📣)応援したかだけを表す。
 * @param {HTMLElement} lane @param {import('../lib/liveMotion.js').SupporterChip|null} chip
 */
function spawnDot(lane, chip) {
  if (lane.childElementCount >= PULSE_DOTS_MAX_PER_LANE) return;
  const d = document.createElement('i');
  d.className = 'pulse-dot';
  if (chip) {
    d.classList.add(`is-${chip.kind}`);
    d.title = `${KIND_LABEL[chip.kind] || ''} ${chip.name}`;
    if (chip.avatar) {
      const img = document.createElement('img');
      img.className = 'pulse-dot-avatar';
      img.src = chip.avatar;
      img.alt = '';
      img.loading = 'lazy';
      img.decoding = 'async';
      // ★外部CDNのサムネはいつか404になる(AGENTS.md §3.6)。読めなければチップごと消す(壊れ画像を流さない)。
      img.addEventListener('error', () => d.remove(), { once: true });
      d.appendChild(img);
    }
    const label = document.createElement('span');
    label.className = 'pulse-dot-name';
    label.textContent = chip.name;
    d.appendChild(label);
    if (chip.heat > 0) {
      d.classList.add('is-hot', `tier-${chip.tier}`);
      const badge = document.createElement('span');
      badge.className = 'pulse-dot-delta';
      badge.textContent = `+${chip.heat}`;
      d.appendChild(badge);
      d.title += ` +${chip.heat}`;
    }
  }
  d.addEventListener('animationend', () => d.remove(), { once: true });
  lane.appendChild(d);
}

let _lastCounterTick = 0;
/** @param {number} tMs */
function motionFrame(tMs) {
  const now = Date.now();
  // 数字は 1 秒に 1 回だけ書く(毎フレーム書かない・整数が変わらないなら触らない)。
  if (tMs - _lastCounterTick >= 1000) {
    _lastCounterTick = tMs;
    for (const { el, id } of _motionEls.counters) {
      const tr = motion.trackFor(id);
      const v = num(REDUCED.matches ? (tr.latest()?.comment ?? 0) : tr.valueAt('comment', now));
      if (el.textContent !== v) el.textContent = v;
    }
  }
  if (!REDUCED.matches && !document.hidden) {
    for (const [id, lane] of _motionEls.lanes) {
      const tr = motion.trackFor(id);
      // ★実測2点が揃う前(開いた直後)は ratePerMin が null。配信開始からの平均(fallbackRate)で
      //   代用し、初回描画からレーンが動くようにする(実測が揃い次第そちらへ切り替わる)。
      const rate = tr.ratePerMin('comment') ?? lane.fallbackRate;
      const iv = pulseIntervalMs(rate);
      if (iv == null || pulseIsBand(rate)) continue;                       // 帯は CSS だけで表す
      if (tMs >= lane.nextAt) {
        spawnDot(lane.el, supporterFeeds.feedFor(id).next());
        lane.nextAt = tMs + iv * (1 + (Math.random() * 2 - 1) * PULSE_JITTER);
      }
    }
  }
  requestAnimationFrame(motionFrame);
}
requestAnimationFrame(motionFrame);
// ★裏タブから戻った直後に溜まった脈を一斉に吐かない(nextAt を今へ寄せる)。
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return;
  const t = performance.now();
  for (const lane of _motionEls.lanes.values()) lane.nextAt = Math.max(lane.nextAt, t + 200);
});
