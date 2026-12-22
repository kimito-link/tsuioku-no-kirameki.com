/**
 * ndgrLiveFollow.js — NDGR(ニコ生の新しいコメント配信)を「いま」から前へ追う純粋部品。
 *
 * ■ なぜ ndgrForwardCrawl.js とは別に置くか(2026-10-28 実測)
 *   ndgrForwardCrawl は view の応答を「URI らしい文字列」と「最初に見つけた数値」で推測して読む。
 *   りんくの PC で人気の配信を3分追うと、view 91回に対して segment 4本・12バイトしか取れず、
 *   コメントは0件だった(テストの模型が公開の型と違っていた=segment の URI の番号・next の形)。
 *   ここは公開の型(n-air-app/nicolive-comment-protobuf)どおりに番号で読む。同じ配信で
 *   view 8回・segment 14本・コメント 459件・429/403 なしを確かめた
 *   (/mnt/project-files/smartphone/plan-6-no-extension.md ③)。
 *
 *   ChunkedEntry  { segment=1 MessageSegment, backward=2, previous=3 MessageSegment, next=4 ReadyForNext }
 *   MessageSegment { from=1 Timestamp, until=2 Timestamp, uri=3 string }
 *   ReadyForNext  { at=1 int64(秒) }
 *   segment の中身 = 長さつき ChunkedMessage の並び。ChunkedMessage { meta=1 { id=1, at=2 Timestamp }, message=2 }
 *
 * ■ I/O は注入(fetchBytes / sleep / now / signal)。fetch も window も書かない。
 *   iPhone アプリでは fetchBytes に CapacitorHttp を渡す(ニコニコはアプリの Origin に CORS を許さないため)。
 *
 * ■ 秘密を出さない: viewUri・segment の URI は戻り値にもログにも出さない(nicoliveGuest.js と同じ約束)。
 *
 * @module lib/ndgrLiveFollow
 */

import { pbForEach, decodeChunkedMessage } from './ndgrDecode.js';
import { splitLengthDelimitedMessagesWithTail } from './lengthDelimitedStream.js';

/**
 * @typedef {{ name: string, itemName: string, point: number|null, atMs: number, userId?: string, itemId?: string, messageId?: string }} NdgrGiftRow
 */

/** 同時に読む segment の上限(1本は約16秒の窓。普段は1〜2本しか重ならない)。 */
export const NDGR_FOLLOW_MAX_INFLIGHT = 3;
/** view に next が無かったとき・失敗したときに待つ時間。 */
export const NDGR_FOLLOW_RETRY_MS = 2000;
/** 429/403 のときに待つ時間(回数制限に当たったら間を空ける)。 */
export const NDGR_FOLLOW_LIMITED_MS = 10_000;
/** 続けて失敗したらあきらめる回数。 */
export const NDGR_FOLLOW_MAX_FAILS = 5;
/** 開いたときに読む、少し前の segment の数(新しい方から)。 */
export const NDGR_FOLLOW_PAST_MAX = 9;
/**
 * 少し前の分を、いまの next から何秒戻って読み始めるか。
 *   at=now の応答には next しか入っていない(過去は載らない)。戻した時刻の view は、もう閉じた区切りなのですぐ返る。
 */
export const NDGR_FOLLOW_PAST_LAG_SEC = 40;
/** 戻した時刻から、いままで辿る view の数の上限。 */
const PAST_VIEWS_MAX = 5;
/** 覚えておく segment の数(同じ segment を2回読まない)。 */
const SEEN_MAX = 200;

/**
 * Timestamp { seconds=1, nanos=2 } を ms に。
 * @param {Uint8Array} b
 * @param {number} s
 * @param {number} e
 * @returns {number}
 */
function timestampMs(b, s, e) {
  let sec = 0;
  let ns = 0;
  pbForEach(b, s, e, (fn, wt, val) => {
    if (wt !== 0) return;
    if (fn === 1) sec = Number(val) || 0;
    if (fn === 2) ns = Number(val) || 0;
  });
  return sec * 1000 + Math.floor(ns / 1e6);
}

/**
 * view の1区切り(ChunkedEntry)を読む。
 * @param {Uint8Array} f 長さを外した1区切り
 * @returns {{ kind: ''|'segment'|'previous'|'backward'|'next', uri: string, untilMs: number, at: number }}
 */
export function readNdgrViewEntry(f) {
  /** @type {{ kind: ''|'segment'|'previous'|'backward'|'next', uri: string, untilMs: number, at: number }} */
  const out = { kind: '', uri: '', untilMs: 0, at: 0 };
  pbForEach(f, 0, f.length, (fn, wt, _v, s, e) => {
    if (wt !== 2) return;
    if (fn === 1 || fn === 3) {
      out.kind = fn === 1 ? 'segment' : 'previous';
      pbForEach(f, s, e, (gn, gw, _gv, gs, ge) => {
        if (gw !== 2) return;
        if (gn === 2) out.untilMs = timestampMs(f, gs, ge);
        if (gn === 3) out.uri = new TextDecoder().decode(f.subarray(gs, ge));
      });
    } else if (fn === 2) {
      out.kind = 'backward';
    } else if (fn === 4) {
      out.kind = 'next';
      pbForEach(f, s, e, (gn, gw, gv) => {
        if (gn === 1 && gw === 0) out.at = Number(gv) || 0;
      });
    }
  });
  if (out.uri && !/^https?:\/\//.test(out.uri)) out.uri = '';
  return out;
}

/**
 * view の応答(長さつき ChunkedEntry の並び)を丸ごと読む(2026-10-31・ndgrForwardCrawl 用)。
 *   ndgrForwardCrawl は decodeChunkedEntry で「URI らしい文字列」と「最初の数値」を推測していて、
 *   実データでは next を取り違えコメントが0件だった。公開の型どおりに読んだものを同じ形で返す。
 * @param {Uint8Array} bytes
 * @returns {{ segmentUris: string[], previousUris: string[], nextAt: number|null }}
 */
export function readNdgrViewNav(bytes) {
  /** @type {{ segmentUris: string[], previousUris: string[], nextAt: number|null }} */
  const nav = { segmentUris: [], previousUris: [], nextAt: null };
  for (const fr of splitLengthDelimitedMessagesWithTail(bytes).frames) {
    let ent;
    try {
      ent = readNdgrViewEntry(fr);
    } catch {
      continue;
    }
    if (ent.kind === 'next' && ent.at > 0) nav.nextAt = ent.at;
    else if (ent.kind === 'segment' && ent.uri) nav.segmentUris.push(ent.uri);
    else if (ent.kind === 'previous' && ent.uri) nav.previousUris.push(ent.uri);
  }
  return nav;
}

/**
 * ChunkedMessage の meta.at(コメントが付いた時刻・ms)。無ければ 0。
 * @param {Uint8Array} f
 * @returns {number}
 */
export function ndgrMessageAtMs(f) {
  let at = 0;
  pbForEach(f, 0, f.length, (fn, wt, _v, s, e) => {
    if (fn !== 1 || wt !== 2) return;
    pbForEach(f, s, e, (gn, gw, _gv, gs, ge) => {
      if (gn === 2 && gw === 2) at = timestampMs(f, gs, ge);
    });
  });
  return at;
}

/**
 * コメントした人の ID。数値 ID(rawUserId)を先に、無ければ匿名の ID(hashedUserId・ID の形のものだけ)。
 * @param {{ rawUserId: number|null, hashedUserId: string }} c
 * @returns {string} 分からなければ ''
 */
export function chatUserId(c) {
  if (typeof c.rawUserId === 'number' && c.rawUserId > 0) return String(c.rawUserId);
  const h = String(c.hashedUserId || '').trim();
  return /^[a-zA-Z0-9_:-]{8,}$/.test(h) ? h : '';
}

/**
 * segment の中身からコメントを取り出す(壊れた区切りは捨てて残りを読む)。
 * @param {Uint8Array} bytes
 * @returns {{ no: string, text: string, name: string, userId: string, atMs: number }[]}
 */
export function ndgrCommentsFromSegment(bytes) {
  /** @type {{ no: string, text: string, name: string, userId: string, atMs: number }[]} */
  const rows = [];
  for (const fr of splitLengthDelimitedMessagesWithTail(bytes).frames) {
    let chats;
    try {
      chats = decodeChunkedMessage(fr).chats;
    } catch {
      continue;
    }
    if (!chats.length) continue;
    const atMs = ndgrMessageAtMs(fr);
    for (const c of chats) {
      const text = String(c.content || '').trim();
      if (!text) continue;
      rows.push({ no: c.no == null ? '' : String(c.no), text, name: String(c.name || ''), userId: chatUserId(c), atMs });
    }
  }
  return rows;
}

/**
 * segment の中身からギフトだけを取り出す(Gift の型どおり。名前もアイテム名も pt も無い壊れた1件は捨てる)。
 *   #1334: NDGR は1回の投げごとに「アイテム無しの1件」と「アイテム付きの1件」を送る。ここでは両方そのまま返し、
 *   1回=1行にするのは画面側(giftItemlessCollapse.takeDirectGiftRows)。組にする決まりに送り主の番号・
 *   アイテムIDを使うので、それも返す。匿名の人のアイテム無しの1件(名前も空)も pt があれば返す
 *   (片割れが来なければ、それが1回のギフト)。
 * @param {Uint8Array} bytes
 * @returns {NdgrGiftRow[]}
 */
export function ndgrGiftsFromSegment(bytes) {
  /** @type {NdgrGiftRow[]} */
  const rows = [];
  for (const fr of splitLengthDelimitedMessagesWithTail(bytes).frames) {
    let gifts;
    try {
      gifts = decodeChunkedMessage(fr).gifts;
    } catch {
      continue;
    }
    if (!gifts.length) continue;
    const atMs = ndgrMessageAtMs(fr);
    for (const g of gifts) {
      const itemName = String(g.itemName || '').trim();
      const name = String(g.advertiserName || '').trim();
      const point = typeof g.point === 'number' && Number.isFinite(g.point) ? g.point : null;
      if (!itemName && !name && !(point != null && point > 0)) continue;
      const userId = String(g.advertiserUserId || '').trim();
      const itemId = String(g.itemId || '').trim();
      const messageId = String(g.messageId || '').trim();
      rows.push({ name, itemName, point, atMs, ...(userId ? { userId } : {}), ...(itemId ? { itemId } : {}), ...(messageId ? { messageId } : {}) });
    }
  }
  return rows;
}

/**
 * @param {string} viewUri
 * @param {string|number} at
 */
function viewAt(viewUri, at) {
  return `${viewUri}${viewUri.includes('?') ? '&' : '?'}at=${encodeURIComponent(String(at))}`;
}

/**
 * view を next.at で辿り、新しい segment を読んでコメントを渡し続ける。止まるまで resolve しない。
 *   onPast があれば、少し前の分も同時に読んで別に渡す(読み上げや吹き出しに混ぜないため)。
 *
 * @param {{
 *   viewUri: string,
 *   fetchBytes: (url: string) => Promise<{ status: number, bytes: Uint8Array }>,
 *   onComments: (rows: { no: string, text: string, name: string, userId: string, atMs: number }[]) => void,
 *   onGifts?: (rows: NdgrGiftRow[]) => void,
 *   onPast?: (past: { comments: ReturnType<typeof ndgrCommentsFromSegment>, gifts: NdgrGiftRow[] }) => void,
 *   signal?: AbortSignal,
 *   sleep?: (ms: number) => Promise<void>
 * }} opts
 * @returns {Promise<'aborted'|'too_many_errors'|'no_view'>}
 */
export async function followNdgrLive(opts) {
  const viewUri = String(opts?.viewUri || '');
  const fetchBytes = opts?.fetchBytes;
  if (!viewUri || typeof fetchBytes !== 'function') return 'no_view';
  const sleep = opts.sleep || ((/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms)));
  const signal = opts.signal;
  const stopped = () => Boolean(signal && signal.aborted);
  const seen = new Set();
  /** @type {Set<Promise<void>>} */
  const inflight = new Set();
  let fails = 0;

  const readSegment = async (/** @type {string} */ uri) => {
    try {
      const r = await fetchBytes(uri);
      if (stopped() || r.status !== 200 || !r.bytes?.length) return;
      const rows = ndgrCommentsFromSegment(r.bytes);
      if (rows.length) opts.onComments(rows);
      if (typeof opts.onGifts === 'function') {
        const gifts = ndgrGiftsFromSegment(r.bytes);
        if (gifts.length) opts.onGifts(gifts);
      }
    } catch {
      /* 1本読めなくても追うのは止めない */
    }
  };

  /** @param {number} until いまの next(秒) */
  const readPast = async (until) => {
    /** @type {string[]} 古→新 */
    const uris = [];
    let at = until - NDGR_FOLLOW_PAST_LAG_SEC;
    for (let i = 0; i < PAST_VIEWS_MAX && at < until && !stopped(); i += 1) {
      const r = await fetchBytes(viewAt(viewUri, at)).catch(() => ({ status: 0, bytes: new Uint8Array() }));
      if (r.status !== 200) break;
      const nav = readNdgrViewNav(r.bytes);
      uris.push(...nav.previousUris, ...nav.segmentUris);
      if (nav.nextAt == null || nav.nextAt <= at) break;
      at = nav.nextAt;
    }
    const rest = [...new Set(uris)].slice(-NDGR_FOLLOW_PAST_MAX);
    while (rest.length && !stopped()) {
      await Promise.all(rest.splice(-NDGR_FOLLOW_MAX_INFLIGHT).map(async (uri) => {
        try {
          const r = await fetchBytes(uri);
          if (stopped() || r.status !== 200 || !r.bytes?.length) return;
          opts.onPast?.({ comments: ndgrCommentsFromSegment(r.bytes), gifts: ndgrGiftsFromSegment(r.bytes) });
        } catch {
          /* 少し前の1本が読めなくても、新しい方は流れる */
        }
      }));
    }
  };

  /** @type {string|number} */
  let at = 'now';
  while (!stopped()) {
    /** @type {{ status: number, bytes: Uint8Array }} */
    let r;
    try {
      r = await fetchBytes(viewAt(viewUri, at));
    } catch {
      r = { status: 0, bytes: new Uint8Array() };
    }
    if (stopped()) break;
    if (r.status === 429 || r.status === 403) {
      fails += 1;
      if (fails >= NDGR_FOLLOW_MAX_FAILS) return 'too_many_errors';
      await sleep(NDGR_FOLLOW_LIMITED_MS);
      continue;
    }
    if (r.status !== 200 || !r.bytes?.length) {
      fails += 1;
      if (fails >= NDGR_FOLLOW_MAX_FAILS) return 'too_many_errors';
      await sleep(NDGR_FOLLOW_RETRY_MS);
      continue;
    }
    fails = 0;
    let nextAt = 0;
    for (const fr of splitLengthDelimitedMessagesWithTail(r.bytes).frames) {
      const ent = readNdgrViewEntry(fr);
      if (ent.kind === 'next' && ent.at > 0) nextAt = ent.at;
      // previous(直近の過去)は readPast だけが読む=開いた時点より前のコメントを読み上げに混ぜない。
      if (ent.kind !== 'segment' || !ent.uri || seen.has(ent.uri)) continue;
      seen.add(ent.uri);
      if (seen.size > SEEN_MAX) seen.delete(seen.values().next().value);
      while (inflight.size >= NDGR_FOLLOW_MAX_INFLIGHT) await Promise.race(inflight);
      const p = readSegment(ent.uri).finally(() => inflight.delete(p));
      inflight.add(p);
    }
    if (at === 'now' && nextAt > 0 && opts.onPast) void readPast(nextAt);
    if (nextAt > 0) at = nextAt;
    else await sleep(NDGR_FOLLOW_RETRY_MS);
  }
  return 'aborted';
}
