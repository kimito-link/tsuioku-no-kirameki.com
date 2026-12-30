/**
 * ニコニコ動画の通常動画（sm / so / nm）向けの小さい入口。
 * 記録エンジン（content.js・約1.5MB）は載せない。新しい通信・Observer・タイマーは使わない。
 */
import {
  KEY_NICO_CHANNEL_COMMENTERS,
  KEY_NICO_VIDEO_WATCH_CARD,
} from '../lib/storageKeys.js';
import {
  parseNicoVideoWatchMeta,
  viewCountFromNicoJsonLd,
  unpackNicoVideoCommentersAttr,
  mergeNicoVideoCommenters,
  watchRootFromNicoCountAttr,
  NICO_VIDEO_COUNT_ATTR,
} from '../lib/niconico/nicoVideoWatchMeta.js';
import { applyNicoCommentsToChannelIndex, peopleInNicoChannelCommenterIndex } from '../lib/niconico/nicoChannelCommenterIndex.js';
import { buildNicoVideoWatchCardModel, nicoVideoWatchCardInnerHtml } from '../lib/niconico/nicoVideoWatchCard.js';
import { videoIdentityFromUrl } from '../lib/videoWatch/videoIdentity.js';
import { unpackNicoVideoCommentRows, unpackNicoVideoSupport, nicoVideoPeopleAndComments } from '../lib/niconico/nicoVideoComments.js';
import { compactVideoWatchCardForStorage } from '../lib/videoWatch/videoWatchCardStorage.js';
import { createNicoVideoCommentWalk, nicoWalkRowKey } from '../lib/niconico/nicoVideoCommentWalk.js';
import { videoFeedPhase } from '../lib/videoWatch/videoCommentFeedBar.js';
import { publishVodFeedState, onVodFeedRequest } from '../lib/videoWatch/vodVenueCommentFeed.js';
import { createVodAutoFeedGuard } from '../lib/videoWatch/vodAutoFeed.js';
import { isRecordingConsentPending, isVideoRecordingAllowed } from './recordingConsentGate.js';
import { scheduleNicoVideoCommenterFollowers } from './influenceCacheClient.js';

/** 横の欄(viewerBehaviorBoardPaint.js)が既存の見回りで送る「読み直して」の合図 */
const VIDEO_WATCH_REREAD_MESSAGE = 'NLS_VIDEO_WATCH_REREAD';

const CARD_ID = 'nlsb-video-watch-card';
const STYLE_ID = 'nlsb-video-watch-card-style';

function currentVideoId() {
  // 横の欄と同じ関数で作った身元の鍵(sm9 など)。書く鍵と探す鍵を 1 つにする(v0.1.2241)
  const identity = videoIdentityFromUrl(String(location.href || ''));
  return identity && identity.service === 'niconico' ? identity.key : '';
}

/** @param {unknown} raw */
function unescapeMetaContent(raw) {
  return String(raw || '')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>');
}

function readServerResponse() {
  try {
    const el = document.querySelector('meta[name="server-response"]');
    const raw = el?.getAttribute('content') || '';
    if (raw) return JSON.parse(unescapeMetaContent(raw));
  } catch { /* meta が水和で消えたあとは、開始時に残した属性を使う */ }
  try {
    return watchRootFromNicoCountAttr(document.documentElement?.getAttribute(NICO_VIDEO_COUNT_ATTR));
  } catch {
    return null;
  }
}

function readJsonLd() {
  /** @type {any[]} */
  const out = [];
  try {
    const nodes = document.querySelectorAll('script[type="application/ld+json"]');
    for (let i = 0; i < nodes.length; i += 1) {
      try {
        out.push(JSON.parse(nodes[i].textContent || 'null'));
      } catch {
        /* 壊れた JSON-LD は飛ばす */
      }
    }
  } catch {
    /* 無くても視聴データから読む */
  }
  return out;
}

/** ページ DOM に描かれているニコニ広告 pt を読む(無いときは null)。 */
function readNicoVideoAdPointFromDom() {
  try {
    const nodes = document.querySelectorAll('a[href*="nicoad.nicovideo.jp"], button, [class*="Nicoad" i]');
    for (let i = 0; i < Math.min(nodes.length, 80); i += 1) {
      const t = String(nodes[i]?.textContent || '').replace(/\s+/g, ' ').trim();
      if (!t || t.length > 48) continue;
      if (!/ニコニ広告|広告/.test(t) && !/nicoad/i.test(String(nodes[i]?.getAttribute?.('href') || ''))) continue;
      const m = /([\d,]{1,12})\s*(?:pt|ポイント)/i.exec(t);
      if (m) {
        const n = Number(m[1].replace(/,/g, ''));
        if (Number.isFinite(n) && n >= 0) return Math.floor(n);
      }
    }
  } catch { /* 読めなければ null */ }
  return null;
}

/** @param {string} videoId */
function readPageMeta(videoId) {
  const server = readServerResponse();
  const jsonLd = readJsonLd();
  const meta = parseNicoVideoWatchMeta(server, jsonLd);
  if (!meta.viewCount) {
    const fromLd = viewCountFromNicoJsonLd(jsonLd);
    if (fromLd != null) meta.viewCount = fromLd;
  }
  if (!meta.facts || meta.facts.ads == null) {
    const adPt = readNicoVideoAdPointFromDom();
    if (adPt != null) meta.facts = { ...(meta.facts || {}), ads: adPt };
  }
  if (!meta.videoId) meta.videoId = videoId;
  return meta;
}

/** @param {() => (string | null | undefined)} read */
function readAttr(read) {
  try {
    return read() || '';
  } catch {
    return '';
  }
}

/**
 * v0.1.2280: ページが自分で読んだコメント(本文・再生位置・ニコる)とギフト・ニコニ広告から、人とコメント1件ずつ。
 *   本文の属性がまだ無い古いページ(前の版の page-intercept)は、今までどおり投稿者だけ。
 *   ★ページ全体の /user/ リンク(おすすめ動画の投稿者・貢献者のバナーなど)は、コメントした人ではないので使わない
 *   (0.1.2279 実機 sm9: おすすめ動画の投稿者 80 人が「コメントした人」に並んでいた)。
 */
function readVisibleCommenters() {
  const pageRows = unpackNicoVideoCommentRows(readAttr(() => document.documentElement?.getAttribute('data-nlsb-nico-video-comments')));
  // 2026-12-07: ページが最初に読んだ分より古いコメント(過去ログ)を読み足した行も合わせる。同じコメントは1つ
  const seen = new Set(pageRows.map(nicoWalkRowKey));
  const walked = commentWalk.rows(currentVideoId()).filter((r) => !seen.has(nicoWalkRowKey(r)));
  const rows = pageRows.concat(walked);
  const support = unpackNicoVideoSupport(readAttr(() => document.documentElement?.getAttribute('data-nlsb-nico-video-support')));
  if (rows.length || support.gifts.length || support.supporters.length) {
    const both = nicoVideoPeopleAndComments({ rows, support, nowMs: Date.now() });
    return { authors: both.authors, comments: both.comments, totalGiftPoint: support.totalGiftPoint, pageRows, recentReadIds: walked.slice(-1000).map((r) => (r.fork === 'easy' ? `easy${r.no}` : `no${r.no}`)) };
  }
  /** @type {any} */
  let fromAttr = [];
  try {
    fromAttr = unpackNicoVideoCommentersAttr(readAttr(() => document.documentElement?.getAttribute('data-nlsb-nico-video-commenters')));
  } catch {
    fromAttr = [];
  }
  return { authors: mergeNicoVideoCommenters(fromAttr), comments: [], totalGiftPoint: null, pageRows, recentReadIds: /** @type {string[]} */ ([]) };
}

/**
 * 2026-12-07(りんく「YouTube みたいに全部完了にできないの?」): 過去ログを時刻をさかのぼって読み足す(nicoVideoCommentWalk.js)。
 *   1 回の合図で 1 回だけ読む。合図は横の欄・会場の見回り(3 秒に 1 回)と、会場の「続きを読む」だけ。
 */
const commentWalk = createNicoVideoCommentWalk({});
const autoFeed = createVodAutoFeedGuard();
let readingAll = false;

function pageRowsNow() {
  return unpackNicoVideoCommentRows(readAttr(() => document.documentElement?.getAttribute('data-nlsb-nico-video-comments')));
}

function walkFeedState() {
  const id = currentVideoId();
  return id ? commentWalk.feedState(id, pageRowsNow().length) : null;
}

function publishWalkState() {
  const id = currentVideoId();
  const st = walkFeedState();
  if (id && st) publishVodFeedState(document, id, st);
}

/**
 * 新しい行が増えるまで読み足す(1 合図で最大 4 回)。今からさかのぼるので、
 * 最初の 1〜2 回はページが読んだ分と重なって増えないことがある(so47062888 実測)。
 * @returns {Promise<boolean>}
 */
async function walkOnce() {
  const id = currentVideoId();
  if (!id) return false;
  let added = false;
  for (let i = 0; i < 4 && !added; i += 1) {
    const p = commentWalk.more(id, pageRowsNow());
    publishWalkState(); // 読み込み中
    added = await p;
    publishWalkState();
    const st = walkFeedState();
    if (!st?.hasMore || videoFeedPhase(st) === 'failed') break;
  }
  refresh();
  return added;
}

/** @param {'more' | 'auto' | 'all' | 'stop'} mode auto=会場が、人が押さずに続きを頼んだ */
async function readMore(mode) {
  const id = currentVideoId();
  if (!id) return;
  if (mode === 'stop') { readingAll = false; autoFeed.onUserStop(id); return; }
  if (mode === 'auto') {
    if (!readingAll && autoFeed.shouldAutoStep({ videoId: id, readerState: walkFeedState() })) await walkOnce();
    return;
  }
  autoFeed.onUserResume(id);
  commentWalk.clearFailure(id);
  if (mode === 'more') { await walkOnce(); return; }
  if (readingAll) return;
  readingAll = true;
  for (let i = 0; i < 80 && readingAll; i += 1) {
    if (!(await walkOnce())) break;
  }
  readingAll = false;
}
onVodFeedRequest(document, (mode) => { if (mode !== 'influence') void readMore(mode); });

/**
 * v0.1.2241: 視聴ページの右下には何も浮かせない(カードは横の欄にだけ出す・YouTube の venue-inline-entry.js と同じ)。
 *   0.1.2239 実機(sm9)で、古い文字だけのカードがページの右下に重なっていた。前の版が残した枠も消す。
 * @param {string} [_html]
 */
function paintHtml(_html) {
  try {
    document.getElementById(CARD_ID)?.remove();
    document.getElementById(STYLE_ID)?.remove();
  } catch {
    /* 消せなくても視聴は続く */
  }
}

/** @type {string} */
let rememberVideoId = '';
/** @type {Set<string>} */
const rememberedIds = new Set();

/**
 * @param {string} ownerId
 * @param {string} videoId
 * @param {any[]} authors
 */
/**
 * 2026-12-17: ニコニコ動画のコメントした人のフォロワー数も、ライブと同じプロフィール取得（裏方経由）で控える。
 * 数字の ID の人だけ。取れなければ何も出さない（数は作らない）。
 * @param {any[]} authors
 */

/**
 * @param {string} ownerId
 * @param {string} videoId
 * @param {any[]} authors
 */
function rememberVideoCommenters(ownerId, videoId, authors) {
  const owner = String(ownerId || '').trim();
  const vid = String(videoId || '').trim();
  const list = Array.isArray(authors) ? authors : [];
  if (vid !== rememberVideoId) {
    rememberVideoId = vid;
    rememberedIds.clear();
  }
  const fresh = list.filter((a) => {
    const id = String(a?.userId || '').trim();
    // ギフト・ニコニ広告だけで id が読めなかった人(gift:名前 / sup:名前)は索引に入れない
    if (!id || /^(?:gift|sup):/.test(id) || rememberedIds.has(id)) return false;
    rememberedIds.add(id);
    return true;
  });
  if (!owner || !fresh.length) return;
  void (async () => {
    try {
      const bag = await chrome.storage.local.get(KEY_NICO_CHANNEL_COMMENTERS);
      const next = applyNicoCommentsToChannelIndex(
        /** @type {any} */ (bag?.[KEY_NICO_CHANNEL_COMMENTERS]),
        owner,
        fresh,
        Date.now(),
        { streamId: videoId, contentKind: 'video' },
      );
      await chrome.storage.local.set({ [KEY_NICO_CHANNEL_COMMENTERS]: next });
    } catch {
      /* 索引は記録の正本ではない */
    }
  })();
}

let lastPaintSig = '';

function refresh() {
  const videoId = currentVideoId();
  if (!videoId) {
    paintHtml('');
    lastPaintSig = '';
    return;
  }
  const meta = readPageMeta(videoId);
  const read = readVisibleCommenters();
  const authors = read.authors;
  void (async () => {
    try {
      if (await isRecordingConsentPending()) return;
      const bag = await chrome.storage.local.get(KEY_NICO_CHANNEL_COMMENTERS);
      /** @type {any} */
      const index = bag?.[KEY_NICO_CHANNEL_COMMENTERS];
      const livePeople = peopleInNicoChannelCommenterIndex(index, meta.ownerId);
      const histCount = Object.keys(livePeople).length;
      const itemCount = Object.values(livePeople).reduce((n, p) => n + (Number(p?.c) || 0), 0);
      const streamCount = Number(index?.[meta.ownerId]?.streamCount) || 0;
      const card = buildNicoVideoWatchCardModel({
        videoId,
        title: meta.title,
        viewCount: meta.viewCount,
        ownerId: meta.ownerId,
        ownerName: meta.ownerName,
        description: String(document.querySelector('meta[name="description"]')?.getAttribute('content') || '').trim(),
        recorded: { streamCount, itemCount },
        videoAuthors: authors,
        videoComments: read.comments,
        recentReadIds: read.recentReadIds,
        commentFeed: walkFeedState(),
        totalGiftPoint: read.totalGiftPoint,
        facts: meta.facts,
        livePeople,
        historyReady: streamCount > 0 || histCount > 0,
        nowMs: Date.now(),
      });
      const html = nicoVideoWatchCardInnerHtml(card);
      const sig = `${videoId}:${html.length}:${authors.length}:${read.comments.length}:${card.viewCountText}:${histCount}:${JSON.stringify(card.commentFeed || null)}`;
      paintHtml('');
      // 中身が変わったときだけ書く(クリックや読み直しの合図のたびに横の欄を塗り直させない)
      if (sig !== lastPaintSig) {
        lastPaintSig = sig;
        try {
          await chrome.storage.local.set({
            // 記録を OFF にしていた間のカードには印を付け、あとで記録を戻しても、このカードからは控えへ書き直さない
            [KEY_NICO_VIDEO_WATCH_CARD]: { videoId, at: Date.now(), card: compactVideoWatchCardForStorage(card), ...((await isVideoRecordingAllowed('niconico')) ? {} : { recordingPaused: true }) },
          });
        } catch {
          lastPaintSig = '';
        }
      }
      rememberVideoCommenters(meta.ownerId, videoId, authors);
      scheduleNicoVideoCommenterFollowers(card?.behavior?.rows || authors);
    } catch {
      /* カードが出せなくても視聴は続く */
    }
  })();
}

refresh();
try {
  document.addEventListener('nlsb-nico-video-tick', () => refresh());
} catch { /* 入口の合図が無くても初回は読む */ }
try {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') refresh();
  });
} catch { /* 同上 */ }
try {
  document.addEventListener('click', () => refresh(), { passive: true });
} catch { /* 同上 */ }
try {
  window.addEventListener('pageshow', () => refresh());
} catch { /* 同上 */ }
try {
  // 横の欄が開いている間だけ届く(既存の見回りに乗る)。DOM を読み直し、変化が無ければ書かない。
  chrome.runtime.onMessage.addListener((msg) => {
    if (!msg || msg.type !== VIDEO_WATCH_REREAD_MESSAGE) return;
    const id = currentVideoId();
    if (msg.more === true) {
      void readMore('more');
    } else if (msg.autoMore === true && !readingAll && id && autoFeed.shouldAutoStep({ videoId: id, readerState: walkFeedState() })) {
      void walkOnce(); // 横の欄が見えている間、3 秒に 1 回だけ過去ログを読み足す
    }
    refresh();
  });
} catch { /* 合図が無くてもクリック・可視復帰で読む */ }
try {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local' || !changes?.[KEY_NICO_CHANNEL_COMMENTERS]) return;
    refresh();
  });
} catch {
  /* 監視できなくても初回と合図で塗る */
}
