// tt-content-entry.js — TikTok LIVE の配信ページ(tiktok.com/@<名前>/live)で、コメントとギフトを読んで記録に渡す入口。
/* global chrome, location, setTimeout, clearTimeout, setInterval, clearInterval, window, fetch, document, DecompressionStream, Blob, Response, KeyboardEvent */
//
// ★設計(council/tiktok-support-PLAN.md・ミクチャの mx-content-entry.js と同じ形)
//   - 形は 2026-11-09 の PC 実測(本物・ログイン済み)から。ソケットは X-Bogus 署名つきで自分では開けないので、
//     ページ自身の世界の tt-main-entry.js が写した受信(postMessage)を読む。gzip は DecompressionStream で解く。
//   - 配信の情報は /api-live/user/room/(status 2 = 配信中)を 30 秒おきに読む。終わりもここで知る
//     (終わりの知らせ WebcastControlMessage は未実測)。
//   - ★ログインしていないとコメントのソケットが開かない(2026-11-09 PC 実測)。配信中なのに 20 秒たっても
//     ソケットが開かないときは、計器に stopReason='login-required' を残し、ページに小さく理由を出す。
//   - 記録は YT_STREAM_META / YT_CHAT_ITEMS / YT_LEADERBOARD へ。配信キーは 'tt.<名前>.<roomId>'。

import { appendPageUi } from '../../src/lib/noPageTranslate.js';
import {
  parseTtUniqueIdFromUrl,
  ttRoomInfoUrl,
  parseTtRoomInfo,
  parseTtRoomInfoFromSigiState,
  parseTtPushFrame,
  parseTtResponse,
  parseTtChat,
  parseTtSocialFollow,
  ttChatDropReason,
  parseTtGift,
  parseTtGiftList,
  ttGiftRow,
  createTtComboTracker,
  parseTtRoomUserSeq,
  parseTtMemberViewers,
  parseTtLikeTotal,
  buildTtStreamKey,
  ttMessageRoomId,
  parseTtViewer,
  ttOwnChatRow,
} from '../../src/lib/tiktok/ttParse.js';
import { startPageStallWatch } from '../../src/lib/stallTrace.js';
try {
  const stallRoot = /** @type {any} */ (globalThis);
  if (!stallRoot.__nlStallWatch) {
    stallRoot.__nlStallWatch = startPageStallWatch({
      file: 'tt-content-entry.js',
      send: (summary) => {
        try { chrome.runtime.sendMessage({ type: 'NLS_STALL_SUMMARY', page: location.hostname, summary, events: stallRoot.__nlStallWatch.takeFresh() }); } catch { /* 計器 */ }
      },
    });
  }
} catch { /* 計器 */ }
import { createInfoPollGate } from '../../src/lib/platform/infoPollGate.js';
import { createPageWatchScheduler } from '../../src/lib/pageWatchScheduler.js';
import { isVenuePageHidden } from '../../src/lib/venuePaintSchedule.js';
import { isExtensionContextAlive } from '../../src/lib/reportSilentError.js';
import { startOrphanTabAutoReloadInPage } from '../../src/extension/orphanTabAutoReloadHost.js';
import { createSharedDiagSaver } from './sharedDiagSaver.js';
import { confirmChatSent, createSendOnce } from '../../src/lib/chat/chatSendConfirm.js';
import { platformFetchTimeoutSignal } from '../../src/lib/platform/fetchTimeout.js';
import { followerSampleFromDom, followerSampleFromTikTokRoom } from '../../src/lib/platform/followerCountSample.js';
import { withRevealedVenueOfficialComposer } from '../../src/lib/venueRevealOfficialComposer.js';
import { createOwnCommentEcho } from '../../src/lib/platform/ownCommentEcho.js';
import { resetStreamDiag } from '../../src/lib/tiktok/ttDiag.js';
import { scheduleTtCommenterFollowers } from '../../src/extension/influenceCacheClient.js';
import { findUsableChatInput, insertTextIntoChatEditableAsync, waitForUsableChatInput } from '../../src/lib/chat/slateEditableInsert.js';
import { createChatItemsSender } from './chatItemsSender.js';

const META_EVERY_MS = 30_000;
const BOARD_EVERY_MS = 60_000;
const FLUSH_MS = 200;
const MAX_SEEN = 8000;
const LOGIN_WAIT_MS = 20_000;
const FROM_MAIN = 'nl-tt-main';

/** 計器(状態速報と同じく storage に置く) */
const diag = {
  v: 1,
  uniqueId: '',
  roomId: '',
  streamKey: '',
  live: /** @type {boolean | null} */ (null),
  /** @type {Record<string, number>} status の値ごとの数 */
  liveStatus: {},
  /** ページのソケット(写し)の様子 */
  wsState: 'idle',
  wsOpens: 0,
  frames: 0,
  /** ソケットの URL の部屋が今の配信と違う受信(ページはソケットを配信をまたいで使い回す=中身で見分ける) */
  otherRoomFrames: 0,
  /** 中身の部屋の番号が今の配信と違って捨てたメッセージ */
  otherRoomMsgs: 0,
  /** URL の部屋は違うが、中身が今の配信だったので読んだメッセージ(使い回しのソケット) */
  reusedSocketMsgs: 0,
  /** 開いた瞬間に出ている直近のコメント(/webcast/im/fetch/ の応答)を受け取った回数 */
  historyLoads: 0,
  gzipFail: 0,
  /** @type {Record<string, number>} 型ごとの数(知らない型に気づくため) */
  types: {},
  comments: 0,
  /** ページが「フォローしました」と出した分。コメント件数には入れない */
  follows: 0,
  gifts: 0,
  giftCoin: 0,
  /** 連打の終わりの印が来ずに、待ってから数えた数 */
  comboTimeouts: 0,
  unknownGiftNames: 0,
  giftList: 0,
  items: 0,
  dropped: 0,
  /** @type {Record<string, number>} 捨てた理由ごとの数(chat:no-text など) */
  dropReasons: {},
  /** @type {Record<string, number>} 読まない型のうち、コメントらしい名前の型(Chat・Emote・Barrage を含む)の数 */
  chatLikeSkipped: {},
  boardRows: 0,
  /** 横の欄・会場から送って欄が空になった数 */
  ownSent: 0,
  /** ページの送信(/webcast/room/chat/)が受け付けられた数 */
  ownAccepted: 0,
  /** 受信に返ってこないので記録に足した、自分のコメント */
  ownAdded: 0,
  /** 足したあとに受信でも来たので重ねなかった数 */
  ownEchoed: 0,
  /** 送信の応答が読めず、ページのコメント欄に出たのを見て足した数 */
  ownFromPage: 0,
  /** 本人の情報が読めず足せなかった数 */
  ownNoViewer: 0,
  apiFail: 0,
  lastError: '',
  /** 記録できない理由('login-required' = ログインしていないのでコメントが届かない) */
  stopReason: '',
  stoppedAt: 0,
  updatedAt: 0,
};

function safeSendMessage(/** @type {any} */ msg) {
  try {
    if (!chrome?.runtime?.id) return;
    chrome.runtime.sendMessage(msg, () => {
      void chrome.runtime.lastError;
    });
  } catch {
    /* 拡張が入れ替わった直後 */
  }
}

/** 送った束は、裏方が書けたと返すまで持って送り直す(chatItemsResend.js) */
const chatSender = createChatItemsSender();

const saveDiagSoon = createSharedDiagSaver('yt_diag_tt_chat', diag);

/** @type {Map<string, (v: { ok: boolean, status: number, json: any }) => void>} */
const pendingRoomReqs = new Map();
let roomReqSeq = 0;

/**
 * MAIN 世界(tt-main-entry.js)経由でページの署名付き window.fetch を呼び /api-live/user/room/ を読む。
 * ISOLATED 世界の直接 fetch は X-Dynosaur 署名が付かず 403 になるため、まず MAIN 世界を使う。
 * @param {string} url
 * @returns {Promise<any | null>}
 */
function fetchRoomViaMain(url) {
  if (!url) return Promise.resolve(null);
  const reqId = `r${++roomReqSeq}_${Date.now()}`;
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      pendingRoomReqs.delete(reqId);
      resolve(null);
    }, 4500);
    pendingRoomReqs.set(reqId, (res) => {
      clearTimeout(timer);
      pendingRoomReqs.delete(reqId);
      resolve(res && res.ok ? res.json : null);
    });
    try {
      window.postMessage({ source: 'nl-tt-iso', t: 'fetchRoom', reqId, url }, location.origin);
    } catch {
      clearTimeout(timer);
      pendingRoomReqs.delete(reqId);
      resolve(null);
    }
  });
}

/** @param {string} url */
async function tryJson(url) {
  if (!url) return null;
  try {
    const res = await fetch(url, { credentials: 'include', signal: platformFetchTimeoutSignal(), headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`tt_${res.status}`);
    return await res.json();
  } catch (e) {
    diag.apiFail += 1;
    diag.lastError = String(/** @type {any} */ (e)?.message || e).slice(0, 80);
    return null;
  }
}

/** @param {Uint8Array} b */
async function gunzip(b) {
  const stream = new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

// ---- ギフトの一覧(ページが読んだ gift/list の写し)----
/** @type {Map<string, import('../../src/lib/tiktok/ttParse.js').TtGiftInfo>} */
let giftInfo = new Map();

// ---- ページのソケットの様子 ----
/** @type {Set<string>} 開いているソケットの部屋 */
const openRooms = new Set();
/** @type {Set<string>} 一度でも開いた部屋 */
const seenRooms = new Set();
/** @type {{ roomId: string, buf: ArrayBuffer, history: boolean }[]} 配信の情報より先に来た受信(roomId は URL の部屋・history は直近のコメントの応答) */
let early = [];
/** @type {{ roomId: string, text: string, msgId: string, at: number }[]} 読み取りが始まる前に受け付けられた自分のコメント */
let earlyOwn = [];
/** @type {{ no: number, text: string, state: string }[]} ページが出した送信と応答(state は '' = まだ・ok・refused・unread) */
let ownSends = [];
const EARLY_OWN_MS = 60_000;

// ---- 1配信ぶんの読み取り ----
/**
 * @typedef {{ uniqueId: string, roomId: string, key: string, startedAt: number, onFrame: (buf: ArrayBuffer, socketRoomId: string, history: boolean) => void, addOwn: (text: string, msgId?: string, at?: number) => boolean, stop: () => void }} Reader
 */
let current = /** @type {null | Reader} */ (null);
/** @type {null | { count: number, rounded: boolean, source: string, noun?: string, raw?: string }} */
let lastTtFollow = null;
/** ソケットから来た視聴数(次の配信情報の送信で使う) */
let latestViewers = /** @type {number | null} */ (null);
/** ソケット・部屋情報から来た累計いいね数 */
let latestLikes = /** @type {number | null} */ (null);

/**
 * @param {string} uniqueId
 * @param {string} roomId
 * @param {string} key
 * @returns {Reader}
 */
function startReader(uniqueId, roomId, key) {
  let stopped = false;
  let flushTimer = 0;
  let boardAt = 0;
  /** @type {any[]} */
  let pending = [];
  /** @type {Set<string>} */
  const seen = new Set();
  const combo = createTtComboTracker();
  const ownEcho = createOwnCommentEcho();
  // 受信は順番どおりに解く(gzip を解くのが非同期のため)
  let chain = Promise.resolve();

  const flush = () => {
    flushTimer = 0;
    if (stopped || !pending.length) return;
    const rows = pending.sort((a, b) => a.postedAtMs - b.postedAtMs);
    pending = [];
    diag.items += rows.length;
    chatSender.send({ videoId: key, chatFilterLabel: '', items: rows });
    saveDiagSoon();
  };
  /** @param {any} r */
  const add = (r) => {
    if (!r || seen.has(r.id)) return;
    seen.add(r.id);
    if (seen.size > MAX_SEEN) seen.delete(/** @type {string} */ (seen.values().next().value));
    if (r.kind === 'follow') diag.follows += 1;
    else if (r.giftName) {
      diag.gifts += 1;
      diag.giftCoin += r.amount;
      if (r.giftName === 'ギフト' || /^[\x20-\x7e]+$/.test(r.giftName)) diag.unknownGiftNames += 1;
    } else diag.comments += 1;
    scheduleTtCommenterFollowers([r]);
    pending.push(r);
    if (!flushTimer) flushTimer = setTimeout(flush, FLUSH_MS);
  };
  /** @param {any[]} list */
  const addGifts = (list) => {
    for (const g of list) add(ttGiftRow(g, uniqueId));
  };

  /** @param {{ type: string, payload: Uint8Array, msgId: string }} m */
  const onMessage = (m) => {
    diag.types[m.type] = (diag.types[m.type] || 0) + 1;
    const now = Date.now();
    if (m.type === 'WebcastChatMessage') {
      const r = parseTtChat(m.payload, { msgId: m.msgId, uniqueId, nowMs: now });
      if (r && seen.has(r.id)) return;
      if (r && ownEcho.isEcho(r.channelId, r.text, now)) {
        seen.add(r.id);
        diag.ownEchoed += 1;
      } else if (r) add(r);
      else {
        diag.dropped += 1;
        const why = `chat:${ttChatDropReason(m.payload, m.msgId)}`;
        diag.dropReasons[why] = (diag.dropReasons[why] || 0) + 1;
      }
    } else if (m.type === 'WebcastSocialMessage') {
      const r = parseTtSocialFollow(m.payload, { msgId: m.msgId, uniqueId, nowMs: now });
      if (r) add(r);
    } else if (m.type === 'WebcastGiftMessage') {
      const g = parseTtGift(m.payload, { gifts: giftInfo, nowMs: now, msgId: m.msgId });
      if (g) addGifts(combo.push(g, now));
      else {
        diag.dropped += 1;
        diag.dropReasons['gift:bad'] = (diag.dropReasons['gift:bad'] || 0) + 1;
      }
    } else if (m.type === 'WebcastRoomUserSeqMessage') {
      const s = parseTtRoomUserSeq(m.payload);
      if (s.viewers != null) latestViewers = s.viewers;
      if (s.rows.length && now - boardAt >= BOARD_EVERY_MS) {
        boardAt = now;
        diag.boardRows = s.rows.length;
        // 配信中の視聴者の順位(この配信の分・score つき)
        safeSendMessage({ type: 'YT_LEADERBOARD', payload: { videoId: key, rows: s.rows, period: 'STREAM' } });
      }
    } else if (m.type === 'WebcastMemberMessage') {
      const v = parseTtMemberViewers(m.payload);
      if (v != null) latestViewers = v;
    } else if (m.type === 'WebcastLikeMessage') {
      const lk = parseTtLikeTotal(m.payload);
      if (lk != null && (latestLikes == null || lk > latestLikes)) latestLikes = lk;
    } else if (/Chat|Emote|Barrage|Comment/i.test(m.type)) {
      // コメント欄に出るのに読んでいない型があるかもしれない(画面と記録の差の手がかり)
      diag.chatLikeSkipped[m.type] = (diag.chatLikeSkipped[m.type] || 0) + 1;
    }
  };

  /** ソケットの受信 → 本体(読めなければ null) @param {Uint8Array} raw */
  const unwrapFrame = async (raw) => {
    diag.frames += 1;
    const f = parseTtPushFrame(raw);
    if (!f?.gzip) return f && f.payload;
    try {
      return await gunzip(f.payload);
    } catch {
      diag.gzipFail += 1;
      return null;
    }
  };

  /**
   * @param {ArrayBuffer} buf @param {string} socketRoomId URL の部屋(使い回しのソケットでは前の配信のまま)
   * @param {boolean} history 直近のコメントの応答か(包みが無く、本体がそのまま入っている)
   */
  const onFrame = (buf, socketRoomId, history) => {
    chain = chain.then(async () => {
      if (stopped) return;
      if (history) diag.historyLoads += 1;
      const raw = new Uint8Array(buf);
      const body = history ? raw : await unwrapFrame(raw);
      if (!body) return;
      let keptForNext = false;
      for (const m of parseTtResponse(body)) {
        // どの部屋のメッセージかは中身(common の部屋の番号)で見分ける。中身に無いときだけ URL の部屋で
        const msgRoom = ttMessageRoomId(m.payload);
        if (msgRoom ? msgRoom !== roomId : socketRoomId !== roomId) {
          diag.otherRoomMsgs += 1;
          // 別の配信へ移った直後(配信の情報を読む前)の分かもしれないので、次の読み取りのためにためる
          if (msgRoom && !keptForNext) {
            keptForNext = true;
            early.push({ roomId: socketRoomId, buf, history });
            if (early.length > 400) early.shift();
          }
          continue;
        }
        if (msgRoom && socketRoomId !== roomId) diag.reusedSocketMsgs += 1;
        // この配信のメッセージが届いた=ソケットはこの配信を運んでいる(ログインの知らせを出さない)
        //   直近のコメントの応答だけでは、新しいコメントが届くかは分からない
        if (!history) seenRooms.add(roomId);
        try {
          onMessage(m);
        } catch {
          diag.dropped += 1;
        }
      }
      saveDiagSoon();
    });
  };

  /**
   * 送信が受け付けられた自分のコメントを記録に足す。TikTok は送った本人の接続へは返さない(ページが自分で画面に足している)。
   * @param {string} text @param {string} [msgId] @param {number} [at] 受け付けられた時刻
   */
  const addOwn = (text, msgId, at = Date.now()) => {
    if (stopped) return false;
    const now = Date.now();
    const viewer = parseTtViewer(document.getElementById('__UNIVERSAL_DATA_FOR_REHYDRATION__')?.textContent || '');
    const r = viewer && ttOwnChatRow(viewer, { text, msgId, uniqueId, nowMs: at });
    let added = false;
    if (!viewer) diag.ownNoViewer += 1;
    else if (r && ownEcho.shouldAdd(r.channelId, r.text, now) && !seen.has(r.id)) {
      diag.ownAdded += 1;
      add(r);
      added = true;
    }
    saveDiagSoon();
    return added;
  };

  const comboTimer = setInterval(() => {
    if (stopped) return;
    const due = combo.flushDue(Date.now());
    if (due.length) {
      diag.comboTimeouts += due.length;
      addGifts(due);
    }
  }, 1000);

  return {
    uniqueId,
    roomId,
    key,
    startedAt: Date.now(),
    onFrame,
    addOwn,
    stop: () => {
      // 連打の途中で止まったギフトも、見た中で一番大きい数で残す
      addGifts(combo.flushDue(Date.now(), true));
      flush();
      stopped = true;
      clearInterval(comboTimer);
      if (flushTimer) clearTimeout(flushTimer);
    },
  };
}

// ---- ログインしていないときの知らせ ----
const NOTE_ID = 'nl-tt-login-note';
/** @param {boolean} show */
function setLoginNote(show) {
  const el = document.getElementById(NOTE_ID);
  if (!show) {
    el?.remove();
    return;
  }
  if (el || !document.body) return;
  const box = document.createElement('div');
  box.id = NOTE_ID;
  box.setAttribute('role', 'status');
  box.style.cssText =
    'position:fixed;right:12px;bottom:12px;z-index:2147483646;max-width:320px;padding:10px 32px 10px 12px;border-radius:10px;' +
    'background:rgba(20,20,28,.92);color:#fff;font:13px/1.5 system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.35)';
  box.textContent = '追憶のきらめき: TikTok にログインしていないため、コメントとギフトが届かず記録できません。ログインしてからこの配信を開き直してください。';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = '×';
  close.setAttribute('aria-label', '閉じる');
  close.style.cssText = 'position:absolute;top:4px;right:6px;border:0;background:none;color:#fff;font-size:16px;cursor:pointer';
  close.addEventListener('click', () => {
    dismissed = true;
    box.remove();
  });
  box.appendChild(close);
  appendPageUi(document.body, box);
}
let dismissed = false;

function checkLogin() {
  if (!current) return setLoginNote(false);
  const ok = seenRooms.has(current.roomId);
  if (ok) {
    if (diag.stopReason === 'login-required') {
      diag.stopReason = '';
      diag.stoppedAt = 0;
      saveDiagSoon();
    }
    return setLoginNote(false);
  }
  if (Date.now() - current.startedAt < LOGIN_WAIT_MS) return;
  if (diag.stopReason !== 'login-required') {
    diag.stopReason = 'login-required';
    diag.stoppedAt = Date.now();
    saveDiagSoon();
  }
  if (!dismissed) setLoginNote(true);
}

// ---- ページの世界からの写し ----
window.addEventListener('message', (ev) => {
  if (ev.source !== window) return;
  const d = ev.data;
  if (!d || d.source !== FROM_MAIN) return;
  if (d.t === 'roomRes') {
    const fn = pendingRoomReqs.get(String(d.reqId || ''));
    if (fn) fn({ ok: Boolean(d.ok), status: Number(d.status) || 0, json: d.json || null });
    return;
  }
  const roomId = String(d.roomId || '');
  if (d.t === 'open') {
    openRooms.add(roomId);
    seenRooms.add(roomId);
    diag.wsOpens += 1;
    diag.wsState = 'open';
    saveDiagSoon();
  } else if (d.t === 'close') {
    openRooms.delete(roomId);
    diag.wsState = openRooms.size ? 'open' : 'closed';
    saveDiagSoon();
  } else if (d.t === 'state') {
    for (const r of Array.isArray(d.rooms) ? d.rooms : []) {
      openRooms.add(String(r));
      seenRooms.add(String(r));
    }
    if (openRooms.size) diag.wsState = 'open';
  } else if (d.t === 'gifts') {
    const list = parseTtGiftList(d.json);
    if (list.length) {
      giftInfo = new Map(list.map((g) => [g.id, g]));
      diag.giftList = giftInfo.size;
      saveDiagSoon();
    }
  } else if (d.t === 'ownChatSent') {
    ownSends = [...ownSends.slice(-19), { no: Number(d.no), text: String(d.text || ''), state: '' }];
  } else if (d.t === 'ownChat') {
    const sending = ownSends.find((x) => x.no === Number(d.no));
    if (sending) sending.state = String(d.state);
    if (d.state !== 'ok') return;
    const own = { roomId, text: String(d.text || ''), msgId: String(d.msgId || ''), at: Date.now() };
    // 部屋の番号が無い応答は、今のページの配信を読んでいるときだけ受け取る(移動の途中で前の配信に入れない)
    if (current && (roomId ? roomId === current.roomId : parseTtUniqueIdFromUrl(location.href) === current.uniqueId)) {
      diag.ownAccepted += 1;
      current.addOwn(own.text, own.msgId);
    } else if (roomId) earlyOwn = [...earlyOwn.slice(-19), own];
  } else if ((d.t === 'frame' || d.t === 'history') && d.buf instanceof ArrayBuffer) {
    // ★ページはソケットを配信をまたいで使い回す(URL の room_id は最初の配信のまま・2026-11-12 PC)。
    //   URL の部屋では振り分けず、今の配信の読み取りに渡して中身の部屋の番号で見分ける
    const history = d.t === 'history';
    if (current) {
      if (!history && current.roomId !== roomId) diag.otherRoomFrames += 1;
      current.onFrame(d.buf, roomId, history);
    } else {
      // 配信の情報より先に来た分は、読み取りが始まるまでためる
      early.push({ roomId, buf: d.buf, history });
      if (early.length > 400) early.shift();
    }
  }
});
// ためていた分をもらう(入口が document_idle なので、ページのソケットのほうが先に開いている)
try {
  window.postMessage({ source: 'nl-tt-iso', t: 'hello' }, location.origin);
} catch {
  /* no-op */
}

// 記録中でなくても同じページは決めた間隔でしか読まない(2026-11-09 PC 実測: 配信が終わったページで毎秒読み 403 になった)
const infoGate = createInfoPollGate({ liveMs: META_EVERY_MS, idleMs: 60_000, failBaseMs: 30_000, failMaxMs: 300_000 });
let checking = false;

async function check() {
  if (checking) return;
  const uniqueId = parseTtUniqueIdFromUrl(location.href);
  if (!uniqueId) {
    if (current) {
      current.stop();
      current = null;
    }
    diag.uniqueId = '';
    setLoginNote(false);
    return;
  }
  if (!infoGate.due(uniqueId, Date.now())) return checkLogin();
  checking = true;
  try {
    const url = ttRoomInfoUrl(uniqueId);
    const roomJson = (await fetchRoomViaMain(url)) || (await tryJson(url));
    // API が 200 でエラー入りの JSON({statusCode, data:null})を返すこともあるので、読めなければページの初期データへ
    const apiInfo = parseTtRoomInfo(roomJson);
    const sigiInfo = parseTtRoomInfoFromSigiState(document.getElementById('SIGI_STATE')?.textContent || '', uniqueId);
    const info = apiInfo || sigiInfo;
    infoGate.done(uniqueId, !info ? 'fail' : info.isLive ? 'live' : 'idle', Date.now());
    diag.uniqueId = uniqueId;
    if (!info) return saveDiagSoon();
    diag.live = info.isLive;
    diag.liveStatus[String(info.status)] = (diag.liveStatus[String(info.status)] || 0) + 1;
    if (!info.isLive) {
      if (current) {
        const endedKey = current.key;
        current.stop();
        current = null;
        safeSendMessage({
          type: 'YT_STREAM_META',
          payload: { videoId: endedKey, endedAt: Date.now(), ...(lastTtFollow ? { followerSample: { ...lastTtFollow, at: Date.now(), force: true } } : {}) },
        });
      }
      diag.streamKey = '';
      setLoginNote(false);
      return saveDiagSoon();
    }
    const key = buildTtStreamKey(uniqueId, { roomId: info.roomId });
    if (!key) return saveDiagSoon();
    if (!current || current.key !== key) {
      current?.stop();
      // 前の配信の数を新しい配信に持ち越さない(いいねは「大きい方」で上書きする作りなので特に)
      latestViewers = null;
      latestLikes = null;
      lastTtFollow = null;
      resetStreamDiag(diag);
      current = startReader(uniqueId, info.roomId, key);
      diag.streamKey = key;
      diag.roomId = info.roomId;
      diag.stopReason = '';
      diag.stoppedAt = 0;
      // 先に来ていた受信を渡す(どの部屋かは中身で見分ける)
      const list = early;
      early = [];
      for (const e of list) current.onFrame(e.buf, e.roomId, e.history);
      const owns = earlyOwn;
      earlyOwn = [];
      for (const o of owns) {
        if (o.roomId !== info.roomId || Date.now() - o.at > EARLY_OWN_MS) continue;
        diag.ownAccepted += 1;
        current.addOwn(o.text, o.msgId, o.at);
      }
    }
    // 部屋情報 API の視聴者数は実際より小さいことがある(2026-12-05 PC 実測: API 15・ページの初期データ 161・画面 約140)。
    //   ソケットの数が来るまでは、同じ配信のページ初期データ(SIGI_STATE)と比べて大きい方を出す
    const sigiViewers = sigiInfo && sigiInfo.roomId === info.roomId ? sigiInfo.viewers : null;
    const viewers = latestViewers ?? (info.viewers != null && sigiViewers != null ? Math.max(info.viewers, sigiViewers) : info.viewers ?? sigiViewers);
    const roomLikesRaw = Number(/** @type {any} */ (roomJson)?.data?.like_count ?? /** @type {any} */ (roomJson)?.data?.stats?.like_count);
    const roomLikes = Number.isFinite(roomLikesRaw) && roomLikesRaw >= 0 ? Math.floor(roomLikesRaw) : null;
    const likes = latestLikes != null ? (roomLikes != null ? Math.max(latestLikes, roomLikes) : latestLikes) : roomLikes;
    const ttFollow = followerSampleFromTikTokRoom(roomJson) || followerSampleFromDom(document, 'tiktok');
    if (ttFollow) lastTtFollow = ttFollow;
    safeSendMessage({
      type: 'YT_STREAM_META',
      payload: {
        videoId: key,
        title: info.title || `${info.name || `@${uniqueId}`}の配信`,
        broadcasterName: info.name || `@${uniqueId}`,
        // 人キーはコメントと同じ tt:<userId>(配信者が自分でコメントしたときに同じ人として扱う)。分からなければ名前で
        broadcasterChannelId: info.userId ? `tt:${info.userId}` : `tt:@${uniqueId}`,
        broadcasterHandle: uniqueId,
        broadcasterIconUrl: info.iconUrl || '',
        concurrentViewers: viewers != null && viewers >= 0 ? viewers : undefined,
        ...(viewers == null || viewers < 0 ? { viewersRead: false } : {}),
        ...(info.startedAtMs ? { startedAt: info.startedAtMs, startedAtApprox: false } : {}),
        ...(likes != null ? { platformStats: { likes } } : {}),
        ...(ttFollow ? { followerSample: { ...ttFollow, at: Date.now() } } : {}),
      },
    });
    checkLogin();
    saveDiagSoon();
  } finally {
    checking = false;
  }
}

// ---- サイドパネル・会場からのコメント送信 ----
// 入力欄は data-e2e="room-chat-input-field"(DIV・contenteditable・最大 150 字)、送信は room-chat-send-btn(2026-11-09 PC 実測)。
//   ログインしていないと同じ欄の placeholder が「コメントをオフにする」になる。
const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));
const INPUT_SEL = '[data-e2e="room-chat-input-field"]';
const SEND_SEL = '[data-e2e="room-chat-send-btn"]';

const sendOnce = createSendOnce();

/** @param {string} reason */
function noteSendFail(reason) {
  try {
    void chrome.storage.local.set({ yt_diag_tt_send_fail: { at: Date.now(), reason, uniqueId: diag.uniqueId } });
  } catch {
    /* no-op */
  }
}

const norm = (/** @type {string | null | undefined} */ s) => String(s || '').replace(/\s+/g, ' ').trim();

/** ページのコメント欄に、自分のその文の行がいくつ出ているか(ほかの人の同じ文は数えない) @param {string} text */
function ownRowsOf(text) {
  const me = parseTtViewer(document.getElementById('__UNIVERSAL_DATA_FOR_REHYDRATION__')?.textContent || '')?.nickname;
  if (!me) return 0;
  return [...document.querySelectorAll('[data-e2e="chat-message"]')].filter((row) => {
    const name = row.querySelector('[data-e2e="message-owner-name"]');
    return norm(name?.textContent) === me && [...row.querySelectorAll('div')].some((el) => !el.childElementCount && !name?.contains(el) && norm(el.textContent) === text);
  }).length;
}

/**
 * 送信の応答を写せなかったときの控え。ページのコメント欄に自分の行が増えたのを確かめてから足す。
 * 応答を待っている間は足さない(おくれて届いた応答と二重になる)。
 * @param {Reader} reader @param {string} text @param {number} lastNo 押す前の最後の送信の番号 @param {number} rowsBefore
 */
async function addOwnFromPage(reader, text, lastNo, rowsBefore) {
  await sleep(3000);
  const mine = ownSends.find((x) => x.no > lastNo && (!x.text || norm(x.text) === text));
  for (let i = 0; mine && !mine.state && i < 30; i += 1) await sleep(1000);
  if ((mine && mine.state !== 'unread') || reader !== current || ownRowsOf(text) <= rowsBefore) return;
  if (reader.addOwn(text)) diag.ownFromPage += 1;
}

try {
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.type !== 'TT_SEND_COMMENT') return undefined;
    sendOnce(String(msg.text || ''), async () => {
      const text = String(msg.text || '').replace(/\s+/g, ' ').trim().slice(0, 150);
      if (!text) return { ok: false, reason: 'empty' };
      return await withRevealedVenueOfficialComposer(document, async () => {
      const input = (await waitForUsableChatInput(() => findUsableChatInput(document, INPUT_SEL), { sleep })).input;
      if (!input) {
        noteSendFail('no-input');
        return { ok: false, reason: 'no-input' };
      }
      const ph = `${input.getAttribute('placeholder') || ''} ${input.getAttribute('data-placeholder') || ''} ${input.getAttribute('aria-placeholder') || ''}`;
      if (/コメントをオフ/.test(ph) || diag.stopReason === 'login-required') {
        noteSendFail('not-signed-in');
        return { ok: false, reason: 'not-signed-in' };
      }
      // contenteditable は値を入れる口が無いので、ページの入力と同じ insertText で入れ、入ったのを確かめてから押す(共通の口)
      const inserted = await insertTextIntoChatEditableAsync(input, text, { sleep });
      if (!inserted.ok) {
        noteSendFail(inserted.reason);
        return { ok: false, reason: inserted.reason };
      }
      await sleep(150);
      const reader = current;
      const lastNo = ownSends.at(-1)?.no || 0;
      const rowsBefore = ownRowsOf(text);
      const btn = /** @type {HTMLElement | null} */ (document.querySelector(SEND_SEL));
      if (btn) btn.click();
      else {
        const opts = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
        input.dispatchEvent(new KeyboardEvent('keydown', opts));
        input.dispatchEvent(new KeyboardEvent('keyup', opts));
      }
      const sent = await confirmChatSent({ text, written: input, findBox: () => findUsableChatInput(document, INPUT_SEL), sleep });
      try {
        void chrome.storage.local.set({ yt_diag_tt_send_last: { at: Date.now(), ok: sent.ok, boxGone: sent.boxGone, len: text.length, uniqueId: diag.uniqueId, via: btn ? 'button' : 'enter' } });
      } catch {
        /* no-op */
      }
      if (!sent.ok) noteSendFail(sent.reason);
      else if (reader) {
        diag.ownSent += 1;
        void addOwnFromPage(reader, text, lastNo, rowsBefore);
      }
      return { ok: sent.ok, reason: sent.reason };
      });
    })
      .then((r) => sendResponse(r))
      .catch((e) => sendResponse({ ok: false, reason: String(e) }));
    return true;
  });
} catch {
  /* 拡張が入れ替わった直後 */
}

const ttWatchSched = createPageWatchScheduler({
  baseTickMs: 1000,
  getUrl: () => String(location.href || ''),
  isHidden: () => isVenuePageHidden(document),
  isAlive: () => isExtensionContextAlive(),
  onUrlChange: () => {
    infoGate.reset();
  },
});
ttWatchSched.register({
  id: 'tt-watch',
  intervalMs: 1000,
  hiddenMode: 'throttle',
  hiddenIntervalMs: 10_000,
  runOnUrlChange: true,
  run: () => {
    void check();
  },
});
ttWatchSched.start();
const resumeTtWatch = () => {
  if (!current) infoGate.reset();
  ttWatchSched.start();
  ttWatchSched.kick();
};
document.addEventListener('visibilitychange', () => {
  if (!isVenuePageHidden(document)) resumeTtWatch();
});
window.addEventListener('pagehide', () => {
  ttWatchSched.stop();
  if (current?.key && lastTtFollow) {
    safeSendMessage({ type: 'YT_STREAM_META', payload: { videoId: current.key, followerSample: { ...lastTtFollow, at: Date.now(), force: true } } });
  }
  current?.stop();
  current = null;
  infoGate.reset();
});
window.addEventListener('pageshow', (ev) => {
  if (ev?.persisted || !current) resumeTtWatch();
});
if (window.top === window) startOrphanTabAutoReloadInPage(() => isExtensionContextAlive());
