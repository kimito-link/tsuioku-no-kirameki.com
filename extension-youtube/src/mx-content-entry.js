// mx-content-entry.js — ミクチャの配信ページ(mixch.tv/u/<番号>/live)で、コメントとギフトを読んで記録に渡す入口。
/* global chrome, WebSocket, location, setTimeout, clearTimeout, window, fetch, document, KeyboardEvent */
//
// ★設計(council/mixch-support-PLAN.md・SHOWROOM の sr-content-entry.js と同じ形)
//   - 形は 2026-11-08 の PC 実測(本物・ログインなし)から。ページ自身と同じ口を読む:
//     配信 /api-web/users/<A>/live → ソケット wss://chat.mixch.tv/torte/room/<A>(受けるだけ)。
//     開いた時点の分は /api-web/lives/<A>/messages から(同じコメントはソケットと同じ message_id=重ねない)。
//   - ギフトの値段は /items/available の price × 個数(単位はコインとみている)。名前の口は未発見なので「ギフト」と出す。
//   - 公式の順位は今月のファンランキング(score つき)を YT_LEADERBOARD へ。
//   - 記録は YT_STREAM_META / YT_CHAT_ITEMS へ。配信キーは 'mx.<A>.<live_session_id>'。
//   - 配信の終わりは /api-web/users/<A>/live で配信の情報が消えたとき(終わりの印は未実測・計器 liveStatus で見る)。

import {
  MX_ORIGIN,
  parseMxUserIdFromUrl,
  mxLiveInfoUrl,
  mxMessagesUrl,
  mxRankingUrl,
  mxItemsUrls,
  parseMxLive,
  parseMxItems,
  parseMxSocketFrame,
  mxMessageRows,
  mxKindOf,
  parseMxMessage,
  parseMxRanking,
  buildMxStreamKey,
  mxIconFromRaw,
  mxIconsFromRanking,
  mxProfileUrl,
  parseMxProfileIcon,
  mxUserUrl,
  followerCountFromMxUser,
} from '../../src/lib/mixch/mxParse.js';
import { scheduleInfluenceRead } from '../../src/extension/influenceCacheClient.js';
import { startPageStallWatch } from '../../src/lib/stallTrace.js';
try {
  const stallRoot = /** @type {any} */ (globalThis);
  if (!stallRoot.__nlStallWatch) {
    stallRoot.__nlStallWatch = startPageStallWatch({
      file: 'mx-content-entry.js',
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
import { parseMxLiveStats } from '../../src/lib/platform/platformStats.js';
import { followerSampleFromMixch } from '../../src/lib/platform/followerCountSample.js';
import { createSharedDiagSaver } from './sharedDiagSaver.js';
import { platformFetchTimeoutSignal } from '../../src/lib/platform/fetchTimeout.js';
import { findPageButton } from '../../src/lib/platform/pageControlPick.js';
import { describeMxCommentInputLookup, findMxCommentComposerToReveal, findMxCommentInput, findMxSendButton } from '../../src/lib/mixch/mxCommentInput.js';
import { withRevealedVenueOfficialComposer } from '../../src/lib/venueRevealOfficialComposer.js';
import { insertTextIntoChatEditableAsync } from '../../src/lib/chat/slateEditableInsert.js';
import { confirmChatSent, createSendOnce } from '../../src/lib/chat/chatSendConfirm.js';
import { createChatItemsSender } from './chatItemsSender.js';

const META_EVERY_MS = 30_000;
const BOARD_EVERY_MS = 120_000;
const FLUSH_MS = 200;
const MAX_SEEN = 8000;

/** 計器(状態速報と同じく storage に置く) */
const diag = {
  v: 1,
  userId: '',
  sessionId: '',
  streamKey: '',
  live: /** @type {boolean | null} */ (null),
  /** @type {Record<string, number>} broadcasterInfo.live_status の値ごとの数(終わりの印を探すため) */
  liveStatus: {},
  wsState: 'idle',
  wsConnects: 0,
  frames: 0,
  /** @type {Record<string, number>} ソケットの kind ごとの数(知らない kind に気づくため) */
  kinds: {},
  comments: 0,
  gifts: 0,
  giftCoin: 0,
  unknownGifts: 0,
  backlog: 0,
  historyItems: 0,
  historyPages: 0,
  historyStopReason: '',
  items: 0,
  dropped: 0,
  itemList: 0,
  itemsVia: '',
  /** 絵の分かったギフトの種類の数・絵を聞けなかった回数 */
  giftImages: 0,
  giftImageFail: 0,
  boardRows: 0,
  apiFail: 0,
  lastError: '',
  /** 記録が止まった理由('login-redirect' = 未ログインでミクチャにログイン画面へ飛ばされた) */
  stopReason: '',
  stoppedAt: 0,
  /** ページがログイン画面へ移ったあとも記録を続けた回数・最後の時刻(0.1.2094〜・ソケットは追憶自身のものなので止める理由が無い) */
  loginPageKept: 0,
  loginPageAt: 0,
  /** 0.1.2108: アイコンの無いコメントに、ギフトの行・ファンランキング・プロフィールで分かった本人のアイコンを付けた数 */
  iconFilled: 0,
  /** プロフィールを聞いた人数・アイコンが分かった人数・失敗/待ちきれなかった数 */
  profileAsked: 0,
  profileFound: 0,
  profileFail: 0,
  profileLate: 0,
  /**
   * 0.1.2106: 名前つきなのにアイコンが無い行の内わけ(りんく「自分でコメントうったけどゆっくり顔」・真因を記録で確かめる)。
   *   keyMissing=profile_image_url が無い / empty=空 / badHost=許していない置き場(hosts に置き場の名前だけ・URL は残さない)
   * @type {{ keyMissing: number, empty: number, badHost: number, hosts: Record<string, number> }}
   */
  noIcon: { keyMissing: 0, empty: 0, badHost: 0, hosts: {} },
  updatedAt: 0,
};

/** アイコンが空になった訳を数える(記録の形は変えない) @param {any} raw */
function noteNoIcon(raw) {
  if (!raw || typeof raw !== 'object' || Number(raw.anonymous) === 1) return;
  if (!Object.prototype.hasOwnProperty.call(raw, 'profile_image_url')) {
    diag.noIcon.keyMissing += 1;
    return;
  }
  const v = String(raw.profile_image_url ?? '').trim();
  if (!v) {
    diag.noIcon.empty += 1;
    return;
  }
  diag.noIcon.badHost += 1;
  let host = '(URL でない)';
  try {
    host = new URL(v).hostname.slice(0, 60) || host;
  } catch {
    /* URL でない */
  }
  if (Object.keys(diag.noIcon.hosts).length < 8 || host in diag.noIcon.hosts) diag.noIcon.hosts[host] = (diag.noIcon.hosts[host] || 0) + 1;
}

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

const saveDiagSoon = createSharedDiagSaver('yt_diag_mx_chat', diag);

/** @param {string} url */
async function getJson(url) {
  const res = await fetch(url, { credentials: 'include', signal: platformFetchTimeoutSignal(), headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`mx_${res.status}`);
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
let current = /** @type {null | { userId: string, key: string, stop: () => void }} */ (null);
/** @type {null | { count: number, rounded: boolean, source: string, noun?: string }} */
let lastMxFollow = null;

/**
 * @param {string} userId
 * @param {string} sessionId
 * @param {string} key
 * @param {string} socketUrl
 * @param {(viewers: number) => void} onViewers
 */
function startReader(userId, sessionId, key, socketUrl, onViewers) {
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
  // 人のアイコンの帳面(コメントにはアイコンが来ないので、ギフトの行と今月のファンランキングで覚えた分を付ける・mxIconFromRaw)
  /** @type {Map<string, string>} */
  const iconBook = new Map();
  const learnIcon = (/** @type {string} */ uid, /** @type {string} */ url) => {
    if (iconBook.size >= 3000 && !iconBook.has(uid)) iconBook.delete(/** @type {string} */ (iconBook.keys().next().value));
    iconBook.set(uid, url);
  };
  /** @type {Map<string, import('../../src/lib/mixch/mxParse.js').MxItem>} */
  let items = new Map();

  const flush = () => {
    flushTimer = 0;
    if (stopped || !pending.length) return;
    const rows = pending.sort((a, b) => a.postedAtMs - b.postedAtMs);
    pending = [];
    diag.items += rows.length;
    chatSender.send({ videoId: key, chatFilterLabel: '', items: rows });
    saveDiagSoon();
  };
  // ギフトの絵: 初めて見たギフトの種類はバックグラウンドに絵を聞いてから記録する(最大2秒待つ・待てなければ絵なし)
  /** @type {any[]} */
  let held = [];
  /** @type {Set<string>} */
  const askIds = new Set();
  let askTimer = 0;
  const releaseHeld = () => {
    const list = held;
    held = [];
    for (const raw of list) take(raw, true);
  };
  const askImages = () => {
    askTimer = 0;
    const ids = [...askIds];
    askIds.clear();
    if (!ids.length) return;
    let done = false;
    // 2秒で待ちきれなかったあとに絵が届いたら、待たせたコメントは出したあとなので、次からのギフトのために絵だけ覚える
    /** @param {Record<string, string>} images @param {boolean} [reply] 拡張の裏側からの返事 */
    const apply = (images, reply = false) => {
      if (done && !reply) return;
      const first = !done;
      done = true;
      for (const it of items.values()) {
        if (!it.resourceId || !ids.includes(it.resourceId)) continue;
        it.imageTried = true;
        const u = String(images?.[it.resourceId] || '');
        if (u) it.imageUrl = u;
      }
      diag.giftImages = [...items.values()].filter((it) => it.imageUrl).length;
      if (first) releaseHeld();
    };
    const timer = setTimeout(() => apply({}), 2000);
    try {
      if (!chrome?.runtime?.id) return apply({});
      chrome.runtime.sendMessage({ type: 'YT_MX_GIFT_IMAGES', ids }, (r) => {
        void chrome.runtime.lastError;
        clearTimeout(timer);
        if (!r?.ok) diag.giftImageFail += 1;
        apply(r?.ok ? r.images : {}, true);
      });
    } catch {
      clearTimeout(timer);
      apply({});
    }
  };
  /** @param {any} raw @param {boolean} [again] 絵を待ったあと */
  // ギフトもランキングも無い人は、コメントを最大1.5秒だけ待たせて本人のプロフィール(/api-web/users/<id>/profile)を1回聞く。
  //   1配信で1人1回(分からなかった人も聞き直さない)・同時に聞くのは4人まで・1配信で最大1500人。
  /** @type {Set<string>} */
  const profileDone = new Set();
  /** @type {Map<string, any[]>} */
  const profileWait = new Map();
  let profileInFlight = 0;
  /**
   * 影響力の札の人数(公開プロフィールのフォロワー数)を控えに読む
   * @param {unknown} channelId
   * @param {boolean} [later] 話している人が待っていないときだけ読む(公式の順位表だけに載った人)
   */
  const readFollowers = (channelId, later = false) => {
    if (typeof channelId !== 'string' || !/^mx:\d{1,15}$/.test(channelId)) return;
    const uid = channelId.slice(3);
    scheduleInfluenceRead(channelId, async () => {
      const url = mxUserUrl(uid);
      if (!url) return null;
      const res = await fetch(url, { credentials: 'omit', headers: { Accept: 'application/json' }, signal: platformFetchTimeoutSignal() });
      if (res.status === 404) return null; // その人のページが無い=人数は無い
      if (!res.ok) throw new Error('mx_user');
      return followerCountFromMxUser(await res.json(), uid);
    }, { busy: () => profileInFlight >= 4, later });
  };
  // 止めるときは、プロフィール待ちにせずそのまま記録する(待たせると止まったあとに届かない)
  let closing = false;
  const PROFILE_WAIT_MS = 1500;
  const releaseProfile = (/** @type {string} */ uid) => {
    const list = profileWait.get(uid);
    if (!list) return;
    profileWait.delete(uid);
    for (const raw of list) take(raw, true, true);
  };
  /** @returns {boolean} 待たせたら true */
  const holdForProfile = (/** @type {string} */ uid, /** @type {any} */ raw) => {
    const waiting = profileWait.get(uid);
    if (waiting) {
      waiting.push(raw);
      return true;
    }
    if (profileInFlight >= 4 || diag.profileAsked >= 1500) return false;
    profileWait.set(uid, [raw]);
    profileInFlight += 1;
    diag.profileAsked += 1;
    const timer = setTimeout(() => {
      if (profileWait.has(uid)) diag.profileLate += 1;
      releaseProfile(uid);
    }, PROFILE_WAIT_MS);
    void getJson(mxProfileUrl(uid))
      .then((json) => {
        const url = parseMxProfileIcon(json, uid);
        if (url) {
          learnIcon(uid, url);
          diag.profileFound += 1;
        }
      })
      .catch(() => {
        diag.profileFail += 1;
      })
      .finally(() => {
        profileInFlight -= 1;
        profileDone.add(uid);
        clearTimeout(timer);
        releaseProfile(uid);
      });
    return true;
  };

  const take = (raw, again = false, iconAsked = false) => {
    if (!again && raw?.item_id != null) {
      const it = items.get(String(raw.item_id));
      if (it && it.resourceId && !it.imageUrl && !it.imageTried) {
        held.push(raw);
        askIds.add(it.resourceId);
        if (!askTimer) askTimer = setTimeout(askImages, 100);
        return;
      }
    }
    if (stopped) return;
    const kind = mxKindOf(raw);
    if (kind === 10 && Number.isFinite(Number(raw?.viewer))) onViewers(Math.max(0, Math.floor(Number(raw.viewer))));
    const learned = mxIconFromRaw(raw);
    if (learned) learnIcon(learned[0], learned[1]);
    if (!iconAsked && !closing && kind === 0 && Number(raw?.anonymous) !== 1) {
      const cuid = String(raw?.user_id ?? '');
      if (/^\d{1,15}$/.test(cuid) && !iconBook.has(cuid) && !profileDone.has(cuid) && !seen.has(`mx-${String(raw?.message_id ?? '')}`) && holdForProfile(cuid, raw)) return;
    }
    const r = parseMxMessage(raw, { userId, items });
    if (r && !r.iconUrl && r.channelId.startsWith('mx:') && r.channelId !== 'mx:n:匿名') {
      const known = iconBook.get(r.channelId.slice(3));
      if (known) {
        r.iconUrl = known;
        diag.iconFilled += 1;
      }
    }
    if (!r) {
      if (kind === 0 || raw?.item_id != null) diag.dropped += 1;
      return;
    }
    readFollowers(r.channelId);
    if (seen.has(r.id)) return;
    seen.add(r.id);
    if (seen.size > MAX_SEEN) seen.delete(/** @type {string} */ (seen.values().next().value));
    if (r.giftName) {
      diag.gifts += 1;
      diag.giftCoin += r.amount;
      if (!r.amount) diag.unknownGifts += 1;
    } else diag.comments += 1;
    if (!r.iconUrl) noteNoIcon(raw);
    pending.push(raw?.__nlSkipVoice ? { ...r, skipVoice: true } : r);
    if (!flushTimer) flushTimer = setTimeout(flush, FLUSH_MS);
  };

  const loadItems = async () => {
    for (const url of mxItemsUrls(sessionId)) {
      try {
        const m = parseMxItems(await getJson(url));
        if (m.size) {
          items = m;
          diag.itemsVia = url.includes('/api-web/') ? 'api-web' : 'root';
          break;
        }
      } catch {
        /* 次の候補 */
      }
    }
    diag.itemList = items.size;
  };

  const loadBoard = async () => {
    const json = await tryJson(mxRankingUrl(userId));
    for (const [uid, url] of mxIconsFromRanking(json)) learnIcon(uid, url);
    const rows = parseMxRanking(json);
    boardAt = Date.now();
    if (stopped || !rows.length) return;
    // 順位表の人は話していなくても顔に札を出すので、人数も聞く
    for (const r of rows) if (r.id) readFollowers(r.id, true);
    diag.boardRows = rows.length;
    // ミクチャの順位は今月のファンランキング(見出しを「今月」にする)
    safeSendMessage({ type: 'YT_LEADERBOARD', payload: { videoId: key, rows, period: 'MONTH' } });
    saveDiagSoon();
  };

  const loadBacklog = async () => {
    const rows = mxMessageRows(await tryJson(mxMessagesUrl(userId)));
    if (stopped) return;
    diag.backlog += rows.length;
    diag.historyPages += 1;
    // 先に全行からアイコンを覚える(ギフトより前に書かれたコメントにも付くように)
    for (const r of rows) {
      const learned = mxIconFromRaw(r);
      if (learned) learnIcon(learned[0], learned[1]);
    }
    const before = diag.items + pending.length;
    rows.forEach((r) => take({ ...r, __nlSkipVoice: true }));
    diag.historyItems += Math.max(0, diag.items + pending.length - before);
    diag.historyStopReason = rows.length >= 50 ? 'cap-55' : 'done';
  };

  /** @param {string} raw */
  const onFrame = (raw) => {
    diag.frames += 1;
    for (const m of parseMxSocketFrame(raw)) {
      const k = String(mxKindOf(m));
      diag.kinds[k] = (diag.kinds[k] || 0) + 1;
      take(m);
    }
    saveDiagSoon();
  };

  // 一度でもつながったか(つなぎ直しのときだけ過去分を読み直すため)
  let opened = false;
  const connect = () => {
    if (stopped) return;
    if (!socketUrl) {
      diag.wsState = 'no-url';
      return;
    }
    diag.wsState = 'connecting';
    diag.wsConnects += 1;
    try {
      ws = new WebSocket(socketUrl);
    } catch {
      scheduleReconnect();
      return;
    }
    ws.onopen = () => {
      diag.wsState = 'open';
      backoff = 1000;
      // つなぎ直せたら、切れていた間の分を読み直す(同じ message_id は重ねない)。
      //   つながる前に読むと、読んでからつながるまでの分が抜ける。初めての分は始めに読んでいる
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
  const boardSched = createPageWatchScheduler({
    baseTickMs: 15_000,
    isHidden: () => isVenuePageHidden(document),
    isAlive: () => !stopped && isExtensionContextAlive(),
  });
  boardSched.register({
    id: 'mx-board',
    intervalMs: 15_000,
    hiddenMode: 'pause',
    run: ({ now }) => {
      if (!stopped && now - boardAt >= BOARD_EVERY_MS) void loadBoard();
    },
  });
  boardSched.start();

  void (async () => {
    await loadItems();
    if (stopped) return;
    // ファンランキングを先に読む(コメントにはアイコンが来ないので、開いた時点の分にもランキングのアイコンを付けるため)。
    //   読めなくても待ちすぎない(読み込みは fetchTimeout で打ち切られる)
    await loadBoard().catch(() => {});
    if (stopped) return;
    connect();
    void loadBacklog();
  })();

  return () => {
    // 絵を待っていたギフトも絵なしで残す
    if (askTimer) clearTimeout(askTimer);
    closing = true;
    releaseHeld();
    // プロフィールを待っていたコメントも、顔なしで残す
    for (const uid of [...profileWait.keys()]) releaseProfile(uid);
    // 最後の束は stopped を立てる前に送る(flush は stopped のとき何もしない)
    if (flushTimer) clearTimeout(flushTimer);
    flush();
    stopped = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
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
let checking = false;
/** ソケットの kind 10 から来た視聴数(次の配信情報の送信で使う) */
let latestViewers = /** @type {number | null} */ (null);

// 未ログインで配信を開くと、約5分(302秒)でミクチャがログイン画面(/login)へ飛ばす(2026-11-08 PC 実測・ログイン中は飛ばされない)。
//   記録中なら 0.1.2094〜は止めずに続ける(下の check)。記録していなかったとき(配信の情報がまだ無い等)だけ
//   止まった理由を計器に残す(前のページの計器は live=true のまま残っていた)
let loginNoted = false;
function noteLoginRedirect() {
  if (loginNoted || !onLoginPage()) return;
  loginNoted = true;
  // ミクチャはページを読み直さずに /login へ移る(同じ計器がメモリに残る)。メモリの計器に書かないと、
  //   次の saveDiagSoon が live=true のまま上書きして理由が消えた(2026-11-08 PC 実測・1〜2秒後)
  if (diag.streamKey) {
    diag.live = null;
    diag.stopReason = 'login-redirect';
    diag.stoppedAt = Date.now();
    saveDiagSoon();
    return;
  }
  try {
    void Promise.resolve(chrome.storage.local.get('yt_diag_mx_chat'))
      .then((bag) => {
        const prev = bag?.yt_diag_mx_chat;
        // 直前(2分以内)に配信を記録していたときだけ(ふつうにログインしに来たときは書かない)
        if (!prev || !prev.streamKey || Date.now() - Number(prev.updatedAt || 0) > 120_000) return;
        return chrome.storage.local.set({ yt_diag_mx_chat: { ...prev, live: null, stopReason: 'login-redirect', stoppedAt: Date.now() } });
      })
      .catch(() => {});
  } catch {
    /* 拡張が入れ替わった直後 */
  }
}

/** ミクチャのログイン画面(/login)にいるか */
function onLoginPage() {
  return /^\/login\b/.test(String(location.pathname || ''));
}

// 未ログインの5分でページが /login へ移っても、ページは読み直されず、この入口もソケットも生きている。
//   ソケット(wss://chat.mixch.tv/torte/room/<番号>)と配信の情報はログインなしで読める口なので、
//   記録中だった配信はそのまま続ける(2026-11-12・前は URL から番号が消えた時点で自分で止めていた)。
//   /login 以外のページへ移ったときは、これまでどおり止める。
let loginKeptNoted = false;
function noteLoginKept() {
  if (loginKeptNoted) return;
  loginKeptNoted = true;
  diag.loginPageKept += 1;
  diag.loginPageAt = Date.now();
  saveDiagSoon();
}

async function check() {
  if (checking) return;
  let userId = parseMxUserIdFromUrl(location.href);
  // /login?redirect_to=<配信ページ> は URL から番号が読める(mxParse.parseMxUserIdFromUrl)。読めないときは記録中の配信を続ける。
  if (userId && current && onLoginPage() && userId === current.userId) {
    noteLoginKept();
  } else if (!userId && current && onLoginPage()) {
    userId = current.userId;
    noteLoginKept();
  } else if (userId) loginKeptNoted = false;
  if (!userId) {
    if (current) {
      current.stop();
      current = null;
    }
    diag.userId = '';
    noteLoginRedirect();
    return;
  }
  if (!infoGate.due(userId, Date.now())) return;
  checking = true;
  try {
    const liveJson = await tryJson(mxLiveInfoUrl(userId));
    const info = parseMxLive(liveJson, userId);
    infoGate.done(userId, !info ? 'fail' : info.isLive ? 'live' : 'idle', Date.now());
    diag.userId = userId;
    if (!info) return saveDiagSoon();
    diag.live = info.isLive;
    if (info.liveStatus) diag.liveStatus[info.liveStatus] = (diag.liveStatus[info.liveStatus] || 0) + 1;
    if (!info.isLive) {
      if (current) {
        const endedKey = current.key;
        current.stop();
        current = null;
        safeSendMessage({
          type: 'YT_STREAM_META',
          payload: { videoId: endedKey, endedAt: Date.now(), ...(lastMxFollow ? { followerSample: { ...lastMxFollow, at: Date.now(), force: true } } : {}) },
        });
      }
      diag.streamKey = '';
      return saveDiagSoon();
    }
    const key = buildMxStreamKey(userId, { sessionId: info.sessionId });
    if (!key) return saveDiagSoon();
    if (!current || current.key !== key) {
      current?.stop();
      latestViewers = null;
      // 前の配信で読んだファン数を新しい配信に持ち越さない(読めないまま終わる・離れると、前の数が force の1回に入る・TikTok と同じ)
      lastMxFollow = null;
      current = { userId, key, stop: startReader(userId, info.sessionId, key, info.chat, (v) => (latestViewers = v)) };
      diag.streamKey = key;
      diag.sessionId = info.sessionId;
      diag.stopReason = '';
      diag.stoppedAt = 0;
      loginNoted = false;
    }
    const viewers = latestViewers ?? info.viewers;
    const mxFan = followerSampleFromMixch(liveJson);
    if (mxFan) lastMxFollow = mxFan;
    safeSendMessage({
      type: 'YT_STREAM_META',
      payload: {
        videoId: key,
        title: info.title || `${info.name || 'ミクチャ'}の配信`,
        broadcasterName: info.name || `ミクチャ${userId.slice(-4)}`,
        broadcasterChannelId: `mx:${userId}`,
        broadcasterHandle: userId,
        broadcasterIconUrl: info.iconUrl || '',
        concurrentViewers: viewers != null && viewers >= 0 ? viewers : undefined,
        ...(viewers == null || viewers < 0 ? { viewersRead: false } : {}),
        ...(info.startedAtMs ? { startedAt: info.startedAtMs, startedAtApprox: false } : {}),
        // 名前の下のレベル・ファン・スーパーファン・ライバーランク(と、出ているときのイベント順位・pt)。同じ応答の値そのまま
        platformStats: parseMxLiveStats(liveJson),
        ...(mxFan ? { followerSample: { ...mxFan, at: Date.now() } } : {}),
      },
    });
    saveDiagSoon();
  } finally {
    checking = false;
  }
}

// ---- サイドパネル・会場からのコメント送信 ----
// 未ログインのときは入力欄が無く「コメントするにはログインしてください」が出る(2026-11-08 PC 実測)。
//   ログイン中の入力欄の形は未実測なので、コメントの入力欄らしいものを広めに探す。/api-web/login-status が null なら未ログイン。
const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/** ログインしていないと分かるか(分からなければ false=送ってみる) */
async function mxSignedOut() {
  try {
    const res = await fetch(`${MX_ORIGIN}/api-web/login-status`, { credentials: 'include', signal: platformFetchTimeoutSignal(), headers: { Accept: 'application/json' } });
    if (!res.ok) return false;
    const body = (await res.text()).trim();
    return body === '' || body === 'null';
  } catch {
    return false;
  }
}

/** 「送信する」ボタン(文字で探す・入力欄と同じ form を先に・会場の「ここから発言」の送信ボタンは拾わない) @param {Element | null} near */
function findSendButton(near) {
  return findPageButton(document, /送信/, near);
}

const sendOnce = createSendOnce();

/** @param {string} reason @param {Record<string, unknown>} [extra] */
function noteSendFail(reason, extra) {
  try {
    void chrome.storage.local.set({ yt_diag_mx_send_fail: { at: Date.now(), reason, userId: diag.userId, ...(extra && typeof extra === 'object' ? extra : {}) } });
  } catch {
    /* no-op */
  }
}

try {
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.type !== 'MX_SEND_COMMENT') return undefined;
    sendOnce(String(msg.text || ''), async () => {
      const text = String(msg.text || '').replace(/\s+/g, ' ').trim().slice(0, 100);
      if (!text) return { ok: false, reason: 'empty' };
      if (await mxSignedOut()) {
        noteSendFail('not-signed-in');
        return { ok: false, reason: 'not-signed-in' };
      }
      // 公式の欄は form に入っていない textarea(placeholder「コメントする...」)。会場が覆って欄が外れていたら、
      //   会場を一時的にしまって出してから探す。サイドパネルも会場も同じ MX_SEND_COMMENT を使う。
      return await withRevealedVenueOfficialComposer(document, async () => {
      // 送り方は SHOWROOM / YouTube と同じ(探す→間隔を置いて再探→値を入れて送信)。
      //   欄がまだ出ていなければ公式の枠を1回だけ押す。待ちに新しい MutationObserver は作らない。
      //   探した欄は覚えず、毎回 findMxCommentInput で今の DOM を見る(高さや位置が変わっても古い節を使わない)。
      if (!findMxCommentInput(document)) {
        const reveal = findMxCommentComposerToReveal(document);
        if (reveal) {
          try { reveal.click(); } catch { /* 出せなくても探すのは続ける */ }
        }
      }
      let input = findMxCommentInput(document);
      for (let i = 0; !input && i < 6; i += 1) {
        await sleep(250);
        input = findMxCommentInput(document);
      }
      if (!input) {
        noteSendFail('no-input', describeMxCommentInputLookup(document));
        return { ok: false, reason: 'no-input' };
      }
      try { input.scrollIntoView({ block: 'nearest', inline: 'nearest' }); } catch { /* 送れればよい */ }
      // 窓が狭いとミクチャがコメント欄を小さくする。小さくても隠れていても、見えているかの閾値では落とさない。
      const inputShown = input.getClientRects().length > 0;
      // 入ったのを確かめてから押す(共通の口)。ミクチャは欄が小さく隠れていることがあるので、見えるかでは落とさない
      const inserted = await insertTextIntoChatEditableAsync(input, text, { sleep, allowHidden: true });
      if (!inserted.ok) {
        noteSendFail(inserted.reason);
        return { ok: false, reason: inserted.reason };
      }
      await sleep(150);
      const btn = findMxSendButton(document, input) || findSendButton(input);
      if (btn && (btn.disabled || btn.getAttribute('aria-disabled') === 'true')) {
        noteSendFail(`send-disabled${inputShown ? '' : ':hidden'}`);
        return { ok: false, reason: 'send-disabled' };
      }
      if (btn) btn.click();
      else {
        const opts = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
        input.dispatchEvent(new KeyboardEvent('keydown', opts));
        input.dispatchEvent(new KeyboardEvent('keyup', opts));
      }
      const sent = await confirmChatSent({ text, written: input, findBox: () => findMxCommentInput(document), sleep });
      try {
        void chrome.storage.local.set({ yt_diag_mx_send_last: { at: Date.now(), ok: sent.ok, boxGone: sent.boxGone, len: text.length, userId: diag.userId, via: btn ? 'button' : 'enter', inputShown } });
      } catch {
        /* no-op */
      }
      if (!sent.ok) noteSendFail(`${sent.reason}${inputShown ? '' : ':hidden'}`);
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

const mxWatchSched = createPageWatchScheduler({
  baseTickMs: 1000,
  getUrl: () => String(location.href || ''),
  isHidden: () => isVenuePageHidden(document),
  isAlive: () => isExtensionContextAlive(),
  onUrlChange: () => {
    infoGate.reset();
  },
});
mxWatchSched.register({
  id: 'mx-watch',
  intervalMs: 1000,
  hiddenMode: 'throttle',
  hiddenIntervalMs: 10_000,
  runOnUrlChange: true,
  run: () => {
    void check();
  },
});
mxWatchSched.start();
const resumeMxWatch = () => {
  if (!current) infoGate.reset();
  mxWatchSched.start();
  mxWatchSched.kick();
};
document.addEventListener('visibilitychange', () => {
  if (!isVenuePageHidden(document)) resumeMxWatch();
});
window.addEventListener('pagehide', () => {
  mxWatchSched.stop();
  if (current?.key && lastMxFollow) {
    safeSendMessage({ type: 'YT_STREAM_META', payload: { videoId: current.key, followerSample: { ...lastMxFollow, at: Date.now(), force: true } } });
  }
  current?.stop();
  current = null;
  infoGate.reset();
});
window.addEventListener('pageshow', (ev) => {
  if (ev?.persisted || !current) resumeMxWatch();
});
if (window.top === window) startOrphanTabAutoReloadInPage(() => isExtensionContextAlive());
