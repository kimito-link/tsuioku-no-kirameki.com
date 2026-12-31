import { videoRecordedCommentId } from './videoRecordedCard.js';
/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】通常動画ページの DOM / JSON-LD / 既に載っている script から、題とコメント投稿者を読むこと
 * 【この箱に入らないもの】fetch / 新しい通信 / Observer / タイマー / chrome.*
 * 【書けるstorageキー】なし
 *
 * セレクタの根拠（2026-11-26、拡張 v0.1.2229・未ログインの実キャプチャ）:
 *   - ツイキャス録画: 既存の parseTcMovieCommentDoc（.tw-comment-history-item）に加え、
 *     録画プレイヤーのコメント一覧 .tw-comment-item（movie-843232645 で 9 件確認）。
 *     初回 curl では #comment-root が空のことがある。描かれた DOM だけを読む。新しい通信はしない。
 *   - Twitch 録画: .vod-message と .chat-author__display-name
 *     （videos/2940252213 で再生チャット 11 件確認）。顔画像は DOM に無い。
 *   - Kick 録画: 実測 HTML（sirgime / 01a20e11-...）は年齢確認の壁で、チャット投稿者が無い。
 *     v0.1.2247: 描かれたページでは右の「Chat Replay」に #chatroom-messages [data-index] の行があり、
 *     名前は button[title][data-prevent-expand]（alnasty・BotRix を確認、年齢確認の壁の下でも出る）。顔画像は DOM に無い。
 *   - ABEMA: 公開エピソードの JSON-LD VideoObject（題）。コメント欄は実測 HTML に無い。
 *   - TikTok: __UNIVERSAL_DATA_FOR_REHYDRATION__ の comment 配列は実測で空。コメントは後から描かれることがある。
 */

import { videoMetricCount } from './videoFacts.js';
import { giftRowUnits } from '../youtube/ytMembershipGift.js';
import { parseTcMovieCommentDoc, parseTcSupporterDoc, readTcPageInfo, tcMovieMembersOnly, tcMoviePasscodeLocked } from '../twitcasting/tcPageInfo.js';
import { safeTcImageUrl } from '../twitcasting/tcParse.js';
import { tcItemTally } from '../twitcasting/tcItemTally.js';
import { mergeTcVodRows } from '../twitcasting/tcVodCommentWalk.js';
import { safeTtImageUrl } from '../tiktok/ttParse.js';
import { isTtFeedUrl } from '../tiktok/ttFeedVideo.js';
import { abViewCounterText } from '../abema/abParse.js';
import { igMediaIdFromShortcode, isIgReelsUrl } from '../instagram/igParse.js';
import { kickSlugOfName } from '../kick/kickChatParse.js';
import { publicIdOfPersonKey, vodHandleOfId } from './vodHandle.js';
import { twitchVodGiftUnits, normalizeTwitchVodComment, summarizeTwitchVodCapture, dropTwitchVodMassGiftRecipients } from '../twitchVodReplayParser.js';
import { followerSampleFromDom, followerSampleFromTcDocument } from '../platform/followerCountSample.js';
import { safeSlice } from '../htmlText.js';
import { VIDEO_GRID_EMPTY_HINT_POST, VIDEO_GRID_EMPTY_HINT_SHORTS } from '../videoVenueGrid.js';

/**
 * @typedef {{
 *   title: string,
 *   ownerName: string,
 *   ownerId?: string,
 *   ownerIconUrl?: string,
 *   viewCount: number | null,
 *   authors: { id: string, name: string, avatarUrl: string, postedAtMs: number, commentCount: number, commentId?: string }[],
 *   commentsFound: boolean,
 *   commentsVerified: boolean,
 *   facts?: { commentTotal?: unknown, publishDate?: unknown, length?: unknown, likes?: unknown, shares?: unknown, reposts?: unknown, fbComments?: unknown, bookmarks?: unknown, followers?: unknown, mp?: unknown, items?: unknown },
 *   broadcasterCount?: { count: number, rounded: boolean, raw?: string, noun?: string, source?: string },
 *   pageSignals?: VodPageSignals,
 *   access?: 'members' | 'passcode',
 *   emptyHint?: string,
 * }} VodDomRead
 *
 * v0.1.2280: 詳しい状況の計器(pageCaptureGauge.js)の「画面」の列。ページに描かれている件数だけ(名前は持たない)。
 *   authorIds は並び比べ用の短い印(ページの新しい順・同じ人は1回)。
 * @typedef {{ faces: number, texts: number, replies: number, likes: number, gifts: number, authorIds: { kind: 'h', value: string }[] }} VodPageSignals
 */

/** @param {unknown} s */
function text(s) {
  return String(s || '').replace(/\s+/g, ' ').trim();
}

/**
 * 録画の 1 行が何個ぶんのギフトか(ギフトでなければ 0)。画面全体・人ごと・コメント 1 件ずつが同じ数を使う。
 * @param {any} r
 * @returns {number}
 */
function vodGiftUnits(r) {
  return r?.hasGift || r?.paid || r?.giftName || Number(r?.giftCount) > 0 ? Math.max(1, Math.floor(giftRowUnits(r))) : 0;
}

/**
 * 計器の「画面」の列(v0.1.2280)。行の並びはページの新しい順にそろえてから渡す。
 * @param {readonly { id: string, text?: string, replyTo?: string }[]} rowsNewestFirst
 * @returns {VodPageSignals}
 */
function pageSignalsOf(rowsNewestFirst) {
  const list = Array.isArray(rowsNewestFirst) ? rowsNewestFirst : [];
  /** @type {{ kind: 'h', value: string }[]} */
  const authorIds = [];
  const seen = new Set();
  let texts = 0;
  let replies = 0;
  let gifts = 0;
  for (const r of list) {
    if (text(r?.text)) texts += 1;
    if (text(r?.replyTo || r?.replyToName || r?.replyToAuthor)) replies += 1;
    gifts += vodGiftUnits(r);
    const h = vodHandleOfId(r?.id);
    if (h && !seen.has(h)) {
      seen.add(h);
      authorIds.push({ kind: 'h', value: h });
    }
  }
  // 顔は人の数(同じ人の2件目は数えない)。ハンドルの無い人は id で数える
  const people = new Set(list.map((r) => String(r?.id || '').trim()).filter(Boolean));
  return { faces: people.size, texts, replies, likes: 0, gifts, authorIds };
}

/** @param {Document | null | undefined} doc @param {string} prop */
function og(doc, prop) {
  try {
    return text(doc?.querySelector(`meta[property="${prop}"]`)?.getAttribute('content'));
  } catch {
    return '';
  }
}

/** @param {unknown} href */
function pathOf(href) {
  try {
    return new URL(String(href || '')).pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

/**
 * ページの頭(og・JSON-LD・説明文)が、いま見ている録画のものか。ページの中で録画へ移ると、Twitch は
 * 前のページの題や説明が残り、ABEMA は頭が消えることがある(2026-12-24 本物のページで確認)。タブの題は書き換わる。
 * @param {Document | null | undefined} doc
 * @param {string | undefined} loadedHref この文書を読み込んだときの URL
 */
function headIsCurrent(doc, loadedHref) {
  const here = pathOf(doc?.location?.href);
  if (!loadedHref || !here || pathOf(loadedHref) === here) return true;
  const headUrl = og(doc, 'og:url') || String(doc?.querySelector('link[rel="canonical"]')?.getAttribute('href') || '');
  return !headUrl || pathOf(headUrl) === here;
}

/** @param {Document | null | undefined} doc */
function jsonLdVideos(doc) {
  /** @type {any[]} */
  const out = [];
  try {
    /** @type {ArrayLike<Element>} */
    const nodes = doc?.querySelectorAll('script[type="application/ld+json"]') || [];
    for (let i = 0; i < nodes.length; i += 1) {
      try {
        const raw = JSON.parse(nodes[i].textContent || 'null');
        const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
        for (const item of list) {
          if (item && typeof item === 'object' && (item['@type'] === 'VideoObject' || item['@type'] === 'Movie')) out.push(item);
        }
      } catch {
        /* 壊れた JSON-LD は飛ばす */
      }
    }
  } catch {
    /* 無くても og から読む */
  }
  return out;
}

/**
 * JSON-LD の再生数。interactionStatistic は WatchAction の数だけ使う(いいね・コメントの数を再生数にしない・v0.1.2263)。
 * @param {any} video
 */
function viewCountFromLd(video) {
  const stats = video?.interactionStatistic;
  if (stats) {
    const list = Array.isArray(stats) ? stats : [stats];
    for (const st of list) {
      const type = String(st?.interactionType?.['@type'] || st?.interactionType || '');
      if (!/WatchAction$/.test(type)) continue;
      const n = videoMetricCount(st?.userInteractionCount);
      if (n !== null) return n;
    }
    return null;
  }
  return videoMetricCount(video?.interactionCount ?? video?.userInteractionCount);
}

/**
 * v0.1.2263: 再生チャット(Twitch・Kick)は時刻が DOM に無く postedAtMs が 0。並びは DOM の順(下ほど新しい)なので、
 *   seq(DOM の何番目か)を持たせ、同じ時刻なら seq の大きい(新しい)人を先にする。本文が読めたら comments に載せる(作らない)。
 * v0.1.2280: Kick の「〇〇に返信」と Twitch のギフトも本文と一緒に持つ。commentId があればそれをコメントの id にする
 *   (ツイキャスは DOM の順の印が無く、同じ人の本文が同じ id になって1件に潰れていた)。
 * @param {readonly {
 *   id: string, name: string, avatarUrl?: string, postedAtMs?: number, commentId?: string,
 *   seq?: number, text?: string, timeText?: string,
 *   replyTo?: string, replyToName?: string, replyToAuthor?: string,
 *   hasGift?: boolean, paid?: boolean, giftName?: string, giftLabel?: string, giftAmount?: number | null, amount?: number, giftCount?: number,
 *   userId?: string, login?: string, followerCount?: number, writtenAtMs?: number,
 *   parentId?: string, likeCount?: number | null, replyCount?: number | null, isCreator?: boolean, verified?: boolean, postedAtKnown?: boolean,
 * }[]} rows  writtenAtMs: その 1 件が書かれた時刻(postedAtMs は人の並びに使う。再生チャットは再生位置で並べるので 0 のまま)
 */
function mergeAuthors(rows) {
  /** 名前が空の人。鍵の頭の「mx:」などは中の印なので出さない @param {string} id */
  const shownNameOfId = (id) => {
    const shown = publicIdOfPersonKey(id);
    return shown === null ? id : shown || '名前なし';
  };
  /** @type {Map<string, { id: string, name: string, avatarUrl: string, postedAtMs: number, commentCount: number, commentId?: string, seq: number, off: number, giftCount?: number, userId?: string, login?: string, followerCount?: number, comments?: { id: string, text: string, timeText: string, replyToName?: string, paid?: boolean, giftName?: string, amount?: number, giftCount?: number, writtenAtMs?: number }[] }>} */
  const byId = new Map();
  for (const row of rows) {
    const id = String(row.id || '').trim();
    if (!id) continue;
    const cur = byId.get(id);
    const at = Number(row.postedAtMs) > 0 ? Math.floor(Number(row.postedAtMs)) : 0;
    const seq = Number.isFinite(Number(row.seq)) ? Number(row.seq) : -1;
    const fullBody = text(row.text);
    const body = safeSlice(fullBody, 600);
    const replyToName = text(row.replyToName || row.replyToAuthor || row.replyTo).slice(0, 80);
    const cid = String(row.commentId || '').trim();
    const comment = body ? {
      id: cid ? `${id}#c${cid}` : videoRecordedCommentId({ author: id, time: text(row.timeText) || (at > 0 ? String(at) : ''), text: fullBody }),
      text: body,
      timeText: text(row.timeText).slice(0, 20),
      ...(Number(row.writtenAtMs) > 0 || at > 0 ? { writtenAtMs: Math.floor(Number(row.writtenAtMs)) || at } : {}),
      ...(replyToName ? { replyToName } : {}),
      ...(vodGiftUnits(row) > 0 ? {
        paid: true,
        giftName: text(row.giftName || row.giftLabel).slice(0, 40),
        amount: Number(row.giftAmount || row.amount) > 0 ? Number(row.giftAmount || row.amount) : 0,
        ...(vodGiftUnits(row) > 1 ? { giftCount: vodGiftUnits(row) } : {}),
      } : {}),
      ...(row.parentId ? { parentId: row.parentId } : {}),
      ...(row.likeCount != null ? { likeCount: row.likeCount } : {}),
      ...(row.replyCount != null ? { replyCount: row.replyCount } : {}),
      ...(row.isCreator ? { isCreator: true } : {}),
      ...(row.verified ? { verified: true } : {}),
      ...(row.postedAtKnown ? { postedAtKnown: true } : {}),
    } : null;
    const off = replayOffsetSec(row.timeText);
    if (!cur) {
      byId.set(id, {
        id,
        name: text(row.name).slice(0, 80) || shownNameOfId(id),
        avatarUrl: String(row.avatarUrl || '').trim(),
        postedAtMs: at,
        commentCount: 1,
        commentId: row.commentId ? String(row.commentId) : undefined,
        seq,
        off,
        giftCount: vodGiftUnits(row),
        ...(row.userId ? { userId: String(row.userId).trim() } : {}),
        ...(row.login ? { login: String(row.login).trim() } : {}),
        ...(typeof row.followerCount === 'number' ? { followerCount: row.followerCount } : {}),
        ...(comment ? { comments: [comment] } : {}),
      });
      continue;
    }
    cur.commentCount += 1;
    if (!cur.userId && row.userId) cur.userId = String(row.userId).trim();
    if (!cur.login && row.login) cur.login = String(row.login).trim();
    if (cur.followerCount == null && typeof row.followerCount === 'number') cur.followerCount = row.followerCount;
    cur.giftCount = (Number(cur.giftCount) || 0) + vodGiftUnits(row);
    if (seq > cur.seq) cur.seq = seq;
    if (off > cur.off) cur.off = off;
    // 新しい順(DOM の下ほど新しいので先頭に足す)
    if (comment) cur.comments = [comment, ...(cur.comments || [])];
    if (at >= cur.postedAtMs) {
      cur.postedAtMs = at;
      if (row.name) cur.name = text(row.name).slice(0, 80);
      if (row.avatarUrl) cur.avatarUrl = String(row.avatarUrl);
      if (row.commentId) cur.commentId = String(row.commentId);
    }
  }
  const merged = [...byId.values()];
  // 時刻が無い録画(Twitch・Kick)は、再生位置(00:19 など)の新しい順、同じなら DOM の下ほど新しい
  merged.sort((a, b) => (Number(b.postedAtMs) || 0) - (Number(a.postedAtMs) || 0) || b.off - a.off || b.seq - a.seq);
  return merged.map(({ off: _off, ...rest }) => rest);
}

/**
 * 再生位置の文字(1:02:03 / 00:19)を秒にする。無ければ -1。
 * @param {unknown} t
 */
export function replayOffsetSec(t) {
  const m = String(t || '').trim().match(/^(?:(\d{1,2}):)?(\d{1,2}):(\d{2})$/);
  if (!m) return -1;
  return (Number(m[1] || 0) * 3600) + Number(m[2]) * 60 + Number(m[3]);
}

/**
 * 種(公開の問い合わせで読めた行)が持つ書かれた時刻から、録画の頭の時刻を出す。分からなければ 0。
 * @param {readonly { offsetSec?: number, createdAtMs?: number }[] | undefined} seedRows
 */
function vodStartMsFromSeed(seedRows) {
  const r = (Array.isArray(seedRows) ? seedRows : []).find((x) => Number(x?.createdAtMs) > 0 && Number(x?.offsetSec) >= 0);
  return r ? Number(r.createdAtMs) - Number(r.offsetSec) * 1000 : 0;
}

/** 再生位置の文字から書かれた時刻(録画の頭が分からなければ 0) @param {number} startMs @param {unknown} timeText */
function writtenAtFromOffset(startMs, timeText) {
  const sec = replayOffsetSec(timeText);
  return startMs > 0 && sec >= 0 ? startMs + sec * 1000 : 0;
}

/**
 * 再生チャットの1行の本文(名前・時刻を除いた文字と、絵文字の画像の代わりの文字)。読めなければ ''。
 * 実測(2026-11-27): Twitch 録画 .video-chat__message の .text-fragment / img[alt]、Kick 録画 span.font-normal。
 * @param {Element | null | undefined} el
 */
function chatLineText(el) {
  if (!el) return '';
  try {
    const body = el.querySelector('.video-chat__message, [data-a-target="chat-line-message-body"]') ||
      [...el.querySelectorAll('span')].reverse().find((x) => /(^|\s)font-normal(\s|$)/.test(String(x.getAttribute('class') || ''))) ||
      el.querySelector('.chat-entry-content');
    if (!body) return '';
    let out = '';
    const walk = (/** @type {Node} */ n) => {
      for (const c of Array.from(n.childNodes || [])) {
        if (c.nodeType === 3) out += c.textContent || '';
        else if (c.nodeType === 1) {
          const e = /** @type {Element} */ (c);
          if (e.tagName === 'IMG') out += String(e.getAttribute('alt') || '');
          else if (e.getAttribute('aria-hidden') === 'true') continue;
          else walk(e);
        }
      }
    };
    walk(body);
    return text(out.replace(/^\s*:\s*/, ''));
  } catch {
    return '';
  }
}

/**
 * Kick 録画の返信先(v0.1.2280)。実測(2026-11-29 xqc/videos/01a214cb…): 行の頭に名前の button とは別の button があり、
 *   中が <span class="ml-1"><span>Avn666</span>に返信: <span class="inline">引用</span></span>。最初の span が返信先の名前。無ければ ''。
 * @param {Element | null | undefined} el
 */
function kickReplyToName(el) {
  try {
    const head = el?.querySelector('button:not([data-prevent-expand]) span.ml-1 > span:first-child');
    return text(head?.textContent).replace(/^@/, '').slice(0, 80);
  } catch {
    return '';
  }
}

/** Kick 録画の行の頭の時刻(実測 span.whitespace-nowrap「00:22」)。無ければ ''
 * @param {Element | null | undefined} el */
function kickLineTime(el) {
  try {
    const t = text(el?.querySelector('span.whitespace-nowrap')?.textContent);
    return /^\d{1,2}:\d{2}(?::\d{2})?$/.test(t) ? t : '';
  } catch {
    return '';
  }
}

/** Twitch 録画の行の頭にある再生位置(例 1:02:03)。無ければ ''
 * @param {Element | null | undefined} el */
function vodLineTime(el) {
  try {
    const t = text(el?.querySelector('.vod-message__header, [data-test-selector="vod-message-timestamp"]')?.textContent);
    const m = t.match(/\b(\d{1,2}:\d{2}(?::\d{2})?)\b/);
    return m ? m[1] : '';
  } catch {
    return '';
  }
}

/**
 * ツイキャス録画プレイヤーのコメント一覧（.tw-comment-item）。履歴ページ用の parseTcMovieCommentDoc とは別形。
 * @param {Document | null | undefined} doc
 */
function parseTcPlayerCommentItems(doc) {
  /** @type {{ id: string, author: { screenName: string, name: string, profileImage: string }, createdAt: number, message: string }[]} */
  const rows = [];
  if (!doc || typeof doc.querySelectorAll !== 'function') return rows;
  const items = doc.querySelectorAll('.tw-comment-item');
  for (let i = 0; i < items.length; i += 1) {
    const el = items[i];
    const nameA = el.querySelector('a.tw-comment-item-name');
    const href = String(nameA?.getAttribute?.('href') || '').trim();
    const screenText = text(el.querySelector('.tw-comment-item-screen-id')?.textContent);
    const fromHref = href.replace(/^\//, '').trim();
    const screen = (fromHref || screenText.replace(/^@/, '')).trim();
    if (!screen) continue;
    const timeEl = el.querySelector('time.tw-comment-item-date');
    const createdAt = parseTcPlayerDatetime(timeEl?.getAttribute?.('datetime') || timeEl?.textContent || '');
    const img = String(el.querySelector('.tw-comment-item-icon img')?.getAttribute?.('src') || '').trim();
    const message = safeSlice(text(el.querySelector('.tw-comment-item-comment')?.textContent), 600);
    const gift = tcMovieGiftFromCommentEl(el, message);
    rows.push({
      id: String(el.getAttribute?.('data-comment-id') || ''),
      author: {
        screenName: screen,
        name: text(nameA?.textContent) || screen,
        profileImage: img,
      },
      createdAt,
      // v0.1.2280: 本文(実測 .tw-comment-item-comment > span・2026-11-29 movie-843232645)。会場の席・気持ちの色はこれで出る
      message,
      ...(gift || {}),
    });
  }
  return rows;
}


/**
 * ツイキャス録画のコメント行に既に描かれているアイテム／お茶爆。新しい通信はしない。
 * @param {Element} el
 * @param {string} message
 * @returns {{ hasGift: true, giftName: string, giftAmount?: number | null, teaBomb?: boolean } | null}
 */

/**
 * @param {Element} el
 * @param {string} message
 * @returns {{ hasGift: true, giftName: string, giftAmount?: number | null, teaBomb?: boolean } | null}
 */
function tcMovieGiftFromCommentEl(el, message) {
  try {
    const img = el.querySelector('.tw-comment-item-item img, img.tw-comment-item-item, .tw-comment-item-gift img, img[src*="item_tea"], img[src*="/img/item_"], img[src*="tea.baku"], img[src*="/games/items/"]');
    const src = String(img?.getAttribute?.('src') || '');
    const alt = text(img?.getAttribute?.('alt') || '');
    const combined = `${message} ${alt}`.trim();
    // v0.1.2291: アイテムの行は、行に付いたアイテムの画像(構造の印)だけで決める。本文の「お茶爆」「+🍡」の文字では決めない
    //   (「お茶爆あげる」と書いただけのふつうのコメントを、アイテム・お茶爆・ギフトに数えていた・録画 843527866)。
    const looksImg = /item_tea|tea\.baku|\/img\/item_|item_cracker|item_tea_|\/games\/items\//i.test(src);
    if (!looksImg) return null;
    const teaBomb = /お茶爆|Tea\s*Bomb|tea\.\d+\.baku/i.test(`${src} ${combined}`);
    const amountM = combined.match(/\+🍡\s*(\d+)/) || combined.match(/🍡\s*(\d+)/);
    const nameM = combined.match(/お茶爆\s*\d*|お茶[ｘx×]\s*\d+|Tea\s*Bomb\s*\d*|Tea\s*x\s*\d+/i);
    return {
      hasGift: true,
      giftName: text(alt || (nameM && nameM[0]) || 'アイテム').slice(0, 40),
      giftAmount: amountM && Number.isFinite(Number(amountM[1])) ? Number(amountM[1]) : null,
      teaBomb,
    };
  } catch {
    return null;
  }
}

/** @param {unknown} s @returns {number} */
function parseTcPlayerDatetime(s) {
  const m = String(s || '').trim().match(/^(\d{4})[/-](\d{1,2})[/-](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (!m) return 0;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const hh = Number(m[4]);
  const mm = Number(m[5]);
  const ss = Number(m[6] || 0);
  if (![y, mo, d, hh, mm, ss].every((n) => Number.isFinite(n))) return 0;
  // 画面の日時は日本時間
  return Date.UTC(y, mo - 1, d, hh - 9, mm, ss);
}


/**
 * 再生チャットの本文から、Muse パーサが受け取るギフトの材料だけを拾う。
 *   Cheer の数字は normalizeTwitchVodComment が本文から足すので、ここではシステム行(ギフトサブ/サブスク)だけ。
 * @param {unknown} raw
 * @returns {{ giftCount?: number, subMonths?: number }}
 */
export function twitchVodSupportHintsFromText(raw) {
  const t = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!t) return {};
  const mass = t.match(/\bis gifting (\d+) Tier \d+ Subs?\b/i) || t.match(/(\d+)\s*件のサブスクギフト/) || t.match(/サブスクギフトを(\d+)件/);
  if (mass) {
    const n = Number(mass[1]);
    return Number.isFinite(n) && n > 0 ? { giftCount: n } : {};
  }
  if (/\bgifted a Tier \d+ sub\b/i.test(t) || /サブスクギフトを贈りました/.test(t)) return { giftCount: 1 };
  const sub = t.match(/\bsubscribed (?:at|with) (?:Tier \d+|Prime)(?:\. They've subscribed for (\d+) months?)?/i);
  if (sub) {
    const n = sub[1] ? Number(sub[1]) : 1;
    return Number.isFinite(n) && n > 0 ? { subMonths: n } : { subMonths: 1 };
  }
  if (/がサブスクしました/.test(t)) return { subMonths: 1 };
  return {};
}

/**
 * 描かれた返信ヘッダから、返信先のログインだけを読む。無ければ ''。
 * @param {Element | null | undefined} el
 */
function twitchVodExplicitReplyFromEl(el) {
  try {
    const node = el?.querySelector('[data-a-target="chat-line-message-reply"], [data-a-target="chat-reply"], [data-test-selector="chat-reply-message"], [class*="chat-line__reply"]');
    const t = text(node?.textContent || node?.getAttribute?.('aria-label') || '');
    const m = t.match(/Replying to @?([A-Za-z0-9_]{2,25})/i) || t.match(/@([A-Za-z0-9_]{2,25})\s*へ返信/) || t.match(/返信先[:：]?\s*@?([A-Za-z0-9_]{2,25})/);
    return m ? m[1] : '';
  } catch {
    return '';
  }
}

/**
 * 1行の材料を Muse の正規化に渡す。
 * @param {Element} el
 * @param {number} _seq
 */
function twitchVodRawFromEl(el, _seq) {
  const userEl = el.querySelector('.chat-author__display-name, [data-a-target="chat-message-username"]');
  const login = String(userEl?.getAttribute?.('data-a-user') || '').trim();
  const name = text(userEl?.textContent);
  const body = chatLineText(el);
  const timeText = vodLineTime(el);
  const hints = twitchVodSupportHintsFromText(body);
  const replyToAuthor = twitchVodExplicitReplyFromEl(el);
  return {
    id: videoRecordedCommentId({ author: login || name || 'anon', time: timeText, text: body, officialId: el.getAttribute('data-message-id') || '' }),
    author: name || login,
    authorLogin: login,
    text: body,
    offsetText: timeText || undefined,
    ...(replyToAuthor ? { replyToAuthor } : {}),
    ...hints,
  };
}

/**
 * @param {Document | null | undefined} doc
 * @returns {ReturnType<typeof normalizeTwitchVodComment>[]}
 */
function twitchVodNormalizedFromDoc(doc) {
  if (!doc || typeof doc.querySelectorAll !== 'function') return [];
  const items = doc.querySelectorAll('.vod-message');
  /** @type {ReturnType<typeof normalizeTwitchVodComment>[]} */
  const out = [];
  for (let i = 0; i < items.length; i += 1) {
    const raw = twitchVodRawFromEl(items[i], i);
    if (!raw.authorLogin && !raw.author) continue;
    out.push(normalizeTwitchVodComment(raw));
  }
  return out;
}

/**
 * v0.1.2366: ふわっちの配信履歴を開いたときに読めたコメント(wwArchiveSeed.js・新しい順)を、人ごとの形にする。
 *   本文は 1 件ずつ comments に載せる(会場の吹き出し・話題の 1 行バーが使う)。人ごとのギフトの数は贈った個数の合計。
 * @param {readonly Record<string, any>[] | undefined} seedRows
 */
function readWhowatchArchiveSeed(seedRows) {
  if (!Array.isArray(seedRows) || !seedRows.length) return [];
  const rows = seedRows.map((r, i) => ({
    id: String(r.channelId || ''),
    name: String(r.name || ''),
    avatarUrl: String(r.iconUrl || ''),
    postedAtMs: Number(r.postedAtMs) || 0,
    commentId: String(r.id || ''),
    seq: seedRows.length - i, // 新しい順で届くので、後ろほど古い
    text: String(r.text || ''),
    hasGift: r.kind === 'superchat',
    giftName: String(r.giftName || ''),
    giftAmount: Number(r.amount) || 0,
    giftCount: Number(r.giftCount) || 0,
  }));
  // mergeAuthors は DOM の並び(下ほど新しい)を前提にするので、古い順にして渡す
  return mergeAuthors(rows.reverse());
}

/**
 * 再生位置の秒を、Twitch の再生チャットの行の頭と同じ書き方(0:37・1:02:03)にする。
 * @param {number} sec
 */
export function twitchVodOffsetText(sec) {
  const n = Math.max(0, Math.floor(Number(sec) || 0));
  const h = Math.floor(n / 3600);
  const m = Math.floor((n % 3600) / 60);
  const ss = String(n % 60).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${m}:${ss}`;
}

/** 同じコメントかの見比べ(login・再生位置の秒・空白を除いた本文) @param {string} login @param {number | null} off @param {string} body */
function twitchVodSameKey(login, off, body) {
  return `${String(login || '').toLowerCase()}|${off == null ? '' : off}|${String(body || '').replace(/\s+/g, '')}`;
}

/**
 * v0.1.2365: 開いた直後に公開の問い合わせで読めた最初の 1 ページ(twVodCommentSeed.js)を、DOM の行と同じ形にする。
 *   id は DOM の行と同じ作り方(login・再生位置の文字・本文)なので、後から同じコメントが描かれても 1 件のまま。
 * @param {readonly { commentId?: string, login: string, displayName?: string, offsetSec: number, text: string }[] | undefined} seedRows
 */
export function twitchVodNormalizedFromSeed(seedRows) {
  /** @type {(ReturnType<typeof normalizeTwitchVodComment> & { officialId?: string })[]} */
  const out = [];
  if (!Array.isArray(seedRows)) return out;
  for (const r of seedRows) {
    const login = String(r?.login || '').trim().toLowerCase();
    if (!login) continue;
    const body = text(r.text);
    const timeText = twitchVodOffsetText(r.offsetSec);
    const hints = twitchVodSupportHintsFromText(body);
    const row = normalizeTwitchVodComment({
      id: videoRecordedCommentId({ author: login, time: timeText, text: body }),
      author: text(r.displayName) || login,
      authorLogin: login,
      text: body,
      offsetText: timeText,
      ...hints,
    });
    // DOM との照合用の印と、履歴が持つ投稿番号を分ける。
    const officialId = String(r.commentId || '').trim();
    out.push(officialId ? { ...row, officialId } : row);
  }
  return out;
}

/**
 * DOM の行と開いた直後の種を合わせる。同じコメント(login・秒・本文が同じ)は種の方を残す(id を 1 つにする)。
 * @param {ReturnType<typeof normalizeTwitchVodComment>[]} fromDom
 * @param {ReturnType<typeof twitchVodNormalizedFromSeed>} fromSeed
 */
function mergeTwitchVodSeed(fromDom, fromSeed) {
  if (!fromSeed.length) return fromDom;
  const seed = fromSeed.map((it) => it.officialId ? { ...it, id: videoRecordedCommentId({ officialId: it.officialId }) } : it);
  const ids = new Set(seed.map((it) => it.id));
  const seen = new Set(fromSeed.map((it) => twitchVodSameKey(String(it.authorKey || '').replace(/^tw:/, ''), it.offsetSec, it.bodyText || it.text)));
  const rest = fromDom.filter((it) => String(it.id).startsWith('vr2:id:')
    ? !ids.has(it.id)
    : !seen.has(twitchVodSameKey(String(it.authorKey || '').replace(/^tw:/, ''), it.offsetSec, it.bodyText || it.text)));
  return [...seed, ...rest];
}

/** Twitch 録画の authorKey は tw:<login>（twitchVodReplayParser の buildAuthorKey）。ログイン名の形のときだけ返す。 */
function twitchVodLoginFromKey(/** @type {unknown} */ authorKey) {
  const m = /^tw:([^@].*)$/.exec(String(authorKey || '').trim());
  return m ? m[1].trim().toLowerCase() : '';
}

/**
 * Twitch 録画の再生チャット。顔画像は実測 DOM に無く、バッジ画像だけがある。
 *   時刻・返信・ギフトの形は twitchVodReplayParser.js(Muse 純関数)に任せる。
 * @param {Document | null | undefined} doc
 * @param {readonly { commentId?: string, login: string, displayName?: string, offsetSec: number, text: string, createdAtMs?: number }[]} [seedRows] v0.1.2365: 開いた直後に読めた最初の 1 ページ
 */
function readTwitchVodReplayChat(doc, seedRows) {
  const normalized = dropTwitchVodMassGiftRecipients(mergeTwitchVodSeed(twitchVodNormalizedFromDoc(doc), twitchVodNormalizedFromSeed(seedRows)));
  const startMs = vodStartMsFromSeed(seedRows);
  /** @type {{ id: string, name: string, avatarUrl?: string, postedAtMs?: number, commentId?: string, seq?: number, text?: string, timeText?: string, replyToAuthor?: string, hasGift?: boolean, giftLabel?: string, giftAmount?: number | null, giftCount?: number, writtenAtMs?: number }[]} */
  const rows = normalized.map((it, i) => ({
    id: it.authorKey || `tw:${it.author || i}`,
    // 2026-12-30: 数字だけのログイン名は tw:<login> だけでは tw:@<login> の控えを引けない。ログイン名を別に残す
    ...(/^[a-z0-9_]{3,25}$/i.test(twitchVodLoginFromKey(it.authorKey)) ? { login: twitchVodLoginFromKey(it.authorKey) } : {}),
    name: it.author || it.authorKey || '',
    avatarUrl: '',
    postedAtMs: 0,
    commentId: it.id,
    seq: i,
    text: it.bodyText || it.text,
    timeText: it.offsetText || '',
    writtenAtMs: writtenAtFromOffset(startMs, it.offsetText),
    replyToAuthor: it.replyToAuthor || '',
    hasGift: it.hasGift === true,
    giftLabel: it.giftLabel || '',
    // ギフトサブの数は金額ではなく個数(Kick の録画と同じ持ち方)
    ...(it.giftKind === 'sub_gift' ? { giftCount: twitchVodGiftUnits(it) } : { giftAmount: it.giftAmount }),
  }));
  return mergeAuthors(rows);
}

/**
 * 画面に出ている Twitch 録画チャットの件数(顔・本文・返信・ギフト)。いいねは無いので 0。
 * @param {Document | null | undefined} doc
 */
export function countTwitchVodPageSignals(doc) {
  const items = dropTwitchVodMassGiftRecipients(twitchVodNormalizedFromDoc(doc));
  const sum = summarizeTwitchVodCapture(items);
  /** @type {string[]} */
  const keys = [];
  const seen = new Set();
  for (const it of items) {
    if (typeof it.authorKey === 'string' && it.authorKey && !seen.has(it.authorKey)) {
      seen.add(it.authorKey);
      keys.push(it.authorKey);
    }
  }
  const texts = items.filter((it) => String(it.bodyText || it.text || '').trim()).length;
  return {
    faces: sum.uniqueAuthors,
    texts,
    replies: sum.replyCount,
    likes: 0,
    gifts: sum.giftCount,
    authorKeys: keys,
    authorIds: keys.map((value) => ({ kind: 'h', value })),
  };
}



/**
 * Kick 録画の再生チャット本文から、既に見えている KICKs / ギフトサブを拾う。新しい通信はしない。
 * 公式のいいね・ハイプ・ブックマークは無い(missingConcept のまま)。
 * @param {unknown} raw
 * @returns {{ hasGift?: boolean, giftCount?: number, giftLabel?: string, giftAmount?: number }}
 */
export function kickVodSupportHintsFromText(raw) {
  const t0 = String(raw || '').replace(/\s+/g, ' ').trim();
  if (!t0) return {};
  const mass = t0.match(/\bis gifting (\d+) (?:Tier \d+ )?Subs?\b/i)
    || t0.match(/gifted (\d+) (?:Tier \d+ )?subs?\b/i)
    || t0.match(/(\d+)\s*件の(?:ギフト)?サブ/)
    || t0.match(/ギフトサブを(\d+)件/);
  if (mass) {
    const n = Number(mass[1]);
    return Number.isFinite(n) && n > 0 ? { hasGift: true, giftCount: n, giftLabel: 'ギフトサブ' } : {};
  }
  if (/\bgifted a (?:Tier \d+ )?sub\b/i.test(t0) || /サブスクギフトを贈りました/.test(t0) || /ギフトサブを贈りました/.test(t0)) {
    return { hasGift: true, giftCount: 1, giftLabel: 'ギフトサブ' };
  }
  const kicks = t0.match(/\b(\d+)\s*KICKs?\b/i) || t0.match(/KICKs?\s*[×x]?\s*(\d+)/i);
  if (kicks) {
    const n = Number(kicks[1]);
    if (Number.isFinite(n) && n > 0) return { hasGift: true, giftCount: 1, giftLabel: 'KICKs', giftAmount: n };
  }
  if (/\bsent a .+\b/i.test(t0) && /KICK/i.test(t0)) {
    return { hasGift: true, giftCount: 1, giftLabel: 'KICKs' };
  }
  return {};
}

/**
 * v0.1.2375: Kick 録画の種(kkVodCommentSeed.js・5 秒の窓ずつ読んだコメント)と DOM の行を、同じコメントを 2 回数えずに合わせる。
 *   同じコメント = 同じ人(slug)・同じ本文(空白を除く)・再生位置の秒の差が 2 秒以内。
 *   重なったら DOM の行を捨て、種の行に DOM の時刻の文字を覚えさせる(コメントの id = 人・時刻の文字・本文を DOM と同じにし、
 *   DOM が流れて消えたあとも同じ id のまま)。DOM の行に公式のコメント id は無い(実測)。
 * @param {{ id: string, name: string, text?: string, timeText?: string }[]} domRows
 * @param {readonly { commentId: string, userId?: string, slug: string, name: string, avatarUrl?: string, text: string, offsetSec: number, createdAtMs?: number, timeText?: string }[] | undefined} seedRows
 */
export function mergeKickVodSeedRows(domRows, seedRows) {
  if (!Array.isArray(seedRows) || !seedRows.length) return domRows;
  const norm = (/** @type {unknown} */ t) => String(t || '').replace(/\s+/g, '');
  /** @type {Map<string, any[]>} */
  const bySlugText = new Map();
  for (const r of seedRows) {
    if (!r || !r.slug) continue;
    const k = `${r.slug}|${norm(r.text)}`;
    const list = bySlugText.get(k);
    if (list) list.push(r); else bySlugText.set(k, [r]);
  }
  const rest = [];
  for (const d of domRows) {
    const slug = String(d.id || '').replace(/^kk:@/, '');
    const sec = replayOffsetSec(d.timeText);
    const cands = bySlugText.get(`${slug}|${norm(d.text)}`) || [];
    const hit = sec >= 0 ? cands.find((c) => Math.abs(Number(c.offsetSec) - sec) <= 2) : null;
    if (!hit) { rest.push(d); continue; }
    if (!hit.timeText && d.timeText) hit.timeText = d.timeText; // 種の行の id を DOM と同じ時刻の文字で固定する
  }
  const startMs = vodStartMsFromSeed(seedRows);
  const seed = seedRows.filter((r) => r && r.slug).map((r) => ({
    id: `kk:@${r.slug}`,
    commentId: r.commentId,
    name: r.name,
    avatarUrl: String(r.avatarUrl || ''),
    postedAtMs: 0,
    text: r.text,
    timeText: r.timeText || twitchVodOffsetText(r.offsetSec),
    writtenAtMs: Number(r.createdAtMs) || 0,
    ...(r.userId ? { userId: String(r.userId) } : {}),
    ...kickVodSupportHintsFromText(r.text),
  }));
  const all = [...seed, ...rest.map((d) => ({ ...d, writtenAtMs: writtenAtFromOffset(startMs, d.timeText) }))];
  const secOf = (/** @type {any} */ r) => { const v = replayOffsetSec(r.timeText); return v >= 0 ? v : Number.MAX_SAFE_INTEGER; };
  return all
    .map((r, i) => ({ r, i, sec: secOf(r) }))
    .sort((a, b) => a.sec - b.sec || a.i - b.i)
    .map((x, i) => ({ ...x.r, seq: i }));
}

/**
 * Kick 録画の Chat Replay(描かれた DOM)。人の区別はライブの Kick と同じ kk:@slug。
 * v0.1.2280: 計器の「画面」の数も一緒に返す。
 * v0.1.2375: 種(kkVodCommentSeed.js)の行も重ねずに足す(計器の「画面」の数は DOM の分だけ)。
 * @param {Document | null | undefined} doc
 * @param {Parameters<typeof mergeKickVodSeedRows>[1]} [seedRows]
 */
function readKickVodReplayChat(doc, seedRows) {
  /** @type {{ id: string, name: string, avatarUrl?: string, postedAtMs?: number, commentId?: string, seq?: number, text?: string, timeText?: string, replyTo?: string }[]} */
  const rows = [];
  if (!doc || typeof doc.querySelectorAll !== 'function') return { authors: mergeAuthors(mergeKickVodSeedRows(rows, seedRows)), pageSignals: pageSignalsOf(rows) };
  const items = doc.querySelectorAll('#chatroom-messages [data-index]');
  for (let i = 0; i < items.length; i += 1) {
    const userEl = items[i].querySelector('button[data-prevent-expand][title]');
    const name = text(userEl?.getAttribute?.('title') || userEl?.textContent);
    if (!name) continue;
    const slug = kickSlugOfName(name);
    const idx = Number(items[i].getAttribute?.('data-index'));
    const body = chatLineText(items[i]);
    const hints = kickVodSupportHintsFromText(body);
    rows.push({
      id: slug ? `kk:@${slug}` : `kk:${name}`,
      name,
      avatarUrl: '',
      postedAtMs: 0,
      seq: Number.isFinite(idx) ? idx : i,
      text: body,
      timeText: kickLineTime(items[i]),
      replyTo: kickReplyToName(items[i]),
      ...(hints.hasGift ? hints : {}),
    });
  }
  // Kick の再生チャットは下ほど新しい(実測)。計器は新しい順で数える
  return { authors: mergeAuthors(mergeKickVodSeedRows(rows, seedRows)), pageSignals: pageSignalsOf(rows.slice().reverse()) };
}

/** @param {Document | null | undefined} doc @param {string} [user] @param {Record<string, any>[]} [walkedRows] */
function readTwitcasting(doc, user, walkedRows) {
  /** @type {any} */
  const info = doc ? readTcPageInfo(doc, user || '') : { title: '', name: '', stats: {}, viewers: null };
  const parsed = doc ? parseTcMovieCommentDoc(doc) : { rows: [], empty: true };
  const domRows = parsed.rows && parsed.rows.length ? parsed.rows : parseTcPlayerCommentItems(doc);
  // v0.1.2331: 録画ページは公式のコメント欄に数件しか描かない。ページ自身の一覧をたどって読めた分(tcVodCommentWalk.js)を重ねずに足す
  const sourceRows = mergeTcVodRows(Array.isArray(walkedRows) ? walkedRows : [], domRows);
  const tcRows = sourceRows.map((row, i) => {
    const r = /** @type {any} */ (row);
    const screen = String(r?.author?.screenName || r?.author?.id || '').trim();
    const gift = r?.hasGift || r?.giftName ? {
      hasGift: true,
      giftName: String(r.giftName || ''),
      giftAmount: r.giftAmount,
      teaBomb: r.teaBomb === true,
      giftCount: 1,
    } : {}; // v0.1.2291: 履歴ページの行には画像の印が無いので、本文の文字ではアイテムにしない
    return {
      id: screen ? `tc:${screen}` : '',
      name: String(r?.author?.name || screen),
      avatarUrl: safeTcImageUrl(r?.author?.profileImage),
      postedAtMs: Number(r?.createdAt) || 0,
      commentId: r?.id != null ? String(r.id) : '',
      // v0.1.2280: 本文を捨てない(履歴の message・プレイヤーの .tw-comment-item-comment)
      text: String(r?.message || ''),
      // 一覧は上ほど新しい。プレイヤーの行にはコメント id が無いので、同じ人の本文が潰れないよう順番を持たせる(下ほど小さい)
      seq: sourceRows.length - i,
      ...gift,
    };
  });
  // mergeAuthors は「下ほど新しい」と見て本文を前に足すので、古い順にして渡す(同じ人の本文が新しい順になる)
  const authors = mergeAuthors(tcRows.slice().reverse());
  const title = text(info.title) || og(doc, 'og:title') || text(doc?.title);
  const viewCount = info.stats && Number.isFinite(Number(info.stats.totalViews)) ? Number(info.stats.totalViews) : null;
  const pageSignals = pageSignalsOf(tcRows);
  /** @type {Record<string, unknown>} */
  const facts = {};
  if (info.stats && Number.isFinite(Number(info.stats.commentTotal))) facts.commentTotal = Number(info.stats.commentTotal);
  if (pageSignals.gifts > 0) facts.gifts = pageSignals.gifts;
  // v0.1.2288: 数え方の決まり(お茶爆はアイテムの内訳・画面の一覧は一部なので 0 は「未取得」)は tcItemTally.js
  const tally = tcItemTally(tcRows, { complete: false });
  const supporterDoc = doc ? parseTcSupporterDoc(doc) : { rows: /** @type {any[]} */ ([]) };
  const supportersFromRank = Array.isArray(supporterDoc?.rows) ? supporterDoc.rows.length : 0;
  const tcFollow = !supportersFromRank && doc ? followerSampleFromTcDocument(doc) : null;
  const supporters = supportersFromRank || (tcFollow && Number.isFinite(tcFollow.count) ? tcFollow.count : 0);
  /** @type {Record<string, unknown>} */
  const extras = {};
  if (tally.items.state === 'ok') extras.items = tally.items.value;
  if (tally.teaBombs.state === 'ok') extras.teaBombs = tally.teaBombs.value;
  if (supporters) extras.supporters = supporters;
  if (info.stats && Number.isFinite(Number(info.stats.moviePoint))) extras.mp = Number(info.stats.moviePoint);
  if (Object.keys(extras).length) facts.extras = extras;
  return {
    title,
    ownerName: text(info.name),
    ...(info.iconUrl ? { ownerIconUrl: info.iconUrl } : {}),
    viewCount,
    // v0.1.2263: ページに出ているコメント総数(#comment-count)。無ければ出さない
    ...(Object.keys(facts).length ? { facts } : {}),
    authors,
    commentsFound: authors.length > 0,
    commentsVerified: true,
    // ツイキャスの一覧は上ほど新しい(実測)。その順のまま数える
    pageSignals,
    // メンバーシップ限定の録画(入会していないと一覧は空)。空の案内で本当の理由を言うため
    ...(tcMovieMembersOnly(doc) ? { access: /** @type {const} */ ('members') } : tcMoviePasscodeLocked(doc) ? { access: /** @type {const} */ ('passcode') } : {}),
  };
}

/**
 * v0.1.2263: TikTok の動画そのもののいいね(ページが既に持つ __UNIVERSAL_DATA_FOR_REHYDRATION__ の
 *   webapp.video-detail.itemInfo.itemStruct.stats.diggCount)。動画IDが合うときだけ。投稿者の合計(authorStats)は使わない。
 * @param {Document | null | undefined} doc
 * @param {string} videoId
 *   再生は playCount、シェアは shareCount。キーが無い・WAF で読めないときはフィールドを出さない(0 にしない=未計測)。
 * @returns {{ views?: number, likes?: number, commentTotal?: number, shares?: number }}
 */
export function tiktokVideoStatsFromDoc(doc, videoId) {
  try {
    const el = doc?.querySelector('script#__UNIVERSAL_DATA_FOR_REHYDRATION__');
    if (!el?.textContent) return {};
    const data = JSON.parse(el.textContent);
    const scope = data?.__DEFAULT_SCOPE__;
    // おすすめは最初の1本だけページの初期データにある(2026-12-24 本物のページで確認)
    const items = [scope?.['webapp.video-detail']?.itemInfo?.itemStruct, ...(scope?.['webapp.foryou.video']?.itemList || [])];
    const item = items.find((x) => x && videoId && String(x.id || '') === String(videoId));
    if (!item) return {};
    const st = item.stats && typeof item.stats === 'object' ? item.stats : {};
    /** @type {{ views?: number, likes?: number, commentTotal?: number, shares?: number, bookmarks?: number, followers?: number }} */
    const out = {};
    const views = videoMetricCount(st.playCount);
    if (views !== null) out.views = views;
    const likes = videoMetricCount(st.diggCount);
    if (likes !== null) out.likes = likes;
    const comments = videoMetricCount(st.commentCount);
    if (comments !== null) out.commentTotal = comments;
    const shares = videoMetricCount(st.shareCount);
    if (shares !== null) out.shares = shares;
    const bookmarks = videoMetricCount(st.collectCount);
    if (bookmarks !== null) out.bookmarks = bookmarks;
    const followers = videoMetricCount(item.authorStats?.followerCount);
    if (followers !== null) out.followers = followers;
    return out;
  } catch {
    return {};
  }
}

/**
 * ABEMA のページの題から、後ろの「 - 本編 (ニュース) | 無料動画・見逃し配信を見るなら | ABEMA」を外す。
 * h1 は話の題と番組名の間に区切りが無く、つながって読めるので使わない(2026-12-24 本物のページで確認)。
 * @param {string} title
 */
function abemaTitle(title) {
  return title.replace(/(\s+-\s+本編)?(\s+\([^()]*\))?\s+\|\s+無料動画.*$/, '').replace(/\s+\|\s+ABEMA$/, '');
}

/**
 * @param {Document | null | undefined} doc
 * @param {string} platform
 * @param {boolean} headOk ページの頭がこの録画のものか(headIsCurrent)
 */
function titleFromDoc(doc, platform, headOk) {
  // TikTok のおすすめは、ページの題が動画ごとに変わらない。画面に出ている説明文を使う
  if (platform === 'tiktok') {
    const desc = text(doc?.querySelector('[data-e2e="anchoring-description-layer"] [data-e2e="video-desc"]')?.textContent);
    if (desc) return desc.slice(0, 300);
    if (isTtFeedUrl(doc?.location?.href)) return '';
  }
  const ld = headOk ? jsonLdVideos(doc)[0] : null;
  // Twitch の録画は og:title が「Twitch」だけで、h1 は配信者の名前(2026-12-07 PC 実測)。題はタブの題から「 - Twitch」を外したもの
  if (platform === 'twitch') return text(ld?.name) || text(doc?.title).replace(/\s+-\s+Twitch$/, '');
  // Kick の og:title は「題 - <チャンネル> VOD on KICK」。末尾は名前の繰り返しなので外す
  const ogTitle = headOk ? og(doc, 'og:title').replace(/\s+-\s+\S+ VOD on KICK$/, '') : '';
  // JSON-LD は「番組名 - 話の題」と順が逆。ページの中で移ると消えるので、題の並びがそろうほうを先に使う
  if (platform === 'abema') return abemaTitle(ogTitle || text(doc?.title)) || text(ld?.name);
  return text(ld?.name) || ogTitle || text(doc?.querySelector('h1')?.textContent) || text(doc?.title);
}

/**
 * 録画の持ち主(名前・ID・顔)をページから読む。JSON-LD に作者が無い Twitch・Kick だけ(2026-12-07 PC 実測)。
 * 同じ href のリンクは横の「フォロー中」やおすすめにもあるので、置き場所かチャンネル名で絞る。
 * @param {Document | null | undefined} doc
 * @param {string} platform
 * @param {string} ownerId URL から分かる ID(Kick はチャンネル名・Twitch は空)
 * @returns {{ name: string, id: string, iconUrl: string }}
 */
function vodOwnerFromPage(doc, platform, ownerId) {
  const none = { name: '', id: '', iconUrl: '' };
  if (!doc) return none;
  try {
    if (platform === 'twitch') {
      const link = doc.querySelector('.channel-info-content a[href^="/"] img')?.closest('a');
      const id = String(link?.getAttribute('href') || '').replace(/^\//, '').split(/[/?#]/)[0];
      if (!/^[A-Za-z0-9_]{1,40}$/.test(id)) return none;
      const name = text(doc.querySelector('.channel-info-content h1')?.textContent) || id;
      const src = String(link?.querySelector('img')?.getAttribute('src') || '');
      return { name, id, iconUrl: /^https:\/\/static-cdn\.jtvnw\.net\//.test(src) ? src.slice(0, 500) : '' };
    }
    if (platform === 'kick') {
      if (!/^[A-Za-z0-9_-]{1,40}$/.test(ownerId)) return none;
      /** @type {string} */
      let name = '';
      for (const node of doc.querySelectorAll('script[type="application/ld+json"]')) {
        try {
          const raw = JSON.parse(node.textContent || 'null');
          const list = Array.isArray(raw) ? raw : Array.isArray(raw?.['@graph']) ? raw['@graph'] : raw ? [raw] : [];
          const person = list.find((/** @type {any} */ x) => x?.['@type'] === 'Person' && String(x?.['@id'] || '').startsWith(`https://kick.com/${ownerId}#`));
          if (person) name = text(person.name);
        } catch {
          /* 壊れた JSON-LD は飛ばす */
        }
        if (name) break;
      }
      const src = String(doc.querySelector(`a[href="/${ownerId}"] img`)?.getAttribute('src') || '');
      return { name, id: ownerId, iconUrl: /^https:\/\/files\.kick\.com\//.test(src) ? src.slice(0, 500) : '' };
    }
    if (platform === 'tiktok') {
      return { ...none, name: text(doc.querySelector('[data-cinema-mode-responsive-username] a[href^="/@"] p')?.textContent) };
    }
  } catch {
    /* 形が変わっていたら持ち主は出さない(ページのカードは題だけになる) */
  }
  return none;
}

/**
 * TikTok のコメント。curl は WAF に阻まれ、公開 HTML でのセレクタは未確認。
 * ページに既にある UNIVERSAL_DATA の comment 配列だけを、形が明らかなとき読む。
 * @param {Document | null | undefined} doc
 * @param {import('../tiktok/ttVodCommentFeed.js').TtVodRow[] | undefined} [seedRows] v0.1.2375: 一覧の口から読めたコメント
 */
function readTiktokUnverified(doc, seedRows) {
  /** @type {any} */
  let data = null;
  try {
    const el = doc?.querySelector('script#__UNIVERSAL_DATA_FOR_REHYDRATION__');
    if (el?.textContent) data = JSON.parse(el.textContent);
  } catch {
    data = null;
  }
  /** @type {{ id: string, name: string, avatarUrl?: string, postedAtMs?: number, commentId?: string, seq?: number, text?: string, timeText?: string }[]} */
  const rows = [];
  const walk = (/** @type {any} */ node, /** @type {number} */ depth) => {
    if (!node || depth > 8) return;
    if (Array.isArray(node)) {
      for (const item of node) walk(item, depth + 1);
      return;
    }
    if (typeof node !== 'object') return;
    const user = node.user || node.userInfo || node.author;
    const textVal = node.text || node.commentLanguage || node.content;
    const uid = user && (user.uid || user.id || user.uniqueId);
    const nick = user && (user.nickname || user.nickName || user.uniqueId);
    if (uid && (typeof textVal === 'string' || node.cid || node.commentId) && nick) {
      const unique = String(user.uniqueId || uid);
      // 2026-12-30: 数字だけのユーザー名の人は tt:@<ユーザー名> にする。tt:<数字> のままだと、uniqueId が無く uid がその数字の別人（id は tt:<uid>）と同じ id になり、mergeAuthors で1人にまとまる
      const ttNumericLogin = /^\d+$/.test(String(user.uniqueId || '').trim());
      // 2026-12-30: 一覧の口の行と同じく login と userId を付ける。付けないと、数字だけのユーザー名の行が uid の鍵 tt:<数字> で引かれ、同じ数字の uid の別人の人数が出る
      const ttUid = String(user.uid || user.id || '').trim();
      const ttUnique = String(user.uniqueId || '').trim();
      rows.push({
        id: ttNumericLogin ? `tt:@${unique}` : `tt:${unique}`,
        name: String(nick),
        ...(ttUid ? { userId: ttUid } : {}),
        ...(ttUnique ? { login: ttUnique } : {}),
        avatarUrl: safeTtImageUrl(user.avatarThumb || user.avatarMedium || user.avatarUrl || ''),
        postedAtMs: Number(node.createTime || node.createdAt) > 1e12
          ? Math.floor(Number(node.createTime || node.createdAt))
          : Number(node.createTime || node.createdAt) > 1e9
            ? Math.floor(Number(node.createTime || node.createdAt) * 1000)
            : 0,
        commentId: String(node.cid || node.commentId || ''),
      });
      return;
    }
    for (const key of Object.keys(node)) {
      if (/comment/i.test(key)) walk(node[key], depth + 1);
    }
  };
  if (data) walk(data, 0);
  // v0.1.2375: 一覧の口から読めたコメント(ttVodCommentFeed.js)。ページの HTML には 0 件のことが多い
  if (Array.isArray(seedRows)) {
    for (const r of seedRows) {
      const unique = String(r?.uniqueId || r?.uid || '').trim();
      if (!unique) continue;
      // 数字だけのユーザー名は tt:@<ユーザー名>。uid がその数字の別人（uniqueId 無し）とまとめない
      const seedNumericLogin = Boolean(r?.uniqueId) && /^\d+$/.test(String(r.uniqueId).trim());
      rows.push({
        id: seedNumericLogin ? `tt:@${unique}` : `tt:${unique}`,
        name: String(r.nickname || unique),
        avatarUrl: String(r.avatarUrl || ''),
        postedAtMs: Number(r.postedAtMs) > 0 ? Math.floor(Number(r.postedAtMs)) : 0,
        commentId: String(r.commentId || ''),
        text: String(r.text || ''),
        ...(r.uid ? { userId: String(r.uid) } : {}),
        ...(r.uniqueId ? { login: String(r.uniqueId) } : {}),
        ...(typeof r.followerCount === 'number' ? { followerCount: r.followerCount } : {}),
      });
    }
  }
  return mergeAuthors(rows);
}

/**
 * Instagram の投稿・リール。題も数もコメントも、ページが自分で受け取った分(igPostFeed.js)だけから。
 * @param {Document | null | undefined} doc
 * @param {string} code
 * @param {readonly import('../instagram/igParse.js').IgComment[]} rows
 * @param {import('../instagram/igParse.js').IgPost | null} post
 * @returns {VodDomRead}
 */
function readInstagramPost(doc, code, rows, post) {
  const mediaId = igMediaIdFromShortcode(code);
  const known = post?.mediaId === mediaId ? post : null;
  const usernameOf = new Map(rows.map((r) => [r.commentId, r.username]));
  const authors = mergeAuthors(rows.map((r) => ({
    id: `ig:${r.username}`,
    name: r.name || r.username,
    login: r.username,
    avatarUrl: r.avatarUrl,
    postedAtMs: r.postedAtMs,
    postedAtKnown: true,
    commentId: r.commentId,
    text: r.text,
    // 親の番号は、記録の行の番号(人の id + コメントの番号)にそろえる
    parentId: usernameOf.has(r.parentId) ? `ig:${usernameOf.get(r.parentId)}#c${r.parentId}` : '',
    likeCount: r.likeCount,
    replyCount: r.replyCount,
    verified: r.verified,
    isCreator: r.username === known?.username,
  })).sort((a, b) => a.postedAtMs - b.postedAtMs));
  const ownerName = known ? known.name || known.username : '';
  const caption = known?.caption || '';
  const emptyHint = known?.commentsOff ? '' : known?.comments === 0 ? VIDEO_GRID_EMPTY_HINT_POST : isIgReelsUrl(doc?.location?.href) ? VIDEO_GRID_EMPTY_HINT_SHORTS : '';
  return {
    title: safeSlice(text(caption.split('\n').find((l) => l.trim())), 120) || (ownerName ? `${ownerName}の投稿` : ''),
    ownerName,
    ...(known ? { ownerId: known.username, ownerIconUrl: known.avatarUrl } : {}),
    ...(caption ? { description: caption.slice(0, 1500) } : {}),
    viewCount: known?.views ?? null,
    authors,
    commentsFound: authors.length > 0,
    commentsVerified: authors.length > 0,
    ...(known ? { facts: { commentTotal: known.comments, likes: known.likes, shares: known.shares, reposts: known.reposts, fbComments: known.fbComments, publishDate: known.postedAtMs ? new Date(known.postedAtMs).toISOString() : '' } } : {}),
    ...(emptyHint ? { emptyHint } : {}),
  };
}

/**
 * @param {Document | null | undefined} doc
 * @param {{ platform?: string, ownerId?: string, videoId?: string, loadedHref?: string }} page loadedHref: この文書を読み込んだときの URL
 * @param {{ tcRows?: Record<string, any>[], twSeedRows?: { commentId?: string, login: string, displayName?: string, offsetSec: number, text: string }[], wwSeedRows?: Record<string, any>[], kkSeedRows?: Parameters<typeof mergeKickVodSeedRows>[1], ttSeedRows?: import('../tiktok/ttVodCommentFeed.js').TtVodRow[], mxRows?: import('../mixch/mxMovieCommentFeed.js').MxMovieRow[], pageInfo?: { title?: string, ownerId: string, ownerName: string, ownerIconUrl: string, views?: number | null, likes?: number, followers?: number, items?: number } | null, counts?: { views?: number | null, followers?: number | null } | null, commentTotal?: number | null, igRows?: import('../instagram/igParse.js').IgComment[], igPost?: import('../instagram/igParse.js').IgPost | null }} [extra] ツイキャス録画: ページ自身の一覧をたどって読めたコメント(新しいものが先頭)
 *   counts: ページと同じ口から読めた再生数・フォロワー数(Twitch・Kick の録画。ページの頭に数の印が無い)
 *   twSeedRows: v0.1.2365 Twitch 録画を開いた直後に読めた最初の 1 ページ(twVodCommentSeed.js)
 * @returns {VodDomRead}
 */
export function readVodWatchDom(doc, page, extra) {
  const platform = String(page?.platform || '');
  if (platform === 'twitcasting') {
    const read = readTwitcasting(doc, page?.ownerId, extra?.tcRows);
    const broadcasterCount = doc ? followerSampleFromTcDocument(doc) : null;
    return broadcasterCount ? { ...read, broadcasterCount } : read;
  }
  if (platform === 'instagram') return readInstagramPost(doc, String(page?.videoId || ''), extra?.igRows || [], extra?.igPost || null);
  const headOk = headIsCurrent(doc, page?.loadedHref);
  const ld = headOk ? jsonLdVideos(doc)[0] : null;
  const feed = platform === 'tiktok' && isTtFeedUrl(doc?.location?.href);
  const info = extra?.pageInfo;
  const pageOwner = info
    ? { name: info.ownerName, id: info.ownerId, iconUrl: info.ownerIconUrl }
    : vodOwnerFromPage(doc, platform, String(page?.ownerId || ''));
  const ownerName = text(ld?.author?.name) || pageOwner.name;
  const title = info?.title || titleFromDoc(doc, platform, headOk) || (feed && ownerName ? `${ownerName}の動画` : '');
  const ldImg = typeof ld?.author?.image === 'string'
    ? ld.author.image
    : (typeof ld?.author?.image?.url === 'string' ? ld.author.image.url : '');
  // 投稿者の顔は JSON-LD の作者画像だけ。ページ内の「最初の avatar 画像」は上の自分のアカウントや横のおすすめの顔を拾うので使わない
  const rawOwnerIcon = String(ldImg || pageOwner.iconUrl || '').trim();
  const ownerIconUrl = /^https:\/\//.test(rawOwnerIcon) ? rawOwnerIcon.slice(0, 2048) : '';
  const metaDesc = String(doc?.querySelector?.('meta[name="description"]')?.getAttribute?.('content') || '').trim();
  const rawDesc = String(ld?.description || (feed || !headOk ? '' : metaDesc) || '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
  const description = rawDesc ? rawDesc.slice(0, 1500) : '';
  let viewCount = info?.views ?? extra?.counts?.views ?? (ld ? viewCountFromLd(ld) : null);
  /** @type {VodDomRead['authors']} */
  let authors = [];
  let commentsVerified = false;
  /** @type {VodDomRead['facts'] | undefined} */
  let facts = extra?.commentTotal != null ? { commentTotal: extra.commentTotal } : undefined;
  /** @type {VodPageSignals | undefined} */
  let pageSignals;
  if (platform === 'tiktok') {
    authors = readTiktokUnverified(doc, extra?.ttSeedRows);
    commentsVerified = authors.length > 0;
    const st = tiktokVideoStatsFromDoc(doc, String(page?.videoId || ''));
    if (Object.keys(st).length) facts = st;
    if (st.views != null && viewCount == null) viewCount = st.views;
  } else if (platform === 'whowatch') {
    // v0.1.2366: 配信履歴は、開いたときに公開の API で 1 回読んだコメント(wwArchiveSeed.js)から。ログイン不要
    authors = readWhowatchArchiveSeed(extra?.wwSeedRows);
    commentsVerified = authors.length > 0;
  } else if (platform === 'abema') {
    // 一覧に並ぶ別の回の「○万視聴」を拾わないよう、題のすぐ下だけを見る
    const views = [...(doc?.querySelectorAll('.com-video-EpisodeTitleBlock__supplement-item') || [])].find((el) => /視聴$/.test(text(el.textContent)));
    viewCount ??= abViewCounterText(views?.textContent);
  } else if (platform === 'showroom' || platform === 'mixch') {
    // SHOWROOM と、ミクチャの配信アーカイブは、コメントを読む口が無い
    authors = mergeAuthors((extra?.mxRows || []).map((r) => ({ ...r, id: `mx:${r.userId}` })).reverse());
    commentsVerified = authors.length > 0;
  } else if (platform === 'twitch') {
    authors = readTwitchVodReplayChat(doc, extra?.twSeedRows);
    commentsVerified = true;
  } else if (platform === 'kick') {
    const kick = readKickVodReplayChat(doc, extra?.kkSeedRows);
    authors = kick.authors;
    pageSignals = kick.pageSignals;
    commentsVerified = authors.length > 0;
  }
  const broadcasterCount = doc ? followerSampleFromDom(doc, platform) : null;
  // 同じ口から読めた一の位までの数を、画面の縮めた数(「2.3万」)より先に使う
  const followers = info?.followers ?? extra?.counts?.followers ?? broadcasterCount?.count;
  if (followers != null) facts = { ...(facts || {}), followers };
  if (info?.likes != null) facts = { ...(facts || {}), likes: info.likes };
  if (info?.items != null) facts = { ...(facts || {}), items: info.items };
  // ABEMA の実測 HTML（2026-11-26・未ログイン）にはコメント投稿者が無かった。
  return {
    title,
    ownerName,
    ...(pageOwner.id ? { ownerId: pageOwner.id } : {}),
    ...(ownerIconUrl ? { ownerIconUrl } : {}),
    ...(broadcasterCount && followers === broadcasterCount.count ? { broadcasterCount } : {}),
    ...(description ? { description } : {}),
    viewCount,
    authors,
    commentsFound: authors.length > 0,
    commentsVerified,
    ...(facts ? { facts } : {}),
    ...(pageSignals ? { pageSignals } : {}),
  };
}
