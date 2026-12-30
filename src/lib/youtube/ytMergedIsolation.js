// ytMergedIsolation.js — 本体の拡張に同梱した YouTube 版を、ニコ生版から切り離す仕切り(2026-11-05 本体統合)。
//
// YouTube 版はニコ生版の画面とプログラムをそのまま写して動かしている(ytNicoShim がデータの入口だけ差し替える)。
//   別の拡張だったときは、保存場所(chrome.storage・IndexedDB)も、裏方(service worker)も、画面の名前も別々だった。
//   本体に同梱すると全部が1つになり、写したニコ生版のプログラムがニコ生版の設定・記録を読み書きしてしまう。
//   そこで YouTube 版の画面と視聴ページの中(content script)の入口で、次の4つを仕切る(ニコ生版のコードは触らない):
//
//   1. 保存(chrome.storage.local): YouTube 版自身の記録(yt_…)以外のキーは頭に「ytm:」を付けた別のキーへ。
//      ニコ生版のキーの変化は YouTube 版の画面に知らせない(逆も同じ)。=別の拡張だったときと同じ。
//   2. IndexedDB: YouTube の記録(yt_kirameki_db)以外は「ytm:」付きの別の DB を開く。
//   3. 画面の名前: sidepanel.html / comeview.html / venue.html / marketing-export.html / offscreen.html は
//      本体ではニコ生版の画面なので、YouTube 版の写し(yt-….html)へ振り替える。
//   4. 裏方への頼み(runtime.sendMessage): 別の拡張だったときに YouTube 版の裏方が答えていたものだけ通す。
//      ニコ生版の裏方だけが答えるもの(コメント DB への書き込み・ニコニコの API 取得など)は、疑似の配信番号で
//      ニコ生版の記録を汚すので送らない(返事なし=別の拡張だったときと同じ)。会場・コメビュを開く頼みは
//      YouTube 版の裏方の名前(YT_OPEN_…)に変える。

import { INFLUENCE_CACHE_WRITE_MSG } from '../influenceCacheOwner.js';
import { SMALL_FACE_MSG } from '../smallFace.js';
import { APPLY_UPDATE_MSG, KEY_UPDATE_READY, KEY_UPDATE_READY_DISMISSED } from '../updateReadyKeys.js';
import { PROFILE_CACHE_WRITE_MSG } from '../profileCacheOwner.js';
import { SELF_POSTED_RECENTS_OPS_MSG } from '../selfPostedRecentsOwner.js';
import { SUPPORTER_SHARED_KEY_PREFIX } from '../supporterAccess.js';
import { INFLUENCE_CACHE_KEYS, INFLUENCE_ANNOUNCE_KEY } from '../influentialViewer.js';
import { SPEECH_STORAGE_PREFIX } from '../platform/speechTranscript.js';
import { KEY_SHARE_CARD_PREFS, YT_MERGED_KEY_PREFIX, KEY_RECORDING, KEY_RECORDING_CONSENT, KEY_CONSENT_HINT_CLOSED, KEY_NICO_VIDEO_WATCH_CARD, KEY_VOD_VIDEO_WATCH_CARD, KEY_NICO_CHANNEL_COMMENTERS, KEY_SELF_POSTED_RECENTS, KEY_VENUE_PICKUP_SCALE, KEY_VENUE_PICKUP_WIDE, KEY_VENUE_PICKUP_BEHIND, KEY_SOUND_MUTED, KEY_MIC_LISTENING_UNTIL, KEY_VOICE_INPUT_OK, broadcasterProfileStorageKey } from '../storageKeys.js';
import { followerSamplesStorageKey } from '../platform/followerSampleStore.js';
import { KEY_MOOD_LIGHT_NEGATIVE, KEY_MOOD_SHOW_NEGATIVE_COMMENTS } from '../moodPrefs.js';
import { KEY_POP_KEEP_ALL, KEY_POP_USER_SCALE } from '../popHelpers.js';
import { KEY_VENUE_WINDOW_GEOMETRY, OPEN_PICKUP_WINDOW_MSG } from '../venueWindowGeometry.js';
import { KEY_PAGE_TRANSLATE_DIAG_PANEL, KEY_PAGE_TRANSLATE_DIAG_VENUE } from '../pageTranslateProbe.js';
import { PANEL_PRESENCE_HELLO } from '../panelPresence.js';
import { installOrphanErrorQuiet } from '../orphanErrorQuiet.js';

export { YT_MERGED_KEY_PREFIX };
export const YT_OWN_IDB_NAME = 'yt_kirameki_db';

/** YouTube 版の画面(本体の中での名前) */
export const YT_MERGED_PAGES = Object.freeze({
  'sidepanel.html': 'yt-sidepanel.html',
  'comeview.html': 'yt-comeview.html',
  'venue.html': 'yt-venue.html',
  'marketing-export.html': 'yt-marketing-export.html',
  'offscreen.html': 'yt-offscreen.html',
});

/** 別の拡張だったときに YouTube 版の裏方が答えていた頼み(ニコ生版と同じ受け口の写し) */
const PASS_MESSAGE_TYPES = new Set([
  // 配信ページの同意ボタン・記録スイッチ。鍵を共有する裏方だけが書く
  'NLS_RECORDING_CONSENT_WRITE',
  'YT_STORE_VIDEO_WATCH_CARD',
  'YT_READ_VIDEO_RECORDED_CARD',
  'NLS_VOICE_ENGINE_ACTIVITY',
  'NLS_VOICE_ENGINE_QUIET',
  'NLS_VOICE_READER_CLAIM',
  'NLS_VOICE_READER_RELEASE',
  'NLS_FETCH_PROXY',
  'NLS_FETCH_PROXY_ABORT',
  // 会場(yt-venue-inline.js)を配信ページだけに載せる頼み(yt-page-boot.js)。
  //   Twitch・Kick 等は先に入る記録係がこの仕切りを付けるので、通さないと会場が起動しない(0.1.2057)
  'NLS_BOOT_ENGINE',
  // 長い処理の計器(stallTrace.js)。同じく仕切りで捨てられていた
  'NLS_STALL_SUMMARY',
  // v0.1.2359: 会場・横の欄から録画ページの入口への「DOM を読み直して」(venueVideoGrid.js / viewerBehaviorBoardPaint.js → 裏方が同じタブへ返す)。
  //   通さないと Twitch・Kick 等の録画で会場の合図が黙って捨てられ、開いた時点で 0 人のまま増えなかった(実測 2026-12-03)
  'NLS_VIDEO_WATCH_REREAD',
  // 会場 → 横の欄「このタブに会場ができた」(panelPresence.js)。通さないと、再読み込みのあと横の欄が開いていることが伝わらない
  PANEL_PRESENCE_HELLO,
  // 影響力の人数を書くのは裏方だけ(lib/influenceCacheOwner.js)。通さないと Twitch・Kick・TikTok 等の配信ページの人数が控えに入らない
  INFLUENCE_CACHE_WRITE_MSG,
  // 会場に出す小さい代わりの顔。通さないと他サービスの会場だけ軽い絵のままになる
  SMALL_FACE_MSG,
  // 更新の案内の「更新する」。答えるのは本体の裏方1つ(storeUpdateReady.js)
  APPLY_UPDATE_MSG,
  // 自分の投稿の控え。通さないと、送るたびに送り直しで1秒以上待ち、「自分のコメント」の印も付かなかった(2026-12-23 Kick の試験で実測)
  SELF_POSTED_RECENTS_OPS_MSG,
  // PICK UP だけの別ウィンドウ。答えるのは本体の裏方1つで、窓は頼んだ会場のタブと直接つながる(venuePickupWindow.js)
  OPEN_PICKUP_WINDOW_MSG,
]);
/** 名前を変えて YouTube 版の裏方へ */
export const YT_MERGED_RENAMED_MESSAGES = Object.freeze({
  NLS_OPEN_COMEVIEW: 'YT_OPEN_COMEVIEW',
  NLS_OPEN_VENUE: 'YT_OPEN_VENUE',
});

/**
 * ニコ生版と YouTube 版で共有するキーの頭(v0.1.1893 課金: サポーターのコード・証明書は1人1つ)。
 */
// 話した内容(nls_speech_…)は配信タブに差し込む文字起こし(仕切りの外)が書き、横の欄と書き出しが読む。素のキー1つに決める。
// 2026-12-24: 配信者の人数の標本(nls_follower_samples_<lv>)とプロフィール(nls_broadcaster_profile_<lv>)も素のキー1つ。
//   書くのは裏方(素のキー)なのに、YouTube 版の画面と会場は「ytm:」付きを読み、配信者の顔の横の登録者数・
//   影響力の金色・会場の吹き出しの札が、ニコ生以外の全サービスで出なかった(caster-follower-count.spec.js)。
export const YT_MERGED_SHARED_KEY_PREFIXES = Object.freeze([SUPPORTER_SHARED_KEY_PREFIX, SPEECH_STORAGE_PREFIX, followerSamplesStorageKey(''), broadcasterProfileStorageKey('')]);

/**
 * ニコ生版の画面と YouTube 版の画面の両方が読む、通常動画のカードの置き場(v0.1.2241)。
 *   書く側(視聴ページの入口)が仕切りの内か外かは、同じページに先に入った入口の順番で変わる
 *   (0.1.2239 実機: Twitch 録画は最初が素のキー・後から「ytm:」付き、ツイキャス・ABEMA・TikTok は「ytm:」付き)。
 *   読む側(横の欄)も popup.html は素のキー・yt-sidepanel.html は「ytm:」付きを読むので、どの組み合わせでもずれていた。
 *   置き場を 1 つ(素のキー)に決めて、仕切りを素通しする。ライブの記録・設定のキーは今までどおり仕切る。
 * v0.1.2322: ニコニコ動画のページにも視聴ページの中の会場(仕切りつき)が載るようになったので、同じページの
 *   ニコ動の入口(nico-video-watch.js)が読み書きする投稿者の索引も素のキーのまま通す(仕切ると「ライブにも来た人」が消える)。
 *   この索引を読み書きするのはニコ動の入口だけ(YouTube 版の画面は読まない)。
 */
// 2026-12-17: コメントした人の登録者数・フォロワー数の控え(nls_influence_v1)も、書く入口(ニコ生の content.js は素のキー、
//   動画ページの入口・他サービスの入口は「ytm:」付き)と読む画面(popup.html は素、yt-sidepanel.html は「ytm:」付き)が
//   食い違って POP・会場・レポートに出なかったので、置き場を素のキー 1 つに決める。
// 横の欄の「大きさ」と「ここにも出す」も素のキー1つ(仕切りで開き直したあと普通に戻っていた)。
// 会場の PICK UP の大きさも素のキー1つ(目の悪い人が一度決めたら、どのサービスの会場でも同じ大きさ)。
// 会場の別ウィンドウの形も、開く側(SW)と覚える側(画面)で同じ置き場にする。
// 自分の投稿の控えは裏方1人が素のキーに書く(selfPostedRecentsOwner.js)。配信番号で分かれるので、サービスが混ざっても取り違えない。
// ミュートと音声入力の印も素のキー1つ(1回押せば、開いている全部のサービスの音が止まる)。
// 「見守り機能」と、その範囲を決める「軽い辛口も数える」は、1回選べば全サービスに効くように素のキー1つ。
// 更新の案内は裏方が素のキーに書く。仕切ると、ニコ生以外の画面では新しい版が届いても出ない。
// 文字の書き換わりの計器は、状態ページ1枚で全サービスを読むので素のキー。
export const YT_MERGED_SHARED_KEYS = Object.freeze([KEY_RECORDING_CONSENT, KEY_CONSENT_HINT_CLOSED, KEY_NICO_VIDEO_WATCH_CARD, KEY_VOD_VIDEO_WATCH_CARD, KEY_NICO_CHANNEL_COMMENTERS, ...INFLUENCE_CACHE_KEYS, INFLUENCE_ANNOUNCE_KEY, KEY_POP_USER_SCALE, KEY_POP_KEEP_ALL, KEY_VENUE_PICKUP_SCALE, KEY_VENUE_PICKUP_WIDE, KEY_VENUE_PICKUP_BEHIND, KEY_VENUE_WINDOW_GEOMETRY, KEY_SELF_POSTED_RECENTS, KEY_PAGE_TRANSLATE_DIAG_VENUE, KEY_PAGE_TRANSLATE_DIAG_PANEL, KEY_SOUND_MUTED, KEY_MIC_LISTENING_UNTIL, KEY_VOICE_INPUT_OK, KEY_MOOD_SHOW_NEGATIVE_COMMENTS, KEY_MOOD_LIGHT_NEGATIVE, KEY_UPDATE_READY, KEY_UPDATE_READY_DISMISSED, KEY_SHARE_CARD_PREFS]);

/** @param {string} s */
function isSharedKey(s) {
  return YT_MERGED_SHARED_KEY_PREFIXES.some((p) => s.startsWith(p)) || YT_MERGED_SHARED_KEYS.includes(s);
}

/** @param {string} k */
export function ytMergedStorageKey(k) {
  const s = String(k);
  return s.startsWith('yt_') || isSharedKey(s) || s.startsWith(YT_MERGED_KEY_PREFIX) ? s : YT_MERGED_KEY_PREFIX + s;
}

/** 保存場所のキー → YouTube 版の画面から見えるキー(見せないものは null) @param {string} k */
export function ytMergedVisibleKey(k) {
  const s = String(k);
  if (s.startsWith('yt_') || isSharedKey(s)) return s;
  if (s.startsWith(YT_MERGED_KEY_PREFIX)) return s.slice(YT_MERGED_KEY_PREFIX.length);
  return null;
}

/** @param {string} name */
export function ytMergedIdbName(name) {
  const s = String(name);
  return s === YT_OWN_IDB_NAME || s.startsWith(YT_MERGED_KEY_PREFIX) ? s : YT_MERGED_KEY_PREFIX + s;
}

/**
 * 画面の名前を YouTube 版の写しへ(先頭の / と後ろの ?… #… は残す)。ほかの道(画像・音)はそのまま。
 * @param {string} path
 */
export function ytMergedPagePath(path) {
  const s = String(path ?? '');
  const m = /^(\/?)([a-z-]+\.html)([?#*].*)?$/i.exec(s);
  if (!m) return s;
  const to = /** @type {Record<string, string>} */ (YT_MERGED_PAGES)[m[2]];
  return to ? `${m[1]}${to}${m[3] || ''}` : s;
}

/**
 * 裏方への頼みを YouTube 版向けに直す。送らないものは null。
 * @param {any} msg
 */
export function ytMergedOutgoingMessage(msg) {
  const type = msg && typeof msg.type === 'string' ? msg.type : '';
  if (!type) return null;
  if (type.startsWith('YT_')) return msg;
  // 名前・顔の控えは裏方が書く。裏方の保存は仕切られていないので、こちらの置き場を添える
  if (type === PROFILE_CACHE_WRITE_MSG) return { ...msg, keyPrefix: YT_MERGED_KEY_PREFIX };
  const renamed = /** @type {Record<string, string>} */ (YT_MERGED_RENAMED_MESSAGES)[type];
  if (renamed) return { ...msg, type: renamed };
  return PASS_MESSAGE_TYPES.has(type) ? msg : null;
}

/** @param {any} keys */
function mapGetKeys(keys) {
  if (keys == null) return null;
  if (typeof keys === 'string') return ytMergedStorageKey(keys);
  if (Array.isArray(keys)) return keys.map(ytMergedStorageKey);
  if (typeof keys === 'object') {
    /** @type {Record<string, any>} */
    const out = {};
    for (const [k, v] of Object.entries(keys)) out[ytMergedStorageKey(k)] = v;
    return out;
  }
  return keys;
}

/** @param {Record<string, any> | null | undefined} bag */
function unmapBag(bag) {
  /** @type {Record<string, any>} */
  const out = {};
  if (!bag || typeof bag !== 'object') return out;
  for (const [k, v] of Object.entries(bag)) {
    const vis = ytMergedVisibleKey(k);
    if (vis != null) out[vis] = v;
  }
  return out;
}

/**
 * 読んだ束を、画面が頼んだ名前で返す。`ytm:` 付きで頼んだ鍵を外した名前だけで返すと、頼んだ側が見つけられない。
 * @param {any} keys 画面が get に渡した鍵
 * @param {Record<string, any> | null | undefined} bag
 */
function unmapRequestedBag(keys, bag) {
  const out = unmapBag(bag);
  const names = typeof keys === 'string' ? [keys] : Array.isArray(keys) ? keys : Object.keys(keys || {});
  for (const name of names) {
    const s = String(name);
    if (s.startsWith(YT_MERGED_KEY_PREFIX) && bag && s in bag) out[s] = bag[s];
  }
  return out;
}

/**
 * promise でも callback でも呼べる形にする(chrome.* と同じ)
 * @param {Promise<any>} p
 * @param {any} cb
 */
function settle(p, cb) {
  if (typeof cb === 'function') {
    p.then((v) => cb(v), () => cb(undefined));
    return undefined;
  }
  return p;
}

/**
 * 版が替わったあとの古いページでは、chrome.* は reject でなくその場で投げ、呼んだ側の処理が途中で止まる
 * (会場のボタンを押すとエラー欄に出ていた)。必ず promise の失敗にそろえる。
 * @param {() => any} fn
 * @returns {Promise<any>}
 */
const attempt = async (fn) => fn();

/**
 * chrome.storage.local を仕切る。
 * @param {any} area chrome.storage.local
 */
function isolateStorageArea(area) {
  const get = area.get.bind(area);
  const set = area.set.bind(area);
  const remove = typeof area.remove === 'function' ? area.remove.bind(area) : null;
  const bytes = typeof area.getBytesInUse === 'function' ? area.getBytesInUse.bind(area) : null;
  area.get = (/** @type {any} */ keys, /** @type {any} */ cb) => {
    if (typeof keys === 'function') {
      cb = keys;
      keys = null;
    }
    return settle(attempt(() => get(mapGetKeys(keys))).then((bag) => unmapRequestedBag(keys, bag)), cb);
  };
  area.set = (/** @type {any} */ items, /** @type {any} */ cb) => {
    /** @type {Record<string, any>} */
    const out = {};
    for (const [k, v] of Object.entries(items || {})) out[ytMergedStorageKey(k)] = v;
    return settle(attempt(() => set(out)), cb);
  };
  // 「同意して始める」ボタン専用。ニコ生側も始めるため、同意済みと両方のスイッチを本来のキーへ1回で書く。
  // あとから set が包み直されても残るよう、保存場所そのものに付ける
  // lib/recordingConsent.js が鍵の中から呼ぶ
  Object.defineProperty(area, Symbol.for('nls.agreeRecordingBoth'), {
    configurable: true,
    value: (/** @type {Record<string, any>} */ items) => {
      const out = Object.fromEntries(Object.entries(items || {}).filter(([k]) =>
        k === KEY_RECORDING_CONSENT || k === KEY_RECORDING || k === YT_MERGED_KEY_PREFIX + KEY_RECORDING));
      return settle(attempt(() => set(out)), undefined);
    }
  });
  if (remove) {
    area.remove = (/** @type {any} */ keys, /** @type {any} */ cb) => settle(attempt(() => remove(mapGetKeys(keys))), cb);
  }
  if (bytes) {
    area.getBytesInUse = (/** @type {any} */ keys, /** @type {any} */ cb) => {
      if (typeof keys === 'function') {
        cb = keys;
        keys = null;
      }
      return settle(attempt(() => bytes(mapGetKeys(keys))), cb);
    };
  }
  // 全部消す = YouTube 版の分だけ消す(ニコ生版の記録・設定は残す)
  area.clear = (/** @type {any} */ cb) =>
    settle(
      attempt(() => get(null)).then((bag) => {
        const mine = Object.keys(bag || {}).filter((k) => ytMergedVisibleKey(k) != null);
        return mine.length && remove ? remove(mine) : undefined;
      }),
      cb,
    );
}

/**
 * storage の変化の知らせを仕切る(local だけ。ニコ生版のキーの変化は知らせない)。
 * @param {any} ev chrome.storage.onChanged か chrome.storage.local.onChanged
 * @param {boolean} perArea local.onChanged か(引数に area が来ない)
 */
function isolateOnChanged(ev, perArea) {
  if (!ev || typeof ev.addListener !== 'function') return;
  const add = ev.addListener.bind(ev);
  const rm = typeof ev.removeListener === 'function' ? ev.removeListener.bind(ev) : null;
  const has = typeof ev.hasListener === 'function' ? ev.hasListener.bind(ev) : null;
  /** @type {WeakMap<Function, Function>} */
  const wrapped = new WeakMap();
  ev.addListener = (/** @type {Function} */ fn) => {
    if (typeof fn !== 'function' || wrapped.has(fn)) return;
    const w = (/** @type {any} */ changes, /** @type {string} */ area) => {
      if (!perArea && area !== 'local') return fn(changes, area);
      const vis = unmapBag(changes);
      if (!Object.keys(vis).length) return undefined;
      return perArea ? fn(vis) : fn(vis, area);
    };
    wrapped.set(fn, w);
    add(w);
  };
  if (rm) {
    ev.removeListener = (/** @type {Function} */ fn) => {
      const w = wrapped.get(fn);
      if (w) {
        wrapped.delete(fn);
        rm(w);
      }
    };
  }
  if (has) ev.hasListener = (/** @type {Function} */ fn) => wrapped.has(fn);
}

/**
 * @param {any} idb indexedDB
 */
function isolateIndexedDb(idb) {
  if (!idb || typeof idb.open !== 'function') return;
  const open = idb.open.bind(idb);
  idb.open = (/** @type {string} */ name, /** @type {any[]} */ ...rest) => open(ytMergedIdbName(name), ...rest);
  if (typeof idb.deleteDatabase === 'function') {
    const del = idb.deleteDatabase.bind(idb);
    idb.deleteDatabase = (/** @type {string} */ name) => del(ytMergedIdbName(name));
  }
}

/**
 * @param {any} runtime chrome.runtime
 */
function isolateRuntime(runtime) {
  if (typeof runtime.getURL === 'function') {
    const getURL = runtime.getURL.bind(runtime);
    runtime.getURL = (/** @type {string} */ p) => getURL(ytMergedPagePath(p));
  }
  if (typeof runtime.sendMessage === 'function') {
    const send = runtime.sendMessage.bind(runtime);
    runtime.sendMessage = (/** @type {any[]} */ ...args) => {
      // (extensionId?, message, options?, callback?) のうち message を探す
      const cb = typeof args[args.length - 1] === 'function' ? args[args.length - 1] : null;
      const idx = typeof args[0] === 'string' && args.length > 1 && typeof args[1] === 'object' ? 1 : 0;
      const next = ytMergedOutgoingMessage(args[idx]);
      if (!next) {
        // 返事なし(別の拡張だったときに受け口が無かったのと同じ)
        if (cb) {
          setTimeout(() => cb(undefined), 0);
          return undefined;
        }
        return Promise.resolve(undefined);
      }
      const a = args.slice();
      a[idx] = next;
      return cb ? send(...a) : attempt(() => send(...a));
    };
  }
}

/**
 * YouTube 版の入口(画面・視聴ページの中)で最初に1回だけ呼ぶ。
 * @param {{ chrome?: any, indexedDB?: any }} env
 * @returns {boolean} 仕切ったか
 */
export function installYtMergedIsolation(env) {
  const c = env && env.chrome;
  if (!c || !c.runtime || c.__ytMergedIsolated) return false;
  try {
    Object.defineProperty(c, '__ytMergedIsolated', { value: true, configurable: true });
  } catch {
    c.__ytMergedIsolated = true;
  }
  if (c.storage?.local) {
    isolateStorageArea(c.storage.local);
    isolateOnChanged(c.storage.local.onChanged, true);
  }
  isolateOnChanged(c.storage?.onChanged, false);
  isolateIndexedDb(env.indexedDB);
  isolateRuntime(c.runtime);
  installOrphanErrorQuiet();
  return true;
}
