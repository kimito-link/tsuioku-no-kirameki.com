// tw-content-entry.js — Twitch の視聴ページ(www.twitch.tv/<チャンネル>)で、チャットを読んで記録に渡す入口。
/* global chrome, WebSocket, location, setTimeout, clearTimeout, window, fetch, document */
//
// ★設計(council/twitch-support-PLAN.md)
//   - 読むのは Twitch 公式の読み取り専用 IRC(ログイン無し・justinfanNNNN)。DOM より壊れにくい。
//   - 記録は YouTube 版と同じ口(YT_STREAM_META / YT_CHAT_ITEMS)へ送る。配信キー(videoId の位置)は 'tw.<login>.<配信番号>'。
//     そうすると記録・集計・ニコ生版の画面(yt-*.html)が YouTube と同じ作りで動く(直しが片方だけになる事故を防ぐ)。
//   - 配信番号・開始時刻・同接・顔は、twitch.tv のページ自身が使う GQL から読む(形を確かめ、取れなければ代わりの値)。
//   - 配信していないチャンネルのページでは記録しない(つながない)。

import { isModerationCommandText } from '../../src/lib/moderationActions.js';
import { parseTwChatLine, parseTwChannelFromUrl } from '../../src/lib/twitch/twIrcParse.js';
import { startPageStallWatch } from '../../src/lib/stallTrace.js';
try {
  const stallRoot = /** @type {any} */ (globalThis);
  if (!stallRoot.__nlStallWatch) {
    stallRoot.__nlStallWatch = startPageStallWatch({
      file: 'tw-content-entry.js',
      send: (summary) => {
        try { chrome.runtime.sendMessage({ type: 'NLS_STALL_SUMMARY', page: location.hostname, summary, events: stallRoot.__nlStallWatch.takeFresh() }); } catch { /* 計器 */ }
      },
    });
  }
} catch { /* 計器 */ }
import { buildTwStreamKey } from '../../src/lib/twitch/twStreamKey.js';
import {
  TW_GQL_URL,
  TW_WEB_CLIENT_ID,
  buildTwStreamInfoQuery,
  buildTwStreamInfoMinimalQuery,
  buildTwFollowerCountQuery,
  parseTwFollowerCount,
  twitchClientIdFromText,
  buildTwLeaderboardsQuery,
  buildTwLeaderboardsFallbackQuery,
  parseTwStreamInfo,
  parseTwLeaderboards,
  buildTwLiveVodQuery,
  parseTwLiveVod,
  buildTwVodCommentsQuery,
  parseTwVodComments,
  nextTwVodOffset,
  shouldStopTwVodBackfill,
} from '../../src/lib/twitch/twGql.js';
import { chunkTwLogins, fetchTwUsersFaceBundle, planTwUsersIconQuery } from '../../src/lib/twitch/twUsersIconLookup.js';
import { rememberInfluenceCounts } from '../../src/extension/influenceCacheClient.js';
import { createHistoryGaps, isBackfillRetryLater, runBackfillLoop } from '../../src/lib/platform/historyBackfill.js';
import { createWaitingBatches } from '../../src/lib/platform/waitingBatches.js';
import { createSaveAck } from '../../src/lib/platform/saveAck.js';
import { createChatItemsSender } from './chatItemsSender.js';
import { stableStreamKey } from '../../src/lib/platform/stableStreamKey.js';
import { createPageWatchScheduler, shouldReconnectSilentSocket } from '../../src/lib/pageWatchScheduler.js';
import { isVenuePageHidden } from '../../src/lib/venuePaintSchedule.js';
import { isExtensionContextAlive } from '../../src/lib/reportSilentError.js';
import { startOrphanTabAutoReloadInPage } from '../../src/extension/orphanTabAutoReloadHost.js';
import { createThrottledSnapshotWriter } from '../../src/lib/diagFlushThrottle.js';
import {
  twHermesUrl,
  twRewardTopic,
  twHypeTopic,
  twPredictionTopic,
  twHermesSubscribeMsg,
  parseTwHermesFrame,
  parseTwRedemption,
  parseTwHypeTrain,
  parseTwPrediction,
} from '../../src/lib/twitch/twHermes.js';
import { createEmoteSaver } from '../../src/extension/pfEmoteStore.js';
import { platformFetchTimeoutSignal } from '../../src/lib/platform/fetchTimeout.js';
import { followerSampleFromDom } from '../../src/lib/platform/followerCountSample.js';
import { createSlowFollowerFetch } from '../../src/lib/platform/slowFollowerFetch.js';
import { withRevealedVenueOfficialComposer } from '../../src/lib/venueRevealOfficialComposer.js';
import { createLiveIconSaver } from './liveIconSaver.js';
import { chatEditableHasExactText, findUsableChatInput, insertTextIntoChatEditableAsync, waitForUsableChatInput } from '../../src/lib/chat/slateEditableInsert.js';
import { confirmChatSent, createSendOnce } from '../../src/lib/chat/chatSendConfirm.js';

const IRC_URL = 'wss://irc-ws.chat.twitch.tv:443';
const META_EVERY_MS = 30_000;
/** 切れていた間の発言を録画から読むまでの待ち。録画のコメントは配信より少し遅れて出そろう */
const VOD_GAP_WAIT_MS = 60_000;
const FLUSH_MS = 150;
const ICON_WAIT_MS = 400;
const MAX_SEEN = 25000;
/** 公式の応援ランキングを読み直す間(ページのチャット欄の順位表も数分おきにしか変わらない) */
const BOARD_EVERY_MS = 2 * 60_000;

/** 計器(状態速報と同じく storage に置く・りんくに聞かずに数で確かめる) */
const diag = {
  /** 覚えた絵文字の数(画面で画像にする名前) */
  emotes: 0,
  v: 1,
  channel: '',
  streamKey: '',
  live: null,
  ircState: 'idle',
  ircConnects: 0,
  ircLastErrorAt: 0,
  lines: 0,
  items: 0,
  historyItems: 0,
  historyPages: 0,
  historyFail: 0,
  historyStopReason: '',
  bits: 0,
  subs: 0,
  gifts: 0,
  raids: 0,
  rewards: 0,
  milestones: 0,
  iconAsked: 0,
  iconFound: 0,
  iconLate: 0,
  gqlFail: 0,
  /** 公式の応援ランキング: 行数・どこから(gql:persisted / gql:query)・期間・読めなかった回数 */
  boardRows: 0,
  subBoardRows: 0,
  boardFrom: '',
  boardPeriod: '',
  boardFail: 0,
  /** Hermes(リワードの名前つきの交換): 状態・つないだ回数・購読できたか・届いた交換 */
  hermesState: 'idle',
  hermesConnects: 0,
  hermesSubscribed: 0,
  /** ハイプトレイン(レベル・車掌・終わり)・予想の結果の行数 */
  hype: 0,
  predictions: 0,
  hermesError: '',
  redemptions: 0,
  updatedAt: 0,
};

function safeSendMessage(msg, done = () => {}) {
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

/** 送った束は、裏方が書けたと返すまで持って送り直す(chatItemsResend.js) */
const chatSender = createChatItemsSender();

/** 絵文字の名前 → 画像(画面で本文を画像にする・pfEmoteStore.js) */
const emoteSaver = createEmoteSaver('yt_tw_emotes');
const diagWriter = createThrottledSnapshotWriter('yt_diag_tw_chat', {
  getSnapshot: () => ({ ...diag }),
  writeStorage: (items) => { void chrome.storage.local.set(items); },
  minIntervalMs: 2000,
  hiddenMinIntervalMs: 15_000,
  isHidden: () => isVenuePageHidden(document),
  isContextAlive: () => isExtensionContextAlive(),
});
function saveDiagSoon() {
  diagWriter.schedule();
}

/** @param {any} body */
async function gql(body) {
  const res = await fetch(TW_GQL_URL, {
    method: 'POST',
    headers: { 'Client-Id': TW_WEB_CLIENT_ID, 'Content-Type': 'text/plain;charset=UTF-8' },
    body: JSON.stringify(body),
    credentials: 'omit',
    signal: platformFetchTimeoutSignal(),
  });
  if (!res.ok) throw new Error(`gql_${res.status}`);
  return res.json();
}

/** @param {string} login */
async function fetchStreamInfo(login) {
  try {
    const info = parseTwStreamInfo(await gql(buildTwStreamInfoQuery(login)));
    if (info) return info;
  } catch {
    /* 下の小さい問い合わせへ */
  }
  try {
    const info = parseTwStreamInfo(await gql(buildTwStreamInfoMinimalQuery(login)));
    if (info) return info;
  } catch {
    /* 取れない */
  }
  diag.gqlFail += 1;
  return null;
}

// ---- 顔(IRC に無い)----
/** @type {Map<string, string>} login → 顔の URL('' = 顔が無いと分かった) */
const iconByLogin = new Map();
/** @type {Set<string>} */
const iconPending = new Set();
// 400ms の待ちに間に合わず顔なしで記録した人。あとで顔が分かったら storage(yt_tw_icons)に置き、画面が描くときに埋める
//   (記録は同じ id を2回入れられないので、記録そのものは書き直さない。2026-11-07 実配信 caedrel で顔ありの23人が顔なし)
// v0.1.2254: 間に合った人の顔も同じ場所に置く(録画の顔 twVodLiveIcons.js が引く。今までは遅れた約6人/分だけで録画が全員ゆっくり顔)。
//   いつ書くかは liveIconSaver.js。タブを隠したとき・離れたときは待たずに書く。
const TW_LATE_ICONS_KEY = 'yt_tw_icons';
/** @type {Set<string>} */
const lateWanted = new Set();
const iconSaver = createLiveIconSaver(TW_LATE_ICONS_KEY, () => isExtensionContextAlive());

/** 聞くのに失敗した人 → その時刻。次に誰かの顔を聞くとき一緒に聞き直す(本人がもう書かなくても顔が出る) @type {Map<string, number>} */
const iconFailedAt = new Map();
const ICON_RETRY_MS = 10_000;

/** @param {string[]} logins */
async function lookupIcons(logins) {
  const again = [...iconFailedAt].filter(([, at]) => Date.now() - at >= ICON_RETRY_MS).map(([l]) => l);
  for (const l of again) iconFailedAt.delete(l);
  await Promise.all(chunkTwLogins([...new Set([...logins, ...again])]).map(askIcons));
}

/** @param {string[]} logins 100人まで */
async function askIcons(logins) {
  const q = planTwUsersIconQuery(logins, (l) => iconByLogin.has(l) || iconPending.has(l));
  if (!q.logins.length) return;
  for (const l of q.logins) iconPending.add(l);
  diag.iconAsked += q.logins.length;
  try {
    const bundle = await fetchTwUsersFaceBundle(q.logins, gql);
    const found = bundle.icons;
    /** @type {{ key: string, count: number | null }[]} */
    const influencePairs = [];
    for (const row of bundle.followers.values()) {
      if (row.id) influencePairs.push({ key: `tw:${row.id}`, count: row.count });
      if (row.login) influencePairs.push({ key: `tw:@${row.login}`, count: row.count });
    }
    // 聞いたのに返ってこなかった人(退会・停止)は、人数が無いと控える(取りに行けていない顔と分ける)
    for (const l of bundle.logins) if (!bundle.followers.has(l)) influencePairs.push({ key: `tw:@${l}`, count: null });
    if (influencePairs.length) void rememberInfluenceCounts(influencePairs);
    for (const l of q.logins) {
      const url = found.get(l) || '';
      iconByLogin.set(l, url);
      if (url) diag.iconFound += 1;
      const late = lateWanted.delete(l) && !!url;
      if (late) diag.iconLate += 1;
      if (url) iconSaver.remember(l, url, late);
    }
  } catch {
    diag.gqlFail += 1;
    for (const l of q.logins) iconFailedAt.set(l, Date.now());
  } finally {
    for (const l of q.logins) iconPending.delete(l);
    if (iconByLogin.size > 20000) iconByLogin.clear();
  }
}

// ---- 1配信ぶんの読み取り ----
let current = /** @type {null | { login: string, key: string, stop: () => void }} */ (null);
/** @type {null | { count: number, rounded: boolean, source: string, noun?: string, raw?: string }} */
const slowTwFollow = createSlowFollowerFetch();
let twPageClientId = '';

/** ページに書いてある公開の Client-ID。無ければ Web の公開 ID。ログインのトークンは送らない。 */
function twitchPageClientId() {
  if (twPageClientId) return twPageClientId;
  try {
    const nodes = document.querySelectorAll('script:not([src])');
    let n = 0;
    for (const node of nodes) {
      if (n >= 24) break;
      n += 1;
      const text = node.textContent || '';
      if (!text || text.length > 200_000 || !/clientId|Client-ID/i.test(text)) continue;
      const id = twitchClientIdFromText(text);
      if (id) {
        twPageClientId = id;
        return id;
      }
    }
  } catch {
    /* ページの文が読めなければ公開の既定値 */
  }
  return TW_WEB_CLIENT_ID;
}

/**
 * フォロワー合計を1回だけ。開始・約5分・終わり。コメントの読み取りは待たない。
 * @param {string} login
 * @param {string} videoKey
 * @param {{ force?: boolean }} [opts]
 */
function requestTwFollowers(login, videoKey, opts = {}) {
  const ticket = slowTwFollow.claim(videoKey, { hidden: document.hidden, force: opts.force === true });
  if (!ticket) {
    if (opts.force === true) slowTwFollow.whenIdle(() => requestTwFollowers(login, videoKey, opts));
    return;
  }
  const body = buildTwFollowerCountQuery(login);
  if (!body) {
    slowTwFollow.finish(ticket, false);
    return;
  }
  void (async () => {
    let ok = false;
    try {
      const res = await fetch(TW_GQL_URL, {
        method: 'POST',
        headers: { 'Client-Id': twitchPageClientId(), 'Content-Type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify(body),
        credentials: 'omit',
        keepalive: true,
        signal: platformFetchTimeoutSignal(),
      });
      if (!res.ok) throw new Error(`gql_${res.status}`);
      const count = parseTwFollowerCount(await res.json());
      if (count != null && slowTwFollow.currentKey() === videoKey) {
        const sample = { count, rounded: false, source: 'page-count', noun: 'フォロワー' };
        ok = true;
        safeSendMessage({
          type: 'YT_STREAM_META',
          payload: { videoId: videoKey, followerSample: { ...sample, at: Date.now(), ...(opts.force ? { force: true } : {}) } },
        });
      }
    } catch {
      ok = false;
    } finally {
      slowTwFollow.finish(ticket, ok);
    }
  })();
}

/** 配信者の表示名(GQL で分かったもの・ハイプトレイン等の行の名前) */
let lastBroadcasterName = '';
const broadcasterName = () => lastBroadcasterName;

/**
 * @param {string} login
 * @param {string} key
 */
/** @param {string} login @param {string} key @param {string} [channelId] 数字の id(Hermes の購読に使う) @param {{ streamId?: string, startedAtMs?: number }} [streamMeta] */
function startReader(login, key, channelId = '', streamMeta = {}) {
  let stopped = false;
  /** Hermes でリワードの交換を受けられているか(受けられている間は IRC の本文つきの交換を捨てる=二重に数えない) */
  let hermesRewardsOk = false;
  /** @type {WebSocket | null} */
  let ws = null;
  let backoff = 1000;
  let reconnectTimer = 0;
  /** @type {any[]} */
  let pending = [];
  let flushTimer = 0;
  /** @type {Set<string>} */
  const seen = new Set();

  /** 過去の分のさかのぼりは、送った行が保存されてから次のページへ進む(saveAck.js) */
  const saveAck = createSaveAck();

  /** 束を記録へ送る。まだ分からない顔は空のまま送り、あとで埋める @param {{ rows: any[], saved: () => void }} batch */
  const sendBatch = ({ rows, saved }) => {
    const items = rows.map((r) => ({ ...r, iconUrl: iconByLogin.get(r.login) || '' }));
    for (const r of items) {
      if (!r.iconUrl && r.login && !iconByLogin.has(r.login)) lateWanted.add(r.login);
    }
    if (lateWanted.size > 5000) lateWanted.clear();
    diag.items += items.length;
    diag.emotes = emoteSaver.takeFrom(items);
    chatSender.send({ videoId: key, chatFilterLabel: '', items }, saved);
    saveDiagSoon();
  };
  const waitingBatches = createWaitingBatches(sendBatch);

  const flush = () => {
    flushTimer = 0;
    if (stopped || !pending.length) return;
    const rows = pending;
    pending = [];
    const batch = { rows, saved: saveAck.take() };
    const need = [...new Set(rows.map((r) => r.login).filter((l) => l && !iconByLogin.has(l)))];
    if (need.length) void waitingBatches.sendAfter(batch, Promise.race([lookupIcons(need), new Promise((r) => setTimeout(r, ICON_WAIT_MS))]));
    else sendBatch(batch);
  };

  /** @param {string} line */
  const onLine = (line) => {
    if (line.startsWith('PING')) {
      try {
        ws?.send(`PONG${line.slice(4)}`);
      } catch {
        /* no-op */
      }
      return;
    }
    diag.lines += 1;
    if (/^(?:@\S+ )?:tmi\.twitch\.tv RECONNECT/.test(line)) {
      try {
        ws?.close();
      } catch {
        /* no-op */
      }
      return;
    }
    const r = parseTwChatLine(line);
    if (!r || r.channel !== login) return;
    // まとめ贈り(submysterygift)の内訳の1人ずつの行は記録しない(まとめの1行に件数がある・二重に数えない)
    if (r.giftPartOf) return;
    if (hermesRewardsOk && /** @type {any} */ (r).rewardId) return;
    push(r);
  };

  /** 記録へ渡す1行(IRC と Hermes の共通の入口) @param {any} r */
  const push = (r) => {
    if (seen.has(r.id)) return;
    seen.add(r.id);
    if (seen.size > MAX_SEEN) seen.delete(/** @type {string} */ (seen.values().next().value));
    if (r.kind === 'superchat') diag.bits += r.amount;
    else if (r.kind === 'membership') diag.subs += 1;
    // ギフトサブは金額 0(件数は giftCount)。金額を足していたので計器が常に 0 だった(2026-11-07 実配信)
    else if (r.kind === 'membership_gift') diag.gifts += Math.max(1, Number(r.giftCount) || 1);
    else if (r.kind === 'tw_raid') diag.raids += 1;
    else if (r.kind === 'tw_reward') diag.rewards += 1;
    else if (r.kind === 'tw_milestone') diag.milestones += 1;
    pending.push(r);
    if (!flushTimer) flushTimer = setTimeout(() => flush(), FLUSH_MS);
  };

  const historyGaps = createHistoryGaps();
  const connect = () => {
    if (stopped) return;
    diag.ircState = 'connecting';
    diag.ircConnects += 1;
    try {
      ws = new WebSocket(IRC_URL);
    } catch {
      scheduleReconnect();
      return;
    }
    /** @param {{ fromMs: number, toMs: number }} gap fromMs が 0 なら配信の最初から @returns {Promise<boolean>} 読み終えたか */
    const runVodBackfill = async ({ fromMs, toMs: cutoffMs }) => {
      const vodQ = buildTwLiveVodQuery(login);
      if (!vodQ) return true;
      // 切れていた間の発言が録画側に出そろうのを待つ
      if (fromMs > 0) await new Promise((r) => setTimeout(r, VOD_GAP_WAIT_MS));
      if (stopped) return false;
      let vod = null;
      try {
        vod = parseTwLiveVod(await gql(vodQ), { streamId: streamMeta.streamId, startedAtMs: streamMeta.startedAtMs });
      } catch {
        diag.historyFail += 1;
        diag.historyStopReason = 'vod-query-fail';
        saveDiagSoon();
        return false;
      }
      if (!vod || stopped) {
        diag.historyStopReason = 'no-vod'; // 録画はあとから見えることがあるので、読み終えたことにしない
        saveDiagSoon();
        return false;
      }
      const res = await runBackfillLoop({
        initialCursor: fromMs > 0 ? Math.max(0, Math.floor((fromMs - vod.createdAtMs) / 1000) - 5) : 0,
        isStopped: () => stopped,
        fetchPage: async (offsetSeconds) => {
          const q = buildTwVodCommentsQuery(vod.vodId, offsetSeconds);
          if (!q) return { ok: false, retryable: false, reason: 'bad-query' };
          try {
            const r = await fetch(TW_GQL_URL, {
              method: 'POST',
              headers: { 'Client-Id': TW_WEB_CLIENT_ID, 'Content-Type': 'text/plain;charset=UTF-8' },
              body: JSON.stringify(q),
              credentials: 'omit',
              signal: platformFetchTimeoutSignal(),
            });
            if (r.status === 429 || r.status >= 500) {
              return { ok: false, retryable: true, status: r.status, retryAfter: r.headers?.get?.('Retry-After') };
            }
            if (!r.ok) return { ok: false, retryable: false, status: r.status, reason: `http_${r.status}` };
            const parsed = parseTwVodComments(await r.json(), login);
            const nextOffsetSeconds = nextTwVodOffset(parsed, offsetSeconds);
            const stopReason = shouldStopTwVodBackfill({
              count: parsed.items.length,
              nextOffsetSeconds,
              prevOffsetSeconds: offsetSeconds,
              lastCreatedAtMs: parsed.lastCreatedAtMs,
              cutoffMs,
              lengthSeconds: vod.lengthSeconds,
            });
            return { ok: true, items: parsed.items, nextCursor: nextOffsetSeconds, stopReason };
          } catch {
            return { ok: false, retryable: true, reason: 'network' };
          }
        },
        onItems: async (items) => {
          if (stopped) return 0;
          let added = 0;
          for (const item of items) {
            if (item.postedAtMs > 0 && (item.postedAtMs >= cutoffMs || item.postedAtMs <= fromMs)) continue;
            if (!seen.has(item.id)) added += 1;
            push(item);
          }
          diag.historyPages += 1;
          diag.historyItems += added;
          saveDiagSoon();
          if (added) await saveAck.wait();
          return added;
        },
      });
      diag.historyFail += res.fails;
      diag.historyStopReason = res.stopReason;
      saveDiagSoon();
      return !isBackfillRetryLater(res.stopReason);
    };

    ws.onopen = () => {
      backoff = 1000;
      ircLastAt = Date.now();
      diag.ircState = 'open';
      const nick = `justinfan${10000 + Math.floor(Math.random() * 80000)}`;
      ws?.send('CAP REQ :twitch.tv/tags twitch.tv/commands');
      ws?.send('PASS SCHMOOPIIE');
      ws?.send(`NICK ${nick}`);
      ws?.send(`JOIN #${login}`);
      void historyGaps.opened(Date.now(), runVodBackfill);
      saveDiagSoon();
    };
    ws.onmessage = (ev) => {
      ircLastAt = Date.now();
      const text = typeof ev.data === 'string' ? ev.data : '';
      for (const line of text.split('\r\n')) if (line) onLine(line);
    };
    ws.onerror = () => {
      diag.ircLastErrorAt = Date.now();
    };
    ws.onclose = () => {
      historyGaps.closed(ircLastAt);
      diag.ircState = 'closed';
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

  // ---- Hermes(twitch.tv のページ自身が使う通知の口)。リワードの名前つきの交換を受ける ----
  /** @type {WebSocket | null} */
  let hws = null;
  let hBackoff = 2000;
  let hTimer = 0;
  let hKeepMs = 30_000;
  let hLastAt = 0;
  // Twitch IRC の無通信見張り（公式 PING 周期 ~5 分 + 余裕 30 秒。黙ったら close して再接続）
  const IRC_SILENCE_MS = 330_000;
  let ircLastAt = 0;
  const topic = twRewardTopic(channelId);
  // ハイプトレイン・予想も同じ口で受ける(2026-11-08 PC 実測で、ログインなしで購読でき形も取れた)
  const extraTopics = [twHypeTopic(channelId), twPredictionTopic(channelId)].filter(Boolean);
  /** 購読の id → 話題(リワードの購読が通ったかを見分ける) @type {Map<string, string>} */
  const subTopics = new Map();
  let hypeLevel = 0;
  const hConnect = (url = '') => {
    if (stopped || !topic) return;
    diag.hermesState = 'connecting';
    diag.hermesConnects += 1;
    try {
      hws = new WebSocket(url || twHermesUrl(TW_WEB_CLIENT_ID));
    } catch {
      hRetry();
      return;
    }
    hws.onmessage = (ev) => {
      hLastAt = Date.now();
      const f = parseTwHermesFrame(typeof ev.data === 'string' ? ev.data : '');
      if (!f) return;
      if (f.type === 'welcome') {
        hBackoff = 2000;
        hKeepMs = (f.keepaliveSec + 20) * 1000;
        diag.hermesState = 'open';
        subTopics.clear();
        [topic, ...extraTopics].forEach((tp, i) => {
          const id = `nl-${Date.now().toString(36)}-${i}`;
          subTopics.set(id, tp);
          try {
            hws?.send(JSON.stringify(twHermesSubscribeMsg(tp, id)));
          } catch {
            /* no-op */
          }
        });
      } else if (f.type === 'subscribed') {
        const tp = subTopics.get(f.subId) || topic;
        if (tp === topic) hermesRewardsOk = f.ok;
        if (f.ok) diag.hermesSubscribed += 1;
        else diag.hermesError = `${tp.split('.')[0]}:${f.error}`;
        saveDiagSoon();
      } else if (f.type === 'reconnect') {
        const next = f.url;
        hermesRewardsOk = false;
        try {
          if (hws) hws.onclose = null;
          hws?.close();
        } catch {
          /* no-op */
        }
        hConnect(next);
      } else if (f.type === 'notification') {
        const r = parseTwRedemption(f.data, login);
        if (r) {
          diag.redemptions += 1;
          push(r);
          return;
        }
        const ctx = { channel: login, channelId, broadcasterName: broadcasterName(), lastLevel: hypeLevel, nowMs: Date.now() };
        const h = parseTwHypeTrain(f.data, ctx);
        if (h) {
          if (h.level) hypeLevel = Math.max(hypeLevel, h.level);
          if (/-end$/.test(h.row.id)) hypeLevel = 0;
          diag.hype += 1;
          push(h.row);
          return;
        }
        const p = parseTwPrediction(f.data, ctx);
        if (p) {
          diag.predictions += 1;
          push(p);
        }
      }
    };
    hws.onclose = () => {
      hermesRewardsOk = false;
      diag.hermesState = 'closed';
      saveDiagSoon();
      hRetry();
    };
  };
  const hRetry = () => {
    if (stopped || hTimer) return;
    hTimer = setTimeout(() => {
      hTimer = 0;
      hConnect();
    }, hBackoff);
    hBackoff = Math.min(hBackoff * 2, 120_000);
  };
  // IRC・Hermes の無通信見張りを共通スケジューラへ（裏タブでは 60 秒に粗く間引き、表に戻ったら即検査）
  const socketWatchSched = createPageWatchScheduler({
    baseTickMs: 10_000,
    isHidden: () => isVenuePageHidden(document),
    isAlive: () => !stopped && isExtensionContextAlive(),
  });
  socketWatchSched.register({
    id: 'tw-socket-silence',
    intervalMs: 10_000,
    hiddenMode: 'throttle',
    hiddenIntervalMs: 60_000,
    run: ({ now }) => {
      if (stopped) return;
      if (ws && shouldReconnectSilentSocket({ open: diag.ircState === 'open', lastActivityAt: ircLastAt, now, silenceMs: IRC_SILENCE_MS })) {
        try {
          ws.close();
        } catch {
          /* no-op */
        }
      }
      if (hws && shouldReconnectSilentSocket({ open: diag.hermesState === 'open', lastActivityAt: hLastAt, now, silenceMs: hKeepMs })) {
        try {
          hws.close();
        } catch {
          /* no-op */
        }
      }
    },
  });
  const onSocketWatchVisibility = () => {
    if (!stopped && !isVenuePageHidden(document)) socketWatchSched.kick();
  };
  document.addEventListener('visibilitychange', onSocketWatchVisibility);
  socketWatchSched.start();

  connect();
  hConnect();
  return () => {
    // 最後の束は stopped を立てる前に送る(flush は stopped のとき何もしない)
    if (flushTimer) clearTimeout(flushTimer);
    flush();
    waitingBatches.sendAllNow();
    stopped = true;
    hermesRewardsOk = false;
    if (hTimer) clearTimeout(hTimer);
    socketWatchSched.stop();
    document.removeEventListener('visibilitychange', onSocketWatchVisibility);
    try {
      if (hws) hws.onclose = null;
      hws?.close();
    } catch {
      /* no-op */
    }
    diag.hermesState = 'idle';
    if (reconnectTimer) clearTimeout(reconnectTimer);
    try {
      ws?.close();
    } catch {
      /* no-op */
    }
    diag.ircState = 'idle';
  };
}

let lastInfoAt = 0;
let checking = false;
let lastBoardAt = 0;
let lastBoardKey = '';

/**
 * Twitch 公式の Bits ランキングを記録側へ(Kick の Kicks ランキング・YouTube のトップファンと同じ口・「ギフト貢献度」の欄に出る)。
 * 読めないとき・Bits の順位が空のときは送らない(画面はこの PC の記録から数えた順位のまま)。
 * @param {string} login @param {string} userId @param {string} key
 */
async function sendTwBoard(login, userId, key) {
  lastBoardAt = Date.now();
  lastBoardKey = key;
  /** @type {ReturnType<typeof parseTwLeaderboards>} */
  let board = null;
  let from = '';
  const persisted = buildTwLeaderboardsQuery(userId);
  if (persisted) {
    try {
      board = parseTwLeaderboards(await gql(persisted));
      if (board) from = 'gql:persisted';
    } catch {
      /* 下の手書きの問い合わせへ */
    }
  }
  if (!board) {
    const q = buildTwLeaderboardsFallbackQuery(login);
    try {
      board = q ? parseTwLeaderboards(await gql(q)) : null;
      if (board) from = 'gql:query';
    } catch {
      /* 読めない */
    }
  }
  if (!board || (!board.bits.length && !board.subGift.length)) {
    diag.boardFail += 1;
    saveDiagSoon();
    return;
  }
  // 順位表には顔が無いので、チャットと同じ方法で顔を聞く(待ちすぎない)
  const logins = [...board.bits, ...board.subGift].map((r) => r.login).filter((l) => !iconByLogin.has(l));
  if (logins.length) await Promise.race([lookupIcons(logins), new Promise((r) => setTimeout(r, 3000))]);
  const toRows = (/** @type {typeof board.bits} */ list) => list.map((r) => ({ rank: r.rank, name: r.name, xp: r.xp, iconUrl: iconByLogin.get(r.login) || '', id: r.id }));
  const rows = toRows(board.bits);
  diag.boardRows = rows.length;
  diag.boardFrom = from;
  diag.boardPeriod = board.period;
  if (rows.length) safeSendMessage({ type: 'YT_LEADERBOARD', payload: { videoId: key, rows, period: board.period } });
  // 2つめの公式ランキング = twitch.tv のチャット欄の順位表の「ギフトサブ」(同じ応答に入っている・期間も同じ)
  const subRows = toRows(board.subGift);
  diag.subBoardRows = subRows.length;
  if (subRows.length) {
    safeSendMessage({
      type: 'YT_LEADERBOARD',
      payload: { videoId: key, slot: 'sub', title: 'ギフトサブ ランキング', unit: 'サブ', period: board.period, rows: subRows },
    });
  }
  saveDiagSoon();
}

async function check() {
  if (checking) return;
  const login = parseTwChannelFromUrl(location.href);
  if (!login) {
    if (current) {
      // 別のページへ移ったあとの fetch は消える。最後に読めた人数を、その時刻のまま残す。
      current.stop();
      current = null;
    }
    diag.channel = '';
    return;
  }
  const sameChannel = current?.login === login;
  if (sameChannel && Date.now() - lastInfoAt < META_EVERY_MS) {
    if (current?.key) requestTwFollowers(login, current.key);
    return;
  }
  checking = true;
  try {
    let info = await fetchStreamInfo(login);
    // 開いた直後の1回だけ失敗したときに、仮の番号で別の記録を始めない
    if (!info && !sameChannel) {
      await sleep(2000);
      info = await fetchStreamInfo(login);
    }
    if (parseTwChannelFromUrl(location.href) !== login) return; // 聞いている間に別のページへ移った。次の回が移った先を見る
    lastInfoAt = Date.now();
    diag.channel = login;
    diag.live = info ? info.live : null;
    // 配信していない(と分かった)チャンネルは記録しない。GQL が読めないときは、つないで日付のキーで記録する(fail-soft)。
    if (info && !info.live) {
      if (current) {
        const endedKey = current.key;
        // ページはまだ開いている。終わりの1回は、ここから時間切れ付きで読む。読むのはその記録を始めたチャンネル
        //   (別のチャンネルへ移ったときの login は移った先。SHOWROOM の current.roomId と同じ決まり)
        requestTwFollowers(current.login, endedKey, { force: true });
        current.stop();
        current = null;
        safeSendMessage({
          type: 'YT_STREAM_META',
          payload: { videoId: endedKey, endedAt: Date.now() },
        });
      }
      diag.streamKey = '';
      saveDiagSoon();
      return;
    }
    lastBroadcasterName = String(info?.displayName || login);
    const key = stableStreamKey(sameChannel ? current : null, info, () => buildTwStreamKey(login, { streamId: info?.streamId, startedAtMs: info?.startedAtMs || null }));
    if (!key) return;
    if (!current || current.key !== key) {
      current?.stop();
      current = { login, key, startedAtMs: info?.startedAtMs, stop: startReader(login, key, info?.userId || '', { streamId: info?.streamId, startedAtMs: info?.startedAtMs }) };
      diag.streamKey = key;
    }
    current.startedAtMs ||= info?.startedAtMs;
    const twFollow = followerSampleFromDom(document, 'twitch');
    requestTwFollowers(login, key);
    safeSendMessage({
      type: 'YT_STREAM_META',
      payload: {
        videoId: key,
        title: info?.title || '',
        broadcasterName: info?.displayName || login,
        broadcasterChannelId: info?.userId ? `tw:${info.userId}` : `tw:@${login}`,
        broadcasterHandle: login,
        broadcasterIconUrl: info?.iconUrl || '',
        // ページに数が出ていればそれを使う。GQL の数はページより古いことがある(30秒おきにページに無い数へ跳んだ・2026-11-11 PC 計測)
        ...(() => {
          const v = readTwPageViewers() ?? (typeof info?.viewers === 'number' ? info.viewers : undefined);
          return v !== undefined ? { concurrentViewers: v } : { viewersRead: false };
        })(),
        ...(info?.startedAtMs ? { startedAt: info.startedAtMs, startedAtApprox: false } : {}),
        ...(twFollow ? { followerSample: { ...twFollow, at: Date.now() } } : {}),
      },
    });
    if (info?.userId && (lastBoardKey !== key || Date.now() - lastBoardAt >= BOARD_EVERY_MS)) void sendTwBoard(login, info.userId, key);
    saveDiagSoon();
  } finally {
    checking = false;
  }
}

// ---- サイドパネル・会場からのコメント送信 ----
// Twitch 本体の入力欄に書いて送信ボタンを押す(YouTube 版の setupCommentSendBridge と同じ考え方。ログイン・送れるかは Twitch 本体が決める)。
//   入力欄は Slate(contenteditable)。文字入れは slateEditableInsert.js の共通口(insertTextIntoChatEditableAsync)。textContent の直接代入はしない。
const TW_INPUT_SEL = '[data-a-target="chat-input"] [contenteditable="true"], [data-a-target="chat-input"][contenteditable="true"], textarea[data-a-target="chat-input"]';
const TW_SEND_SEL = 'button[data-a-target="chat-send-button"]';
/** チャンネルのルールへの同意を求める窓。同意するまで Twitch は発言を通さない */
const TW_RULES_SEL = '[data-test-selector="chat-rules-ok-button"]';
/** Twitch が閉じている欄(ルールの同意待ち・チャンネルの制限)。欄は残ったまま書けなくなる */
const TW_LOCKED_INPUT_SEL = '[data-a-target="chat-input"][contenteditable="false"], [data-a-target="chat-input"] [data-slate-editor][contenteditable="false"], textarea[data-a-target="chat-input"]:disabled';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * ログインしていないと分かるか。Twitch は未ログインでも入力欄と送信ボタンを出す(押すとログインを促す)ので、
 *   入力欄の有無では分からない(2026-11-07 実配信 3 チャンネルで確認)。ヘッダーのログインボタンと、ログイン中にだけ
 *   ある login クッキー(HttpOnly ではない)で見る。どちらも分からなければ「分からない」=送ってみる。
 */
function twSignedOut() {
  // ★user-menu-toggle は未ログインでもある(2026-11-07 実配信 caedrel ほか4チャンネルで確認)ので判定に使わない
  const hasLoginCookie = /(?:^|;\s*)login=[^;]+/.test(String(document.cookie || ''));
  if (hasLoginCookie) return false;
  return !!document.querySelector('[data-a-target="login-button"], [data-a-target="signup-button"]');
}

const sendOnce = createSendOnce();

/** @param {string} reason */
function noteSendFail(reason) {
  try {
    const btn = /** @type {HTMLButtonElement | null} */ (document.querySelector(TW_SEND_SEL));
    // 欄が書けない・無い・窓が狭い、のどれで止まったかをあとから見分ける
    const box = {
      open: document.querySelectorAll(TW_INPUT_SEL).length,
      locked: document.querySelectorAll(TW_LOCKED_INPUT_SEL).length,
      rules: !!document.querySelector(TW_RULES_SEL),
      button: btn ? (btn.disabled ? 'disabled' : 'enabled') : 'none',
      width: window.innerWidth,
    };
    void chrome.storage.local.set({ yt_diag_tw_send_fail: { at: Date.now(), reason, channel: diag.channel, box } });
  } catch {
    /* no-op */
  }
}

/**
 * 入力欄に書けなかった理由。ルールに同意していない人が欄に触れると、Twitch は同意の窓を出して欄を閉じる
 *   (2026-12-26 本物の maimaittv で再現。1回目は文字が入らず、2回目は書ける欄が見つからない)。
 * @param {string} fallback ほかに理由が見つからないときの理由コード
 */
async function twInputBlockReason(fallback) {
  if (twSignedOut()) return 'not-signed-in';
  const locked = () => !!document.querySelector(TW_LOCKED_INPUT_SEL);
  const rules = () => !!document.querySelector(TW_RULES_SEL);
  // 欄が閉じてから窓が出るまでの間を待つ
  for (let i = 0; i < 4 && locked() && !rules(); i += 1) await sleep(150);
  if (rules()) return 'chat-rules';
  if (locked()) return 'chat-restricted';
  if (document.querySelector('[data-test-selector="chat-input-restricted"], [data-a-target="chat-input-restricted"]')) return 'chat-restricted';
  return fallback;
}

try {
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.type !== 'TW_SEND_COMMENT') return undefined;
    // 2026-12-08: 横の欄の BAN・タイムアウト(background が正本から作ったコマンド・moderation の印つき)
    const moderation = msg.moderation === true;
    sendOnce(`${moderation ? 'mod:' : ''}${msg.text}`, async () => {
      const text = String(msg.text || '').replace(/\s+/g, ' ').trim().slice(0, 500);
      if (!text) return { ok: false, reason: 'empty' };
      // BAN・タイムアウトは正本の形のコマンドだけ(Twitch はモデレーターでなければ公式の画面がコマンドを断り、発言にはならない)
      if (moderation && !isModerationCommandText('twitch', text)) return { ok: false, reason: 'unsupported' };
      // 未ログインで打つと、Twitch がログインの窓を出すだけで送られない。打つ前に止めて理由を出す
      if (twSignedOut()) {
        noteSendFail('not-signed-in');
        return { ok: false, reason: 'not-signed-in' };
      }
      return await withRevealedVenueOfficialComposer(document, async () => {
      // 同意の窓が出たままなら、書ける欄は待っても出てこない
      if (document.querySelector(TW_RULES_SEL)) {
        noteSendFail('chat-rules');
        return { ok: false, reason: 'chat-rules' };
      }
      // 欄は作り直されることがある(再接続・絵文字の窓)。触れる欄が出るまで最大3秒待ち、見えない予備の欄は拾わない
      let input = (await waitForUsableChatInput(() => findUsableChatInput(document, TW_INPUT_SEL), { sleep })).input;
      if (!input) {
        const reason = await twInputBlockReason('no-input');
        noteSendFail(reason);
        return { ok: false, reason };
      }
      // 2026-12-17: 欄が文と同じになるまで待ってから判断する(Kick の Lexical は反映が1拍遅れる)。共通の口で入れる
      let inserted = await insertTextIntoChatEditableAsync(input, text, { sleep });
      if (!inserted.ok && !input.isConnected) {
        const fresh = (await waitForUsableChatInput(() => findUsableChatInput(document, TW_INPUT_SEL), { sleep, timeoutMs: 1500 })).input;
        if (fresh) {
          input = fresh;
          inserted = await insertTextIntoChatEditableAsync(input, text, { sleep });
        }
      }
      if (!inserted.ok) {
        const reason = await twInputBlockReason(inserted.reason);
        noteSendFail(reason);
        return { ok: false, reason };
      }
      await sleep(120);
      const btn = /** @type {HTMLButtonElement | null} */ (document.querySelector(TW_SEND_SEL));
      if (!btn) {
        noteSendFail('no-send-button');
        return { ok: false, reason: 'no-send-button' };
      }
      if (btn.disabled || btn.getAttribute('aria-disabled') === 'true') {
        noteSendFail('send-disabled');
        return { ok: false, reason: 'send-disabled' };
      }
      if (!input.isConnected || !chatEditableHasExactText(input, text)) {
        noteSendFail('value-not-set');
        return { ok: false, reason: 'value-not-set' };
      }
      btn.click();
      const sent = await confirmChatSent({ text, written: input, findBox: () => findUsableChatInput(document, TW_INPUT_SEL), rulesOpen: () => !!document.querySelector(TW_RULES_SEL), sleep });
      try {
        void chrome.storage.local.set({ yt_diag_tw_send_last: { at: Date.now(), ok: sent.ok, boxGone: sent.boxGone, len: text.length, channel: diag.channel } });
      } catch {
        /* no-op */
      }
      if (!sent.ok) noteSendFail(sent.reason);
      return { ok: sent.ok, reason: sent.reason, pressed: sent.pressed };
      });
    })
      .then((r) => sendResponse(r))
      .catch((e) => sendResponse({ ok: false, reason: String(e) }));
    return true;
  });
} catch {
  /* 拡張が入れ替わった直後 */
}

// ---- 視聴者数はページに出ている数を10秒おきに写す(保存の書き込みを増やしすぎないよう10秒・変わったときだけ) ----
// 配信の情報(GQL)は30秒おきなので、ページの数が 10,533→10,583 と動いても欄が古い数のままだった(2026-11-11 PC 計測)。
//   ページの「N 人視聴中」の数字(data-a-target="animated-channel-viewers-count")が変わったときだけ送る。読めなければ何もしない。
/** ページの「N 人視聴中」の数。読めなければ null。 @returns {number|null} */
function readTwPageViewers() {
  try {
    const el = document.querySelector('[data-a-target="animated-channel-viewers-count"]');
    const digits = String(el?.textContent || '').replace(/[^\d]/g, '');
    if (!digits || digits.length > 9) return null;
    const n = Number(digits);
    return Number.isFinite(n) ? n : null;
  } catch {
    return null;
  }
}

// Twitch は1枚のページの中で URL だけ変わる(チャンネルを移っても読み込み直さない)ので、
//   URL 監視(1s)と視聴者数読み取り(10s)を共通スケジューラ 1 本へ統合し、裏タブでは間引く。
let lastDomViewers = -1;
const twWatchSched = createPageWatchScheduler({
  baseTickMs: 1000,
  getUrl: () => String(location.href || ''),
  isHidden: () => isVenuePageHidden(document),
  isAlive: () => isExtensionContextAlive(),
  onUrlChange: () => {
    lastInfoAt = 0;
  },
});
twWatchSched.register({
  id: 'tw-watch',
  intervalMs: 1000,
  hiddenMode: 'throttle',
  hiddenIntervalMs: 10_000,
  runOnUrlChange: true,
  run: () => {
    void check();
  },
});
twWatchSched.register({
  id: 'tw-viewers',
  intervalMs: 10_000,
  hiddenMode: 'throttle',
  hiddenIntervalMs: 30_000,
  run: () => {
    if (!current) return;
    try {
      const n = readTwPageViewers();
      if (n === null || n === lastDomViewers) return;
      lastDomViewers = n;
      safeSendMessage({ type: 'YT_STREAM_META', payload: { videoId: current.key, concurrentViewers: n } });
    } catch {
      /* 読めなければ30秒おきの数のまま */
    }
  },
});
twWatchSched.start();
const resumeTwWatch = () => {
  if (!current) lastInfoAt = 0;
  twWatchSched.start();
  twWatchSched.kick();
};
document.addEventListener('visibilitychange', () => {
  if (!isVenuePageHidden(document)) resumeTwWatch();
  else void iconSaver.flush(); // v0.1.2254: 隠す前に、まだ書いていない顔を置く(録画で使う)
});
window.addEventListener('pagehide', () => {
  void iconSaver.flush();
  twWatchSched.stop();
  current?.stop();
  current = null;
  lastInfoAt = 0;
});
window.addEventListener('pageshow', (ev) => {
  if (ev?.persisted || !current) resumeTwWatch();
});
if (window.top === window) startOrphanTabAutoReloadInPage(() => isExtensionContextAlive());
