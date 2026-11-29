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
import { parseTcMovieCommentDoc, readTcPageInfo } from '../twitcasting/tcPageInfo.js';
import { safeTcImageUrl } from '../twitcasting/tcParse.js';
import { safeTtImageUrl } from '../tiktok/ttParse.js';
import { kickSlugOfName } from '../kick/kickChatParse.js';
import { vodHandleOfId } from './vodHandle.js';
import { normalizeTwitchVodComment, summarizeTwitchVodCapture } from '../twitchVodReplayParser.js';

/**
 * @typedef {{
 *   title: string,
 *   ownerName: string,
 *   viewCount: number | null,
 *   authors: { id: string, name: string, avatarUrl: string, postedAtMs: number, commentCount: number, commentId?: string }[],
 *   commentsFound: boolean,
 *   commentsVerified: boolean,
 *   facts?: { commentTotal?: unknown, publishDate?: unknown, length?: unknown, likes?: unknown },
 *   pageSignals?: VodPageSignals,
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
  for (const r of list) {
    if (text(r?.text)) texts += 1;
    if (text(r?.replyTo || r?.replyToName || r?.replyToAuthor)) replies += 1;
    const h = vodHandleOfId(r?.id);
    if (h && !seen.has(h)) {
      seen.add(h);
      authorIds.push({ kind: 'h', value: h });
    }
  }
  // 顔は人の数(同じ人の2件目は数えない)。ハンドルの無い人は id で数える
  const people = new Set(list.map((r) => String(r?.id || '').trim()).filter(Boolean));
  return { faces: people.size, texts, replies, likes: 0, gifts: 0, authorIds };
}

/** @param {Document | null | undefined} doc @param {string} prop */
function og(doc, prop) {
  try {
    return text(doc?.querySelector(`meta[property="${prop}"]`)?.getAttribute('content'));
  } catch {
    return '';
  }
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
 *   hasGift?: boolean, paid?: boolean, giftName?: string, giftLabel?: string, giftAmount?: number | null, amount?: number,
 * }[]} rows
 */
function mergeAuthors(rows) {
  /** @type {Map<string, { id: string, name: string, avatarUrl: string, postedAtMs: number, commentCount: number, commentId?: string, seq: number, off: number, giftCount?: number, comments?: { id: string, text: string, timeText: string, replyToName?: string, paid?: boolean, giftName?: string, amount?: number }[] }>} */
  const byId = new Map();
  for (const row of rows) {
    const id = String(row.id || '').trim();
    if (!id) continue;
    const cur = byId.get(id);
    const at = Number(row.postedAtMs) > 0 ? Math.floor(Number(row.postedAtMs)) : 0;
    const seq = Number.isFinite(Number(row.seq)) ? Number(row.seq) : -1;
    const body = text(row.text).slice(0, 600);
    const replyToName = text(row.replyToName || row.replyToAuthor || row.replyTo).slice(0, 80);
    const cid = String(row.commentId || '').trim();
    const comment = body ? {
      id: cid ? `${id}#c${cid}` : `${id}#${seq}`,
      text: body,
      timeText: text(row.timeText).slice(0, 20),
      ...(replyToName ? { replyToName } : {}),
      ...(row.hasGift || row.paid || row.giftName ? {
        paid: true,
        giftName: text(row.giftName || row.giftLabel).slice(0, 40),
        amount: Number(row.giftAmount || row.amount) > 0 ? Number(row.giftAmount || row.amount) : 0,
      } : {}),
    } : null;
    const off = replayOffsetSec(row.timeText);
    if (!cur) {
      byId.set(id, {
        id,
        name: text(row.name).slice(0, 80) || id,
        avatarUrl: String(row.avatarUrl || '').trim(),
        postedAtMs: at,
        commentCount: 1,
        commentId: row.commentId ? String(row.commentId) : undefined,
        seq,
        off,
        giftCount: comment && comment.paid ? 1 : 0,
        ...(comment ? { comments: [comment] } : {}),
      });
      continue;
    }
    cur.commentCount += 1;
    if (comment && comment.paid) cur.giftCount = (Number(cur.giftCount) || 0) + 1;
    if (seq > cur.seq) cur.seq = seq;
    if (off > cur.off) cur.off = off;
    // 新しい順(DOM の下ほど新しいので先頭に足す)
    if (comment) cur.comments = [comment, ...(cur.comments || [])].slice(0, 8);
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
    rows.push({
      id: String(el.getAttribute?.('data-comment-id') || ''),
      author: {
        screenName: screen,
        name: text(nameA?.textContent) || screen,
        profileImage: img,
      },
      createdAt,
      // v0.1.2280: 本文(実測 .tw-comment-item-comment > span・2026-11-29 movie-843232645)。会場の席・気持ちの色はこれで出る
      message: text(el.querySelector('.tw-comment-item-comment')?.textContent).slice(0, 600),
    });
  }
  return rows;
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
 * @param {number} seq
 */
function twitchVodRawFromEl(el, seq) {
  const userEl = el.querySelector('.chat-author__display-name, [data-a-target="chat-message-username"]');
  const login = String(userEl?.getAttribute?.('data-a-user') || '').trim();
  const name = text(userEl?.textContent);
  const body = chatLineText(el);
  const timeText = vodLineTime(el);
  const hints = twitchVodSupportHintsFromText(body);
  const replyToAuthor = twitchVodExplicitReplyFromEl(el);
  return {
    id: `${login || name || 'anon'}#${seq}`,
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
 * Twitch 録画の再生チャット。顔画像は実測 DOM に無く、バッジ画像だけがある。
 *   時刻・返信・ギフトの形は twitchVodReplayParser.js(Muse 純関数)に任せる。
 * @param {Document | null | undefined} doc
 */
function readTwitchVodReplayChat(doc) {
  const normalized = twitchVodNormalizedFromDoc(doc);
  /** @type {{ id: string, name: string, avatarUrl?: string, postedAtMs?: number, commentId?: string, seq?: number, text?: string, timeText?: string, replyToAuthor?: string, hasGift?: boolean, giftLabel?: string, giftAmount?: number | null }[]} */
  const rows = normalized.map((it, i) => ({
    id: it.authorKey || `tw:${it.author || i}`,
    name: it.author || it.authorKey || '',
    avatarUrl: '',
    postedAtMs: 0,
    commentId: it.id,
    seq: i,
    text: it.bodyText || it.text,
    timeText: it.offsetText || '',
    replyToAuthor: it.replyToAuthor || '',
    hasGift: it.hasGift === true,
    giftLabel: it.giftLabel || '',
    giftAmount: it.giftAmount,
  }));
  return mergeAuthors(rows);
}

/**
 * 画面に出ている Twitch 録画チャットの件数(顔・本文・返信・ギフト)。いいねは無いので 0。
 * @param {Document | null | undefined} doc
 */
export function countTwitchVodPageSignals(doc) {
  const items = twitchVodNormalizedFromDoc(doc);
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
 * Kick 録画の Chat Replay(描かれた DOM)。人の区別はライブの Kick と同じ kk:@slug。
 * v0.1.2280: 計器の「画面」の数も一緒に返す。
 * @param {Document | null | undefined} doc
 */
function readKickVodReplayChat(doc) {
  /** @type {{ id: string, name: string, avatarUrl?: string, postedAtMs?: number, commentId?: string, seq?: number, text?: string, timeText?: string, replyTo?: string }[]} */
  const rows = [];
  if (!doc || typeof doc.querySelectorAll !== 'function') return { authors: mergeAuthors(rows), pageSignals: pageSignalsOf(rows) };
  const items = doc.querySelectorAll('#chatroom-messages [data-index]');
  for (let i = 0; i < items.length; i += 1) {
    const userEl = items[i].querySelector('button[data-prevent-expand][title]');
    const name = text(userEl?.getAttribute?.('title') || userEl?.textContent);
    if (!name) continue;
    const slug = kickSlugOfName(name);
    const idx = Number(items[i].getAttribute?.('data-index'));
    rows.push({ id: slug ? `kk:@${slug}` : `kk:${name}`, name, avatarUrl: '', postedAtMs: 0, seq: Number.isFinite(idx) ? idx : i, text: chatLineText(items[i]), timeText: kickLineTime(items[i]), replyTo: kickReplyToName(items[i]) });
  }
  // Kick の再生チャットは下ほど新しい(実測)。計器は新しい順で数える
  return { authors: mergeAuthors(rows), pageSignals: pageSignalsOf(rows.slice().reverse()) };
}

/** @param {Document | null | undefined} doc @param {string} [user] */
function readTwitcasting(doc, user) {
  /** @type {any} */
  const info = doc ? readTcPageInfo(doc, user || '') : { title: '', name: '', stats: {}, viewers: null };
  const parsed = doc ? parseTcMovieCommentDoc(doc) : { rows: [], empty: true };
  const sourceRows = parsed.rows && parsed.rows.length ? parsed.rows : parseTcPlayerCommentItems(doc);
  const tcRows = sourceRows.map((row, i) => {
    const screen = String(row?.author?.screenName || row?.author?.id || '').trim();
    return {
      id: screen ? `tc:${screen}` : '',
      name: String(row?.author?.name || screen),
      avatarUrl: safeTcImageUrl(row?.author?.profileImage),
      postedAtMs: Number(row?.createdAt) || 0,
      commentId: row?.id != null ? String(row.id) : '',
      // v0.1.2280: 本文を捨てない(履歴の message・プレイヤーの .tw-comment-item-comment)
      text: String(row?.message || ''),
      // 一覧は上ほど新しい。プレイヤーの行にはコメント id が無いので、同じ人の本文が潰れないよう順番を持たせる(下ほど小さい)
      seq: sourceRows.length - i,
    };
  });
  // mergeAuthors は「下ほど新しい」と見て本文を前に足すので、古い順にして渡す(同じ人の本文が新しい順になる)
  const authors = mergeAuthors(tcRows.slice().reverse());
  const title = text(info.title) || og(doc, 'og:title') || text(doc?.title);
  const viewCount = info.stats && Number.isFinite(Number(info.stats.totalViews)) ? Number(info.stats.totalViews) : null;
  return {
    title,
    ownerName: text(info.name),
    viewCount,
    // v0.1.2263: ページに出ているコメント総数(#comment-count)。無ければ出さない
    ...(info.stats && Number.isFinite(Number(info.stats.commentTotal)) ? { facts: { commentTotal: Number(info.stats.commentTotal) } } : {}),
    authors,
    commentsFound: authors.length > 0,
    commentsVerified: true,
    // ツイキャスの一覧は上ほど新しい(実測)。その順のまま数える
    pageSignals: pageSignalsOf(tcRows),
  };
}

/**
 * v0.1.2263: TikTok の動画そのもののいいね(ページが既に持つ __UNIVERSAL_DATA_FOR_REHYDRATION__ の
 *   webapp.video-detail.itemInfo.itemStruct.stats.diggCount)。動画IDが合うときだけ。投稿者の合計(authorStats)は使わない。
 * @param {Document | null | undefined} doc
 * @param {string} videoId
 * @returns {{ likes?: number, commentTotal?: number }}
 */
export function tiktokVideoStatsFromDoc(doc, videoId) {
  try {
    const el = doc?.querySelector('script#__UNIVERSAL_DATA_FOR_REHYDRATION__');
    if (!el?.textContent) return {};
    const data = JSON.parse(el.textContent);
    const item = data?.__DEFAULT_SCOPE__?.['webapp.video-detail']?.itemInfo?.itemStruct;
    if (!item || !videoId || String(item.id || '') !== String(videoId)) return {};
    const out = {};
    const likes = videoMetricCount(item.stats?.diggCount);
    if (likes !== null) out.likes = likes;
    const comments = videoMetricCount(item.stats?.commentCount);
    if (comments !== null) out.commentTotal = comments;
    return out;
  } catch {
    return {};
  }
}

/** @param {Document | null | undefined} doc */
function titleFromDoc(doc) {
  const ld = jsonLdVideos(doc)[0];
  return text(ld?.name) || og(doc, 'og:title') || text(doc?.querySelector('h1')?.textContent) || text(doc?.title);
}

/**
 * TikTok のコメント。curl は WAF に阻まれ、公開 HTML でのセレクタは未確認。
 * ページに既にある UNIVERSAL_DATA の comment 配列だけを、形が明らかなとき読む。
 * @param {Document | null | undefined} doc
 */
function readTiktokUnverified(doc) {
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
      rows.push({
        id: `tt:${unique}`,
        name: String(nick),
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
  return mergeAuthors(rows);
}

/**
 * @param {Document | null | undefined} doc
 * @param {{ platform?: string, ownerId?: string, videoId?: string }} page
 * @returns {VodDomRead}
 */
export function readVodWatchDom(doc, page) {
  const platform = String(page?.platform || '');
  if (platform === 'twitcasting') return readTwitcasting(doc, page?.ownerId);
  const ld = jsonLdVideos(doc)[0];
  const title = titleFromDoc(doc);
  const ownerName = text(ld?.author?.name) || '';
  const viewCount = ld ? viewCountFromLd(ld) : null;
  /** @type {VodDomRead['authors']} */
  let authors = [];
  let commentsVerified = false;
  /** @type {VodDomRead['facts'] | undefined} */
  let facts;
  /** @type {VodPageSignals | undefined} */
  let pageSignals;
  if (platform === 'tiktok') {
    authors = readTiktokUnverified(doc);
    const st = tiktokVideoStatsFromDoc(doc, String(page?.videoId || ''));
    if (Object.keys(st).length) facts = st;
  } else if (platform === 'twitch') {
    authors = readTwitchVodReplayChat(doc);
    commentsVerified = true;
  } else if (platform === 'kick') {
    const kick = readKickVodReplayChat(doc);
    authors = kick.authors;
    pageSignals = kick.pageSignals;
    commentsVerified = authors.length > 0;
  }
  // ABEMA の実測 HTML（2026-11-26・未ログイン）にはコメント投稿者が無かった。
  return {
    title,
    ownerName,
    viewCount,
    authors,
    commentsFound: authors.length > 0,
    commentsVerified,
    ...(facts ? { facts } : {}),
    ...(pageSignals ? { pageSignals } : {}),
  };
}
