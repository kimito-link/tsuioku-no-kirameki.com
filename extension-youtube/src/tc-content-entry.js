// tc-content-entry.js — ツイキャスの配信ページ(twitcasting.tv/<user>)で、コメントとギフトを読んで記録に渡す入口。
/* global chrome, DOMParser, WebSocket, location, setTimeout, clearTimeout, setInterval, clearInterval, window, fetch, document, FormData, KeyboardEvent */
//
// ★設計(council/twitcasting-support-PLAN.md・ミクチャの mx-content-entry.js と同じ形)
//   - ページ自身と同じ口を読む(ログイン不要):
//     配信中か streamserver.php → コメントの口 eventpubsuburl.php(POST movie_id)→ ソケット(受けるだけ・gift=1 でギフトも)。
//   - ソケットの署名は約1時間で切れるので、つなぎ直すたびに eventpubsuburl.php から取り直す。
//     10秒何も無いと [] が来る。40秒何も来なければ切れたとみてつなぎ直す。
//   - 記録は YT_STREAM_META / YT_CHAT_ITEMS へ。配信キーは 'tc.<user>.<movie id>'。
//   - 視聴者数・累計・コメント数はページに出ている数をそのまま使う(tcPageStats.js・推定は出さない)。

import {
  TC_PUBSUB_URL,
  parseTcUserFromUrl,
  tcStreamServerUrl,
  parseTcStreamServer,
  parseTcPubSubUrl,
  parseTcSocketFrame,
  tcCommentListUrl,
  parseTcCommentList,
  tcTypeOf,
  parseTcEvent,
  buildTcStreamKey,
} from '../../src/lib/twitcasting/tcParse.js';
import { readTcPageInfo, parseTcSupporterDoc, tcSupporterUrl, tcMovieCommentUrl, parseTcMovieCommentDoc, tcFollowerOwnerMarks } from '../../src/lib/twitcasting/tcPageInfo.js';
import { createInfoPollGate } from '../../src/lib/platform/infoPollGate.js';
import { createSharedDiagSaver } from './sharedDiagSaver.js';
import { platformFetchTimeoutSignal } from '../../src/lib/platform/fetchTimeout.js';
import { followerSampleFromTcDocument } from '../../src/lib/platform/followerCountSample.js';
import { createPageFollowerOwnerGate } from '../../src/lib/platform/pageFollowerOwnerGate.js';
import { withRevealedVenueOfficialComposer } from '../../src/lib/venueRevealOfficialComposer.js';
import { createPageWatchScheduler } from '../../src/lib/pageWatchScheduler.js';
import { isVenuePageHidden } from '../../src/lib/venuePaintSchedule.js';
import { startOrphanTabAutoReloadInPage } from '../../src/extension/orphanTabAutoReloadHost.js';
import { installWatchFrameCaptureListener } from '../../src/lib/platform/watchFrameCapture.js';
import { scheduleTcCommenterSupporters } from '../../src/extension/influenceCacheClient.js';
import { findUsableChatInput, insertTextIntoChatEditableAsync, waitForUsableChatInput } from '../../src/lib/chat/slateEditableInsert.js';
import { confirmChatSent, createSendOnce } from '../../src/lib/chat/chatSendConfirm.js';
import { createChatItemsSender } from './chatItemsSender.js';
// v0.1.2317: 横の欄の「📷 スクショ」の答え口(ツイキャスは yt-page-boot を載せないのでここで付ける)
installWatchFrameCaptureListener();

const META_EVERY_MS = 30_000;
const FLUSH_MS = 200;
const MAX_SEEN = 8000;
/** これだけ何も来なければ切れたとみる(ツイキャスは10秒おきに [] を送る) */
const SILENCE_MS = 40_000;
/** 公式のサポーターランキング(約125KB の HTML)を読み直す間隔。重いので5分おき */
const BOARD_EVERY_MS = 5 * 60_000;
/**
 * 開く前のコメントを読む1回の件数・さかのぼる回数の上限。
 *   ★ツイキャスが出すのは直近の約24件だけ(n=100 でも24件・f>=24 は空。2026-11-16 配信中25件で実測)。
 *   さかのぼりは将来ツイキャスが増やしたとき用で、今は1回で終わる。
 */
const BACKFILL_PAGE = 100;
const BACKFILL_MAX_PAGES = 30;
/** 放送開始からのコメント一覧(1ページ20件)を読む間隔と上限。ツイキャスに負担をかけないよう1ページずつ間をあける */
const HISTORY_GAP_MS = 300;
const HISTORY_MAX_PAGES = 2000;

/** 計器(状態速報と同じく storage に置く) */
const diag = {
  v: 1,
  user: '',
  movieId: '',
  streamKey: '',
  live: /** @type {boolean | null} */ (null),
  wsState: 'idle',
  wsConnects: 0,
  /** つなぎ先を取り直した回数・失敗した回数 */
  pubsub: 0,
  pubsubFail: 0,
  /** ソケットの URL に gift=1 が付いていたか */
  giftParam: false,
  frames: 0,
  keepAlive: 0,
  silenceReconnects: 0,
  /** 開く前・つなぎ直しの間のコメントを読み足した回数・入った件数・失敗 */
  backfills: 0,
  backfillRows: 0,
  backfillFail: 0,
  /** 放送開始からのコメント一覧を読んだページ数・入った件数・失敗・最後まで読めたか */
  historyPages: 0,
  historyRows: 0,
  historyFail: 0,
  historyDone: false,
  /** @type {Record<string, number>} type ごとの数(知らない type に気づくため) */
  types: {},
  comments: 0,
  gifts: 0,
  giftItems: 0,
  dropped: 0,
  /** 公式のサポーターランキングの行の数・配信者のサポーターレベル */
  boardRows: 0,
  supporterLevel: 0,
  items: 0,
  withIcon: 0,
  /** ページから読めた数(読めた項目の名前だけ) @type {string[]} */
  pageStats: [],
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

const saveDiagSoon = createSharedDiagSaver('yt_diag_tc_chat', diag, contextGone);

/** @param {string} url */
async function tryJson(url) {
  if (!url) return null;
  try {
    const res = await fetch(url, { credentials: 'include', signal: platformFetchTimeoutSignal(), headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`tc_${res.status}`);
    return await res.json();
  } catch (e) {
    diag.apiFail += 1;
    diag.lastError = String(/** @type {any} */ (e)?.message || e).slice(0, 80);
    return null;
  }
}

/** コメントの口(署名つきのソケットの URL)を取り直す @param {string} movieId */
async function fetchSocketUrl(movieId) {
  diag.pubsub += 1;
  try {
    const body = new FormData();
    body.append('movie_id', movieId);
    const res = await fetch(TC_PUBSUB_URL, { method: 'POST', body, credentials: 'include', signal: platformFetchTimeoutSignal() });
    if (!res.ok) throw new Error(`tc_pubsub_${res.status}`);
    const url = parseTcPubSubUrl(await res.json());
    if (!url) throw new Error('tc_pubsub_shape');
    diag.giftParam = /[?&]gift=1(?:&|$)/.test(url);
    return url;
  } catch (e) {
    diag.pubsubFail += 1;
    diag.lastError = String(/** @type {any} */ (e)?.message || e).slice(0, 80);
    return '';
  }
}

// ---- 1配信ぶんの読み取り ----
let current = /** @type {null | { user: string, key: string, stop: () => void }} */ (null);

/**
 * @param {string} user
 * @param {string} movieId
 * @param {string} key
 */
function startReader(user, movieId, key) {
  let stopped = false;
  /** @type {WebSocket | null} */
  let ws = null;
  let backoff = 1000;
  let reconnectTimer = 0;
  let flushTimer = 0;
  let lastFrameAt = Date.now();
  /** @type {any[]} */
  let pending = [];
  /** @type {Set<string>} */
  const seen = new Set();

  const flush = () => {
    flushTimer = 0;
    if (stopped || !pending.length) return;
    const rows = pending.sort((a, b) => a.postedAtMs - b.postedAtMs);
    pending = [];
    diag.items += rows.length;
    chatSender.send({ videoId: key, chatFilterLabel: '', items: rows });
    saveDiagSoon();
  };

  /** @param {any} raw @param {boolean} [fromList] 開く前のコメント(listall)から来たか @returns {boolean} 新しく入ったか */
  const take = (raw, fromList = false) => {
    const type = tcTypeOf(raw) || '?';
    if (!fromList) diag.types[type] = (diag.types[type] || 0) + 1;
    const r = parseTcEvent(raw, { user });
    if (!r) {
      if (type === 'comment' || type === 'gift') diag.dropped += 1;
      return false;
    }
    if (seen.has(r.id)) return false;
    seen.add(r.id);
    if (seen.size > MAX_SEEN) seen.delete(/** @type {string} */ (seen.values().next().value));
    if (r.giftName) {
      diag.gifts += 1;
      diag.giftItems += r.amount;
    } else diag.comments += 1;
    if (r.iconUrl) diag.withIcon += 1;
    scheduleTcCommenterSupporters([r]);
    pending.push(r);
    if (!flushTimer) flushTimer = setTimeout(flush, FLUSH_MS);
    return true;
  };

  // 開く前・つなぎ直しの間のコメントを、ページ自身と同じ口(listall)で読み足す。
  //   ソケットは開いた後に届いた分しか来ない(2026-11-16: 18件の配信を3分目に開いて3件しか入らなかった)。
  //   新しい方から100件ずつさかのぼり、もう持っている件に当たったら止める(今のツイキャスは直近約24件しか返さない)。
  let backfilling = false;
  const backfill = async () => {
    if (backfilling || stopped) return;
    backfilling = true;
    diag.backfills += 1;
    try {
      for (let page = 0; page < BACKFILL_MAX_PAGES && !stopped; page += 1) {
        const url = tcCommentListUrl(user, movieId, { n: BACKFILL_PAGE, f: page * BACKFILL_PAGE });
        const res = await fetch(url, { credentials: 'include', signal: platformFetchTimeoutSignal(), headers: { Accept: 'application/json' } });
        if (!res.ok) throw new Error(`tc_list_${res.status}`);
        const rows = parseTcCommentList(await res.json());
        if (stopped) return;
        let fresh = 0;
        for (const raw of rows) if (take(raw, true)) fresh += 1;
        diag.backfillRows += fresh;
        if (rows.length < BACKFILL_PAGE || fresh < rows.length) break;
      }
    } catch (e) {
      diag.backfillFail += 1;
      diag.lastError = String(/** @type {any} */ (e)?.message || e).slice(0, 80);
    } finally {
      backfilling = false;
      saveDiagSoon();
    }
  };

  // 放送開始からのコメント一覧を古い方へたどる(listall は直近約24件しか返さない・2026-11-16 実測)。
  //   このタブで初めては最後のページまで、つなぎ直しのときは新しい件が無いページで止める。
  let walking = false;
  let walkedAll = false;
  const historyWalk = async () => {
    if (walking || stopped) return;
    walking = true;
    const full = !walkedAll;
    try {
      for (let page = 0; page < HISTORY_MAX_PAGES && !stopped; page += 1) {
        const res = await fetch(tcMovieCommentUrl(user, movieId, page), { credentials: 'include', signal: platformFetchTimeoutSignal() });
        if (!res.ok) throw new Error(`tc_history_${res.status}`);
        const { rows } = parseTcMovieCommentDoc(new DOMParser().parseFromString(await res.text(), 'text/html'));
        if (stopped) return;
        diag.historyPages += 1;
        if (!rows.length) {
          walkedAll = true;
          diag.historyDone = true;
          break;
        }
        let fresh = 0;
        for (const raw of rows) if (take(raw, true)) fresh += 1;
        diag.historyRows += fresh;
        if (!full && !fresh) break;
        saveDiagSoon();
        await new Promise((r) => setTimeout(r, HISTORY_GAP_MS));
      }
    } catch (e) {
      diag.historyFail += 1;
      diag.lastError = String(/** @type {any} */ (e)?.message || e).slice(0, 80);
    } finally {
      walking = false;
      saveDiagSoon();
    }
  };

  /** @param {string} raw */
  const onFrame = (raw) => {
    diag.frames += 1;
    lastFrameAt = Date.now();
    const rows = parseTcSocketFrame(raw);
    if (!rows.length) diag.keepAlive += 1;
    rows.forEach((row) => take(row));
    saveDiagSoon();
  };

  const connect = async () => {
    if (stopped) return;
    diag.wsState = 'connecting';
    const url = await fetchSocketUrl(movieId);
    if (stopped) return;
    if (!url) {
      diag.wsState = 'no-url';
      scheduleReconnect();
      return;
    }
    diag.wsConnects += 1;
    try {
      ws = new WebSocket(url);
    } catch {
      scheduleReconnect();
      return;
    }
    lastFrameAt = Date.now();
    ws.onopen = () => {
      diag.wsState = 'open';
      backoff = 1000;
      saveDiagSoon();
      // つないだ直後に読み足す(初回=開く前の分・2回目以降=切れていた間の分)。直近は listall、それより前はコメント一覧をたどる
      void backfill().then(() => historyWalk());
    };
    ws.onmessage = (ev) => onFrame(typeof ev.data === 'string' ? ev.data : '');
    ws.onclose = () => {
      ws = null;
      diag.wsState = 'closed';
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
  // 何も来ないまま時間が過ぎたら、閉じてつなぎ直す(閉じた知らせが来ないまま止まることがある)
  const silenceTimer = setInterval(() => {
    if (stopped || !ws || Date.now() - lastFrameAt < SILENCE_MS) return;
    diag.silenceReconnects += 1;
    try {
      ws.close();
    } catch {
      /* no-op */
    }
  }, 10_000);

  // 公式のサポーターランキング(/<user>/supporter・サーバーが描いた HTML をそのまま読む。ログイン不要)
  const loadBoard = async () => {
    try {
      const res = await fetch(tcSupporterUrl(user), { credentials: 'include', signal: platformFetchTimeoutSignal() });
      if (!res.ok) throw new Error(`tc_board_${res.status}`);
      const board = parseTcSupporterDoc(new DOMParser().parseFromString(await res.text(), 'text/html'));
      if (stopped) return;
      diag.boardRows = board.rows.length;
      diag.supporterLevel = board.level || 0;
      if (board.rows.length) {
        safeSendMessage({
          type: 'YT_LEADERBOARD',
          payload: { videoId: key, rows: board.rows.map((r) => ({ rank: r.rank, name: r.name, xp: r.xp, iconUrl: r.iconUrl, ...(r.login ? { id: `tc:${r.login}` } : {}) })), period: 'LEVEL' },
        });
        // 順位表の人は話していなくても顔に札を出すので、サポーター数も聞く
        scheduleTcCommenterSupporters(board.rows.filter((r) => r.login).map((r) => ({ channelId: `tc:${r.login}` })), { later: true });
      }
    } catch (e) {
      diag.apiFail += 1;
      diag.lastError = String(/** @type {any} */ (e)?.message || e).slice(0, 80);
    }
    saveDiagSoon();
  };
  const boardTimer = setInterval(() => {
    if (!stopped) void loadBoard();
  }, BOARD_EVERY_MS);

  void connect();
  void loadBoard();

  return () => {
    // 最後の束は stopped を立てる前に送る(flush は stopped のとき何もしない)
    if (flushTimer) clearTimeout(flushTimer);
    flush();
    stopped = true;
    if (reconnectTimer) clearTimeout(reconnectTimer);
    clearInterval(silenceTimer);
    clearInterval(boardTimer);
    try {
      ws?.close();
    } catch {
      /* no-op */
    }
    diag.wsState = 'idle';
  };
}

const infoGate = createInfoPollGate({ liveMs: META_EVERY_MS, idleMs: 60_000, failBaseMs: 30_000, failMaxMs: 300_000 });
let checking = false;
let metaKey = '';
let metaAt = 0;

/** 配信の情報(名前・題・開始時刻・ページに出ている数)を送る @param {string} user @param {string} key */
/** @type {null | { count: number, rounded: boolean, source: string, noun?: string }} */
let lastTcFollow = null;
// ページ内で配信者を移った直後、上の欄がまだ前の配信者の数のあいだは読まない(pageFollowerOwnerGate.js)
const followerGate = createPageFollowerOwnerGate();
function sendMeta(user, key) {
  const page = readTcPageInfo(document, user);
  const supporters = followerGate.accept(followerSampleFromTcDocument(document), user, tcFollowerOwnerMarks(document));
  if (supporters) lastTcFollow = supporters;
  diag.pageStats = Object.keys(page.stats || {});
  safeSendMessage({
    type: 'YT_STREAM_META',
    payload: {
      videoId: key,
      title: page.title || page.telop || `${page.name || user}の配信`,
      broadcasterName: page.name || user,
      broadcasterChannelId: `tc:${user}`,
      broadcasterHandle: user,
      broadcasterIconUrl: page.iconUrl || '',
      concurrentViewers: page.viewers != null ? page.viewers : undefined,
      ...(page.viewers == null ? { viewersRead: false } : {}),
      ...(page.startedAtMs ? { startedAt: page.startedAtMs, startedAtApprox: false } : {}),
      ...(Object.keys(page.stats || {}).length ? { platformStats: page.stats } : {}),
      ...(supporters ? { followerSample: { ...supporters, at: Date.now() } } : {}),
    },
  });
  metaKey = key;
  metaAt = Date.now();
  saveDiagSoon();
}

async function check() {
  if (checking) return;
  const user = parseTcUserFromUrl(location.href);
  if (!user) {
    if (current) {
      current.stop();
      current = null;
    }
    diag.user = '';
    return;
  }
  // 配信が終わるとページの #updatetimer が data-live-type="movie" になる(2026-11-12 PC 実測)。すぐに止める
  if (current && current.user === user && document.querySelector('#updatetimer[data-live-type="movie"]')) {
    const endedKey = current.key;
    current.stop();
    current = null;
    diag.live = false;
    diag.streamKey = '';
    safeSendMessage({ type: 'YT_STREAM_META', payload: { videoId: endedKey, endedAt: Date.now(), ...(lastTcFollow ? { followerSample: { ...lastTcFollow, at: Date.now(), force: true } } : {}) } });
    saveDiagSoon();
  }
  if (!infoGate.due(user, Date.now())) {
    // ページの数は数秒おきに変わるので、配信中は10秒おきに送る(読むのはページの文字だけ・通信なし)。
    //   配信中かを聞く回とは重ねない(同じ瞬間に「情報」と「終わった時刻」を続けて送ると、まとめの書き込みが重なって
    //   終わった時刻が消えることがあった・e2e で確認)
    if (current && current.user === user && metaKey === current.key && Date.now() - metaAt >= 10_000) sendMeta(user, current.key);
    return;
  }
  checking = true;
  try {
    const info = parseTcStreamServer(await tryJson(tcStreamServerUrl(user)));
    infoGate.done(user, !info ? 'fail' : info.isLive ? 'live' : 'idle', Date.now());
    diag.user = user;
    if (!info) return saveDiagSoon();
    diag.live = info.isLive;
    if (!info.isLive) {
      if (current) {
        const endedKey = current.key;
        current.stop();
        current = null;
        safeSendMessage({ type: 'YT_STREAM_META', payload: { videoId: endedKey, endedAt: Date.now(), ...(lastTcFollow ? { followerSample: { ...lastTcFollow, at: Date.now(), force: true } } : {}) } });
      }
      diag.streamKey = '';
      return saveDiagSoon();
    }
    const key = buildTcStreamKey(user, { movieId: info.movieId });
    if (!key) return saveDiagSoon();
    if (!current || current.key !== key) {
      current?.stop();
      // 前の配信で読んだサポーター数を新しい配信に持ち越さない(読めないまま終わる・離れると、前の数が force の1回に入る・TikTok と同じ)
      lastTcFollow = null;
      current = { user, key, stop: startReader(user, info.movieId, key) };
      diag.streamKey = key;
      diag.movieId = info.movieId;
    }
    sendMeta(user, key);
  } finally {
    checking = false;
  }
}

// ---- サイドパネル・会場からのコメント送信 ----
//   ページのコメント欄に打って送る。ログインしていないときは欄そのものが無く、#comment-list-app[data-account-type="not_logged_in"]
//   と「ログイン方法を選んでください」が出る(2026-11-12 PC 実測)ので、打つ前に止める。ログイン中の欄の形は未実測なので広めに探す。
const TC_INPUT_SEL = '#comment-list-app textarea, #comment-list-app input[type="text"], form textarea[name="comment"], textarea[placeholder*="コメント"], input[placeholder*="コメント"]';
const sleep = (/** @type {number} */ ms) => new Promise((r) => setTimeout(r, ms));

/** ログインしていないと分かるか(分からなければ false=送ってみる) */
function tcSignedOut() {
  const t = String(document.querySelector('#comment-list-app')?.getAttribute('data-account-type') || '');
  if (t) return t === 'not_logged_in';
  return !!document.querySelector('#comment-list-app .tw-login-button-list');
}

/** 「コメント」送信のボタン(文字で探す) @param {Element | null} near */
function findSendButton(near) {
  const scope = near?.closest('form') || document;
  for (const b of Array.from(scope.querySelectorAll('button, input[type="submit"]'))) {
    const t = `${b.textContent || ''} ${b.getAttribute('value') || ''} ${b.getAttribute('aria-label') || ''}`;
    if (/送信|コメント|投稿|Comment|Send/i.test(t)) return /** @type {HTMLButtonElement} */ (b);
  }
  return null;
}

const sendOnce = createSendOnce();

/** @param {string} reason */
function noteSendFail(reason) {
  try {
    void chrome.storage.local.set({ yt_diag_tc_send_fail: { at: Date.now(), reason, user: diag.user } });
  } catch {
    /* no-op */
  }
}

try {
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || msg.type !== 'TC_SEND_COMMENT') return undefined;
    sendOnce(String(msg.text || ''), async () => {
      const text = String(msg.text || '').replace(/\s+/g, ' ').trim().slice(0, 140);
      if (!text) return { ok: false, reason: 'empty' };
      if (tcSignedOut()) {
        noteSendFail('not-signed-in');
        return { ok: false, reason: 'not-signed-in' };
      }
      return await withRevealedVenueOfficialComposer(document, async () => {
      const input = /** @type {HTMLInputElement | HTMLTextAreaElement | null} */ ((await waitForUsableChatInput(() => findUsableChatInput(document, TC_INPUT_SEL), { sleep })).input);
      if (!input) {
        noteSendFail('no-input');
        return { ok: false, reason: 'no-input' };
      }
      // 入ったのを確かめてから押す(共通の口)。入らなければ送らずに理由を返す
      const inserted = await insertTextIntoChatEditableAsync(input, text, { sleep });
      if (!inserted.ok) {
        noteSendFail(inserted.reason);
        return { ok: false, reason: inserted.reason };
      }
      await sleep(150);
      const btn = findSendButton(input);
      if (btn && (btn.disabled || btn.getAttribute('aria-disabled') === 'true')) {
        noteSendFail('send-disabled');
        return { ok: false, reason: 'send-disabled' };
      }
      if (btn) btn.click();
      else {
        const opts = { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true };
        input.dispatchEvent(new KeyboardEvent('keydown', opts));
        input.dispatchEvent(new KeyboardEvent('keyup', opts));
      }
      const sent = await confirmChatSent({ text, written: input, findBox: () => findUsableChatInput(document, TC_INPUT_SEL), sleep });
      try {
        void chrome.storage.local.set({ yt_diag_tc_send_last: { at: Date.now(), ok: sent.ok, boxGone: sent.boxGone, len: text.length, user: diag.user, via: btn ? 'button' : 'enter' } });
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

/** 拡張が入れ替わった後も古いタブに残った読み取りか(この後は chrome.* を呼ぶと「Extension context invalidated」になる) */
function contextGone() {
  try {
    return !chrome?.runtime?.id;
  } catch {
    return true;
  }
}

const tcWatchSched = createPageWatchScheduler({
  baseTickMs: 1000,
  getUrl: () => String(location.href || ''),
  isHidden: () => isVenuePageHidden(document),
  isAlive: () => {
    // 拡張が入れ替わったら、古いタブの読み取りは黙って止まる(2026-11-16 ツイキャスのタブで Uncaught Error が出た)。
    if (!contextGone()) return true;
    current?.stop();
    current = null;
    return false;
  },
  onUrlChange: () => {
    infoGate.reset();
  },
});
tcWatchSched.register({
  id: 'tc-watch',
  intervalMs: 1000,
  hiddenMode: 'throttle',
  hiddenIntervalMs: 10_000,
  runOnUrlChange: true,
  run: () => {
    void check();
  },
});
tcWatchSched.start();
const resumeTcWatch = () => {
  if (!current) infoGate.reset();
  tcWatchSched.start();
  tcWatchSched.kick();
};
document.addEventListener('visibilitychange', () => {
  if (!isVenuePageHidden(document)) resumeTcWatch();
});
window.addEventListener('pagehide', () => {
  tcWatchSched.stop();
  if (current?.key && lastTcFollow) {
    safeSendMessage({ type: 'YT_STREAM_META', payload: { videoId: current.key, followerSample: { ...lastTcFollow, at: Date.now(), force: true } } });
  }
  current?.stop();
  current = null;
  infoGate.reset();
});
window.addEventListener('pageshow', (ev) => {
  if (ev?.persisted || !current) resumeTcWatch();
});
if (window.top === window) startOrphanTabAutoReloadInPage(() => !contextGone());
