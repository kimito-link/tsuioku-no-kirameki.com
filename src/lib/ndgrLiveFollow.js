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
/**
 * onPast があるとき、at=now が返す next から何秒戻って追い始めるか。
 *   at=now の応答には next しか入っていない(過去は載らない)。過ぎた時刻の view はすぐ返り、これからの時刻の view は
 *   区切りまで最長約16秒待つ(2026-12-22 実測)。戻って1本で辿れば、待たずに過去が出て、同じ segment も2回読まない。
 */
export const NDGR_FOLLOW_PAST_LAG_SEC = 104;
/** 1つの segment の長さ。next からこれだけ戻った時刻より前のコメントを「開く前」とする(端末の時計に頼らない)。 */
const SEGMENT_SEC = 16;
/**
 * 次の view を、next から何秒手前で頼むか(= 最後の segment の真ん中)。
 *   view の応答には segment が2本(計32秒ぶん)入り、2本目の半ばまで返らない。next どおりに頼むと1本目を知るのが
 *   終わったあとになり、8秒と24秒の交互に届く(2026-12-22 実測)。1本ずつ重ねて頼めば、どの segment も終わる前に
 *   読みに行けて、約16秒ごとに届く。重なった segment は seen が1回にする。
 */
const VIEW_OVERLAP_SEC = SEGMENT_SEC / 2;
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
 * view を next.at の少し手前で重ねながら辿り、新しい segment を読んでコメントを渡し続ける。止まるまで resolve しない。
 *   onPast があれば、少し戻った所から追い、開く前の分だけ別に渡す(読み上げや吹き出しに混ぜないため)。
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

  /** 開く前との境目(ms)。0 = 分けない。 */
  let openedMs = 0;

  const readSegment = async (/** @type {string} */ uri) => {
    try {
      const r = await fetchBytes(uri);
      if (stopped() || r.status !== 200 || !r.bytes?.length) return;
      const comments = ndgrCommentsFromSegment(r.bytes);
      const gifts = ndgrGiftsFromSegment(r.bytes);
      const before = (/** @type {{ atMs: number }} */ x) => x.atMs > 0 && x.atMs < openedMs;
      const past = { comments: comments.filter(before), gifts: gifts.filter(before) };
      if (past.comments.length || past.gifts.length) opts.onPast?.(past);
      const live = comments.filter((x) => !before(x));
      if (live.length) opts.onComments(live);
      const liveGifts = gifts.filter((x) => !before(x));
      if (liveGifts.length) opts.onGifts?.(liveGifts);
    } catch {
      /* 1本読めなくても追うのは止めない */
    }
  };

  /** @type {string|number} */
  let at = 'now';
  /** 戻って辿っている間の、at=now が返した next。追いつくか、戻った先が読めなければ 0 にして今へ進む。 */
  let liveAt = 0;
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
    if (liveAt && (r.status !== 200 || !r.bytes?.length)) {
      at = liveAt;
      liveAt = 0;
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
      // previous(直近の過去)は onPast があるときだけ読む。
      if ((ent.kind !== 'segment' && !(openedMs && ent.kind === 'previous')) || !ent.uri || seen.has(ent.uri)) continue;
      seen.add(ent.uri);
      if (seen.size > SEEN_MAX) seen.delete(seen.values().next().value);
      while (inflight.size >= NDGR_FOLLOW_MAX_INFLIGHT) await Promise.race(inflight);
      const p = readSegment(ent.uri).finally(() => inflight.delete(p));
      inflight.add(p);
    }
    if (at === 'now' && nextAt > 0 && opts.onPast) {
      liveAt = nextAt;
      openedMs = (nextAt - SEGMENT_SEC) * 1000;
      at = nextAt - NDGR_FOLLOW_PAST_LAG_SEC;
      continue;
    }
    if (liveAt && nextAt <= Number(at)) nextAt = liveAt;
    if (nextAt >= liveAt) liveAt = 0;
    if (nextAt > 0) at = nextAt - VIEW_OVERLAP_SEC > Number(at) ? nextAt - VIEW_OVERLAP_SEC : nextAt;
    else await sleep(NDGR_FOLLOW_RETRY_MS);
  }
  return 'aborted';
}
