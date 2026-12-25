// @ts-nocheck — MAIN world IIFE; DOM/ページ型が広く any 相当
/**
 * MAIN world エントリ（esbuild で単一 IIFE にバンドルされる）
 */
import {
  concatUint8Arrays,
  createLengthDelimitedStreamAccumulator,
  splitLengthDelimitedMessagesWithTail
} from '../lib/lengthDelimitedStream.js';
import { RECEIVE_DROP_ATTR, emptyReceiveDrop, formatReceiveDrop, looksLikeWholeJson, noteReceiveDrop } from '../lib/receiveDropCount.js';
import { isWatchSessionStatisticsMessage, pickProgramStatisticsFromWatchHtml } from '../lib/officialStatsSource.js';
import { extractPairsFromBinaryUtf8 } from '../lib/interceptBinaryTextExtract.js';
import { decodeChunkedMessage, decodePackedSegment, isNdgrPackedSegment, ndgrStatisticsHasWireSignal } from '../lib/ndgrDecode.js';
import { ndgrChatsToMergeRows } from '../lib/ndgrChatRows.js';
import { createNdgrMessageDedupe, NDGR_DEDUPE_LIVES_MAX } from '../lib/ndgrMessageDedupe.js';
import { anonymousNicknameFallback } from '../lib/nicoAnonymousDisplay.js';
import { getMapEntryLru, setMapEntryLru } from '../lib/trimMap.js';
import { MAP_LIMITS } from '../lib/timingConstants.js';
import {
  ndgrFetchIsOfOtherProgram,
  ndgrViewBaseOwnerOnPage,
  pageLiveIdWithChProgram,
  pushRecentNdgrViewBase,
  readChProgramSwitch
} from '../lib/ndgrViewBasePick.js';
import {
  collectInterceptSignalsFromObject,
  extractLearnUsersFromNicoUserIconUrlsInString
} from '../lib/niconicoInterceptLearn.js';
import { recordUnforwardedInterceptJsonForProbe } from '../lib/interceptVisitorProbeDebug.js';
/*
 * ★v0.1.1460: <html> に書く診断属性の【予算】。
 *   キー数に上限が無く、毎回オブジェクト全体を JSON.stringify して属性へ書き直していた。
 *   属性の書き換えはスタイル再計算・レイアウトを誘発する＝停止の候補。
 */
import {
  mergeNdgrUnknownSamplesBounded,
  serializeNdgrUnknownSamples
} from '../lib/ndgrUnknownSamplesBudget.js';
import {
  dedupeViewerJoinUsersByUserId,
  normalizeViewerJoin,
  walkJsonForViewerJoinUsers
} from '../lib/interceptViewerJoinSignals.js';
import {
  generateNlsAuthToken,
  NLS_AUTH_TOKEN_ATTR
} from '../lib/nlsInterceptAuth.js';
import { shouldRunNicoFiberScan } from '../lib/niconico/nicoFiberScanGate.js';
import { isNicoVideoWatchUrl, isNicoVideoNvcommentUrl, packNicoVideoCommentersAttr, packNicoWatchCountAttr, NICO_VIDEO_COUNT_ATTR } from '../lib/niconico/nicoVideoWatchMeta.js';
import {
  nicoVideoCommentRowsFromNvcommentJson,
  packNicoVideoCommentRows,
  nicoVideoGiftsFromEffectsJson,
  nicoVideoSupportersFromPickupJson,
  nicoVideoTotalGiftPoint,
  mergeNicoVideoSupportAttr,
} from '../lib/niconico/nicoVideoComments.js';

(() => {
  'use strict';
  if (window.__NLS_PAGE_INTERCEPT__) return;
  const href = String(window.location?.href || '');
  const referrer = String(document.referrer || '');
  /** @param {string} raw */
  const parseUrl = (raw) => {
    try {
      return new URL(String(raw || ''));
    } catch {
      return null;
    }
  };
  /** @param {string} h */
  const isNicoHost = (h) =>
    String(h || '').endsWith('.nicovideo.jp') || String(h || '') === 'nicovideo.jp';
  /** @param {string} h */
  const isLocalHost = (h) =>
    String(h || '') === '127.0.0.1:3456' || String(h || '') === 'localhost:3456';
  /** @param {string} p */
  const isWatchLikePath = (p) =>
    String(p || '').startsWith('/watch/') || String(p || '').startsWith('/embed/');
  const here = parseUrl(href);
  const ref = parseUrl(referrer);
  const host = String(here?.host || window.location?.host || '');
  const path = String(here?.pathname || window.location?.pathname || '');
  const isAboutLikeFrame = /^(about:blank|about:srcdoc|blob:|data:)/i.test(href);
  const isRefWatchPage = Boolean(
    ref &&
      (isNicoHost(ref.host) || isLocalHost(ref.host)) &&
      isWatchLikePath(ref.pathname)
  );
  const isWatchPage =
    (isNicoHost(host) && isWatchLikePath(path)) ||
    (isAboutLikeFrame && isRefWatchPage);
  const isLocalDev =
    isLocalHost(host) || (isAboutLikeFrame && Boolean(ref && isLocalHost(ref.host)));
  if (!isWatchPage && !isLocalDev) return;
  window.__NLS_PAGE_INTERCEPT__ = true;

  // v0.1.2284: 視聴ページの server-response は水和後に消えるので、document_start で video.count だけ属性に残す。
  //   新しい通信・Observer・タイマーは使わない。DOMContentLoaded は既存の読み込み合図。
  const snapshotNicoWatchCount = () => {
    try {
      if (!isNicoVideoWatchUrl(String(location.href || ''))) return;
      const rootEl = document.documentElement;
      if (!rootEl || rootEl.getAttribute(NICO_VIDEO_COUNT_ATTR)) return;
      const el = document.querySelector('meta[name="server-response"]');
      const raw = el?.getAttribute('content') || '';
      if (!raw) return;
      const unescaped = String(raw)
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, '&')
        .replace(/&lt;/g, '<')
        .replace(/&gt;/g, '>');
      let data = null;
      try { data = JSON.parse(unescaped); } catch {
        try { data = JSON.parse(raw); } catch { data = null; }
      }
      const packed = packNicoWatchCountAttr(data);
      if (packed) rootEl.setAttribute(NICO_VIDEO_COUNT_ATTR, packed);
    } catch { /* 残せるときだけ残す */ }
  };
  snapshotNicoWatchCount();
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', snapshotNicoWatchCount, { once: true });
  }

  // v0.1.234: NLS_INTERCEPT_* 経路の最低限の改ざん耐性として token 認証を導入。
  //   page-intercept (MAIN world) が起動時に生成し、`data-nls-page-token` 属性
  //   経由で content-entry (ISOLATED world) と共有する。各 postMessage に
  //   `_token` を同梱し、receiver は値が一致しないメッセージを drop する。
  //
  //   注: MAIN world の他 script は属性を読めば偽装できるため、これは「決定的な
  //   防御」ではなく「事故的衝突 / generic な spoof」を弾くための層。完全な
  //   isolation は MV3 + same-window 通信の制約上不可能。
  /** @type {string} */
  const NLS_AUTH_TOKEN = generateNlsAuthToken();
  try {
    document.documentElement.setAttribute(NLS_AUTH_TOKEN_ATTR, NLS_AUTH_TOKEN);
  } catch { /* no-op: attribute set 失敗時は token 一致が失敗、receiver 側で drop */ }

  /**
   * window.postMessage を token 同梱版でラップする。token は `_token` プロパティに
   * 入れる。target = '*' は同 window 内 broadcast。
   * @param {Record<string, unknown>} payload
   */
  const postNlsIntercept = (payload) => {
    try {
      window.postMessage({ ...payload, _token: NLS_AUTH_TOKEN }, '*');
    } catch { /* best-effort */ }
  };

  const MSG_TYPE = 'NLS_INTERCEPT_USERID';
  const MSG_STATISTICS = 'NLS_INTERCEPT_STATISTICS';
  const MSG_SCHEDULE = 'NLS_INTERCEPT_SCHEDULE';
  const MSG_CHAT_ROWS = 'NLS_INTERCEPT_CHAT_ROWS';
  const MSG_GIFT_USERS = 'NLS_INTERCEPT_GIFT_USERS';
  /** 視聴者入室・オーディエンス更新（DOM より優先して content で即時処理） */
  const MSG_VIEWER_JOIN = 'NLS_INTERCEPT_VIEWER_JOIN';

  /** @type {{ commentNo: string, text: string, userId: string, nickname?: string }[]} */
  let ndgrChatRowsBatch = [];
  /** @type {ReturnType<typeof setTimeout>|null} */
  let ndgrChatRowsTimer = null;
  /** まとめ送りを待っている行の番組(dropNdgrChatRowsOfOtherProgram)。 */
  let ndgrChatRowsBatchLiveId = '';
  /**
   * MAIN world での NDGR chat 行バッチ間隔。
   * 短すぎると postMessage / structured clone のオーバーヘッドが増える。
   * 長すぎると体感の「流れてこない」に繋がる。80ms はロミ式の折衷値。
   */
  const NDGR_CHAT_ROWS_BATCH_MS = 80;
  /** 1 メッセージが巨大になりすぎないよう分割（高流量・structured clone 負荷対策） */
  const NDGR_CHAT_ROWS_POST_CHUNK = 220;

  function postNdgrChatRowsChunks(all) {
    if (!all.length) return;
    const w = typeof window !== 'undefined' ? window : null;
    const schedule =
      w && typeof w.queueMicrotask === 'function'
        ? (fn) => w.queueMicrotask(fn)
        : (fn) => setTimeout(fn, 0);
    let i = 0;
    const pump = () => {
      if (i >= all.length) return;
      const payload = all.slice(i, i + NDGR_CHAT_ROWS_POST_CHUNK);
      i += payload.length;
      postNlsIntercept({ type: MSG_CHAT_ROWS, rows: payload });
      if (i < all.length) schedule(pump);
    };
    pump();
  }

  /**
   * @param {unknown[]} rows
   * @param {string|null} liveId 行の番組
   */
  function scheduleNdgrChatRowsPost(rows, liveId) {
    if (!rows?.length) return;
    ndgrChatRowsBatchLiveId = String(liveId || '');
    ndgrChatRowsBatch.push(...rows);
    if (ndgrChatRowsTimer != null) return;
    ndgrChatRowsTimer = setTimeout(() => {
      ndgrChatRowsTimer = null;
      const payload = ndgrChatRowsBatch;
      ndgrChatRowsBatch = [];
      if (payload.length) postNdgrChatRowsChunks(payload);
    }, NDGR_CHAT_ROWS_BATCH_MS);
  }
  /**
   * 別の番組のページへ移ったら、まとめ送りを待っている前の番組の行は送らない。content は移った知らせ(NLS_SPA_NAVIGATION)で
   * 番組を替え、そのあと届いた行を今の番組のものとして保存するため(移る前に受け取って待たせている行も content は捨てる)。
   * @param {string|null} pageLiveId 今のページの番組
   */
  function dropNdgrChatRowsOfOtherProgram(pageLiveId) {
    if (!ndgrFetchIsOfOtherProgram(ndgrChatRowsBatchLiveId, pageLiveId)) return;
    ndgrChatRowsBatch = [];
    if (ndgrChatRowsTimer != null) clearTimeout(ndgrChatRowsTimer);
    ndgrChatRowsTimer = null;
  }

  /** @type {Map<string, { uid?: string, name?: string, av?: string }>} */
  const batch = new Map();
  /** @type {Map<string, { name?: string, av?: string }>} */
  const dirtyUsers = new Map();
  /** @type {number|null} */
  let timer = null;
  const diag = {
    enqueued: 0,
    posted: 0,
    wsMessages: 0,
    fetchHits: 0,
    xhrHits: 0,
    // v0.1.245: /v2/watch/member.json hook 発火回数（text/plain で来る JSON を強制 parse した件数）
    memberJsonHits: 0
  };

  function publishDiag() {
    const root = document.documentElement;
    if (!root) return;
    root.setAttribute('data-nls-page-intercept', '1');
    root.setAttribute('data-nls-page-intercept-enqueued', String(diag.enqueued));
    root.setAttribute('data-nls-page-intercept-posted', String(diag.posted));
    root.setAttribute('data-nls-page-intercept-ws', String(diag.wsMessages));
    root.setAttribute('data-nls-page-intercept-fetch', String(diag.fetchHits));
    root.setAttribute('data-nls-page-intercept-xhr', String(diag.xhrHits));
    root.setAttribute('data-nls-page-intercept-member-json', String(diag.memberJsonHits));
    if (href) root.setAttribute('data-nls-page-intercept-href', href.slice(0, 240));
    if (referrer) {
      root.setAttribute('data-nls-page-intercept-referrer', referrer.slice(0, 240));
    }
  }

  publishDiag();

  /**
   * userId→nickname の補助マップ（ユーザー情報メッセージ用）
   * 同じタブで番組を渡り歩くと人が増え続けるので、content 側の interceptedNicknames と同じ上限まで。
   * 出てくるたびに新しい側へ移し、いちばん長く出てこない人から忘れる(今コメントしている人の名前は残る)。
   */
  /** @type {Map<string, string>} */
  const knownNames = new Map();
  /** @type {Map<string, string>} */
  const knownAvatars = new Map();
  const KNOWN_USER_MAP_MAX = MAP_LIMITS.interceptMax;

  /** @type {Map<string, number>} uid → 最終 emit 時刻（短時間の重複 post 抑制） */
  const viewerJoinDedupeAt = new Map();
  const VIEWER_JOIN_SUPPRESS_MS = 2500;
  const VIEWER_JOIN_DEDUPE_MAP_MAX = 8000;

  function pruneViewerJoinDedupe(now) {
    if (viewerJoinDedupeAt.size <= VIEWER_JOIN_DEDUPE_MAP_MAX) return;
    const cutoff = now - VIEWER_JOIN_SUPPRESS_MS * 4;
    for (const [k, t] of viewerJoinDedupeAt) {
      if (t < cutoff) viewerJoinDedupeAt.delete(k);
    }
  }

  /**
   * JSON ルートから入室系ユーザを走査し、即時 postMessage（chat 行バッチより優先）
   * @param {unknown} parsed
   */
  function emitViewerJoinFromJsonRoot(parsed) {
    try {
      const raw = walkJsonForViewerJoinUsers(parsed, { maxDepth: 6, maxArray: 400 });
      const merged = dedupeViewerJoinUsersByUserId(raw);
      if (!merged.length) return;
      const now = Date.now();
      pruneViewerJoinDedupe(now);
      /** @type {{ userId: string, nickname: string, iconUrl: string, timestamp: number, source: string }[]} */
      const out = [];
      for (const v of merged) {
        const row = normalizeViewerJoin(
          {
            userId: v.userId,
            nickname: v.nickname,
            iconUrl: v.iconUrl
          },
          now
        );
        const uid = row.userId;
        if (!uid) continue;
        const last = viewerJoinDedupeAt.get(uid) || 0;
        if (now - last < VIEWER_JOIN_SUPPRESS_MS) continue;
        viewerJoinDedupeAt.set(uid, now);
        out.push(row);
      }
      if (out.length) {
        postNlsIntercept(
          { type: MSG_VIEWER_JOIN, viewers: out, priority: 'fast' }
        );
      }
    } catch {
      /* never break page */
    }
  }

  function flush() {
    const entries = [];
    for (const [no, v] of batch) {
      const uid = String(v?.uid || '').trim();
      const name =
        String(v?.name || '').trim() ||
        (uid ? String(getMapEntryLru(knownNames, uid) || '').trim() : '');
      const av =
        String(v?.av || '').trim() ||
        (uid ? String(getMapEntryLru(knownAvatars, uid) || '').trim() : '');
      if (!uid && !name && !av) continue;
      entries.push({
        no,
        ...(uid ? { uid } : {}),
        ...(name ? { name } : {}),
        ...(av ? { av } : {})
      });
    }
    batch.clear();
    const users = [];
    for (const [uid, meta] of dirtyUsers) {
      const name = String(meta?.name || '').trim();
      const av = String(meta?.av || '').trim();
      if (!uid || (!name && !av)) continue;
      users.push({
        uid,
        ...(name ? { name } : {}),
        ...(av ? { av } : {})
      });
    }
    dirtyUsers.clear();
    if (!entries.length && !users.length) return;
    diag.posted += entries.length;
    publishDiag();
    postNlsIntercept({ type: MSG_TYPE, entries, users });
  }

  function normalizeAvatarUrl(url) {
    const s = String(url ?? '').trim();
    if (!/^https?:\/\//i.test(s)) return '';
    return s;
  }

  function enqueue(commentNo, userId, nickname, avatarUrl = '') {
    const no = String(commentNo ?? '').trim();
    const uid = String(userId ?? '').trim();
    if (!no) return;
    const name = String(nickname ?? '').trim();
    const av = normalizeAvatarUrl(avatarUrl);
    if (!uid && !name && !av) return;
    diag.enqueued += 1;
    publishDiag();
    if (uid && (name || av)) {
      if (name) setMapEntryLru(knownNames, uid, name, KNOWN_USER_MAP_MAX);
      if (av) setMapEntryLru(knownAvatars, uid, av, KNOWN_USER_MAP_MAX);
      const prevMeta = dirtyUsers.get(uid);
      dirtyUsers.set(uid, {
        ...(String(prevMeta?.name || '').trim() || name
          ? { name: String(prevMeta?.name || '').trim() || name }
          : {}),
        ...(String(prevMeta?.av || '').trim() || av
          ? { av: String(prevMeta?.av || '').trim() || av }
          : {})
      });
    }
    const prev = batch.get(no);
    const prevUid = String(prev?.uid || '').trim();
    const prevName = String(prev?.name || '').trim();
    const prevAv = String(prev?.av || '').trim();
    const nextUid = uid || prevUid;
    const nextName = name || prevName;
    const nextAv = av || prevAv;
    batch.set(no, {
      ...(nextUid ? { uid: nextUid } : {}),
      ...(nextName ? { name: nextName } : {}),
      ...(nextAv ? { av: nextAv } : {})
    });
    if (!timer) timer = setTimeout(() => { timer = null; flush(); }, 150);
  }

  /** ユーザー情報だけのメッセージ（コメント番号なし）を蓄積 */
  function learnUser(userId, nickname, avatarUrl = '') {
    const uid = String(userId ?? '').trim();
    const name = String(nickname ?? '').trim();
    const av = normalizeAvatarUrl(avatarUrl);
    if (!uid || (!name && !av)) return;
    if (name) setMapEntryLru(knownNames, uid, name, KNOWN_USER_MAP_MAX);
    if (av) setMapEntryLru(knownAvatars, uid, av, KNOWN_USER_MAP_MAX);
    const prevMeta = dirtyUsers.get(uid);
    dirtyUsers.set(uid, {
      ...(String(prevMeta?.name || '').trim() || name
        ? { name: String(prevMeta?.name || '').trim() || name }
        : {}),
      ...(String(prevMeta?.av || '').trim() || av
        ? { av: String(prevMeta?.av || '').trim() || av }
        : {})
    });
    if (!timer) timer = setTimeout(() => { timer = null; flush(); }, 150);
  }

  /** @param {unknown} obj */
  function dig(obj, depth) {
    if (!obj || typeof obj !== 'object' || depth > 5) return;
    if (Array.isArray(obj)) {
      // v0.1.522: 旧上限 500 だと超大規模配信（視聴者リスト等が 500 件超の JSON）で
      //   501 件目以降の userId→nickname/icon 学習がスキップされ、DOM 経由コメントの
      //   uid 補完率が落ちていた。深さ(>5)上限で全体コストは抑えつつ配列幅を 2000 に拡張。
      for (let i = 0; i < obj.length && i < 2000; i++) dig(obj[i], depth + 1);
      return;
    }
    const { enqueues, learnUsers } = collectInterceptSignalsFromObject(obj);
    for (const e of enqueues) {
      enqueue(e.no, e.uid, e.name, e.av);
    }
    for (const u of learnUsers) {
      learnUser(u.uid, u.name, u.av);
    }

    const keys = Object.keys(obj);
    for (let i = 0; i < keys.length && i < 30; i++) {
      const v = obj[keys[i]];
      if (typeof v === 'string') {
        for (const u of extractLearnUsersFromNicoUserIconUrlsInString(v)) {
          learnUser(u.uid, u.name, u.av);
        }
      } else if (v && typeof v === 'object') dig(v, depth + 1);
    }
  }

  /** @param {string} text */
  function extractFromBinaryText(text) {
    // 前の番組の通信の残り(withNdgrFetchLiveId の番組が今のページの番組でない)からは拾わない(readOfOpenProgram と同じ決め方)
    if (ndgrFetchIsOfOtherProgram(_ndgrFetchLiveId, pageLiveIdNow())) return;
    for (const p of extractPairsFromBinaryUtf8(text)) {
      enqueue(p.no, p.uid, anonymousNicknameFallback(String(p.uid), ''), '');
    }
  }

  // gifts カウンタの内訳（v0.1.221 追加）：
  //   giftsUid: advertiserUserId が空でなかった件数
  //   giftsName: advertiserName が空でなかった件数
  //   giftsItem: itemId か itemName のどちらかが取れた件数
  //   giftsPoint: point が number で取れた件数
  //   giftsRank: contributionRank が number で取れた件数
  // gifts 総数に対し各内訳が小さい場合、decode (proto field) で取れていない段が原因。
  // 各内訳が高いのに popup の sender 観測 0 なら受信側 (content-entry の保存) で skip されている段。
  const _ndgr = {
    stats: 0,
    chats: 0,
    gifts: 0,
    decoded: 0,
    giftsUid: 0,
    giftsName: 0,
    giftsItem: 0,
    giftsPoint: 0,
    giftsRank: 0,
    // v0.1.397 観測PR: NDGR statistics に乗ってくるイベント系シグナルの出現回数。
    //   「統一取得源(WS+NDGR)にイベント順位/スコアを寄せられるか」を実機で確かめるための
    //   計測のみ（挙動変更なし）。実配信で es/er/et が増えれば NDGR から取れている証拠。
    eventScore: 0,
    eventRank: 0,
    eventTitle: 0,
    /*
     * ★v0.1.1429 観測PR(2026-08-18 ユーザー確定「広告はメッセージが送れるのが価値」):
     *   広告/ギフトの生データに【本文】が乗っているかを数えるだけ。挙動は変えない。
     *   gm=本文ありの件数 / gmk=どのフィールド名で来たか / gml=最大文字数。
     *   ★これが 0 なら生データからは記録できない=画面(広告ページ)を読む方式に切り替える。
     */
    giftsMsg: 0,
    giftsMsgKey: '',
    giftsMsgMaxLen: 0
  };

  /**
   * v0.1.239: NDGR Message ID dedupe（4 つの独立調査が完全一致した結論ベース）。
   * - canonical key = `liveId + ":" + messageId`（live レベルでキー空間を広げ、backward fetch / relay overlap に強くする）
   * - synthetic messageId = `co:${commentNo}:${userId}:${content}`（commentNo + userId + content が一致 = NDGR 再送）
   * - perLiveMax 4096 FIFO eviction（無限増殖禁止）
   * - 配信切替時 reset
   * 詳細: memory analysis_distributed_dedupe.md / plan_v0239_message_id_dedupe.md
   */
  // v0.1.522: perLiveMax を 4096→16384 に拡張。大規模配信（1.6万コメ級）で旧上限だと
  //   FIFO eviction により「16384 件以上前のコメ」の backward/relay 再送が NDGR 層を
  //   素通りしうる。最終防衛は DB 層の dkey(commentNo) 重複排除なので保存重複は出ないが、
  //   素通り分の下流処理を減らすため履歴窓を広げる（短文 messageId 想定で数 MB 程度）。
  // 覚えておく番組は最後に受けた 4 つまで(maxLives)。同じタブで番組を渡り歩くと、離れた番組の bucket
  //   (本文入りの messageId 最大 16384 件)がタブを閉じるまで残り、50 枠で数十 MB になっていた。
  //   今の番組と、戻る/進むで行き来する直前の番組の重複よけは今までどおり。
  const _ndgrDedupe = createNdgrMessageDedupe({ perLiveMax: 16384, maxLives: NDGR_DEDUPE_LIVES_MAX });

  /**
   * `/watch/lvXXXXX` / `/embed/lvXXXXX` から liveId を抽出。
   * about:blank / blob: などで unknown のときは null。
   * @param {string} [pathname] 既定は読み込んだときのパス(SPA で移ったあとの今のパスを見るときは location.pathname を渡す)
   */
  function extractLiveIdFromHref(pathname = path) {
    const m = String(pathname || '').match(/^\/(?:watch|embed)\/(lv\d+|ch\d+)/i);
    if (m && m[1]) return m[1].toLowerCase();
    // about:blank の場合は ref（親 watch ページ）から拾う
    if (ref && ref.pathname) {
      const rm = String(ref.pathname).match(/^\/(?:watch|embed)\/(lv\d+|ch\d+)/i);
      if (rm && rm[1]) return rm[1].toLowerCase();
    }
    return null;
  }
  /** ch のタブで同じ URL のまま次の枠へ替わったとき、content から知らされた今の番組(NLS_CH_PROGRAM_SWITCH)。 */
  let _chProgram = /** @type {{ ch: string, lv: string } | null} */ (null);
  /** 今のページの番組(SPA で移ったあとも今のパスで見る。ch のタブは content から知らされた番組)。 */
  const pageLiveIdNow = () =>
    pageLiveIdWithChProgram(extractLiveIdFromHref(String(window.location?.pathname || '')), _chProgram);
  /** @type {string|null} 重複を見分ける番組。同じタブで別の番組へ移ったら移った先に替える(followNdgrDedupeToPageProgram)。 */
  let _liveId = extractLiveIdFromHref();
  if (_liveId) _ndgrDedupe.resetForLive(_liveId);
  /**
   * 同じタブのまま別の番組のページへ移っていたら、重複よけを今の番組で見分ける(view の入口と同じ決め方 ndgrViewBaseOwnerOnPage)。
   * 読み込んだときの番組のままだと、次の枠で同じ人が同じ番号で同じ本文を打つと前の枠の再送として落ちていた。
   */
  function followNdgrDedupeToPageProgram() {
    const owner = ndgrViewBaseOwnerOnPage(_liveId, pageLiveIdNow());
    if (!owner.liveId || owner.liveId === _liveId) return;
    _liveId = owner.liveId;
    _ndgrDedupe.resetForLive(_liveId);
  }

  /**
   * NDGR chat 行に dedupe を適用し、初出のみ通す。
   * synthetic messageId は `co:${commentNo}:${userId}:${content}` で
   * 「同じ commentNo + 同じユーザー + 同じ本文」を NDGR 再送と見做す。
   *
   * @param {Array<{ no?: number|null, content?: string, userId?: string, ... }>} chats
   * @returns {Array<{ no?: number|null, content?: string, userId?: string, ... }>}
   */
  function applyNdgrDedupe(chats) {
    if (!Array.isArray(chats) || !chats.length) return chats || [];
    if (!_liveId) return chats; // liveId 不明時は pass-through
    const out = [];
    for (const c of chats) {
      const no = c?.no;
      if (no == null) {
        // commentNo 無しは dedupe 対象外（無理に key 作ると false positive 危険）
        out.push(c);
        continue;
      }
      const messageId =
        'co:' + String(no) + ':' + String(c?.userId || '') + ':' + String(c?.content || '');
      const r = _ndgrDedupe.accept({ liveId: _liveId, messageId });
      if (r.accepted) out.push(c);
    }
    return out;
  }

  function publishNdgrDedupeDiag() {
    const root = document.documentElement;
    if (!root) return;
    try {
      const snap = _ndgrDedupe.snapshot();
      root.setAttribute(
        'data-nls-ndgr-dedupe',
        `a=${snap.accepted} d=${snap.droppedDuplicate} e=${snap.evictedIds}` +
          ` b=${snap.currentBuckets} bc=${snap.bucketsCreated} r=${snap.resets}`
      );
      // 詳細 snapshot は data attribute に JSON で出す（content 側で読み取り可能）
      root.setAttribute(
        'data-nls-ndgr-dedupe-snapshot',
        JSON.stringify(snap)
      );
    } catch { /* no-op */ }
  }
  /**
   * NDGR で観測した protobuf field tag のヒストグラム。
   * top: ChunkedMessage 直下の field tag、msg: 内側 NicoliveMessage one-of の field tag。
   * niconico がプロトコルを差し替えた時、どの tag に新ペイロードが乗ったかを
   * 「既存の chats/gifts カウンタが伸びない vs 新 tag が伸びている」という形で観測する。
   */
  const _ndgrTagHistogram = { top: /** @type {Record<string, number>} */ ({}), msg: /** @type {Record<string, number>} */ ({}) };

  // v0.1.402 観測PR（過去ログ一括バックフィルの足場・挙動には一切影響しない）:
  //   将来「配信開始まで遡って過去コメントを取り込む」backward 巡回を実装するには、
  //   巡回の基点になる NDGR view エンドポイントのベース URL（`?at=` クエリ前）が要る。
  //   ニコ生プレイヤーが叩く `api/view/v4` を傍受した時に、その base URL と観測回数を
  //   data 属性へ一度だけ露出して、実機 PoC（?at=過去 が本当に遡れるか）の足場にする。
  //   ⛔ ここでは「観測（属性に出す）」だけで、自前 fetch も巡回も行わない（hot path 非干渉）。
  const _ndgrViewUri = { base: '', firstBase: '', count: 0, recent: /** @type {string[]} */ ([]), lv: '' };
  /** 同じタブのまま別の番組のページへ移っていたら、前の番組で観測した view base を捨てる(ndgrViewBaseOwnerOnPage)。 */
  function forgetNdgrViewBasesOfOtherProgram() {
    const owner = ndgrViewBaseOwnerOnPage(_ndgrViewUri.lv, pageLiveIdNow());
    _ndgrViewUri.lv = owner.liveId;
    if (!owner.drop) return;
    _ndgrViewUri.base = '';
    _ndgrViewUri.recent = [];
    const root = document.documentElement;
    if (root) for (const a of ['data-nls-ndgr-view-uri', 'data-nls-ndgr-view-uri-recent']) root.removeAttribute(a);
  }
  /** @param {string} rawUrl */
  function observeNdgrViewUri(rawUrl) {
    try {
      const u = String(rawUrl || '');
      // view ハンドシェイク URL のみ（segment/backward/snapshot は巡回の基点ではない）。
      if (!/\/view\/v\d\//.test(u)) return;
      const base = u.split('?')[0];
      if (!base) return;
      forgetNdgrViewBasesOfOtherProgram();
      _ndgrViewUri.count += 1;
      // v0.1.762「途中で止まって%が残る」根治(実機 fastDiag で確定):
      //   旧実装は「初回観測の base を保持（同一配信中は不変）」と仮定して if(!base) で固定して
      //   いた。だが NDGR の view endpoint URL は配信中に【ローテーションする】(実機 fastDiag の
      //   interceptFetchLog に同一 lv で /view/v4/{tokenA} と {tokenB} の2種類)。固定すると、
      //   数分後にプレイヤーが新 token に移っても backfill は【最初の古い token】に ?at=now を
      //   叩き続け、entry が返らず backwardUri 無し → seg:0 backward_exhausted を再開上限まで
      //   繰り返して 0 件 → 過去ログが 14%/32% 等で止まり「取り込み中」が残る(NDGR切断=
      //   ndgrLastReceivedAgo 11分・ndgr:337 はリアルタイムだけ生存)。
      //   修正: 観測のたびに【最新の view base に更新】する。リアルタイム経路が最新 token で
      //   現に受信できている(ndgr:337)のが、最新 token が有効である証拠=安全。初回 base は
      //   診断用に firstBase として別途残す。
      if (!_ndgrViewUri.firstBase) _ndgrViewUri.firstBase = base;
      _ndgrViewUri.base = base; // 常に最新へ更新(古い token で遡れず止まるのを根治)
      const root = document.documentElement;
      if (!root) return;
      root.setAttribute('data-nls-ndgr-view-uri', _ndgrViewUri.base.slice(0, 300));
      root.setAttribute('data-nls-ndgr-view-uri-count', String(_ndgrViewUri.count));
      // v0.1.1560: 観測した view base を【最新順・重複なし・上限4】で別属性にも出す(既存属性の意味は不変)。
      //   タイムシフトはプレイヤーが view を2本開き、片方は本文ゼロ(backward 0byte)。content 側の backfill が
      //   rows=0 で死んだ view を飛ばして次の候補を選べるようにする(src/lib/ndgrViewBasePick.js)。
      //   属性の書き換えはレイアウトを誘発し得るので、配列が変わったときだけ書く(v0.1.1460 属性予算)。
      const nextRecent = pushRecentNdgrViewBase(_ndgrViewUri.recent, base);
      const recentChanged =
        nextRecent.length !== _ndgrViewUri.recent.length || nextRecent.some((b, i) => b !== _ndgrViewUri.recent[i]);
      _ndgrViewUri.recent = nextRecent;
      if (recentChanged) {
        root.setAttribute('data-nls-ndgr-view-uri-recent', JSON.stringify(nextRecent.map((b) => b.slice(0, 300))));
      }
    } catch {
      /* 観測失敗はページ挙動に影響させない */
    }
  }

  /** @param {{ top: Record<string, number>, msg: Record<string, number> } | undefined} h */
  function mergeNdgrTagHistogram(h) {
    if (!h) return;
    for (const k of Object.keys(h.top || {})) {
      _ndgrTagHistogram.top[k] = (_ndgrTagHistogram.top[k] || 0) + (h.top[k] || 0);
    }
    for (const k of Object.keys(h.msg || {})) {
      _ndgrTagHistogram.msg[k] = (_ndgrTagHistogram.msg[k] || 0) + (h.msg[k] || 0);
    }
  }
  function publishNdgrTagHistogram() {
    const root = document.documentElement;
    if (!root) return;
    try {
      root.setAttribute('data-nls-ndgr-tags', JSON.stringify(_ndgrTagHistogram));
    } catch { /* no-op */ }
  }

  /**
   * v0.1.209 緊急投入: 未知 NDGR field の sample を蓄積（lifetime、最大 3 件 / key）。
   * msg.8 (gift) が来ない一方で msg.3 / top.11 が来る配信が確認されたため、
   * 中身（hex preview + 内側 field histogram + string sample）を診断 JSON に
   * 露出して真の gift 経路を特定する。
   */
  /*
   * ★v0.1.1460: 上限つきの蓄積へ差し替え(判定は ndgrUnknownSamplesBudget.js が正本)。
   *   旧実装は「1キー3件」の上限しか無く、★**キーの個数が無限**だった。
   *   キーが増えるほど publish の JSON.stringify が重くなり、
   *   属性書き換えのたびにスタイル再計算を誘発していた。
   */
  /** @type {{ samples: Record<string, Array<any>>, droppedKeys: number }} */
  const _ndgrUnknownState = { samples: {}, droppedKeys: 0 };
  /** @param {Record<string, Array<any>> | undefined} u */
  function mergeNdgrUnknownSamples(u) {
    mergeNdgrUnknownSamplesBounded(_ndgrUnknownState, u);
  }
  function publishNdgrUnknownSamples() {
    const root = document.documentElement;
    if (!root) return;
    try {
      // ★v0.1.1460: 総バイト数の上限で切って書く(切ったことは truncated で残す)。
      root.setAttribute(
        'data-nls-ndgr-unknown-samples',
        serializeNdgrUnknownSamples(_ndgrUnknownState)
      );
    } catch { /* no-op */ }
  }
  /** @type {{ pendingBytes: number, droppedBytes: number, totalFrames: number }|null} */
  let _ldStreamStats = null;

  function publishLdStreamDiag() {
    const root = document.documentElement;
    if (!root || !_ldStreamStats) return;
    root.setAttribute(
      'data-nls-ld-stream',
      `p=${_ldStreamStats.pendingBytes} d=${_ldStreamStats.droppedBytes} f=${_ldStreamStats.totalFrames}`
    );
  }

  /** 届いたのに大きすぎて読まなかった通信。黙って捨てず、診断と良い版の計器に出す。 */
  const _receiveDrop = emptyReceiveDrop();

  function publishReceiveDrop() {
    document.documentElement?.setAttribute(RECEIVE_DROP_ATTR, formatReceiveDrop(_receiveDrop));
  }

  /** @param {import('../lib/receiveDropCount.js').ReceiveDropKind} kind @param {number} size @param {boolean} [sameDrop] */
  function countReceiveDrop(kind, size, sameDrop) {
    noteReceiveDrop(_receiveDrop, kind, size, sameDrop);
    publishReceiveDrop();
  }
  publishReceiveDrop();

  /** 読んでいる NDGR の通信を始めたときのページの番組(withNdgrFetchLiveId)。'' = 分からない。 */
  let _ndgrFetchLiveId = '';
  /**
   * 通信を始めたときの番組を付けて読む。読むのは同期なので、その間に届いた結果はこの番組の通信のもの。
   * @param {string|null} fetchLiveId
   * @param {() => void} read
   */
  function withNdgrFetchLiveId(fetchLiveId, read) {
    const prev = _ndgrFetchLiveId;
    _ndgrFetchLiveId = String(fetchLiveId || '');
    try {
      read();
    } finally {
      _ndgrFetchLiveId = prev;
    }
  }
  /**
   * WebSocket・XHR・EventSource・fetch の本文に届いた分を、口を開いたときの番組を付けて読む。同じタブで別の番組へ移ったあとに届いた
   * 前の番組の分(数・番号と userId・入室・コメント)は読まない(fetch の残りと同じ決め方 ndgrFetchIsOfOtherProgram)。
   * @param {string|null|undefined} openLiveId 口を開いたときのページの番組
   * @param {() => void} read
   */
  function readOfOpenProgram(openLiveId, read) {
    if (ndgrFetchIsOfOtherProgram(openLiveId, pageLiveIdNow())) return;
    withNdgrFetchLiveId(openLiveId || '', read);
  }

  function handleNdgrResult(result) {
    if (!result) return;
    followNdgrDedupeToPageProgram();
    // 同じタブで別の番組へ移ったあとに届いた前の番組の通信の残り(コメント・ギフト・数)は、今の番組のものとして送らない。
    if (ndgrFetchIsOfOtherProgram(_ndgrFetchLiveId, _liveId)) return;
    mergeNdgrTagHistogram(result.tagHistogram);
    mergeNdgrUnknownSamples(result.unknownSamples);
    if (result.stats && ndgrStatisticsHasWireSignal(result.stats)) {
      _ndgr.stats++;
      const st = result.stats;
      // v0.1.397 観測PR: イベント系シグナルの出現を計測（挙動には影響しない）。
      if (st.eventGiftScore != null) _ndgr.eventScore++;
      if (st.eventRank != null) _ndgr.eventRank++;
      if (st.eventTitle) _ndgr.eventTitle++;
      postNlsIntercept(
        {
          type: MSG_STATISTICS,
          ...(st.viewers != null ? { viewers: st.viewers } : {}),
          ...(st.comments != null ? { comments: st.comments } : {}),
          ...(st.adPoints != null ? { adPoints: st.adPoints } : {}),
          ...(st.giftPoints != null ? { giftPoints: st.giftPoints } : {}),
          ...(st.eventGiftScore != null ? { eventGiftScore: st.eventGiftScore } : {}),
          ...(st.eventRank != null ? { eventRank: st.eventRank } : {}),
          ...(st.eventTitle ? { eventTitle: String(st.eventTitle) } : {})
        }
      );
    }
    for (const chat of result.chats) {
      const uid = chat.rawUserId ? String(chat.rawUserId) : chat.hashedUserId;
      if (chat.no != null && uid) {
        _ndgr.chats++;
        enqueue(
          String(chat.no),
          uid,
          anonymousNicknameFallback(String(uid), chat.name),
          ''
        );
      } else if (chat.no == null && uid) {
        // v0.1.803(星野ロミ式最大化): no(コメント番号)が無くても userId を持つ
        //   匿名(184)コメントは、enqueue(commentNo 必須)に乗せられないが
        //   learnUser(userId だけの学習経路)で userId→nickname を seed する。
        //   これで匿名コメントの userId が known プロファイルに乗り、レーン/会場
        //   のアバター解決に活きる(=「届いている userId 付き chat を捨てない」)。
        //   診断 _ndgr.chats も「採用したコメント」として計上しズレを解消。
        _ndgr.chats++;
        learnUser(uid, anonymousNicknameFallback(String(uid), chat.name), '');
      }
    }
    const giftList = result.gifts || [];
    /** @type {Array<{
     *   userId: string, nickname: string,
     *   itemId?: string, itemName?: string, point?: number,
     *   message?: string, contributionRank?: number, messageId?: string, thrownAt?: number
     * }>} */
    const giftUsers = [];
    for (const g of giftList) {
      const uid = String(g.advertiserUserId || '').trim();
      const name = String(g.advertiserName || '').trim();
      // v0.1.204 Patch C-1: anonymous gift（uid 欠落）も _ndgr.gifts でカウントする。
      // 過去は uid を必須にしていたため、過去の経験的 decoder の field 番号誤認と
      // 合わせて gifts カウンタが永遠に 0 のままだった（v0.1.203 真因）。proto 準拠
      // decoder（v0.1.204 Patch B）に合わせ、payload で何かしら取れている event は
      // すべてカウント対象にする。
      _ndgr.gifts++;
      // v0.1.221: decode 結果の field 充足度を内訳カウンタに反映。popup の
      // ギフト送信者観測 0 が「decode で空」か「受信側で skip」のどちらの段かを
      // 切り分けるための診断値。
      if (uid) _ndgr.giftsUid++;
      if (name) _ndgr.giftsName++;
      if (g.itemId || g.itemName) _ndgr.giftsItem++;
      if (typeof g.point === 'number') _ndgr.giftsPoint++;
      if (typeof g.contributionRank === 'number') _ndgr.giftsRank++;
      // ★v0.1.1429 観測のみ: 本文らしきフィールドが乗っているか(候補キーを順に見る)。
      for (const mk of ['message', 'adMessage', 'advertiserMessage', 'comment', 'body', 'text']) {
        const mv = g[mk];
        if (typeof mv !== 'string' || !mv.trim()) continue;
        _ndgr.giftsMsg++;
        if (!_ndgr.giftsMsgKey) _ndgr.giftsMsgKey = mk;
        if (mv.trim().length > _ndgr.giftsMsgMaxLen) _ndgr.giftsMsgMaxLen = mv.trim().length;
        break;
      }
      // 再接続・backward で同じギフト(同じ meta.id)が再送されたら、2回目以降は流さない(回数・pt の二重計上防止)。
      if (g.messageId && _liveId && !_ndgrDedupe.accept({ liveId: _liveId, messageId: `gift:${g.messageId}` }).accepted) continue;
      if (uid) learnUser(uid, name, '');
      giftUsers.push({
        userId: uid,
        nickname: name,
        ...(g.itemId ? { itemId: g.itemId } : {}),
        ...(g.itemName ? { itemName: g.itemName } : {}),
        ...(typeof g.point === 'number' ? { point: g.point } : {}),
        ...(g.message ? { message: g.message } : {}),
        ...(typeof g.contributionRank === 'number'
          ? { contributionRank: g.contributionRank }
          : {}),
        ...(g.messageId ? { messageId: g.messageId } : {}),
        ...(g.atMs ? { thrownAt: g.atMs } : {})
      });
    }
    if (giftUsers.length) {
      postNlsIntercept({ type: MSG_GIFT_USERS, users: giftUsers });
    }
    // v0.1.239: dedupe を decode 直後に適用（post 前で drop）
    const dedupedChats = applyNdgrDedupe(result.chats);
    scheduleNdgrChatRowsPost(ndgrChatsToMergeRows(dedupedChats, Date.now()), _liveId);
    publishNdgrDedupeDiag();
  }

  /**
   * 過去ログの束を読む。来場者数・コメント数・pt は当時の値なので、今の公式の数としては流さない。
   * @param {Uint8Array} bytes
   */
  function processPastNdgrSegment(bytes) {
    try {
      for (const r of decodePackedSegment(bytes)) handleNdgrResult({ ...r, stats: null });
    } catch { /* no-op */ }
  }

  /** @param {Uint8Array} frame */
  function processLengthDelimitedNdgrFrame(frame) {
    const dec = new TextDecoder('utf-8', { fatal: false });
    extractFromBinaryText(dec.decode(frame));
    if (isNdgrPackedSegment(frame)) {
      processPastNdgrSegment(frame);
      return;
    }
    let handled = false;
    try {
      const r = decodeChunkedMessage(frame);
      if (r.stats || r.chats.length || (r.gifts && r.gifts.length)) {
        handleNdgrResult(r);
        handled = true;
      }
    } catch { /* no-op */ }
    if (!handled) {
      try {
        for (const r of decodePackedSegment(frame)) handleNdgrResult(r);
      } catch { /* no-op */ }
    }
  }

  /**
   * @param {Uint8Array} u8
   * @param {ReturnType<typeof createLengthDelimitedStreamAccumulator>|null} [streamAcc]
   */
  function tryProcessBinaryBuffer(u8, streamAcc) {
    // 溜めのある通信は、どんなに小さい端でも渡す(1つ抜くと、そのあとの区切りが全部ずれる)
    if (!streamAcc && u8.byteLength < 4) return;
    if (!streamAcc && u8.byteLength > 2_000_000) {
      countReceiveDrop('bin', u8.byteLength);
      return;
    }
    const dec = new TextDecoder('utf-8', { fatal: false });

    if (streamAcc) {
      streamAcc.push(u8, processLengthDelimitedNdgrFrame);
      _ldStreamStats = streamAcc.getStats();
      publishLdStreamDiag();
      _ndgr.decoded++;
    } else {
      const { frames, tail } = splitLengthDelimitedMessagesWithTail(u8);
      if (frames.length > 0) {
        for (const ch of frames) processLengthDelimitedNdgrFrame(ch);
        _ndgr.decoded++;
      } else {
        processLengthDelimitedNdgrFrame(u8);
        _ndgr.decoded++;
      }
      extractFromBinaryText(dec.decode(u8));
      if (tail.length) {
        try {
          extractFromBinaryText(dec.decode(tail));
        } catch { /* no-op */ }
      }
    }
    publishNdgrDecodeDiag();
  }

  function publishNdgrDecodeDiag() {
    const root = document.documentElement;
    if (root && (_ndgr.stats > 0 || _ndgr.chats > 0 || _ndgr.gifts > 0)) {
      root.setAttribute(
        'data-nls-ndgr',
        `s=${_ndgr.stats} c=${_ndgr.chats} g=${_ndgr.gifts} d=${_ndgr.decoded}` +
          ` gu=${_ndgr.giftsUid} gn=${_ndgr.giftsName} gi=${_ndgr.giftsItem}` +
          ` gp=${_ndgr.giftsPoint} gr=${_ndgr.giftsRank}` +
          // v0.1.397 観測PR: es=eventScore er=eventRank et=eventTitle の出現回数。
          ` es=${_ndgr.eventScore} er=${_ndgr.eventRank} et=${_ndgr.eventTitle}` +
          // ★v0.1.1429 観測PR: gm=本文あり件数 gmk=フィールド名 gml=最大文字数
          ` gm=${_ndgr.giftsMsg} gmk=${_ndgr.giftsMsgKey || '-'} gml=${_ndgr.giftsMsgMaxLen}`
      );
    }
    publishNdgrTagHistogram();
    publishNdgrUnknownSamples();
  }

  const VIEWER_KEYS = ['viewers', 'watchCount', 'watching', 'watchingCount', 'viewerCount', 'viewCount'];
  const COMMENT_KEYS = ['comments', 'commentCount'];
  const AD_KEYS = ['adPoints', 'ad_points', 'adPoint', 'accumulatedAdPoints'];
  const GIFT_KEYS = [
    'giftPoints',
    'gift_points',
    'giftPoint',
    'accumulatedGiftPoints',
    'programGiftPoints',
    'program_gift_points'
  ];
  function pickNum(obj, keys, max) {
    for (const k of keys) {
      const r = obj[k];
      if (r == null) continue;
      const n = typeof r === 'number' ? r : parseInt(String(r), 10);
      if (Number.isFinite(n) && n >= 0 && (!max || n <= max)) return n;
    }
    return null;
  }

  /**
   * パース済み JSON からビューア数・コメント数を検出して転送。
   * type:"statistics" だけでなく、既知キーがあれば広く拾う。
   * @param {unknown} obj
   */
  /** @returns {boolean} statistics 相当を転送したら true */
  function tryForwardStatistics(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
    const o = /** @type {Record<string, unknown>} */ (obj);
    const d = o.data;
    const target =
      d && typeof d === 'object' && !Array.isArray(d)
        ? /** @type {Record<string, unknown>} */ (d)
        : o;
    let viewers = pickNum(target, VIEWER_KEYS, 50_000_000);
    const ofThisProgram = isWatchSessionStatisticsMessage(o);
    const comments = ofThisProgram ? pickNum(target, COMMENT_KEYS) ?? pickNum(o, COMMENT_KEYS) : null;
    let adPoints = pickNum(target, AD_KEYS);
    let giftPoints = pickNum(target, GIFT_KEYS);
    if (viewers == null && target !== o) {
      viewers = pickNum(o, VIEWER_KEYS, 50_000_000);
      adPoints = adPoints ?? pickNum(o, AD_KEYS);
      giftPoints = giftPoints ?? pickNum(o, GIFT_KEYS);
    }
    if (viewers == null && adPoints == null && giftPoints == null) return false;
    postNlsIntercept({
      type: MSG_STATISTICS,
      ...(viewers != null ? { viewers } : {}),
      ...(comments != null ? { comments } : {}),
      ...(adPoints != null ? { adPoints } : {}),
      ...(giftPoints != null ? { giftPoints } : {})
    });
    return true;
  }

  /** statistics 未転送 JSON の観測（sessionStorage フラグ ON のときのみ） */
  function maybeRecordInterceptVisitorProbe(parsed) {
    const snippet = recordUnforwardedInterceptJsonForProbe(parsed);
    if (!snippet) return;
    const root = document.documentElement;
    if (root) root.setAttribute('data-nls-intercept-visitor-probe', snippet);
  }

  let _scheduleSent = false;
  /** @param {unknown} obj */
  function tryForwardSchedule(obj) {
    if (_scheduleSent) return;
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return;
    const o = /** @type {Record<string, unknown>} */ (obj);
    if (o.type !== 'schedule') return;
    const d = o.data;
    if (!d || typeof d !== 'object') return;
    const dd = /** @type {Record<string, unknown>} */ (d);
    const begin = dd.begin || dd.beginAt || dd.openTime;
    if (typeof begin === 'string' && begin.length >= 10) {
      _scheduleSent = true;
      postNlsIntercept({ type: MSG_SCHEDULE, begin });
    }
  }

  /** @param {unknown} raw */
  function tryProcess(raw) {
    if (typeof raw === 'string') {
      if (raw.length < 4) return;
      if (raw.length > 1_000_000) {
        countReceiveDrop('str', raw.length);
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        emitViewerJoinFromJsonRoot(parsed);
        if (!tryForwardStatistics(parsed)) maybeRecordInterceptVisitorProbe(parsed);
        tryForwardSchedule(parsed);
        dig(parsed, 0);
      } catch {
        /* not JSON */
      }
      return;
    }
    if (raw instanceof ArrayBuffer || raw instanceof Uint8Array) {
      const buf = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
      tryProcessBinaryBuffer(buf);
      return;
    }
    if (typeof Blob !== 'undefined' && raw instanceof Blob) {
      if (raw.size > 2_000_000) {
        countReceiveDrop('blob', raw.size);
        return;
      }
      const fetchLiveId = _ndgrFetchLiveId; // 読み終えるまでに別の番組へ移ることがあるので、口を開いたときの番組を持ち越す
      raw.arrayBuffer().then((ab) => withNdgrFetchLiveId(fetchLiveId, () => tryProcess(ab))).catch(() => {});
    }
  }

  const OrigWS = window.WebSocket;
  try {
    window.WebSocket = new Proxy(OrigWS, {
      construct(target, args) {
        const openLiveId = pageLiveIdNow(); // 口を開いたときの番組(開いたまま別の番組へ移ることがある)
        const ws = new target(...args);
        ws.addEventListener('message', (/** @type {MessageEvent} */ e) => {
          try {
            diag.wsMessages += 1;
            publishDiag();
            readOfOpenProgram(openLiveId, () => tryProcess(e.data));
          } catch {
            /* never break the page */
          }
        });
        return ws;
      }
    });
    Object.defineProperty(window.WebSocket, 'prototype', {
      value: OrigWS.prototype,
      writable: false,
      configurable: false
    });
  } catch {
    /* Proxy 失敗は無視 */
  }

  /** @type {string[]} */
  const _fetchLog = [];
  const origFetch = window.fetch;
  if (typeof origFetch === 'function') {
    window.fetch = function (...args) {
      const fetchLiveId = pageLiveIdNow(); // 通信を始めたときの番組(届き終える前に別の番組へ移ることがある)
      let p;
      try {
        p = origFetch.apply(this, args);
      } catch (e) {
        return Promise.reject(e);
      }
      /* 同一 Promise に同期的に拒否ハンドラを付け、ページ側が catch しない失敗で
       * 「Uncaught (in promise) TypeError: Failed to fetch」が拡張エラーに出るのを防ぐ */
      if (p != null && typeof p.then === 'function') {
        p.catch(() => {
          /* ネットワーク失敗・CORS 等はページ本来の挙動。インターセプト側では無視 */
        });
      }
      void (async () => {
        try {
          const res = await p;
          const url = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
          const isNico =
            url.includes('nicovideo.jp') ||
            url.includes('nimg.jp') ||
            url.includes('dmc.nico') ||
            url.includes('nicolive') ||
            url.includes('ndgr') ||
            url.includes('127.0.0.1:3456') ||
            url.includes('localhost:3456');
          if (!isNico) return;
          if (isNicoVideoNvcommentUrl(url) && isNicoVideoWatchUrl(String(location.href || '')) && res.ok) {
            try {
              const cj = await res.clone().json();
              const packed = packNicoVideoCommentersAttr(cj);
              if (packed && document.documentElement) {
                document.documentElement.setAttribute('data-nlsb-nico-video-commenters', packed);
              }
              // v0.1.2280: 本文・再生位置・ニコる数も同じ応答から(YouTube 動画と同じ「コメント1件」の材料)。新しい通信はしない
              const rowsPacked = packNicoVideoCommentRows(nicoVideoCommentRowsFromNvcommentJson(cj));
              if (rowsPacked && document.documentElement) {
                document.documentElement.setAttribute('data-nlsb-nico-video-comments', rowsPacked);
              }
            } catch {
              /* 動画コメントの取り込みは配信の記録とは別 */
            }
          }
          // v0.1.2280: ページが自分で読んだギフト・ニコニ広告の応答(nicoad)を、動画ページの「応援」の材料に(新しい通信はしない)
          if (res.ok && /api\.nicoad\.nicovideo\.jp\//.test(url) && isNicoVideoWatchUrl(String(location.href || ''))) {
            try {
              const kind = /\/gift\/effects/.test(url) ? 'gifts' : /\/pickup_supporters/.test(url) ? 'supporters' : /\/totalGiftPoint/.test(url) ? 'total' : '';
              if (kind && document.documentElement) {
                const aj = await res.clone().json();
                const root = document.documentElement;
                const next = mergeNicoVideoSupportAttr(root.getAttribute('data-nlsb-nico-video-support') || '', kind === 'gifts'
                  ? { gifts: nicoVideoGiftsFromEffectsJson(aj) }
                  : kind === 'supporters' ? { supporters: nicoVideoSupportersFromPickupJson(aj) } : { totalGiftPoint: nicoVideoTotalGiftPoint(aj) });
                if (next) root.setAttribute('data-nlsb-nico-video-support', next);
              }
            } catch {
              /* 応援の取り込みは動画のカードの飾り */
            }
          }
          const method = (typeof args[1] === 'object' && args[1]?.method || 'GET').toUpperCase();
          if (method === 'POST' && /api\/(v\d+\/)?comment/.test(url) && res.ok) {
            try {
              const cj = await res.clone().json();
              postNlsIntercept({
                type: 'NLS_INTERCEPT_COMMENT_POST',
                status: res.status,
                body: cj
              });
            } catch { /* JSON parse failure — ignore */ }
          }
          diag.fetchHits += 1;
          try { if (typeof maybeScanFromFetch === 'function') maybeScanFromFetch(); } catch { /* no-op */ }
          const ct = res.headers?.get('content-type') || '';
          if (_fetchLog.length < 20) {
            const u = url.replace(/https?:\/\/[^/]+/, '').substring(0, 60);
            _fetchLog.push(`${u} [${ct.substring(0, 25)}]`);
            const root = document.documentElement;
            if (root) root.setAttribute('data-nls-fetch-log', _fetchLog.join(' | '));
          }
          publishDiag();
          const isBinary = ct.includes('protobuf') || ct.includes('octet') || ct.includes('grpc');
          const isJson = ct.includes('json');
          const isStream = ct.includes('event-stream') || ct.includes('ndjson');
          const isNdgr = /\/(view|segment|backward|snapshot)\/v\d\//.test(url) || url.includes('ndgr');
          // v0.1.402 観測PR: backward 巡回バックフィルの基点 URL を一度だけ露出する（観測のみ）。
          observeNdgrViewUri(url);
          // v0.1.245: niconico の一部 API は text/plain content-type で JSON body を返す
          //   実機観測: /v2/watch/member.json?__retry=0 が text/plain;charset=UTF-8。
          //   既存判定だけだと body が読まれず、user 情報 (userId + nickname + iconUrl)
          //   が learnUser map に乗らない。これが原因で親フレーム DOM 経由のコメント
          //   (実機 8121 件中) で uid 解決失敗 (savedCommentsUidStats.withUidPercent: 15.9%)。
          //   memory `v0.1.225 で確定 / member.json hook 漏れ` を v0.1.245 で着手。
          if (!isBinary && !isJson && !isStream && !isNdgr) {
            const isMemberJson = /\/v2\/watch\/member\.json/.test(url);
            if (isMemberJson && res.ok) {
              try {
                const cj = await res.clone().json();
                diag.memberJsonHits = (Number(diag.memberJsonHits) || 0) + 1;
                readOfOpenProgram(fetchLiveId, () => {
                  emitViewerJoinFromJsonRoot(cj);
                  dig(cj, 0);
                });
                publishDiag();
              } catch { /* JSON parse failure — text/plain だが JSON ではない */ }
            }
            return;
          }
          const clone = res.clone();
          if ((isBinary || isStream || isNdgr) && clone.body) {
            const reader = clone.body.getReader();
            void (async () => {
              // v0.1.522: ldAcc を try の外で生成し、stream abort（reader.read 例外）でも
              //   finally で getStats を必ず記録する。旧コードは正常終了時のみ stats を
              //   更新していたため、長時間 NDGR ストリームが中断されると droppedBytes 等の
              //   観測が欠落していた（取得品質の見落とし要因）。
              const ldAcc = createLengthDelimitedStreamAccumulator({
                maxPendingBytes: 2_000_000,
                onDrop: (size, sameFrame) => countReceiveDrop('ld', size, sameFrame)
              });
              /** 本文を JSON として読めなかった分。大きい JSON は塊に分かれて届くと1つも読めない */
              const json = { unread: 0, head: '', tail: '' };
              // 過去ログ(backward)の応答は、長さ区切りの列ではなく全体で1つの束。届き終えてからまとめて読む。
              /** @type {Uint8Array[]|null} */
              const pastParts = /\/backward\/v\d\//.test(url) ? [] : null;
              try {
                const dec = new TextDecoder('utf-8', { fatal: false });
                for (;;) {
                  const { done, value } = await reader.read();
                  if (done) break;
                  if (value) {
                    // 長さ区切りの溜め・文字の読み途中は番組が替わっても続けて送る(戻ったときに区切りがずれない)。前の番組の分は handleNdgrResult が落とす
                    withNdgrFetchLiveId(fetchLiveId, () => {
                      if (pastParts) pastParts.push(value);
                      else tryProcessBinaryBuffer(value, ldAcc);
                    });
                    const whole = dec.decode(value);
                    const text = dec.decode(value, { stream: true });
                    json.head ||= text.trimStart().slice(0, 64);
                    json.tail = `${json.tail}${text.slice(-64)}`.slice(-64);
                    json.unread += text.length;
                    // 本文を JSON・文字として読む分(数・入室・番号と userId)も、始めたときの番組でなくなっていたら読まない
                    readOfOpenProgram(fetchLiveId, () => {
                      extractFromBinaryText(whole);
                      if (text.length > 3 && text.length < 500000) {
                        try {
                          const j = JSON.parse(text);
                          json.unread -= text.length;
                          emitViewerJoinFromJsonRoot(j);
                          if (!tryForwardStatistics(j)) maybeRecordInterceptVisitorProbe(j);
                          dig(j, 0);
                        } catch { /* not JSON */ }
                      }
                    });
                  }
                }
              } catch { /* stream end / abort */ } finally {
                // 塊ごとではなく、流れ全体で1件と数える
                if (json.unread >= 500_000 && looksLikeWholeJson(json.head + json.tail)) countReceiveDrop('json', json.unread);
                if (pastParts?.length) {
                  readOfOpenProgram(fetchLiveId, () => {
                    processPastNdgrSegment(concatUint8Arrays(pastParts));
                  });
                  _ndgr.decoded++;
                  publishNdgrDecodeDiag();
                }
                try {
                  _ldStreamStats = ldAcc.getStats();
                  publishLdStreamDiag();
                } catch { /* diag best-effort */ }
              }
            })();
          } else {
            try {
              const ab = await clone.arrayBuffer();
              readOfOpenProgram(fetchLiveId, () => tryProcess(ab));
            } catch { /* no-op */ }
          }
        } catch {
          /* fetch rejection — ignore */
        }
      })();
      return p;
    };
  }

  const OrigXHR = window.XMLHttpRequest;
  if (typeof OrigXHR === 'function') {
    try {
      const origOpen = OrigXHR.prototype.open;
      const origSend = OrigXHR.prototype.send;
      OrigXHR.prototype.open = function (method, url, ...rest) {
        try {
          this.__nlsUrl = typeof url === 'string' ? url : String(url || '');
          this.__nlsLiveId = pageLiveIdNow(); // 読みを始めたときの番組(届き終える前に別の番組へ移ることがある)
        } catch { /* no-op */ }
        return origOpen.call(this, method, url, ...rest);
      };
      OrigXHR.prototype.send = function (...args) {
        try {
          this.addEventListener(
            'loadend',
            () => {
              try {
                const url = String(this.__nlsUrl || this.responseURL || '');
                const isNico =
                  url.includes('nicovideo.jp') ||
                  url.includes('nimg.jp') ||
                  url.includes('dmc.nico') ||
                  url.includes('nicolive') ||
                  url.includes('ndgr') ||
                  url.includes('127.0.0.1:3456') ||
                  url.includes('localhost:3456');
                if (!isNico) return;
                diag.xhrHits += 1;
                try { if (typeof maybeScanFromFetch === 'function') maybeScanFromFetch(); } catch { /* no-op */ }
                publishDiag();
                readOfOpenProgram(this.__nlsLiveId, () => {
                  const rt = String(this.responseType || '');
                  if (!rt || rt === 'text') {
                    tryProcess(String(this.responseText || ''));
                    return;
                  }
                  if (rt === 'json') {
                    const res = this.response;
                    emitViewerJoinFromJsonRoot(res);
                    if (!tryForwardStatistics(res)) maybeRecordInterceptVisitorProbe(res);
                    dig(res, 0);
                    return;
                  }
                  if ((rt === 'arraybuffer' || rt === 'blob') && this.response) tryProcess(this.response);
                });
              } catch { /* no-op */ }
            },
            { once: true }
          );
        } catch { /* no-op */ }
        return origSend.apply(this, args);
      };
    } catch { /* no-op */ }
  }

  // --- React Fiber scanning for userId extraction from data-grid ---
  try {
    const _r = document.documentElement;
    if (_r) _r.setAttribute('data-nls-pi-phase', 'fiber-init');
  } catch { /* no-op */ }
  const FIBER_SCAN_MS = 3000;
  const FB_NO = ['no', 'commentNo', 'comment_no', 'number', 'vposNo'];
  const FB_UID = [
    'userId',
    'user_id',
    'uid',
    'hashedUserId',
    'hashed_user_id',
    'senderUserId',
    'rawUserId',
    'raw_user_id',
    'advertiserUserId',
    'advertiser_user_id'
  ];
  const FB_NAME = [
    'name',
    'nickname',
    'userName',
    'user_name',
    'displayName',
    'display_name',
    'advertiserName',
    'advertiser_name'
  ];
  const FB_AV = [
    'iconUrl',
    'icon_url',
    'avatarUrl',
    'avatar_url',
    'userIconUrl',
    'thumbnailUrl',
    'thumbnail_url'
  ];

  function getReactCandidates(el) {
    /** @type {unknown[]} */
    const out = [];
    if (!el) return out;
    try {
      for (const k of Object.getOwnPropertyNames(el)) {
        if (
          k.startsWith('__reactFiber$') ||
          k.startsWith('__reactInternalInstance$') ||
          k.startsWith('__reactProps$') ||
          k.startsWith('__reactEventHandlers$')
        ) {
          out.push(el[k]);
        }
      }
    } catch { /* no-op */ }
    try {
      for (const s of Object.getOwnPropertySymbols(el)) {
        const d = String(s?.description || s?.toString?.() || '');
        if (/react/i.test(d)) out.push(el[s]);
      }
    } catch { /* no-op */ }
    return out;
  }

  function pickStr(obj, keys) {
    if (!obj || typeof obj !== 'object') return '';
    for (const k of keys) { const v = obj[k]; if (v != null && v !== '') return String(v); }
    return '';
  }

  function extractFromProps(props) {
    if (!props || typeof props !== 'object' || Array.isArray(props)) return null;
    let no = pickStr(props, FB_NO);
    let uid = pickStr(props, FB_UID);
    let nm = pickStr(props, FB_NAME);
    let av = normalizeAvatarUrl(pickStr(props, FB_AV));
    const SUBS = ['data', 'chat', 'comment', 'item', 'message', 'props', 'value', 'row', 'rowData', 'original', 'user', 'sender', 'commenter', 'content'];
    for (const s of SUBS) {
      const c = props[s];
      if (!c || typeof c !== 'object' || Array.isArray(c)) continue;
      if (!no) no = pickStr(c, FB_NO);
      if (!uid) uid = pickStr(c, FB_UID);
      if (!nm) nm = pickStr(c, FB_NAME);
      if (!av) av = normalizeAvatarUrl(pickStr(c, FB_AV));
      if (!uid && typeof c.id === 'number' && c.id > 999) uid = String(c.id);
      for (const s2 of ['user', 'sender', 'chat', 'comment', 'data']) {
        const c2 = c[s2];
        if (!c2 || typeof c2 !== 'object' || Array.isArray(c2)) continue;
        if (!uid) uid = pickStr(c2, FB_UID);
        if (!nm) nm = pickStr(c2, FB_NAME);
        if (!av) av = normalizeAvatarUrl(pickStr(c2, FB_AV));
        if (!uid && typeof c2.id === 'number' && c2.id > 999) uid = String(c2.id);
      }
    }
    if (no && (uid || nm || av)) return { no, uid, nm, av };
    return null;
  }

  function digFiberDown(fiber, depth) {
    if (!fiber || depth > 6) return null;
    const props = fiber.memoizedProps || fiber.pendingProps;
    const r = extractFromProps(props);
    if (r) return r;
    let child = fiber.child;
    while (child) {
      const cr = digFiberDown(child, depth + 1);
      if (cr) return cr;
      child = child.sibling;
    }
    return null;
  }

  function digFiberUp(fiber, maxUp) {
    let cur = fiber;
    for (let i = 0; i < maxUp && cur; i++) {
      const props = cur.memoizedProps || cur.pendingProps;
      const r = extractFromProps(props);
      if (r) return r;
      cur = cur.return;
    }
    return null;
  }

  function digFiber(fiber, _depth) {
    const down = digFiberDown(fiber, 0);
    if (down) return down;
    return digFiberUp(fiber, 8);
  }

  const _fb = { scans: 0, found: 0, rows: 0, probe: '', step: '', attempts: 0, err: '' };

  function publishFiberDiag() {
    const root = document.documentElement;
    if (!root) return;
    root.setAttribute('data-nls-fiber-scans', String(_fb.scans));
    root.setAttribute('data-nls-fiber-found', String(_fb.found));
    root.setAttribute('data-nls-fiber-rows', String(_fb.rows));
    root.setAttribute('data-nls-fiber-probe', _fb.probe.substring(0, 300));
    root.setAttribute('data-nls-fiber-step', _fb.step);
    root.setAttribute('data-nls-fiber-attempts', String(_fb.attempts));
    if (_fb.err) root.setAttribute('data-nls-fiber-err', _fb.err.substring(0, 120));
  }

  function scanCommentFibers() {
    try {
      const panel = document.querySelector('.ga-ns-comment-panel') ||
                    document.querySelector('[class*="comment-panel" i]') ||
                    document.querySelector('[class*="CommentPanel" i]');
      const grid = document.querySelector('[class*="comment-data-grid"], [class*="data-grid"]') ||
                   document.querySelector('[class*="comment-list" i]') ||
                   document.querySelector('[class*="CommentList" i]');
      const root = panel || grid;
      if (!root) { _fb.step = 'no-root'; publishFiberDiag(); return; }

      const allEls = root.querySelectorAll('*');
      _fb.scans++;
      _fb.rows = allEls.length;
      let found = 0;
      let hasFiber = 0;
      let firstHitProbe = '';
      for (let i = 0; i < allEls.length && i < 1200; i++) {
        const el = allEls[i];
        const candidates = getReactCandidates(el);
        if (!candidates.length) continue;
        hasFiber += candidates.length;
        for (const candidate of candidates) {
          if (_fb.probe === '') {
            try {
              const p =
                candidate?.memoizedProps ||
                candidate?.pendingProps ||
                (candidate && typeof candidate === 'object' ? candidate : {}) ||
                {};
              const keys = Object.keys(p).slice(0, 20);
              _fb.probe = keys.join(',');
              for (const key of keys) {
                const v = p[key];
                if (v && typeof v === 'object' && !Array.isArray(v)) {
                  _fb.probe += ' | ' + key + ':{' + Object.keys(v).slice(0, 15).join(',') + '}';
                  break;
                }
              }
            } catch { /* no-op */ }
          }
          const data =
            extractFromProps(candidate) ||
            (candidate && typeof candidate === 'object' ? digFiber(candidate, 0) : null);
          if (!data) continue;
          enqueue(data.no, data.uid, data.nm, data.av);
          found++;
          if (!firstHitProbe) {
            try {
              const p =
                candidate?.memoizedProps ||
                candidate?.pendingProps ||
                (candidate && typeof candidate === 'object' ? candidate : {}) ||
                {};
              firstHitProbe = Object.keys(p).slice(0, 10).join(',');
            } catch { /* no-op */ }
          }
          break;
        }
      }
      _fb.found += found;
      _fb.step = (panel ? 'panel' : 'grid') + ':' + allEls.length + ' fb=' + hasFiber + ' hit=' + found;
      if (firstHitProbe) _fb.step += ' hp=' + firstHitProbe.substring(0, 60);
      publishFiberDiag();
    } catch (e) {
      _fb.err = String(e?.message || e || '?').substring(0, 120);
      publishFiberDiag();
    }
  }

  // Fiber scan: use bound setTimeout chain (setInterval callback was not firing)
  try {
    const _r2 = document.documentElement;
    if (_r2) _r2.setAttribute('data-nls-pi-phase', 'pre-fiber-start');
  } catch { /* no-op */ }
  let _fiberRunning = false;
  // 0.1.28 (AC): SPA 遷移時に clearInterval できるよう id を保持する。
  let _fiberScanIntervalId = /** @type {number|null} */ (null);
  let _mainPollIntervalId = /** @type {number|null} */ (null);
  let _spaUrlCheckIntervalId = /** @type {number|null} */ (null);
  let _lastObservedHref = window.location.href;
  const _bST = window.setTimeout.bind(window);
  const _bSI = window.setInterval.bind(window);
  const _bCT = window.clearTimeout.bind(window);
  // 次の fiberTick の予約は 1 本だけ。fetch からも fiberTick を呼ぶので、予約を数えないと
  //   見つかるまでの間に予約の列が fetch のたびに増え、見つかった瞬間に列の数だけ scanCommentFibers の
  //   繰り返しが張られていた(同じ走査が 3 秒ごとに何重にも走り、SPA で離れても止まるのは最後の 1 本だけ)。
  let _fiberTickTimerId = /** @type {number|null} */ (null);
  function fiberTick() {
    if (_fiberTickTimerId != null) {
      _bCT(_fiberTickTimerId);
      _fiberTickTimerId = null;
    }
    try {
      // 動画ページには探すコメント欄が無い。空振りの全体検索を毎回しない(0.1.2327)。ライブは今までどおり。
      if (!shouldRunNicoFiberScan(String(window.location.href || ''))) {
        if (_fb.step !== 'video-skip') { _fb.step = 'video-skip'; publishFiberDiag(); }
        return;
      }
      _fb.attempts++;
      _fb.step = 'tick-' + _fb.attempts;
      publishFiberDiag();
      const rootEl = document.querySelector('.ga-ns-comment-panel') ||
                     document.querySelector('[class*="comment-panel" i]') ||
                     document.querySelector('[class*="CommentPanel" i]') ||
                     document.querySelector('[class*="comment-data-grid"], [class*="data-grid"]') ||
                     document.querySelector('[class*="comment-list" i]') ||
                     document.querySelector('[class*="CommentList" i]');
      if (rootEl) {
        _fb.step = 'found-root';
        publishFiberDiag();
        _fiberRunning = true;
        scanCommentFibers();
        // 0.1.28 (AC): id を保持して SPA 遷移で clearInterval できるようにする。
        if (_fiberScanIntervalId != null) clearInterval(_fiberScanIntervalId);
        _fiberScanIntervalId = _bSI(scanCommentFibers, FIBER_SCAN_MS);
        return;
      }
    } catch (e) {
      _fb.err = String(e?.message || e || '?').substring(0, 80);
      publishFiberDiag();
    }
    if (_fb.attempts < 200) _fiberTickTimerId = _bST(fiberTick, 1500);
  }
  _fiberTickTimerId = _bST(fiberTick, 2000);
  let _lastFetchFiber = 0;
  function maybeScanFromFetch() {
    if (_fiberRunning) return;
    const now = Date.now();
    if (now - _lastFetchFiber < 3000) return;
    _lastFetchFiber = now;
    fiberTick();
  }

  // --- EventSource proxy for NDGR SSE streams ---
  const OrigES = window.EventSource;
  if (typeof OrigES === 'function') {
    try {
      window.EventSource = function (url, opts) {
        const openLiveId = pageLiveIdNow(); // 口を開いたときの番組
        const es = new OrigES(url, opts);
        diag.fetchHits += 1;
        if (_fetchLog.length < 12) {
          _fetchLog.push('ES:' + String(url).replace(/https?:\/\/[^/]+/, '').substring(0, 60));
          const root = document.documentElement;
          if (root) root.setAttribute('data-nls-fetch-log', _fetchLog.join(' | '));
        }
        publishDiag();
        es.addEventListener('message', (e) => {
          try {
            diag.wsMessages += 1;
            publishDiag();
            readOfOpenProgram(openLiveId, () => tryProcess(e.data));
          } catch { /* no-op */ }
        });
        return es;
      };
      Object.defineProperty(window.EventSource, 'prototype', {
        value: OrigES.prototype, writable: false, configurable: false
      });
      window.EventSource.CONNECTING = OrigES.CONNECTING;
      window.EventSource.OPEN = OrigES.OPEN;
      window.EventSource.CLOSED = OrigES.CLOSED;
    } catch { /* no-op */ }
  }

  // --- MAIN world statistics polling (ISOLATED world fetch hangs) ---
  const MSG_EMBEDDED_DATA = 'NLS_INTERCEPT_EMBEDDED_DATA';
  const MAIN_POLL_MS = 30000;

  function tryReadEmbeddedData() {
    try {
      const el = document.getElementById('embedded-data');
      if (!el) return;
      let raw = el.getAttribute('data-props') || '';
      if (!raw) return;
      if (raw.includes('&quot;')) raw = raw.replace(/&quot;/g, '"');
      if (raw.includes('&amp;')) raw = raw.replace(/&amp;/g, '&');
      const obj = JSON.parse(raw);
      if (!obj || typeof obj !== 'object') return;
      const wc = obj?.program?.statistics?.watchCount;
      const viewers =
        wc != null && Number.isFinite(Number(wc)) && Number(wc) >= 0
          ? Number(wc)
          : null;
      postNlsIntercept({ type: MSG_EMBEDDED_DATA, viewers });
    } catch { /* no-op */ }
  }

  function mainWorldPollStats() {
    try {
      const pageUrl = window.location.href;
      if (!pageUrl || !pageUrl.startsWith('http')) return;
      // SPA 遷移で非 watch ページに変わってもこの setInterval は止まらないため、
      // 都度 URL が watch like かを再判定する。クロージャで isNicoHost / isWatchLikePath
      // が参照可能なので IIFE ブート時と同じ判定を流用する。
      let parsed = null;
      try { parsed = new URL(pageUrl); } catch { /* no-op */ }
      if (!parsed || !isNicoHost(parsed.host) || !isWatchLikePath(parsed.pathname)) return;
      const openLiveId = pageLiveIdNow(); // 読み始めたときの番組(届く前に「次の放送」・ch の次の枠へ移ることがある)
      origFetch(pageUrl, { credentials: 'same-origin' })
        .then((res) => {
          if (!res.ok) return;
          return res.text();
        })
        .then((html) => {
          if (!html) return;
          const { viewers, comments } = pickProgramStatisticsFromWatchHtml(html);
          if (ndgrFetchIsOfOtherProgram(openLiveId, pageLiveIdNow())) return; // 前の番組の数を今の番組の数にしない
          if (viewers != null || comments != null) {
            postNlsIntercept({ type: MSG_STATISTICS, viewers, comments });
          }
        })
        .catch(() => { /* no-op */ });
    } catch { /* no-op */ }
  }

  // 統計の読み直しは最初の 1 回(8 秒後)の予約も 30 秒ごとの繰り返しも 1 本だけ。張り直す前に必ず前のを外す。
  let _mainPollFirstTimerId = /** @type {number|null} */ (null);
  function stopMainPoll() {
    if (_mainPollFirstTimerId != null) {
      try { clearTimeout(_mainPollFirstTimerId); } catch { /* no-op */ }
      _mainPollFirstTimerId = null;
    }
    if (_mainPollIntervalId != null) {
      try { clearInterval(_mainPollIntervalId); } catch { /* no-op */ }
      _mainPollIntervalId = null;
    }
  }
  function startMainPoll() {
    stopMainPoll();
    _mainPollFirstTimerId = setTimeout(() => {
      _mainPollFirstTimerId = null;
      mainWorldPollStats();
    }, 8000);
    _mainPollIntervalId = setInterval(mainWorldPollStats, MAIN_POLL_MS);
  }

  function initEmbeddedAndPoll() {
    tryReadEmbeddedData();
    startMainPoll();
  }

  // 0.1.28 (AC): SPA 遷移検知。href が変わったときに watch like でなければ
  // 全 timer を一旦止める。watch like に戻ったら統計の読み直しをここで張り直す
  // (以前は「initEmbeddedAndPoll で再起動」と書いていたが、それは読み込み時の 1 回だけで、
  // 同じタブで番組ページへ戻っても読み直しは止まったままだった)。直接 history API を
  // hook するのは MAIN world で副作用が大きいので、軽量 polling（10 秒）で十分。
  _spaUrlCheckIntervalId = setInterval(() => {
    try {
      const cur = window.location.href;
      if (cur === _lastObservedHref) return;
      _lastObservedHref = cur;
      let parsed = null;
      try { parsed = new URL(cur); } catch { /* no-op */ }
      const isWatch = parsed && isNicoHost(parsed.host) && isWatchLikePath(parsed.pathname);
      if (!isWatch) {
        if (_fiberScanIntervalId != null) {
          try { clearInterval(_fiberScanIntervalId); } catch { /* no-op */ }
          _fiberScanIntervalId = null;
        }
        stopMainPoll();
        _fiberRunning = false;
      } else if (_mainPollIntervalId == null) {
        startMainPoll(); // 番組ページへ戻った(同じ番組でも別の番組でも、読むのは今のページ)
      }
    } catch { /* no-op */ }
  }, 10000);
  void _spaUrlCheckIntervalId; // 未使用警告抑止（ID 保持目的）

  // Don't rely on DOMContentLoaded — use setTimeout polling
  let _embeddedPollStarted = false;
  const _embPollId = setInterval(() => {
    if (_embeddedPollStarted) return;
    if (document.getElementById('embedded-data') || document.readyState !== 'loading') {
      _embeddedPollStarted = true;
      clearInterval(_embPollId);
      initEmbeddedAndPoll();
    }
  }, 500);

  // Also log ALL fetch domains (not just nico) for the first few
  const _allFetchLog = [];
  try {
    const prevFetch = window.fetch;
    window.fetch = function (...args) {
      const url = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
      if (_allFetchLog.length < 5 && !url.includes('nicovideo.jp') && !url.includes('nimg.jp')) {
        const u = url.substring(0, 80);
        _allFetchLog.push(u);
        const root = document.documentElement;
        if (root) root.setAttribute('data-nls-fetch-other', _allFetchLog.join(' | '));
      }
      let p2;
      try {
        p2 = prevFetch.apply(this, args);
      } catch (e) {
        return Promise.reject(e);
      }
      // 上のfetchフック(874行目)と同じ理由: このPromiseをページ側がcatchしない失敗で
      // 「Uncaught (in promise) TypeError: Failed to fetch」が拡張エラーに出るのを防ぐ。
      if (p2 != null && typeof p2.then === 'function') {
        p2.catch(() => {
          /* ネットワーク失敗・CORS等はページ本来の挙動。ロギング目的のフックでは無視 */
        });
      }
      return p2;
    };
  } catch { /* no-op */ }

  try {
    let lastNotifiedHref = String(window.location.href || '');
    const notifySpaNavigation = () => {
      const prev = lastNotifiedHref;
      const cur = String(window.location.href || '');
      if (cur === prev) return;
      lastNotifiedHref = cur;
      try { forgetNdgrViewBasesOfOtherProgram(); } catch { /* 入口の片付けはページの移動を止めない */ }
      try { dropNdgrChatRowsOfOtherProgram(pageLiveIdNow()); } catch { /* 同上 */ }
      postNlsIntercept({ type: 'NLS_SPA_NAVIGATION', url: cur, prevUrl: prev });
    };
    const origPushState = history.pushState;
    const origReplaceState = history.replaceState;
    history.pushState = function (...args) {
      const result = origPushState.apply(this, args);
      notifySpaNavigation();
      return result;
    };
    history.replaceState = function (...args) {
      const result = origReplaceState.apply(this, args);
      notifySpaNavigation();
      return result;
    };
    window.addEventListener('popstate', notifySpaNavigation);
  } catch { /* no-op */ }

  // ch のタブは次の枠が始まっても URL が替わらないので、content の見回りが決めた番組の替わり目を知らせてもらい、
  //   URL で移ったときと同じ片付けをする(前の番組の view の入口・まとめ送りに残った行を捨てる。通信の残りと重複よけは
  //   pageLiveIdNow を通して同じ決め方 ndgrViewBaseOwnerOnPage で替わる)。
  try {
    window.addEventListener('message', (e) => {
      const next = readChProgramSwitch(e.data, NLS_AUTH_TOKEN); // token が合う知らせだけ(src/lib/nlsInterceptAuth.js)
      if (!next) return;
      _chProgram = next;
      try { forgetNdgrViewBasesOfOtherProgram(); } catch { /* 入口の片付けはページを止めない */ }
      try { dropNdgrChatRowsOfOtherProgram(pageLiveIdNow()); } catch { /* 同上 */ }
    });
  } catch { /* no-op */ }

  /*
   * ★v0.1.1276: 点滅の犯人を探すための同期トラップ(v0.1.1268〜1272)を撤去した。
   *
   *   撤去理由:
   *     ・点滅は Side Panel への移行(v0.1.1275)で解決した=犯人特定はもう不要
   *     ・このトラップは MAIN world に【重い監視を2つ常駐】させていた:
   *         - documentElement を subtree:true で MutationObserver
   *           (ニコ生はコメントが滝のように流れるので毎秒何百回も発火する)
   *         - 2秒ごとの setInterval(永久に止まらない)
   *     ・ユーザー報告「コメント送信を押してもなかなか送信されない」の原因は
   *       これらがページを重くしていたことと考えられる。
   *       コメント送信は同じ MAIN world(この直上の NLS_INTERCEPT_COMMENT_POST 経路)を通る。
   *
   *   ★教訓: 調査用の計器を出荷したまま放置しない。用が済んだら必ず外す
   *     ([[instrument-spiral-25-versions-2026-08-06]])。
   */
})();
