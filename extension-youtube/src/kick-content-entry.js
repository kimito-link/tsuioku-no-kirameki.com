// kick-content-entry.js — Kick の視聴ページ(kick.com/<チャンネル>)で、チャットを読んで記録に渡す入口。
/* global chrome, crypto, WebSocket, location, setTimeout, clearTimeout, setInterval, clearInterval, window, fetch, document, KeyboardEvent, MutationObserver */
//
// ★設計(council/kick-support-PLAN.md・Twitch の tw-content-entry.js と同じ形)
//   - 読むのは Kick のページ自身が使うリアルタイムの接続(ログイン無しで購読できる)。DOM より壊れにくい。
//     ★2026-11-08 PC 実測: 固定の Pusher の鍵は無効になっていた(0件)。つなぎ先は毎回 Kick の API に聞く
//       (src/lib/kick/kickRealtime.js)。第一候補は Centrifugo、だめなら API が返す Pusher の鍵。
//   - 記録は YouTube 版と同じ口(YT_STREAM_META / YT_CHAT_ITEMS)へ送る。配信キー(videoId の位置)は 'kk.<slug>.<配信番号>'。
//   - チャットルームの番号・配信番号・開始時刻・同接・顔は、kick.com のページ自身が使う /api/v2/channels/<slug> から読む
//     (形を確かめ、取れなければ代わりの値)。配信していないチャンネルのページでは記録しない(つながない)。
//   - Pusher のイベント名・項目名は公式の文書が無い。計器(yt_diag_kk_chat)で PC 実測して確かめる。

import { isRecordingConsentPending } from '../../src/extension/recordingConsentGate.js';
import { parseKickChannelFromUrl, parsePusherFrame, parseKickEvent, parseKickDeleted, parseKickTime } from '../../src/lib/kick/kickChatParse.js';
import { startPageStallWatch } from '../../src/lib/stallTrace.js';
import { isModerationCommandText } from '../../src/lib/moderationActions.js';
try {
  const stallRoot = /** @type {any} */ (globalThis);
  if (!stallRoot.__nlStallWatch) {
    stallRoot.__nlStallWatch = startPageStallWatch({
      file: 'kick-content-entry.js',
      send: (summary) => {
        try { chrome.runtime.sendMessage({ type: 'NLS_STALL_SUMMARY', page: location.hostname, summary, events: stallRoot.__nlStallWatch.takeFresh() }); } catch { /* 計器 */ }
      },
    });
  }
} catch { /* 計器 */ }
import {
  kickChatHistoryUrl,
  parseKickChatHistoryPage,
  shouldStopKickBackfill,
  kickChannelApiUrl,
  parseKickChannel,
  parseKickUserProfile,
  parseKickKicksLeaderboard,
  kickKicksLeaderboardUrl,
  pickKickSubsBoard,
  kickSubsLeaderboardUrl,
  kickEmoteCatalogUrl,
} from '../../src/lib/kick/kickApi.js';
import { influenceCacheKey } from '../../src/lib/influentialViewer.js';
import { rememberInfluenceCounts } from '../../src/extension/influenceCacheClient.js';
import { followerSampleFromDom, followerSampleFromKickChannel, followerSampleFromKickEvent } from '../../src/lib/platform/followerCountSample.js';
import { kickEmotesFromCatalog, kickEmotesFromDom } from '../../src/lib/platform/streamEmotes.js';
import { runBackfillLoop } from '../../src/lib/platform/historyBackfill.js';
import { createWaitingBatches } from '../../src/lib/platform/waitingBatches.js';
import { createSaveAck } from '../../src/lib/platform/saveAck.js';
import { createPageWatchScheduler } from '../../src/lib/pageWatchScheduler.js';
import { isVenuePageHidden } from '../../src/lib/venuePaintSchedule.js';
import { rememberLiveIcon, mergeLiveIconStore } from '../../src/lib/platform/liveIconStore.js';
import { isExtensionContextAlive } from '../../src/lib/reportSilentError.js';
import { startOrphanTabAutoReloadInPage } from '../../src/extension/orphanTabAutoReloadHost.js';
import { createThrottledSnapshotWriter } from '../../src/lib/diagFlushThrottle.js';
import { buildKickStreamKey } from '../../src/lib/platform/streamPlatform.js';
import {
  KICK_REALTIME_CONNECTION_URL,
  KICK_REALTIME_AUTH_URL,
  kickRealtimeConnectionBody,
  parseKickRealtimeConnection,
  parseKickRealtimeToken,
  kickPusherUrl,
  kickRealtimeChannels,
  centrifugoConnectMsg,
  centrifugoSubscribeMsg,
  parseCentrifugoFrames,
} from '../../src/lib/kick/kickRealtime.js';
import { createEmoteSaver } from './pfEmoteStore.js';
import { platformFetchTimeoutSignal } from '../../src/lib/platform/fetchTimeout.js';
import { createIconLookupQueue } from '../../src/lib/platform/iconLookupQueue.js';
import { withRevealedVenueOfficialComposer } from '../../src/lib/venueRevealOfficialComposer.js';
import { chatEditableHasExactText, findUsableChatInput, insertTextIntoChatEditableAsync, waitForUsableChatInput } from '../../src/lib/chat/slateEditableInsert.js';
import { confirmChatSent, createSendOnce } from '../../src/lib/chat/chatSendConfirm.js';
// 視聴者数をページに合わせるため 10 秒おき(30 秒だとページの数から遅れていた・2026-11-11 PC 計測の Twitch と同じ)
const META_EVERY_MS = 10_000;
const FLUSH_MS = 150;
const ICON_WAIT_MS = 400;
// 顔は1人ずつ・間をあけて聞く。混んだ配信で毎秒聞いて Kick に 429(多すぎ)を返され、
//   自分の配信の問い合わせまで 429 になった(2026-11-08 PC 実測・約7分で 429 が 375 回)。
//   頼む間隔(ICON_GAP_MS)は守ったまま、返事が遅いときだけ重ねる。返事を待ってから次を頼むと、4分で65人しか聞けなかった(2026-12-23 PC)。
const ICON_PARALLEL = 3;
/** 順番待ちの上限(約15分ぶん)。流れが落ち着いたら、待っている人の顔も埋まる */
const ICON_QUEUE_MAX = 600;
/** 公式の順位表をソケットで受けないまま、この時間たったら API で読み直す */
const BOARD_REFRESH_MS = 5 * 60_000;
const ICON_GAP_MS = 1500;
/** 429 を受けたら少し休む(続けば倍に・最大5分) */
const ICON_PAUSE_MIN_MS = 30_000;
const ICON_PAUSE_MAX_MS = 300_000;
/** 取れなかった人は、しばらく聞き直さない */
const ICON_RETRY_AFTER_MS = 10 * 60_000;
const MAX_SEEN = 25000;

/** 計器(状態速報と同じく storage に置く・りんくに聞かずに数で確かめる) */
const diag = {
  /** 覚えた絵文字の数(画面で画像にする名前) */
  emotes: 0,
  v: 1,
  channel: '',
  streamKey: '',
  chatroomId: '',
  live: null,
  wsState: 'idle',
  wsConnects: 0,
  wsLastErrorAt: 0,
  /** つないだ方式('centrifugo' / 'pusher')と、つなぎ先を聞く API の失敗数 */
  provider: '',
  realtimeHost: '',
  routeFail: 0,
  pusherKey: '',
  rewards: 0,
  /** 公式の Kicks ランキング(行数・どこから・どの id で取れたか) */
  boardRows: 0,
  subBoardRows: 0,
  subBoardFrom: '',
  subBoardPeriod: '',
  subBoardFail: 0,
  boardFrom: '',
  boardFail: 0,
  subscribed: 0,
  frames: 0,
  /** @type {Record<string, number>} 来たイベント名ごとの数(名前が変わったら気づくため) */
  events: {},
  items: 0,
  /** 開いた時点(とつなぎ直し)の過去ログから入れた数・ページ数・止まった理由・読めなかった回数 */
  historyItems: 0,
  historyPages: 0,
  historyStopReason: '',
  historyFail: 0,
  kicks: 0,
  subs: 0,
  gifts: 0,
  hosts: 0,
  deleted: 0,
  iconAsked: 0,
  iconFound: 0,
  iconLate: 0,
  /** 顔の問い合わせで 429 を受けた回数と、休んだ回数 */
  icon429: 0,
  iconPaused: 0,
  /** 順番待ちがあふれて、聞かずに捨てた人 */
  iconDropped: 0,
  apiFail: 0,
  updatedAt: 0,
};

function safeSendMessage(/** @type {any} */ msg, done = () => {}) {
  try {
    if (!chrome?.runtime?.id) return done();
    chrome.runtime.sendMessage(msg, () => {
      void chrome.runtime.lastError;
      done();
    });
  } catch {
    done(); // 拡張が入れ替わった直後
  }
}

/** 絵文字の名前 → 画像(画面で本文を画像にする・pfEmoteStore.js) */
const emoteSaver = createEmoteSaver('yt_kk_emotes');
/** @param {{ name: string, url: string }[]} list */
function learnEmotes(list) {
  if (!list.length) return;
  emoteSaver.takeFrom([{ emotes: list }]);
}
/** 公開の絵文字一覧（チャンネル＋Global＋Emoji）。失敗しても印と画面の画像で覚える @param {string} slug */
async function fetchEmoteCatalog(slug) {
  const url = kickEmoteCatalogUrl(slug);
  if (!url) return;
  try {
    learnEmotes(kickEmotesFromCatalog(await getJson(url)));
  } catch {
    /* 一覧が無くてもチャットは読む */
  }
}
/**
 * 画面に出ている絵文字は img の alt を本文にしない。data-emote-id と src から名前→画像を覚える。
 * 新しいノードが来たときだけ見る（タイマーで全件を走査しない）。
 */
function startKickDomEmotes() {
  if (startKickDomEmotes.started || typeof document === 'undefined' || typeof MutationObserver !== 'function') return;
  startKickDomEmotes.started = true;
  /** @param {Node} node */
  const harvest = (node) => {
    if (!node || node.nodeType !== 1) return;
    const el = /** @type {Element} */ (node);
    if (typeof el.matches === 'function' && el.matches('[data-emote-id]')) learnEmotes(kickEmotesFromDom(el));
    else if (typeof el.querySelector === 'function' && el.querySelector('[data-emote-id]')) learnEmotes(kickEmotesFromDom(el));
  };
  harvest(document.documentElement);
  new MutationObserver((muts) => {
    for (const m of muts) for (const n of m.addedNodes) harvest(n);
  }).observe(document.documentElement, { childList: true, subtree: true });
}
startKickDomEmotes.started = false;
const diagWriter = createThrottledSnapshotWriter('yt_diag_kk_chat', {
  getSnapshot: () => ({ ...diag, events: { ...diag.events } }),
  writeStorage: (items) => { void chrome.storage.local.set(items); },
  minIntervalMs: 2000,
  hiddenMinIntervalMs: 15_000,
  isHidden: () => isVenuePageHidden(document),
  isContextAlive: () => isExtensionContextAlive(),
});
function saveDiagSoon() {
  diagWriter.schedule();
}

/** @param {string} url @param {any} body */
async function postJson(url, body) {
  const res = await fetch(url, {
    method: 'POST',
    credentials: 'include', signal: platformFetchTimeoutSignal(),
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`kick_${res.status}`);
  return res.json();
}

function newClientId() {
  try {
    if (typeof crypto?.randomUUID === 'function') return crypto.randomUUID();
  } catch {
    /* 下へ */
  }
  return `${Date.now().toString(16)}-${Math.random().toString(16).slice(2, 10)}-4000-8000-${Math.random().toString(16).slice(2, 14)}`;
}

/** @param {string} url */
async function getJson(url) {
  const res = await fetch(url, { credentials: 'include', signal: platformFetchTimeoutSignal(), headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error(`kick_${res.status}`);
  return res.json();
}

/**
 * このアカウントがこのチャンネルの配信者かモデレーターか(ページ自身が使う /api/v2/channels/<slug>/me)。
 * @param {string} slug
 * @returns {Promise<boolean | null>} 分からなければ null
 */
async function kkCanModerate(slug) {
  if (!slug) return null;
  try {
    const m = String(document.cookie || '').match(/(?:^|;\s*)session_token=([^;]+)/);
    const headers = /** @type {Record<string, string>} */ ({ Accept: 'application/json' });
    if (m) headers.Authorization = `Bearer ${decodeURIComponent(m[1])}`;
    const res = await fetch(`https://kick.com/api/v2/channels/${encodeURIComponent(slug)}/me`, { credentials: 'include', signal: platformFetchTimeoutSignal(), headers });
    if (!res.ok) return null;
    const me = await res.json();
    if (!me || typeof me !== 'object' || !('is_moderator' in me || 'is_broadcaster' in me)) return null;
    return me.is_moderator === true || me.is_broadcaster === true || me.is_super_admin === true;
  } catch {
    return null;
  }
}

/** @param {string} slug */
async function fetchChannel(slug) {
  try {
    const json = await getJson(kickChannelApiUrl(slug));
    const info = parseKickChannel(json);
    if (info) {
      const sample = followerSampleFromKickChannel(json) || followerSampleFromDom(document, 'kick');
      return sample ? { ...info, followerSample: sample } : info;
    }
  } catch {
    /* 下で数える */
  }
  diag.apiFail += 1;
  return null;
}

// ---- 顔(チャットに無い)----
/** @type {Map<string, string>} slug → 顔の URL('' = 顔が無いと分かった) */
const iconBySlug = new Map();
/** @type {Set<string>} */
const iconPending = new Set();
const iconQueue = createIconLookupQueue(ICON_QUEUE_MAX);
let iconRunning = 0;
// 待ちに間に合わず顔なしで記録した人の顔を storage(yt_kk_icons)に置き、画面が描くときに埋める。
// v0.1.2260: 間に合った人の顔も同じ場所に置く(録画の Kick の顔 twVodLiveIcons.js が引く。今までは遅れた人だけで録画が全員ゆっくり顔)。
//   Twitch(v0.1.2254・tw-content-entry.js)と同じ: 遅れた人は今までどおり1.5秒で書く。間に合った人は急がず30秒まとめて1回・
//   タブを隠したとき・離れたときに書く。上限 3000 を超えたら古い順に捨てる(liveIconStore.js)。
const LATE_ICONS_KEY = 'yt_kk_icons';
const LATE_ICONS_MAX = 3000;
const LATE_SAVE_MS = 1500;
const KEEP_SAVE_MS = 30_000;
/** @type {Set<string>} */
const lateWanted = new Set();
/** @type {Set<string>} 前に分かった顔が storage にある人。画面はもう出せているので、聞くのは最後でよい */
let savedFaces = new Set();
void chrome.storage.local.get(LATE_ICONS_KEY).then((bag) => {
  savedFaces = new Set(Object.keys(bag?.[LATE_ICONS_KEY] || {}));
}, () => {});
/** @type {Record<string, string>} このタブで分かった顔(新しい順) */
let lateIcons = {};
let lateDirty = false;
let lateTimer = 0;
let lateDueAt = 0;
async function writeLateIconsNow() {
  if (lateTimer) clearTimeout(lateTimer);
  lateTimer = 0;
  lateDueAt = 0;
  if (!lateDirty) return;
  lateDirty = false;
  try {
    if (!isExtensionContextAlive() || await isRecordingConsentPending()) return;
    // ほかのタブ(別のチャンネル)が書いた分を消さないよう、書く直前に読んで合わせる
    const old = (await chrome.storage.local.get(LATE_ICONS_KEY))?.[LATE_ICONS_KEY];
    const merged = mergeLiveIconStore(old, lateIcons, LATE_ICONS_MAX);
    lateIcons = mergeLiveIconStore(null, lateIcons, LATE_ICONS_MAX);
    void chrome.storage.local.set({ [LATE_ICONS_KEY]: merged });
  } catch {
    /* 拡張が入れ替わった直後 */
  }
}
/** @param {number} [delayMs] */
function saveLateIconsSoon(delayMs = LATE_SAVE_MS) {
  lateDirty = true;
  const due = Date.now() + delayMs;
  if (lateTimer && lateDueAt <= due) return;
  if (lateTimer) clearTimeout(lateTimer);
  lateDueAt = due;
  lateTimer = setTimeout(() => {
    lateTimer = 0;
    void writeLateIconsNow();
  }, delayMs);
}

/** @type {Set<() => void>} */
const iconWaiters = new Set();
let iconNextAt = 0;
let iconPauseMs = 0;
/** 最後に 429 を受けた時刻。それより前に頼んだ分の返事では、休む長さを変えない(重ねて頼んだ3人の返事が続けて届く) */
let icon429At = 0;
let iconPumpTimer = 0;
/** 人ページ(顔と人数)を聞いた slug。顔がチャットで届いた人も、人数はここで聞く(2026-12-24 計器で見つかった抜け) @type {Set<string>} */
const profileAsked = new Set();
/** @type {Map<string, number>} slug → 取れなかった時刻 */
const iconFailedAt = new Map();
/** @type {Map<string, string>} slug → チャットで確認した本人の数字 userId（本人照合用） */
const iconExpectedUserId = new Map();
function pumpIcons() {
  const now = Date.now();
  if (iconRunning < ICON_PARALLEL && iconQueue.size && now < iconNextAt) {
    if (!iconPumpTimer) {
      iconPumpTimer = setTimeout(() => {
        iconPumpTimer = 0;
        pumpIcons();
      }, iconNextAt - now);
    }
    return;
  }
  if (iconRunning < ICON_PARALLEL && iconQueue.size) {
    const slug = iconQueue.next();
    iconRunning += 1;
    diag.iconAsked += 1;
    const askedAt = Date.now();
    iconNextAt = askedAt + ICON_GAP_MS;
    void (async () => {
      try {
        const expectedUid = iconExpectedUserId.get(slug) || '';
        const profile = parseKickUserProfile(await getJson(kickChannelApiUrl(slug)), slug, expectedUid);
        const url = profile.iconUrl;
        profileAsked.add(slug);
        // チャットで顔が分かっている人は、人数のためだけに聞いた。応答に顔が無くても消さない
        if (url || !iconBySlug.get(slug)) iconBySlug.set(slug, url);
        if (url) diag.iconFound += 1;
        if (!profile.verified && expectedUid) {
          // 本人と確かめられない応答。人数は無いものとして控える(取りに行ったが分からない)
          void rememberInfluenceCounts([{ key: influenceCacheKey('kk', expectedUid), count: null }]);
        }
        if (profile.verified) {
          /** @type {{ key: string, count: number | null }[]} */
          const pairs = [];
          const uidKey = profile.userId ? influenceCacheKey('kk', profile.userId) : '';
          const slugKey = profile.slug ? influenceCacheKey('kk', `@${profile.slug}`) : '';
          if (uidKey) pairs.push({ key: uidKey, count: profile.followerCount });
          if (slugKey) pairs.push({ key: slugKey, count: profile.followerCount });
          if (pairs.length) void rememberInfluenceCounts(pairs);
        }
        const late = lateWanted.delete(slug) && !!url;
        if (late) diag.iconLate += 1;
        if (rememberLiveIcon(lateIcons, slug, url)) saveLateIconsSoon(late ? LATE_SAVE_MS : KEEP_SAVE_MS);
        if (askedAt > icon429At) iconPauseMs = 0;
      } catch (e) {
        diag.apiFail += 1;
        // 取れなかった人は、しばらくしてからもう一度聞く(iconBySlug に入れない)
        const limited = String(/** @type {any} */ (e)?.message || '') === 'kick_429';
        // 429 は回数の限りに当たっただけで、その人の顔が無いのではない。次に話したらまた聞く
        if (!limited) iconFailedAt.set(slug, Date.now());
        if (iconFailedAt.size > 5000) iconFailedAt.clear();
        if (limited) {
          diag.icon429 += 1;
          // 待っている人は捨てずに、休み明けに聞く(記録は顔なしで先に出し、あとで顔を足す)
          if (askedAt > icon429At) {
            diag.iconPaused += 1;
            iconPauseMs = Math.min(ICON_PAUSE_MAX_MS, iconPauseMs ? iconPauseMs * 2 : ICON_PAUSE_MIN_MS);
            icon429At = Date.now();
            iconNextAt = icon429At + iconPauseMs;
          }
        }
      } finally {
        iconPending.delete(slug);
        iconRunning -= 1;
        if (iconBySlug.size > 20000) iconBySlug.clear();
        for (const done of [...iconWaiters]) done();
        pumpIcons();
      }
    })();
    pumpIcons(); // 次の人の時刻を決める(すぐには聞かない)
  }
}
/** @param {string[]} slugs */
function lookupIcons(slugs) {
  // 同じ束の中は書いた順に聞く(後から足した人ほど先に聞く順番待ちなので、逆から足す)
  for (const s of [...slugs].reverse()) {
    if (!s || (iconBySlug.has(s) && profileAsked.has(s)) || (iconPending.has(s) && !iconQueue.has(s))) continue;
    const failed = iconFailedAt.get(s);
    if (failed && Date.now() - failed < ICON_RETRY_AFTER_MS) continue;
    iconPending.add(s);
    const dropped = iconQueue.add(s, savedFaces.has(s));
    if (dropped) {
      iconPending.delete(dropped);
      diag.iconDropped += 1;
    }
  }
  pumpIcons();
  return new Promise((resolve) => {
    if (!slugs.some((s) => iconPending.has(s))) return resolve(undefined);
    const done = () => {
      clearTimeout(timer);
      iconWaiters.delete(done);
      resolve(undefined);
    };
    const timer = setTimeout(done, ICON_WAIT_MS);
    iconWaiters.add(done);
  });
}
/** 配信を離れたら、その配信で待っていた人はもう聞かない */
function clearIconQueue() {
  for (let slug = iconQueue.next(); slug; slug = iconQueue.next()) iconPending.delete(slug);
  lateWanted.clear();
}

// ---- 1配信ぶんの読み取り ----
let current = /** @type {null | { slug: string, key: string, stop: () => void }} */ (null);
/** @type {null | { count: number, rounded: boolean, source: string, noun?: string }} */
let lastKickFollow = null;

/**
 * @param {string} slug
 * @param {string} key
 * @param {{ chatroomId: string, channelId: string, userId?: string, startedAtMs?: number }} ids
 */
function startReader(slug, key, ids) {
  void fetchEmoteCatalog(slug);
  startKickDomEmotes();
  let stopped = false;
  /** @type {WebSocket | null} */
  let ws = null;
  let backoff = 1000;
  let reconnectTimer = 0;
  let pingTimer = 0;
  let established = false;
  /** @type {any[]} */
  let pending = [];
  let flushTimer = 0;
  /** @type {Set<string>} */
  const seen = new Set();
  /** @type {Map<string, string>} チャットで見た人の slug → user id(サブスク等の通知は名前だけなので同じ人にそろえる) */
  const idBySlug = new Map();

  /** 過去の分のさかのぼりは、送った行が保存されてから次のページへ進む(saveAck.js) */
  const saveAck = createSaveAck();

  /** 束を記録へ送る。まだ分からない顔は空のまま送り、あとで埋める @param {{ rows: any[], saved: () => void }} batch */
  const sendBatch = ({ rows, saved }) => {
    const items = rows.map((r) => ({ ...r, iconUrl: iconBySlug.get(r.login) || '' }));
    for (const r of items) if (!r.iconUrl && r.login && !iconBySlug.has(r.login)) lateWanted.add(r.login);
    if (lateWanted.size > 5000) lateWanted.clear();
    diag.items += items.length;
    diag.emotes = emoteSaver.takeFrom(items);
    safeSendMessage({ type: 'YT_CHAT_ITEMS', payload: { videoId: key, chatFilterLabel: '', items } }, saved);
    saveDiagSoon();
  };
  const waitingBatches = createWaitingBatches(sendBatch);

  const flush = () => {
    flushTimer = 0;
    if (stopped || !pending.length) return;
    const rows = pending;
    pending = [];
    const batch = { rows, saved: saveAck.take() };
    const need = [...new Set(rows.map((r) => r.login).filter((l) => l && !iconBySlug.has(l)))];
    for (const r of rows) {
      if (!r.login) continue;
      const uid = idBySlug.get(r.login) || (/^kk:(\d{1,20})$/.exec(String(r.channelId || ''))?.[1] || '');
      if (uid) iconExpectedUserId.set(r.login, uid);
    }
    if (iconExpectedUserId.size > 20000) iconExpectedUserId.clear();
    // 顔は分かっていても人数をまだ聞いていない人(チャットに顔が載っていた人)も聞く
    const countOnly = [...new Set(rows.map((r) => r.login).filter((l) => l && iconBySlug.has(l) && !profileAsked.has(l)))];
    if (countOnly.length) void lookupIcons(countOnly);
    if (profileAsked.size > 20000) profileAsked.clear();
    if (need.length) void waitingBatches.sendAfter(batch, lookupIcons(need));
    else sendBatch(batch);
  };

  const send = (/** @type {any} */ obj) => {
    try {
      ws?.send(JSON.stringify(obj));
    } catch {
      /* no-op */
    }
  };

  /** 名前(小文字)→ チャットで見た本物の user id と slug @type {Map<string, { id: string, slug: string }>} */
  const whoByName = new Map();

  /** 1件のイベント(Centrifugo / Pusher 共通の形)@param {{ event: string, channel: string, data: Record<string, any> | null }} f @param {{ skipVoice?: boolean }} [opts] */
  const onEvent = (f, opts = {}) => {
    const evName = f.event.replace(/^App\\Events\\/, '').slice(0, 60);
    diag.events[evName] = (diag.events[evName] || 0) + 1;
    const follow = followerSampleFromKickEvent(evName, f.data);
    if (follow) {
      lastKickFollow = follow;
      safeSendMessage({ type: 'YT_STREAM_META', payload: { videoId: key, followerSample: { ...follow, at: Date.now() } } });
    }
    if (evName === 'KicksLeaderboardUpdated') return sendBoard(parseKickKicksLeaderboard(f.data), 'socket');
    if (evName === 'GiftsLeaderboardUpdated') return sendSubBoard(pickKickSubsBoard(f.data), 'socket');
    const del = parseKickDeleted(f);
    if (del) {
      diag.deleted += 1;
      return;
    }
    const r = parseKickEvent(f, {
      chatroomId: ids.chatroomId,
      idOfSlug: (s) => idBySlug.get(s) || '',
      who: (name) => whoByName.get(String(name || '').toLowerCase()) || null,
    });
    if (!r) return;
    if (r.kind === 'text' && r.login && r.channelId.startsWith('kk:') && !r.channelId.startsWith('kk:@')) {
      idBySlug.set(r.login, r.channelId.slice(3));
      whoByName.set(r.name.toLowerCase(), { id: r.channelId.slice(3), slug: r.login });
      if (idBySlug.size > 20000) idBySlug.clear();
      if (whoByName.size > 20000) whoByName.clear();
    }
    if (r.iconUrl && r.login && !iconBySlug.has(r.login)) iconBySlug.set(r.login, r.iconUrl);
    if (seen.has(r.id)) return;
    seen.add(r.id);
    if (seen.size > MAX_SEEN) seen.delete(/** @type {string} */ (seen.values().next().value));
    if (r.kind === 'superchat') diag.kicks += r.amount;
    else if (r.kind === 'membership') diag.subs += 1;
    else if (r.kind === 'membership_gift') diag.gifts += Math.max(1, Number(r.giftCount) || 1);
    else if (r.kind === 'kk_host') diag.hosts += 1;
    else if (r.kind === 'kk_reward') diag.rewards += 1;
    pending.push(opts.skipVoice ? { ...r, skipVoice: true } : r);
    if (!flushTimer) flushTimer = setTimeout(() => flush(), FLUSH_MS);
  };

  const chans = kickRealtimeChannels(ids.chatroomId, ids.channelId);

  /** 公式の Kicks ランキングを記録側へ(YouTube のトップファンと同じ口・ギフト貢献度の欄に出る) @param {any} rows @param {string} from */
  let boardAt = 0;
  const sendBoard = (rows, from) => {
    if (!Array.isArray(rows) || !rows.length) return;
    boardAt = Date.now();
    diag.boardRows = rows.length;
    diag.boardFrom = from;
    safeSendMessage({ type: 'YT_LEADERBOARD', payload: { videoId: key, rows } });
    saveDiagSoon();
  };
  // 順位表を API で読む。答えるのはチャンネル id(2026-11-08 PC 実測・ユーザー id は空の一覧)。念のためユーザー id も試す
  const fetchBoard = async () => {
    for (const id of [ids.channelId, ids.userId]) {
      const url = kickKicksLeaderboardUrl(id);
      if (!url || stopped) continue;
      try {
        const rows = parseKickKicksLeaderboard(await getJson(url));
        if (rows.length) return sendBoard(rows, `api:${id === ids.channelId ? 'channel' : 'user'}`);
      } catch {
        /* 次の id */
      }
    }
    diag.boardFail += 1;
    saveDiagSoon();
  };
  /**
   * 2つめの公式ランキング = kick.com のチャット欄の順位表の「サブ」(ギフトサブ)。
   *   ページで最初に見えるのは今週の表なので今週を出す(2026-12-05 PC 実ページ照合)。数は Kick の値そのまま。
   * @param {{ rows: any[], period: string }} board @param {string} from
   */
  let subBoardAt = 0;
  const sendSubBoard = (board, from) => {
    const rows = board?.rows;
    if (!Array.isArray(rows) || !rows.length) return;
    subBoardAt = Date.now();
    diag.subBoardRows = rows.length;
    diag.subBoardFrom = from;
    diag.subBoardPeriod = board.period;
    safeSendMessage({
      type: 'YT_LEADERBOARD',
      payload: { videoId: key, slot: 'sub', title: 'ギフトサブ ランキング', unit: 'サブ', period: board.period, rows },
    });
    saveDiagSoon();
  };
  const fetchSubBoard = async () => {
    const url = kickSubsLeaderboardUrl(slug);
    if (!url || stopped) return;
    try {
      const board = pickKickSubsBoard(await getJson(url));
      if (board.rows.length) return sendSubBoard(board, 'api');
    } catch {
      /* 下で数える */
    }
    diag.subBoardFail += 1;
    saveDiagSoon();
  };
  // 開いた時点で1回。以後はソケットの KicksLeaderboardUpdated で届くが、Kicks が来ない配信では
  //   「最終更新: 7分前（少し前の値）」と古く見えた(値は正しい)ので、5分届かなければ API で読み直す
  void fetchBoard();
  void fetchSubBoard();
  const boardSched = createPageWatchScheduler({
    baseTickMs: 60_000,
    isHidden: () => isVenuePageHidden(document),
    isAlive: () => !stopped && isExtensionContextAlive(),
  });
  boardSched.register({
    id: 'kick-board',
    intervalMs: 60_000,
    hiddenMode: 'pause',
    run: ({ now }) => {
      if (now - boardAt >= BOARD_REFRESH_MS) void fetchBoard();
      if (now - subBoardAt >= BOARD_REFRESH_MS) void fetchSubBoard();
    },
  });
  boardSched.start();

  // 開いた時点でチャット欄に出ている過去ログを記録に入れる(つないだ後に来た分しか記録せず、開いた直後は「記録 0」に見えた・
  //   2026-11-12 PC 実測: kuru96 で過去ログ25行中1行しか記録されず、YouTube は 73行全部)。
  //   つなぎ直したときも読む(切れていた間の分を拾う)。同じ id は seen と保存側の pk で1件になる。
  let backfilled = false;
  let backfilling = false;
  const fetchHistory = async () => {
    if (backfilling || stopped || !kickChatHistoryUrl(ids.channelId)) return;
    backfilling = true;
    try {
      const seenCursors = new Set();
      const full = !backfilled;
      const res = await runBackfillLoop({
        initialCursor: '',
        isStopped: () => stopped,
        maxPages: full ? undefined : 1,
        fetchPage: async (cursor) => {
          const url = kickChatHistoryUrl(ids.channelId, cursor);
          if (!url) return { ok: false, retryable: false, reason: 'bad-url' };
          try {
            const r = await fetch(url, { credentials: 'include', signal: platformFetchTimeoutSignal(), headers: { Accept: 'application/json' } });
            if (r.status === 429 || r.status >= 500) {
              return { ok: false, retryable: true, status: r.status, retryAfter: r.headers?.get?.('Retry-After') };
            }
            if (!r.ok) return { ok: false, retryable: false, status: r.status, reason: `http_${r.status}` };
            const page = parseKickChatHistoryPage(await r.json());
            const stopReason = full
              ? shouldStopKickBackfill({
                  eventsCount: page.events.length,
                  nextCursor: page.cursor,
                  prevCursor: cursor,
                  seenCursors,
                  oldestMs: page.oldestMs,
                  startedAtMs: Number(ids.startedAtMs) || 0,
                })
              : 'reconnect-1page';
            if (cursor) seenCursors.add(cursor);
            return { ok: true, items: page.events, nextCursor: page.cursor, stopReason };
          } catch {
            return { ok: false, retryable: true, reason: 'network' };
          }
        },
        onItems: async (events) => {
          if (stopped) return 0;
          const queued = pending.length;
          const before = diag.items + queued;
          const startMs = Number(ids.startedAtMs) || 0;
          for (const f of events) {
            // 最後のページには配信開始より前(前の配信)のコメントも混ざる=この配信の記録に入れない
            const t = parseKickTime(f?.data?.created_at);
            if (startMs > 0 && t > 0 && t < startMs) continue;
            onEvent(f, { skipVoice: true });
          }
          const added = Math.max(0, diag.items + pending.length - before);
          if (full) diag.historyPages += 1;
          diag.historyItems += added;
          saveDiagSoon();
          if (pending.length > queued) await saveAck.wait();
          return added;
        },
      });
      if (full) {
        backfilled = true;
        diag.historyStopReason = res.stopReason;
      }
      diag.historyFail += res.fails;
      saveDiagSoon();
    } finally {
      backfilling = false;
    }
  };

  /** Pusher の1通 @param {string} raw */
  const onPusherFrame = (raw) => {
    const f = parsePusherFrame(raw);
    if (!f) return;
    diag.frames += 1;
    if (f.event === 'pusher:connection_established') {
      established = true;
      diag.wsState = 'open';
      backoff = 1000;
      for (const channel of chans) send({ event: 'pusher:subscribe', data: { auth: '', channel } });
      void fetchHistory();
      saveDiagSoon();
      return;
    }
    if (f.event === 'pusher:ping') return send({ event: 'pusher:pong', data: {} });
    if (f.event === 'pusher_internal:subscription_succeeded') {
      diag.subscribed += 1;
      return;
    }
    if (f.event.startsWith('pusher')) return;
    onEvent(f);
  };

  /** Centrifugo の1フレーム @param {string} raw */
  const onCentFrame = (raw) => {
    for (const m of parseCentrifugoFrames(raw)) {
      diag.frames += 1;
      if (m.type === 'ping') {
        try {
          ws?.send('{}');
        } catch {
          /* no-op */
        }
      } else if (m.type === 'reply') {
        if (m.id === 1 && m.ok) {
          established = true;
          diag.wsState = 'open';
          backoff = 1000;
          chans.forEach((channel, i) => send(centrifugoSubscribeMsg(channel, i + 2)));
          void fetchHistory();
          saveDiagSoon();
        } else if (m.id >= 2 && m.ok) diag.subscribed += 1;
        else if (!m.ok) diag.wsLastErrorAt = Date.now();
      } else if (m.type === 'push') onEvent(m);
    }
  };

  // つなぎ方の順番。Centrifugo でつながらなかったら次は Pusher を試す(交互)
  let preferPusher = false;

  /** つなぎ先を Kick に聞く(失敗したら null) */
  const resolveRoute = async () => {
    const clientId = newClientId();
    try {
      const routes = parseKickRealtimeConnection(
        await postJson(KICK_REALTIME_CONNECTION_URL, kickRealtimeConnectionBody(clientId, preferPusher ? ['pusher'] : ['pusher', 'centrifugo'])),
      );
      const route = routes.find((r) => r.provider === (preferPusher ? 'pusher' : 'centrifugo')) || routes[0];
      if (!route) throw new Error('no_route');
      if (route.provider === 'pusher') return { kind: 'pusher', url: kickPusherUrl(route.key, route.cluster), key: route.key, token: '' };
      const token = parseKickRealtimeToken(await postJson(KICK_REALTIME_AUTH_URL, { client_id: clientId }));
      if (!token) throw new Error('no_token');
      return { kind: 'centrifugo', url: route.url, key: '', token };
    } catch {
      diag.routeFail += 1;
      saveDiagSoon();
      return null;
    }
  };

  const connect = async () => {
    if (stopped) return;
    established = false;
    diag.wsState = 'resolving';
    const route = await resolveRoute();
    if (stopped) return;
    if (!route) {
      diag.wsState = 'closed';
      preferPusher = !preferPusher;
      scheduleReconnect();
      return;
    }
    diag.provider = route.kind;
    diag.pusherKey = route.key;
    try {
      diag.realtimeHost = new URL(route.url).host;
    } catch {
      diag.realtimeHost = '';
    }
    diag.wsState = 'connecting';
    diag.wsConnects += 1;
    try {
      ws = new WebSocket(route.url);
    } catch {
      scheduleReconnect();
      return;
    }
    if (route.kind === 'centrifugo') {
      ws.onopen = () => send(centrifugoConnectMsg(route.token));
      ws.onmessage = (ev) => onCentFrame(typeof ev.data === 'string' ? ev.data : '');
    } else {
      ws.onmessage = (ev) => onPusherFrame(typeof ev.data === 'string' ? ev.data : '');
    }
    ws.onerror = () => {
      diag.wsLastErrorAt = Date.now();
    };
    ws.onclose = () => {
      diag.wsState = 'closed';
      // つながらずに切れた → 次はもう一方の方式を試す。つながっていたら同じ方式で(token はもらい直す)
      if (!established) preferPusher = !preferPusher;
      saveDiagSoon();
      scheduleReconnect();
    };
  };

  const scheduleReconnect = () => {
    if (stopped || reconnectTimer) return;
    reconnectTimer = setTimeout(() => {
      reconnectTimer = 0;
      void connect();
    }, backoff);
    backoff = Math.min(backoff * 2, 60_000);
  };

  // Pusher は 120 秒何も無いと切る。こちらからも1分おきに ping(Centrifugo はサーバーの {} に返すだけでよい)
  pingTimer = setInterval(() => {
    if (established && diag.provider === 'pusher') send({ event: 'pusher:ping', data: {} });
  }, 60_000);

  void connect();
  return () => {
    // 最後の束は stopped を立てる前に送る(flush は stopped のとき何もしない)
    if (flushTimer) clearTimeout(flushTimer);
    flush();
    waitingBatches.sendAllNow();
    stopped = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    clearInterval(pingTimer);
    try {
      ws?.close();
    } catch {
      /* no-op */
    }
    clearIconQueue();
    diag.wsState = 'idle';
  };
}

let lastInfoAt = 0;
let checking = false;

async function check() {
  if (checking) return;
  const slug = parseKickChannelFromUrl(location.href);
  if (!slug) {
    if (current) {
      current.stop();
      current = null;
    }
    diag.channel = '';
    return;
  }
  const sameChannel = current?.slug === slug;
  if (sameChannel && Date.now() - lastInfoAt < META_EVERY_MS) return;
  checking = true;
  try {
    const info = await fetchChannel(slug);
    lastInfoAt = Date.now();
    diag.channel = slug;
    diag.live = info ? info.live : null;
    // チャットルームの番号が分からないと読めない。分からなければ次の見回りでもう一度
    if (!info) {
      saveDiagSoon();
      return;
    }
    diag.chatroomId = info.chatroomId;
    if (!info.live) {
      if (current) {
        const endedKey = current.key;
        current.stop();
        current = null;
        safeSendMessage({
          type: 'YT_STREAM_META',
          payload: {
            videoId: endedKey,
            endedAt: Date.now(),
            ...(lastKickFollow ? { followerSample: { ...lastKickFollow, at: Date.now(), force: true } } : {}),
          },
        });
      }
      diag.streamKey = '';
      saveDiagSoon();
      return;
    }
    const key = buildKickStreamKey(slug, { streamId: info.streamId, startedAtMs: info.startedAtMs || null });
    if (!key) return;
    if (!current || current.key !== key) {
      current?.stop();
      // 前の配信で読んだフォロワー数を新しい配信に持ち越さない(読めないまま終わると、前の数が終わりの1回に入る・TikTok と同じ)
      lastKickFollow = null;
      current = { slug, key, stop: startReader(slug, key, { chatroomId: info.chatroomId, channelId: info.channelId, userId: info.userId, startedAtMs: info.startedAtMs }) };
      diag.streamKey = key;
    }
    if (info.iconUrl) iconBySlug.set(slug, info.iconUrl);
    safeSendMessage({
      type: 'YT_STREAM_META',
      payload: {
        videoId: key,
        title: info.title || '',
        broadcasterName: info.displayName || slug,
        broadcasterChannelId: info.userId ? `kk:${info.userId}` : `kk:@${slug}`,
        broadcasterHandle: slug,
        broadcasterIconUrl: info.iconUrl || '',
        concurrentViewers: typeof info.viewers === 'number' ? info.viewers : undefined,
        ...(typeof info.viewers !== 'number' ? { viewersRead: false } : {}),
        ...(info.startedAtMs ? { startedAt: info.startedAtMs, startedAtApprox: false } : {}),
        ...(info.followerSample ? { followerSample: { ...info.followerSample, at: Date.now() } } : {}),
      },
    });
    if (info.followerSample) lastKickFollow = info.followerSample;
    saveDiagSoon();
  } finally {
    checking = false;
  }
}

// ---- サイドパネル・会場からのコメント送信 ----
// Kick 本体の入力欄に書いて送信ボタンを押す(Twitch と同じ考え方)。入力欄は contenteditable(Lexical)。
//   文字入れは slateEditableInsert.js の共通口(insertTextIntoChatEditableAsync)。textContent の直接代入はしない。ボタンが無ければ Enter。
const KK_INPUT_SEL = '#message-input, [data-testid="chat-input"], #chatroom-footer [contenteditable="true"], [data-lexical-editor="true"], textarea[placeholder*="message" i]';
const KK_SEND_SEL = '#send-message-button, [data-testid="send-message-button"], #chatroom-footer button[aria-label*="send" i], button[aria-label*="Send message" i]';
const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/**
 * ログインしていないと分かるか。ログイン中にだけある session_token クッキー(Kick のページがログインに使う)で見る。
 *   無くてもログインボタンが見えなければ「分からない」=送ってみる(Twitch の実配信の教訓: ログインの印になる要素は推測しない)。
 */
function kkSignedOut() {
  if (/(?:^|;\s*)session_token=[^;]+/.test(String(document.cookie || ''))) return false;
  // 実測 2026-11-08: 未ログインでは data-testid="login" が2つ(1つは見えない・文字なし)。見えるものだけを印にする
  const btns = [...document.querySelectorAll('button, a')].slice(0, 400);
  return btns.some(
    (b) =>
      (/^(?:log ?in|sign ?in|ログイン)$/i.test(String(b.textContent || '').trim()) || b.getAttribute('data-testid') === 'login') &&
      typeof b.getClientRects === 'function' &&
      b.getClientRects().length > 0,
  );
}

const sendOnce = createSendOnce();

/** @param {string} reason */
function noteSendFail(reason) {
  try {
    void chrome.storage.local.set({ yt_diag_kk_send_fail: { at: Date.now(), reason, channel: diag.channel } });
  } catch {
    /* no-op */
  }
}

try {
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.type !== 'KICK_SEND_COMMENT') return undefined;
    // 2026-12-08: 横の欄の BAN・タイムアウト(background が正本から作ったコマンド・moderation の印つき)
    const moderation = msg.moderation === true;
    sendOnce(`${moderation ? 'mod:' : ''}${msg.text}`, async () => {
      const text = String(msg.text || '').replace(/\s+/g, ' ').trim().slice(0, 500);
      if (!text) return { ok: false, reason: 'empty' };
      if (kkSignedOut()) {
        noteSendFail('not-signed-in');
        return { ok: false, reason: 'not-signed-in' };
      }
      if (moderation) {
        // BAN・タイムアウトは正本の形のコマンドだけ。モデレーターでない人が打つとただの発言として流れかねないので、
        //   ページ自身の API で配信者かモデレーターかを確かめてから打つ(確かめられなければ打たない)
        if (!isModerationCommandText('kick', text)) return { ok: false, reason: 'unsupported' };
        const can = await kkCanModerate(parseKickChannelFromUrl(location.href));
        if (can !== true) return { ok: false, reason: can === false ? 'not-moderator' : 'mod-unknown' };
      }
      return await withRevealedVenueOfficialComposer(document, async () => {
      // 欄は作り直されることがある(再接続・絵文字の窓)。触れる欄が出るまで最大3秒待ち、見えない予備の欄は拾わない
      let input = (await waitForUsableChatInput(() => findUsableChatInput(document, KK_INPUT_SEL), { sleep })).input;
      if (!input) {
        noteSendFail('no-input');
        return { ok: false, reason: 'no-input' };
      }
      // 2026-12-17: 欄が文と同じになるまで待ってから判断する(Kick の Lexical は反映が1拍遅れる)。共通の口で入れる
      let inserted = await insertTextIntoChatEditableAsync(input, text, { sleep });
      if (!inserted.ok && !input.isConnected) {
        const fresh = (await waitForUsableChatInput(() => findUsableChatInput(document, KK_INPUT_SEL), { sleep, timeoutMs: 1500 })).input;
        if (fresh) {
          input = fresh;
          inserted = await insertTextIntoChatEditableAsync(input, text, { sleep });
        }
      }
      if (!inserted.ok) {
        noteSendFail(inserted.reason);
        return { ok: false, reason: inserted.reason };
      }
      await sleep(120);
      const btn = /** @type {HTMLButtonElement | null} */ (document.querySelector(KK_SEND_SEL));
      if (btn && (btn.disabled || btn.getAttribute('aria-disabled') === 'true')) {
        noteSendFail('send-disabled');
        return { ok: false, reason: 'send-disabled' };
      }
      if (!chatEditableHasExactText(input, text)) {
        noteSendFail('value-not-set');
        return { ok: false, reason: 'value-not-set' };
      }
      if (btn) btn.click();
      else {
        const opts = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
        input.dispatchEvent(new KeyboardEvent('keydown', opts));
        input.dispatchEvent(new KeyboardEvent('keyup', opts));
      }
      const sent = await confirmChatSent({ text, written: input, findBox: () => findUsableChatInput(document, KK_INPUT_SEL), sleep });
      try {
        void chrome.storage.local.set({ yt_diag_kk_send_last: { at: Date.now(), ok: sent.ok, boxGone: sent.boxGone, len: text.length, channel: diag.channel, via: btn ? 'button' : 'enter' } });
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

// Kick も1枚のページの中で URL だけ変わるので、共通スケジューラで見張り、裏タブでは 10 秒に間引く
const kickWatchSched = createPageWatchScheduler({
  baseTickMs: 1000,
  getUrl: () => String(location.href || ''),
  isHidden: () => isVenuePageHidden(document),
  isAlive: () => isExtensionContextAlive(),
  onUrlChange: () => {
    lastInfoAt = 0;
  },
});
kickWatchSched.register({
  id: 'kick-watch',
  intervalMs: 1000,
  hiddenMode: 'throttle',
  hiddenIntervalMs: 10_000,
  runOnUrlChange: true,
  run: () => {
    void check();
  },
});
kickWatchSched.start();
const resumeKickWatch = () => {
  if (!current) lastInfoAt = 0;
  kickWatchSched.start();
  kickWatchSched.kick();
};
document.addEventListener('visibilitychange', () => {
  if (!isVenuePageHidden(document)) resumeKickWatch();
  else void writeLateIconsNow(); // v0.1.2260: 隠す前に、まだ書いていない顔を置く(録画で使う)
});
window.addEventListener('pagehide', () => {
  void writeLateIconsNow();
  kickWatchSched.stop();
  current?.stop();
  current = null;
  lastInfoAt = 0;
});
window.addEventListener('pageshow', (ev) => {
  if (ev?.persisted || !current) resumeKickWatch();
});
if (window.top === window) startOrphanTabAutoReloadInPage(() => isExtensionContextAlive());
