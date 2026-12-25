// sr-content-entry.js — SHOWROOM の部屋のページ(www.showroom-live.com/r/<room_url_key>)で、コメントとギフトを読んで記録に渡す入口。
/* global chrome, WebSocket, location, setTimeout, clearTimeout, setInterval, clearInterval, window, fetch, document, KeyboardEvent */
//
// ★設計(council/showroom-support-PLAN.md・Kick の kick-content-entry.js と同じ形)
//   - 形は 2026-11-08 の PC 実測(本物・ログインなし)から。ページ自身と同じ口を読む:
//     部屋 /api/room/status → ソケット wss://<bcsvr_host>/ に「SUB\t<bcsvr_key>」(t=1 コメント・t=2 ギフト)。
//     開いた時点の分は comment_log・gift_log から(同じコメントはソケットと同じ id になる=重ねない)。
//   - ギフトの pt は gift_list の point × 個数。無料のギフト(星・種)は記録しない(数が多すぎる・計器でだけ数える)。
//   - 公式の順位(summary_ranking・pt つき)を YouTube のトップファンと同じ口(YT_LEADERBOARD)へ。
//   - 記録は YT_STREAM_META / YT_CHAT_ITEMS へ。配信キーは 'sr.<room_url_key>.<live_id>'。
//   - 配信の終わりは /api/room/status の is_live で見る(ソケットの終わりの知らせは実測で見ていない)。

import {
  parseSrRoomKeyFromUrl,
  srRoomStatusUrl,
  srRoomProfileUrl,
  srLiveApiUrl,
  parseSrRoomStatus,
  parseSrLiveInfo,
  srSocketUrl,
  parseSrSocketFrame,
  parseSrGiftList,
  parseSrComment,
  parseSrGift,
  srUserProfileUrl,
  followerCountFromSrUserProfile,
  srLogRows,
  parseSrRanking,
  buildSrStreamKey,
} from '../../src/lib/showroom/srParse.js';
import { startPageStallWatch } from '../../src/lib/stallTrace.js';
import { scheduleInfluenceRead } from '../../src/extension/influenceCacheClient.js';
try {
  const stallRoot = /** @type {any} */ (globalThis);
  if (!stallRoot.__nlStallWatch) {
    stallRoot.__nlStallWatch = startPageStallWatch({
      file: 'sr-content-entry.js',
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
import { srEventAndSupportUrl, parseSrEventStats, parseSrEventBoard } from '../../src/lib/platform/platformStats.js';
import { createSharedDiagSaver } from './sharedDiagSaver.js';
import { platformFetchTimeoutSignal } from '../../src/lib/platform/fetchTimeout.js';
import { followerSampleFromDom, followerSampleFromShowroom } from '../../src/lib/platform/followerCountSample.js';
import { createSlowFollowerFetch } from '../../src/lib/platform/slowFollowerFetch.js';
import { findSrCommentInput, findSrSendButton } from '../../src/lib/showroom/srCommentInput.js';
import { withRevealedVenueOfficialComposer } from '../../src/lib/venueRevealOfficialComposer.js';
import { insertTextIntoChatEditableAsync, waitForUsableChatInput } from '../../src/lib/chat/slateEditableInsert.js';
import { confirmChatSent, createSendOnce } from '../../src/lib/chat/chatSendConfirm.js';
import { createChatItemsSender } from './chatItemsSender.js';

const META_EVERY_MS = 30_000;
const BOARD_EVERY_MS = 60_000;
const FLUSH_MS = 200;
const PING_MS = 60_000;
const MAX_SEEN = 8000;

/** 計器(状態速報と同じく storage に置く) */
const diag = {
  v: 1,
  roomKey: '',
  roomId: '',
  streamKey: '',
  live: /** @type {boolean | null} */ (null),
  wsState: 'idle',
  wsConnects: 0,
  frames: 0,
  /** @type {Record<string, number>} ソケットの t ごとの数(知らない t に気づくため) */
  types: {},
  comments: 0,
  gifts: 0,
  freeGifts: 0,
  unknownGifts: 0,
  giftPt: 0,
  backlog: 0,
  historyItems: 0,
  historyPages: 0,
  historyStopReason: '',
  items: 0,
  dropped: 0,
  giftList: 0,
  boardRows: 0,
  boardFrom: '',
  /** イベントの数字(event_and_support)。'' = まだ読んでいない・'none' = イベントに出ていない */
  eventStats: '',
  subBoardRows: 0,
  apiFail: 0,
  lastError: '',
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

const saveDiagSoon = createSharedDiagSaver('yt_diag_sr_chat', diag);

/** @param {string} url */
async function getJson(url) {
  const res = await fetch(url, { credentials: 'include', signal: platformFetchTimeoutSignal(), headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`sr_${res.status}`);
  return res.json();
}
/** @param {string} url */
async function tryJson(url) {
  if (!url) return null;
  try {
    return await getJson(url);
  } catch (e) {
    diag.apiFail += 1;
    diag.lastError = String(/** @type {any} */ (e)?.message || e).slice(0, 80);
    return null;
  }
}

// ---- 1配信ぶんの読み取り ----
// roomId は読み取りを始めた部屋の番号。ページ内で別の部屋へ移ると diag.roomId は先に移った先になるので、前の記録の分はこちらで頼む
let current = /** @type {null | { roomKey: string, roomId: string, key: string, stop: () => void }} */ (null);
/** @type {null | { count: number, rounded: boolean, source: string, noun?: string, raw?: string }} */
const slowSrFollow = createSlowFollowerFetch();

/**
 * /api/room/profile の follower_num を1回。ログインのクッキーは付けない。view_num は使わない。
 * @param {string} roomId
 * @param {string} videoKey
 * @param {{ force?: boolean }} [opts]
 */
function requestSrFollowers(roomId, videoKey, opts = {}) {
  const ticket = slowSrFollow.claim(videoKey, { hidden: document.hidden, force: opts.force === true });
  if (!ticket) {
    if (opts.force === true) slowSrFollow.whenIdle(() => requestSrFollowers(roomId, videoKey, opts));
    return;
  }
  const url = srRoomProfileUrl(roomId);
  if (!url) {
    slowSrFollow.finish(ticket, false);
    return;
  }
  void (async () => {
    let ok = false;
    try {
      const res = await fetch(url, {
        credentials: 'omit',
        headers: { Accept: 'application/json' },
        keepalive: true,
        signal: platformFetchTimeoutSignal(),
      });
      if (!res.ok) throw new Error(`sr_profile_${res.status}`);
      const sample = followerSampleFromShowroom(await res.json());
      if (sample && slowSrFollow.currentKey() === videoKey) {
        ok = true;
        safeSendMessage({
          type: 'YT_STREAM_META',
          payload: { videoId: videoKey, followerSample: { ...sample, at: Date.now(), ...(opts.force ? { force: true } : {}) } },
        });
      }
    } catch {
      ok = false;
    } finally {
      slowSrFollow.finish(ticket, ok);
    }
  })();
}

/** 終わりの人数は裏方が読む。ページが閉じる fetch は移動で消える。 */
let srEndArmKey = '';
let srEndArmAt = 0;
/** @type {null | { platform: 'showroom', videoKey: string, roomKey: string, roomId: string }} */
let srLeavePayload = null;
/** @param {string} roomId @param {string} roomKey @param {string} videoKey */
function armSrFollowerEnd(roomId, roomKey, videoKey) {
  if (!videoKey || !roomId || !roomKey) return;
  srLeavePayload = { platform: 'showroom', videoKey, roomKey, roomId };
  const now = Date.now();
  if (srEndArmKey === videoKey && now - srEndArmAt < 60_000) return;
  srEndArmKey = videoKey;
  srEndArmAt = now;
  safeSendMessage({ type: 'YT_FOLLOWER_END_ARM', ...srLeavePayload });
}
/** 閉じる・about:blank へ移る。URL が見えなくても、部屋番号を知らせて裏方に読ませる。 */
function leaveSrFollowerEnd() {
  if (!srLeavePayload) return;
  safeSendMessage({ type: 'YT_FOLLOWER_END_LEAVE', ...srLeavePayload });
}
/** @param {string} roomId @param {string} roomKey @param {string} videoKey */
function askSrFollowerEnd(roomId, roomKey, videoKey) {
  srEndArmAt = 0;
  armSrFollowerEnd(roomId, roomKey, videoKey);
  safeSendMessage({
    type: 'YT_FOLLOWER_END_NOW',
    platform: 'showroom',
    videoKey,
    roomKey,
    roomId,
  });
}
/** いまの配信のイベントの数字(読めたあとだけ YT_STREAM_META に付ける) */
let srStats = /** @type {null | { key: string, stats: Record<string, any> | null }} */ (null);

/**
 * @param {string} roomId
 * @param {string} key
 * @param {{ bcsvrHost: string, bcsvrKey: string }} bc
 */
function startReader(roomId, key, bc) {
  let stopped = false;
  /** @type {WebSocket | null} */
  let ws = null;
  let backoff = 1000;
  let reconnectTimer = 0;
  let flushTimer = 0;
  let boardAt = 0;
  /** @type {any[]} */
  let pending = [];
  /** @type {Set<string>} */
  const seen = new Set();
  /** @type {Map<string, import('../../src/lib/showroom/srParse.js').SrGift>} */
  let gifts = new Map();
  /**
   * 影響力の札の人数(公開プロフィールのフォロワー数)を控えに読む
   * @param {unknown} channelId
   * @param {boolean} [later] 話している人が待っていないときだけ読む(公式の順位表だけに載った人)
   */
  const readFollowers = (channelId, later = false) => {
    if (typeof channelId !== 'string' || !/^sr:\d{1,20}$/.test(channelId)) return;
    const uid = channelId.slice(3);
    scheduleInfluenceRead(channelId, async () => {
      const url = srUserProfileUrl(uid);
      if (!url) return null;
      const res = await fetch(url, { credentials: 'omit', headers: { Accept: 'application/json' }, signal: platformFetchTimeoutSignal() });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error('sr_user');
      return followerCountFromSrUserProfile(await res.json(), uid);
    }, { later });
  };

  const flush = () => {
    flushTimer = 0;
    if (stopped || !pending.length) return;
    const items = pending.sort((a, b) => a.postedAtMs - b.postedAtMs);
    pending = [];
    diag.items += items.length;
    chatSender.send({ videoId: key, chatFilterLabel: '', items });
    saveDiagSoon();
  };
  /** @param {any} r */
  const push = (r) => {
    if (!r) {
      diag.dropped += 1;
      return;
    }
    if (r.free) {
      diag.freeGifts += 1;
      return;
    }
    if (seen.has(r.id)) return;
    seen.add(r.id);
    if (seen.size > MAX_SEEN) seen.delete(/** @type {string} */ (seen.values().next().value));
    if (r.giftName) {
      diag.gifts += 1;
      diag.giftPt += r.amount;
      if (!r.amount) diag.unknownGifts += 1;
    } else diag.comments += 1;
    pending.push(r);
    readFollowers(r.channelId);
    if (!flushTimer) flushTimer = setTimeout(flush, FLUSH_MS);
  };

  const loadGifts = async () => {
    const m = parseSrGiftList(await tryJson(srLiveApiUrl('gift_list', roomId)));
    if (m.size) gifts = m;
    diag.giftList = gifts.size;
  };

  const loadBoard = async () => {
    const [summary, stage, eventJson] = await Promise.all([
      tryJson(srLiveApiUrl('summary_ranking', roomId)),
      tryJson(srLiveApiUrl('stage_user_list', roomId)),
      tryJson(srEventAndSupportUrl(roomId)),
    ]);
    if (stopped) return;
    // イベントの数字(部屋の画面の「現在のランキング・支援pt」「目標Lv」)と貢献ランキング(「貢献ユーザー」)。
    //   読めなかったとき(null)は前の値のまま。読めてイベントが無ければ消す。
    if (eventJson) {
      const stats = parseSrEventStats(eventJson);
      srStats = { key, stats };
      diag.eventStats = stats ? `rank${stats.eventRank ?? '-'}` : 'none';
      // 次の部屋の読み(30秒)を待たずにまとめへ(いま見ている配信は奪わない)
      safeSendMessage({ type: 'YT_STREAM_META', payload: { videoId: key, platformStats: stats, claimActive: false } });
      const sub = parseSrEventBoard(eventJson);
      diag.subBoardRows = sub ? sub.rows.length : 0;
      if (sub) safeSendMessage({ type: 'YT_LEADERBOARD', payload: { videoId: key, ...sub } });
    }
    const rows = parseSrRanking(summary, stage);
    boardAt = Date.now();
    if (!rows.length) return;
    diag.boardRows = rows.length;
    diag.boardFrom = rows.some((r) => r.xp > 0) ? 'summary' : 'stage';
    safeSendMessage({ type: 'YT_LEADERBOARD', payload: { videoId: key, rows } });
    // 順位表の人は話していなくても顔に札を出すので、人数も聞く
    for (const r of rows) readFollowers(r.id, true);
    saveDiagSoon();
  };

  const loadBacklog = async () => {
    const [cl, gl] = await Promise.all([tryJson(srLiveApiUrl('comment_log', roomId)), tryJson(srLiveApiUrl('gift_log', roomId))]);
    if (stopped) return;
    const commentRows = srLogRows(cl, 'comment_log');
    const rows = [
      ...commentRows.map((c) => parseSrComment(c, { roomId })),
      ...srLogRows(gl, 'gift_log').map((g) => parseSrGift(g, { roomId, gifts })),
    ];
    diag.backlog += rows.length;
    diag.historyPages += 1;
    let added = 0;
    for (const r of rows) {
      if (r && !r.free && !seen.has(r.id)) added += 1;
      push(r ? { ...r, skipVoice: true } : r);
    }
    diag.historyItems += added;
    diag.historyStopReason = commentRows.length >= 100 ? 'cap-101' : 'done';
  };

  /** @param {string} raw */
  const onFrame = (raw) => {
    diag.frames += 1;
    if (raw.startsWith('ACK')) return;
    const f = parseSrSocketFrame(raw);
    if (!f) return;
    const t = String(f.msg.t ?? '');
    diag.types[t] = (diag.types[t] || 0) + 1;
    if (t === '1') push(parseSrComment(f.msg, { roomId }));
    else if (t === '2') push(parseSrGift(f.msg, { roomId, gifts }));
    // t=101 は配信が終わった知らせ。room/status の is_live=false は 5〜25 秒遅れて来る(2026-11-08 PC 実測)ので、
    // ここでは止めず、部屋の状態を5秒おきに読みに行かせる(誤って止めない)
    else if (t === '101') endHintAt = Date.now();
    saveDiagSoon();
  };

  // 一度でもつながったか(つなぎ直しのときだけ過去分を読み直すため)
  let opened = false;
  const connect = () => {
    if (stopped) return;
    const url = srSocketUrl(bc.bcsvrHost);
    if (!url) {
      diag.wsState = 'no-host';
      return;
    }
    diag.wsState = 'connecting';
    diag.wsConnects += 1;
    try {
      ws = new WebSocket(url);
    } catch {
      scheduleReconnect();
      return;
    }
    ws.onopen = () => {
      diag.wsState = 'open';
      backoff = 1000;
      try {
        ws?.send(`SUB\t${bc.bcsvrKey}`);
      } catch {
        /* no-op */
      }
      // つなぎ直せたら、切れていた間の分を読み直す(同じ id は重ねない)。初めての分は始めに読んでいる
      if (opened) void loadBacklog();
      opened = true;
      saveDiagSoon();
    };
    ws.onmessage = (ev) => onFrame(typeof ev.data === 'string' ? ev.data : '');
    ws.onclose = () => {
      diag.wsState = 'closed';
      saveDiagSoon();
      scheduleReconnect();
    };
  };
  const scheduleReconnect = () => {
    if (stopped || reconnectTimer) return;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = 0;
      connect();
    }, backoff);
    backoff = Math.min(backoff * 2, 60_000);
  };
  // つなぎっぱなしにするための合図(SHOWROOM のページと同じ)
  const pingTimer = setInterval(() => {
    try {
      if (ws?.readyState === 1) ws.send('PING\tshowroom');
    } catch {
      /* no-op */
    }
  }, PING_MS);
  const boardSched = createPageWatchScheduler({
    baseTickMs: 15_000,
    isHidden: () => isVenuePageHidden(document),
    isAlive: () => !stopped && isExtensionContextAlive(),
  });
  boardSched.register({
    id: 'sr-board',
    intervalMs: 15_000,
    hiddenMode: 'pause',
    run: ({ now }) => {
      if (!stopped && now - boardAt >= BOARD_EVERY_MS) void loadBoard();
    },
  });
  boardSched.start();

  void (async () => {
    await loadGifts();
    if (stopped) return;
    connect();
    void loadBacklog();
    void loadBoard();
  })();

  return () => {
    // 最後の束は stopped を立てる前に送る(flush は stopped のとき何もしない)
    if (flushTimer) clearTimeout(flushTimer);
    flush();
    stopped = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    clearInterval(pingTimer);
    boardSched.stop();
    try {
      ws?.close();
    } catch {
      /* no-op */
    }
    diag.wsState = 'idle';
  };
}

// 記録中でなくても同じページは決めた間隔でしか読まない(2026-11-09 TikTok の PC 実測: 配信が終わったページで毎秒読み 403 になった・同じ形だった)
const infoGate = createInfoPollGate({ liveMs: META_EVERY_MS, idleMs: 60_000, failBaseMs: 30_000, failMaxMs: 300_000 });
/** 配信の終わりの知らせ(ソケット t=101)を受けた時刻。この1分は部屋の状態を5秒おきに読む */
let endHintAt = 0;
let checking = false;

async function check() {
  if (current?.key && current.roomId) {
    armSrFollowerEnd(current.roomId, current.roomKey, current.key);
    requestSrFollowers(current.roomId, current.key);
  }
  if (checking) return;
  const roomKey = parseSrRoomKeyFromUrl(location.href);
  if (!roomKey) {
    if (current) {
      askSrFollowerEnd(current.roomId, current.roomKey, current.key);
      current.stop();
      current = null;
    }
    diag.roomKey = '';
    return;
  }
  // 終わり際(ソケットの終わりの印から1分)だけ 5 秒おきに確かめる
  const endSoon = Date.now() - endHintAt < 60_000 ? 5_000 : undefined;
  if (!infoGate.due(roomKey, Date.now(), endSoon)) return;
  checking = true;
  try {
    const statusJson = await tryJson(srRoomStatusUrl(roomKey));
    const st = parseSrRoomStatus(statusJson);
    infoGate.done(roomKey, !st ? 'fail' : st.isLive ? 'live' : 'idle', Date.now());
    diag.roomKey = roomKey;
    if (!st) return saveDiagSoon();
    diag.roomId = st.roomId;
    diag.live = st.isLive;
    if (!st.isLive) {
      if (current) {
        const endedKey = current.key;
        askSrFollowerEnd(current.roomId, current.roomKey, endedKey);
        current.stop();
        current = null;
        safeSendMessage({
          type: 'YT_STREAM_META',
          payload: { videoId: endedKey, endedAt: Date.now() },
        });
      }
      diag.streamKey = '';
      return saveDiagSoon();
    }
    // ソケットのつなぎ先は live_info を正にし、無ければ room/status の broadcast_*
    const liveJson = await tryJson(srLiveApiUrl('live_info', st.roomId));
    const li = parseSrLiveInfo(liveJson);
    const liveId = li?.liveId || st.liveId;
    const key = buildSrStreamKey(roomKey, { liveId });
    if (!key) return saveDiagSoon();
    if (!current || current.key !== key) {
      if (current?.key && current.key !== key) askSrFollowerEnd(current.roomId, current.roomKey, current.key);
      current?.stop();
      const bc = li ? { bcsvrHost: li.bcsvrHost, bcsvrKey: li.bcsvrKey } : { bcsvrHost: st.bcsvrHost, bcsvrKey: st.bcsvrKey };
      current = { roomKey, roomId: st.roomId, key, stop: startReader(st.roomId, key, bc) };
      diag.streamKey = key;
    }
    armSrFollowerEnd(st.roomId, roomKey, key);
    // 視聴数は polling の online_user_num
    const poll = await tryJson(srLiveApiUrl('polling', st.roomId));
    const viewers = Number(poll?.online_user_num);
    const srFollow = followerSampleFromShowroom(statusJson) || followerSampleFromShowroom(liveJson) || followerSampleFromShowroom(poll) || followerSampleFromDom(document, 'showroom');
    requestSrFollowers(st.roomId, key);
    safeSendMessage({
      type: 'YT_STREAM_META',
      payload: {
        videoId: key,
        title: li?.title || st.title || `${st.roomName || roomKey}の配信`,
        broadcasterName: st.roomName || roomKey,
        broadcasterChannelId: `sr:room-${st.roomId}`,
        broadcasterHandle: roomKey,
        broadcasterIconUrl: st.iconUrl || '',
        concurrentViewers: Number.isFinite(viewers) && viewers >= 0 ? viewers : undefined,
        ...(!(Number.isFinite(viewers) && viewers >= 0) ? { viewersRead: false } : {}),
        ...(st.startedAtMs ? { startedAt: st.startedAtMs, startedAtApprox: false } : {}),
        ...(srStats && srStats.key === key ? { platformStats: srStats.stats } : {}),
        ...(srFollow ? { followerSample: { ...srFollow, at: Date.now() } } : {}),
      },
    });
    saveDiagSoon();
  } finally {
    checking = false;
  }
}

// ---- サイドパネル・会場からのコメント送信 ----
// SHOWROOM の入力欄(input[placeholder="コメントを投稿"])に書いて送信ボタンを押す。
//   未ログインでも入力欄は使える形なので(2026-11-08 PC 実測)、/api/current_user で先に確かめる。
// 公式欄のセレクタと探し方は src/lib/showroom/srCommentInput.js
const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/** ログインしていないと分かるか(分からなければ false=送ってみる) */
async function srSignedOut() {
  try {
    const u = await getJson(`${'https://www.showroom-live.com'}/api/current_user`);
    if (u && typeof u === 'object') {
      if (u.is_login === false) return true;
      if ('user_id' in u && !Number(u.user_id)) return true;
    }
  } catch {
    /* 分からない */
  }
  return false;
}

const sendOnce = createSendOnce();

/** @param {string} reason */
function noteSendFail(reason) {
  try {
    void chrome.storage.local.set({ yt_diag_sr_send_fail: { at: Date.now(), reason, roomKey: diag.roomKey } });
  } catch {
    /* no-op */
  }
}

/**
 * @param {HTMLInputElement | HTMLTextAreaElement} el
 * @returns {{ disabled: boolean, via: 'button' | 'enter' }}
 */
function clickSrSend(el) {
  const btn = findSrSendButton(document, el);
  if (btn && (btn.disabled || btn.getAttribute('aria-disabled') === 'true')) {
    return { disabled: true, via: 'button' };
  }
  if (btn) {
    btn.click();
    return { disabled: false, via: 'button' };
  }
  const opts = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
  el.dispatchEvent(new KeyboardEvent('keydown', opts));
  el.dispatchEvent(new KeyboardEvent('keyup', opts));
  return { disabled: false, via: 'enter' };
}

try {
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.type !== 'SR_SEND_COMMENT') return undefined;
    sendOnce(String(msg.text || ''), async () => {
      const text = String(msg.text || '').replace(/\s+/g, ' ').trim().slice(0, 50);
      if (!text) return { ok: false, reason: 'empty' };
      if (await srSignedOut()) {
        noteSendFail('not-signed-in');
        return { ok: false, reason: 'not-signed-in' };
      }
      // 会場の箱が公式の欄を覆っていると、文字は入っても送信が届かず still-in-box になる。
      //   会場の「ここから発言」もサイドパネルも同じ SR_SEND_COMMENT。送っているあいだだけ会場をしまう。
      return await withRevealedVenueOfficialComposer(document, async () => {
      let input = /** @type {HTMLInputElement | HTMLTextAreaElement | null} */ ((await waitForUsableChatInput(() => findSrCommentInput(document), { sleep })).input);
      if (!input) {
        noteSendFail('no-input');
        return { ok: false, reason: 'no-input' };
      }
      try { input.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch { /* 送れればよい */ }
      // 入ったのを確かめてから押す(全サービス共通の口。InputEvent もこの中で飛ばす)
      const inserted = await insertTextIntoChatEditableAsync(input, text, { sleep });
      if (!inserted.ok) {
        noteSendFail(inserted.reason);
        return { ok: false, reason: inserted.reason };
      }
      await sleep(150);
      // scroll や再描画で欄が差し替わっていることがある。今の公式の欄に文字が入ってから押す。
      let live = findSrCommentInput(document) || (input.isConnected ? input : null);
      if (live && String(live.value || '').trim() !== text) {
        const retry = await insertTextIntoChatEditableAsync(live, text, { sleep });
        if (!retry.ok) {
          noteSendFail(retry.reason);
          return { ok: false, reason: retry.reason };
        }
        await sleep(150);
        live = findSrCommentInput(document) || (live.isConnected ? live : null);
      }
      if (!live || String(live.value || '').trim() !== text) {
        noteSendFail('value-not-set');
        return { ok: false, reason: 'value-not-set' };
      }
      input = live;
      const first = clickSrSend(input);
      if (first.disabled) {
        noteSendFail('send-disabled');
        return { ok: false, reason: 'send-disabled' };
      }
      let via = first.via;
      let retried = false;
      const confirm = () => confirmChatSent({ text, written: input, findBox: () => findSrCommentInput(document), sleep });
      let sent = await confirm();
      // 同じ文が残っているときだけもう一度押す（遅れて消えたあとに押して二重投稿しない）。
      if (!sent.ok) {
        const again = findSrCommentInput(document) || (input.isConnected ? input : null);
        if (again) input = again;
        const second = clickSrSend(input);
        if (second.disabled) {
          noteSendFail('send-disabled');
          return { ok: false, reason: 'send-disabled' };
        }
        retried = true;
        via = second.via;
        sent = await confirm();
      }
      try {
        void chrome.storage.local.set({ yt_diag_sr_send_last: { at: Date.now(), ok: sent.ok, boxGone: sent.boxGone, len: text.length, roomKey: diag.roomKey, via, retried } });
      } catch {
        /* no-op */
      }
      if (!sent.ok) noteSendFail(sent.reason);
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

const srWatchSched = createPageWatchScheduler({
  baseTickMs: 1000,
  getUrl: () => String(location.href || ''),
  isHidden: () => isVenuePageHidden(document),
  isAlive: () => isExtensionContextAlive(),
  onUrlChange: () => {
    infoGate.reset();
  },
});
srWatchSched.register({
  id: 'sr-watch',
  intervalMs: 1000,
  hiddenMode: 'throttle',
  hiddenIntervalMs: 10_000,
  runOnUrlChange: true,
  run: () => {
    void check();
  },
});
srWatchSched.start();
const resumeSrWatch = () => {
  if (!current) infoGate.reset();
  srWatchSched.start();
  srWatchSched.kick();
};
document.addEventListener('visibilitychange', () => {
  if (!isVenuePageHidden(document)) resumeSrWatch();
});
window.addEventListener('pagehide', () => {
  srWatchSched.stop();
  current?.stop();
  current = null;
  infoGate.reset();
  leaveSrFollowerEnd();
});
window.addEventListener('pageshow', (ev) => {
  if (ev?.persisted || !current) resumeSrWatch();
});
if (window.top === window) startOrphanTabAutoReloadInPage(() => isExtensionContextAlive());
