/**
 * liveDirectComments.js — iPhone アプリの中だけで、ニコ生のコメントを端末が直接受け取って流す(拡張なし 第3段)。
 *
 * ■ 何をするか
 *   /live?lv=lvNNN を iPhone アプリ(mobile/・Capacitor の server.url 型)で開いたときだけ、
 *   「💬 コメントを流す」を出す。押すと、PC も配信者の協力も無しに、その公開配信のコメントを
 *   端末がニコニコから直接受け取って並べ、🗣 で iPhone の声で読み上げる。
 *   受け取ったコメントは端末の中だけ(当サイトのサーバーへは送らない)。
 *
 * ■ 経路(2026-10-28 りんくの PC で実測・plan-6-no-extension.md ③)
 *   1. watch ページ … CapacitorHttp(ニコニコはアプリの Origin に CORS を許さない)
 *   2. viewUri の握手 … WebView の WebSocket(どの Origin でも握手できた)= src/server/nicoliveGuest.js の fetchViewUri
 *   3. view / segment … CapacitorHttp(最後まで読む形。遅れの中央値 約6秒・429/403 なし)
 *   読み方は src/lib/ndgrLiveFollow.js(公開の型どおり)。
 *
 * ■ 出さないとき(何も描かない)
 *   アプリの外(ブラウザ・LP の /live/)、CapacitorHttp が無い古いアプリ、?lv= が無いとき。
 *
 * ■ 秘密を出さない: webSocketUrl・viewUri・segment の URI は画面にもログにも出さない。
 *
 * @module extension/liveDirectComments
 */
import { escapeHtml as esc } from '../lib/htmlText.js';
import { extractEmbeddedData } from '../lib/nicoliveRankingPick.js';
import { pickWsUrlFromEmbeddedData } from '../lib/embeddedDataExtract.js';
import { followNdgrLive } from '../lib/ndgrLiveFollow.js';
import { createRowPacer } from './rowPacer.js';
import { emptyDirectGiftState, takeDirectGiftRows } from '../lib/giftItemlessCollapse.js';
import { fetchViewUri } from '../server/nicoliveGuest.js';
import { createNativeSpeechVoice } from '../../app/live-view-native-voice.js';
import { deriveAvatarUrlFromUid } from '../lib/deriveAvatarUrlFromUid.js';
import { noteFaceName } from '../lib/letterFace.js';
import { anonymousIdenticonDataUrl } from '../lib/anonymousIdenticon.js';
import { anonymousNumberedDisplayName } from '../lib/nicoAnonymousDisplay.js';
import { dropBlockedRows } from '../lib/phoneBlocklist.js';
import { createPhoneVenueGiftStandings, tallyPhoneVenuePeople, topPhoneVenueCommenters } from '../lib/phoneVenueModel.js';
import { parseArrivalCommentText } from '../lib/parseArrivalComment.js';
import { VENUE_BUBBLE_VOICE_HOLD_MS } from '../lib/venueBubbleVoiceHold.js';
import { openPhoneBlockSheet, readBlocklist } from '../../app/live-view-block.js';

/**
 * watch ページを取るときの見出し。
 * Android の WebView の名乗り(…Mobile Safari)のままだと sp.live.nicovideo.jp(スマホ版)へ飛ばされ、
 * そこには視聴の接続先(embedded-data)が無いので「終わった配信」と誤判定する(2026-10-31 エミュレータで実測)。
 * PC の Chrome を名乗って、PC と同じページ(拡張・計測スクリプトと同じ形)を受け取る。
 */
export const WATCH_PAGE_HEADERS = Object.freeze({
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36',
});

/** 画面に並べる最大件数(古い方から消す)。 */
export const DIRECT_COMMENTS_MAX = 40;

/**
 * アプリの中で CapacitorHttp が使えるときだけ、その部品を返す。
 * @param {any} cap globalThis.Capacitor
 * @returns {any|null}
 */
export function nativeHttpOf(cap) {
  try {
    if (!cap || typeof cap.isNativePlatform !== 'function' || !cap.isNativePlatform()) return null;
    if (typeof cap.isPluginAvailable === 'function' && !cap.isPluginAvailable('CapacitorHttp')) return null;
    const http = (cap.Plugins && cap.Plugins.CapacitorHttp) || null;
    return http && typeof http.get === 'function' ? http : null;
  } catch {
    return null;
  }
}

/**
 * CapacitorHttp の data(base64 の文字列か ArrayBuffer)をバイト列に。
 * @param {any} data
 * @returns {Uint8Array}
 */
export function bytesFromNativeData(data) {
  if (data instanceof ArrayBuffer) return new Uint8Array(data);
  if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  if (typeof data !== 'string' || !data) return new Uint8Array();
  try {
    const bin = atob(data);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return new Uint8Array();
  }
}

/**
 * @param {any} http CapacitorHttp
 * @returns {(url: string) => Promise<{ status: number, bytes: Uint8Array }>}
 */
export function nativeFetchBytes(http) {
  return async (url) => {
    // view の ?at= は次の区切りの時刻まで待ってから返る(長くて約16秒)ので、読む上限は長めにとる。
    const r = await http.get({ url, responseType: 'arraybuffer', connectTimeout: 10_000, readTimeout: 45_000 });
    return { status: Number(r && r.status) || 0, bytes: bytesFromNativeData(r && r.data) };
  };
}

/**
 * 1配信のコメントを受け取り始める。止めるまで(または取れなくなるまで)続く。
 * @param {{
 *   lv: string, http: any, signal: AbortSignal,
 *   onComments: (rows: { no: string, text: string, name: string, userId: string, atMs: number }[]) => void,
 *   onGifts?: (rows: import('../lib/ndgrLiveFollow.js').NdgrGiftRow[]) => void,
 *   onPast?: Parameters<typeof followNdgrLive>[0]['onPast'],
 *   onState: (state: 'connecting'|'live'|'ended'|'failed'|'retrying') => void,
 *   WebSocketImpl?: any
 * }} a
 */
export async function startDirectComments(a) {
  a.onState('connecting');
  try {
    const r = await a.http.get({ url: `https://live.nicovideo.jp/watch/${a.lv}`, headers: WATCH_PAGE_HEADERS, responseType: 'text', connectTimeout: 10_000, readTimeout: 15_000 });
    const html = typeof r?.data === 'string' ? r.data : '';
    const props = html ? extractEmbeddedData(html) : null;
    const wsUrl = props ? pickWsUrlFromEmbeddedData(props) : '';
    if (!wsUrl) {
      // 終わった配信・非公開の配信は、ページは読めるが視聴の接続先が無い。
      // ページそのものが読めないとき(混み合ったときの確認画面 405・サーバーの不調)は、放送中かもしれないのでつなぎ直す。
      a.onState(props || r?.status === 404 ? 'ended' : 'failed');
      return;
    }
    const opts = a.WebSocketImpl !== undefined ? { timeoutMs: 8000, WebSocketImpl: a.WebSocketImpl } : { timeoutMs: 8000 };
    const { viewUri } = await fetchViewUri(wsUrl, opts);
    if (!viewUri || a.signal.aborted) {
      if (!a.signal.aborted) a.onState('failed');
      return;
    }
    a.onState('live');
    const end = await followNdgrLive({ viewUri, fetchBytes: nativeFetchBytes(a.http), onComments: a.onComments, onGifts: a.onGifts, onPast: a.onPast, signal: a.signal });
    if (end !== 'aborted') a.onState('failed');
  } catch {
    if (!a.signal.aborted) a.onState('failed');
  }
}

/** 切れたときにつなぎ直すまでの待ち(つながったら最初に戻る)。使い切ったらあきらめて「もう一度押して」。 */
export const DIRECT_RETRY_DELAYS_MS = Object.freeze([3_000, 10_000, 30_000, 60_000]);

/**
 * startDirectComments を、切れたら自動でつなぎ直しながら回す(長い配信の途中で通信が切れても止めない)。
 * 配信が終わった(ended)・止めた(abort)ときは、つなぎ直さない。
 * @param {Parameters<typeof startDirectComments>[0] & { sleep?: (ms: number, signal: AbortSignal) => Promise<void> }} a
 *   onState には 'retrying' も来る。
 */
export async function runDirectComments(a) {
  const sleep = a.sleep || abortableSleep;
  let tries = 0;
  for (;;) {
    let last = '';
    await startDirectComments({
      ...a,
      onState: (s) => {
        last = s;
        if (s === 'live') tries = 0;
        if (s !== 'failed') a.onState(s);
      }
    });
    if (a.signal.aborted || last !== 'failed') return;
    if (tries >= DIRECT_RETRY_DELAYS_MS.length) {
      a.onState('failed');
      return;
    }
    a.onState(/** @type {any} */ ('retrying'));
    await sleep(DIRECT_RETRY_DELAYS_MS[tries], a.signal);
    tries += 1;
    if (a.signal.aborted) return;
  }
}

/** @param {number} ms @param {AbortSignal} signal */
function abortableSleep(ms, signal) {
  return new Promise((resolve) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener('abort', () => { clearTimeout(t); resolve(undefined); }, { once: true });
  });
}

const STATE_TEXT = {
  idle: 'PC が無くても、このアプリがニコニコから直接コメントを受け取って流します(受け取ったコメントはこの端末の中だけ)。',
  connecting: 'つないでいます…',
  live: '受け取り中(少し遅れて届きます)',
  retrying: 'うまくつながりません。つなぎ直しています…',
  ended: 'この配信は終わっているか、見られない配信です。',
  failed: 'うまく受け取れませんでした。もう一度押してください。'
};

/**
 * コメントを流している間だけ画面を消さない(消えるとアプリが止まり、コメントも読み上げも止まる)。
 * 画面ロックの解除や別アプリから戻ったときは OS が手放すので、見える状態に戻ったら取り直す。
 * 使えない端末・電池節約中は何もしない(静かにあきらめる)。
 * @param {{ nav?: any, doc?: Document }} [a]
 * @returns {{ set: (on: boolean) => Promise<void>, held: () => boolean }}
 */
export function createScreenHold(a = {}) {
  const nav = a.nav !== undefined ? a.nav : globalThis.navigator;
  const doc = a.doc !== undefined ? a.doc : globalThis.document;
  let want = false;
  /** @type {any} */
  let lock = null;
  const take = async () => {
    if (!want || lock || !nav || !nav.wakeLock || (doc && doc.visibilityState === 'hidden')) return;
    try {
      const l = await nav.wakeLock.request('screen');
      if (!want) { await l.release(); return; }
      lock = l;
      l.addEventListener?.('release', () => { if (lock === l) lock = null; });
    } catch {
      lock = null;
    }
  };
  doc?.addEventListener?.('visibilitychange', () => { if (doc.visibilityState === 'visible') void take(); });
  return {
    set: async (on) => {
      want = on;
      if (on) return take();
      const l = lock;
      lock = null;
      try { await l?.release(); } catch { /* 手放し済み */ }
    },
    held: () => Boolean(lock)
  };
}

/** 会場に渡すコメントの行。「〇人が来場しました」は人の発言ではないので、お知らせにする。 @param {any} r */
const venueCommentRow = (r) => ({ ...r, kind: !r.userId && parseArrivalCommentText(r.text) ? 'notice' : 'comment' });

/** 会場に渡す行の数(席と新着の元)。 */
const VENUE_ROWS_MAX = 300;

/** 同じ行を2回並べないために覚えておく件数(古い方から忘れる)。 */
const DIRECT_SEEN_MAX = 3000;

/**
 * ギフト1行の目印(同じ1件が2回届いたら1回だけ並べる・あとから片割れで置き換える行を探す)。
 *   メッセージ番号があればそれ。無ければ時刻・送り主・アイテム・pt。
 * @param {{ name: string, itemName: string, point: number|null, atMs: number, messageId?: string }} r
 */
export function directGiftKey(r) {
  return r.messageId ? `m:${r.messageId}` : `${r.atMs}|${r.name}|${r.itemName}|${r.point}`;
}

/** コメント1行の目印。番号の無いお知らせは、時刻と文で見分ける。 @param {any} r */
const directCommentKey = (r) => r.no || `${r.atMs}|${r.text}`;

/**
 * まだ並べていない行だけを返す。つなぎ直すと view は「いま」から読み直すので、
 * 直前の区切り(segment)をもう一度受け取ることがある(同じコメントが二重に並ばないように)。
 * 番号(key)が空の行は見分けられないので、そのまま通す。
 * @template T
 * @param {T[]} rows
 * @param {Set<string>} seen 呼び出し側が持ち続ける(この関数が足して、古い方を捨てる)
 * @param {(row: T) => string} keyOf
 * @returns {T[]}
 */
export function freshDirectRows(rows, seen, keyOf) {
  const out = [];
  for (const row of rows) {
    const key = String(keyOf(row) ?? '');
    if (key && seen.has(key)) continue;
    if (key) seen.add(key);
    out.push(row);
  }
  while (seen.size > DIRECT_SEEN_MAX) seen.delete(/** @type {string} */ (seen.values().next().value));
  return out;
}

/**
 * 画面に出す名前。名前の無い匿名(184)は会場・コメビュと同じ「匿名NNN」(同じ人は同じ番号)。
 * @param {{ name: string, userId?: string }} row
 */
function directName(row) {
  const uid = String(row.userId || '');
  return anonymousNumberedDisplayName(uid, row.name) || row.name || (/^[0-9]+$/.test(uid) ? uid : '匿名');
}

/**
 * コメント1件の行。人が出る場所は「サムネ・ID・名前・リンク」をそろえる(AGENTS.md §3.5)。
 *   数値 ID … CDN のアイコン(404 ならその人のゆっくり顔)+名前は本人のページへのリンク
 *   匿名 ID … その人ごとのゆっくり顔(一律の灰色にしない)
 * @param {{ text: string, name: string, userId?: string }} row
 */
export function commentItem(row) {
  const li = document.createElement('li');
  const uid = String(row.userId || '');
  const numeric = /^[0-9]+$/.test(uid);
  noteFaceName(uid, row.name);
  const face = anonymousIdenticonDataUrl(uid, 64);
  const src = (numeric && deriveAvatarUrlFromUid(uid)) || face;
  const label = directName(row);
  const nameHtml = numeric
    ? `<a class="direct-name" href="https://www.nicovideo.jp/user/${uid}" target="_blank" rel="noopener">${esc(label)}</a>`
    : `<span class="direct-name">${esc(label)}</span>`;
  li.innerHTML = `${src ? `<img class="direct-icon" alt="" width="24" height="24" loading="lazy" src="${esc(src)}">` : ''}${nameHtml} ${esc(row.text)}`;
  const img = li.querySelector('img');
  if (img && numeric && face) {
    // アイコン未設定・退会は CDN が 404(AGENTS.md §3.6)。白丸や壊れ画像の代わりにゆっくり顔。
    img.addEventListener('error', () => { if (img.src !== face) img.src = face; }, { once: true });
  }
  return li;
}

/**
 * ギフト1件の行(「🎁 名前 さんが アイテム(100pt)」)。名前が無い匿名のギフトは「匿名」。
 * @param {{ name: string, itemName: string, point: number|null }} row
 */
export function giftItem(row) {
  const li = document.createElement('li');
  li.className = 'direct-gift';
  const pt = row.point != null && row.point > 0 ? `(${row.point}pt)` : '';
  li.innerHTML = `🎁 <span class="direct-name">${esc(row.name || '匿名')}</span> さんが ${esc(row.itemName || 'ギフト')}${esc(pt)}`;
  return li;
}

/**
 * 届いたギフトを1回の投げ=1件にそろえる入口。開く前の分と今の分で同じものを使う(2件がまたがっても二重に数えない)。
 * @returns {(all: import('../lib/ndgrLiveFollow.js').NdgrGiftRow[]) => ReturnType<typeof takeDirectGiftRows>}
 */
export function createDirectGiftIntake() {
  const seen = new Set();
  let twins = emptyDirectGiftState();
  return (all) => {
    const r = takeDirectGiftRows(twins, freshDirectRows(all, seen, directGiftKey), directGiftKey);
    twins = r.state;
    return r;
  };
}

/**
 * ギフトを並べる受け口を作る(「💬 コメントを流す」の欄の中)。
 * #1334: NDGR は1回の投げを2件(アイテム無し→50〜220ms 後にアイテム付き)で送る。拡張の保存と同じ決まり
 *   (giftItemlessCollapse → giftEventStore.isItemlessGiftTwin)で1行にする。2件が別の segment に分かれて
 *   アイテム無しの行を先に出していたら、片割れが来たときにその行を置き換える(行は増えない)。
 * @param {HTMLElement} listEl
 * @param {(added: import('../lib/ndgrLiveFollow.js').NdgrGiftRow[]) => void} [onAdded] 新しく並べたギフト(2件が1行になった後)
 * @param {ReturnType<typeof createDirectGiftIntake>} [take]
 * @returns {(all: import('../lib/ndgrLiveFollow.js').NdgrGiftRow[]) => void}
 */
export function directGiftLister(listEl, onAdded, take = createDirectGiftIntake()) {
  return (all) => {
    const r = take(all);
    for (const { key, row } of r.replace) {
      const old = Array.from(listEl.children).find((li) => /** @type {HTMLElement} */ (li).dataset.giftKey === key);
      if (!old) continue;
      const li = giftItem(row);
      li.dataset.giftKey = key;
      old.replaceWith(li);
    }
    for (const { key, row } of r.add) {
      const li = giftItem(row);
      li.dataset.giftKey = key;
      listEl.insertBefore(li, listEl.firstChild);
    }
    while (listEl.children.length > DIRECT_COMMENTS_MAX) listEl.lastChild?.remove();
    if (r.add.length) onAdded?.(r.add.map((x) => x.row));
  };
}

/**
 * /live?lv= の上に「💬 コメントを流す」の欄を出す。アプリの外では何もしない。
 * @param {{ lv: string, mountBefore: Element|null, cap?: any }} a
 * @returns {{ openVenue: (venue: Venue) => void, onOfficialGifts: (rows: any[], atMs: number) => void, voice: ReturnType<typeof createNativeSpeechVoice> }|null}
 *   欄を出さなかったら null。openVenue = 会場を開いて受け取り始める・onOfficialGifts = 公式のギフト順位が届くたびに渡す
 * @typedef {ReturnType<typeof import('../../app/live-view-venue.js').createPhoneVenue>} Venue
 */
export function mountDirectComments(a) {
  const cap = a.cap !== undefined ? a.cap : /** @type {any} */ (globalThis).Capacitor;
  const http = nativeHttpOf(cap);
  if (!http || !a.lv || !a.mountBefore || !a.mountBefore.parentNode) return null;

  const box = document.createElement('section');
  box.className = 'direct-comments';
  box.setAttribute('aria-label', 'コメント(このアプリが直接受け取ります)');
  box.innerHTML =
    '<div class="direct-head"><button type="button" class="btn" data-direct-toggle>💬 コメントを流す</button>' +
    '<button type="button" class="btn" data-direct-voice hidden>🗣 読み上げ</button>' +
    '<button type="button" class="btn" data-direct-block aria-label="見たくない人を隠す・報告する">🚩</button></div>' +
    '<p class="direct-credit" hidden></p><p class="direct-state" aria-live="polite"></p><ol class="direct-list"></ol>';
  a.mountBefore.parentNode.insertBefore(box, a.mountBefore);
  const toggleBtn = /** @type {HTMLButtonElement} */ (box.querySelector('[data-direct-toggle]'));
  const voiceBtn = /** @type {HTMLButtonElement} */ (box.querySelector('[data-direct-voice]'));
  const blockBtn = /** @type {HTMLButtonElement} */ (box.querySelector('[data-direct-block]'));
  const stateEl = /** @type {HTMLElement} */ (box.querySelector('.direct-state'));
  const listEl = /** @type {HTMLElement} */ (box.querySelector('.direct-list'));

  const voice = createNativeSpeechVoice({ cap });
  const creditEl = /** @type {HTMLElement} */ (box.querySelector('.direct-credit'));
  const paintVoice = () => {
    if (!voice) return;
    const credit = voice.credit();
    creditEl.hidden = !credit;
    creditEl.textContent = `声: ${credit}`;
    voiceBtn.hidden = false;
    voiceBtn.textContent = voice.isOn() ? '🗣 読み上げ中' : '🗣 読み上げ';
    voiceBtn.setAttribute('aria-pressed', voice.isOn() ? 'true' : 'false');
  };
  if (voice) {
    voice.onChange(paintVoice);
    voiceBtn.addEventListener('click', () => { voice.toggle(); paintVoice(); });
  }

  /** @type {Venue|null} */
  let venue = null;
  /** 会場に渡している行(古→新)。 @type {any[]} */
  let venueRows = [];
  /** 受け取った分の、人ごとのコメント数とギフト。 @type {Map<string, import('../lib/phoneVenueModel.js').VenuePerson>} */
  const people = new Map();
  const gifts = createPhoneVenueGiftStandings();
  /** @param {any[]} rows @param {boolean} [past] 開く前の分(席と数にだけ入れて、吹き出しや音は出さない) */
  const toVenue = (rows, past = false) => {
    if (!venue || !rows.length) return;
    const added = rows.map((r) => ({ ...r, at: r.atMs, name: r.kind === 'notice' ? 'お知らせ' : directName(r) }));
    venueRows = venueRows.concat(added);
    if (past) venueRows.sort((x, y) => x.at - y.at);
    venueRows = venueRows.slice(-VENUE_ROWS_MAX);
    tallyPhoneVenuePeople(people, added);
    gifts.onGifts(added.filter((r) => r.kind === 'gift'));
    paintVenue(past);
  };
  const paintVenue = (past = false) => {
    venue?.onPeople(people);
    venue?.onSupporters({ gift: gifts.rows(), comment: topPhoneVenueCommenters(people) });
    venue?.onAtmosphere({ rows: venueRows });
    venue?.onRows(venueRows, { past });
  };

  /** @type {AbortController|null} */
  let ac = null;
  const screen = createScreenHold();
  /** @param {keyof typeof STATE_TEXT} s */
  const setState = (s) => {
    stateEl.textContent = STATE_TEXT[s];
    const running = s === 'connecting' || s === 'live' || s === 'retrying';
    void screen.set(running);
    toggleBtn.textContent = running ? '⏹ 止める' : '💬 コメントを流す';
    if (!running) ac = null;
    const text = s === 'idle' ? '止めています' : STATE_TEXT[s];
    venue?.setStatus({ text, waiting: s === 'live' ? 'コメントを待っています' : text, onRetry: running || s === 'ended' ? null : start });
  };
  setState('idle');

  /** @type {Set<string>} */
  const seenComments = new Set();
  /**
   * v0.1.1910: 🚩 の「隠す」候補にする最近のコメント(古→新)。並べた行の data-uid と組で、隠したら画面からも消す。
   * @type {{ no: string, text: string, name: string, userId: string, atMs: number }[]}
   */
  let recent = [];
  /** @param {{ no: string, text: string, name: string, userId: string, atMs: number }[]} all */
  const onComments = (all) => {
    // v0.1.1910: 🚩 で隠した人は並べないし読まない(PC とつなぐ形と同じ・この端末の中だけ)。
    const rows = dropBlockedRows(freshDirectRows(all, seenComments, directCommentKey), readBlocklist());
    if (!rows.length) return;
    recent = recent.concat(rows).slice(-DIRECT_COMMENTS_MAX);
    for (const row of rows) {
      const li = commentItem(row);
      li.dataset.uid = String(row.userId || '');
      listEl.insertBefore(li, listEl.firstChild);
    }
    while (listEl.children.length > DIRECT_COMMENTS_MAX) listEl.lastChild?.remove();
    if (voice) voice.onRows(rows);
    toVenue(rows.map(venueCommentRow));
  };

  /** 会場を開いているときは、まとまって届いた分を元の間隔で流す(ギフトは2件で1回の組があるので分けない)。 */
  const pacer = createRowPacer(onComments);
  document.addEventListener('visibilitychange', () => { if (document.hidden) pacer.flush(); });

  // ギフトは目立つ色で並べるだけ(読み上げは PC と同じくコメントだけ=phoneVoice.js はギフトを読まない)。
  const takeGifts = createDirectGiftIntake();
  const asGifts = (/** @type {any[]} */ rows) => dropBlockedRows(rows, readBlocklist()).map((r) => ({ ...r, kind: 'gift' }));
  const onGifts = directGiftLister(listEl, (rows) => toVenue(asGifts(rows)), takeGifts);
  /** 開く少し前(つなぎ直したときは、切れていた間)のコメントとギフト。読み上げない。 @type {NonNullable<Parameters<typeof followNdgrLive>[0]['onPast']>} */
  const onPast = (past) => {
    const comments = dropBlockedRows(freshDirectRows(past.comments, seenComments, directCommentKey), readBlocklist());
    recent = recent.concat(comments).sort((x, y) => x.atMs - y.atMs).slice(-DIRECT_COMMENTS_MAX);
    toVenue([...comments.map(venueCommentRow), ...asGifts(takeGifts(past.gifts).add.map((x) => x.row))], true);
  };

  const openBlock = () => {
    openPhoneBlockSheet({
      getRows: () => recent,
      onChange: () => {
        const blocked = new Set(readBlocklist());
        recent = recent.filter((r) => !blocked.has(String(r.userId || '')));
        for (const li of Array.from(listEl.querySelectorAll('li[data-uid]'))) {
          if (blocked.has(/** @type {HTMLElement} */ (li).dataset.uid || '')) li.remove();
        }
        venueRows = dropBlockedRows(venueRows, [...blocked]);
        paintVenue();
      }
    });
  };
  blockBtn.addEventListener('click', openBlock);

  function start() {
    voice?.wake();
    voice?.onRows([]); // 過去の分は onPast で分けて届く=最初の1件から読む
    const mine = new AbortController();
    ac = mine;
    void runDirectComments({ lv: a.lv, http, signal: mine.signal, onComments: venue ? pacer.push : onComments, onGifts, onPast: venue ? onPast : undefined, onState: (s) => { if (ac === mine) setState(/** @type {any} */ (s)); } });
  }

  toggleBtn.addEventListener('click', () => {
    if (!ac) return start();
    ac.abort();
    pacer.flush();
    setState('idle');
  });
  paintVoice();
  return {
    voice,
    onOfficialGifts(rows, atMs) {
      gifts.onOfficial(rows, atMs);
      venue?.onSupporters({ gift: gifts.rows() });
    },
    openVenue(v) {
      venue = v;
      voice?.onByDefault(); // 拡張の会場と同じく、開いたら読み上げる(前に自分で切った人は切れたまま)
      v.setInfo({ watchUrl: `https://live.nicovideo.jp/watch/${a.lv}`, voice, onBlock: openBlock });
      if (voice) {
        // 読み上げ中は、声が鳴った瞬間にその人の吹き出しを出す。
        v.setVoiceActive(() => voice.isOn(), VENUE_BUBBLE_VOICE_HOLD_MS);
        voice.onPlay((no, ms) => v.onVoicePlay(no, ms));
      }
      paintVenue();
      v.open();
      start();
    }
  };
}
