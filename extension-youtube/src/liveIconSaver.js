// liveIconSaver.js — Twitch/Kick の視聴ページ(content)で分かった顔(名前 → 顔の URL)を storage に置く。
//   顔の一覧(yt_tw_icons / yt_kk_icons)は最大3000人・約40万字あり、書くたびに前と後の全文が拡張の全部の画面と
//   service worker に知らせとして届く。タブごとに1.5秒おきに書いていたため、Twitch と Kick を3本ずつ開くと
//   30秒で約930万字の知らせになり、service worker の chrome.storage が返ってこなくなった(2026-12-25 PC 実測)。
//   - 記録に間に合わなかった人の顔だけ、小さい鍵(…_late・最大100人)へ先に置く。開いている画面はこれで埋める
//   - 一覧そのものは1分に1回まで・タブを隠したとき・離れたときに書く。新しい顔が無ければ書かない
import { LIVE_ICONS_MAX, hasNewLiveIcon, lateLiveIconsKey, mergeLiveIconStore, rememberLiveIcon } from '../../src/lib/platform/liveIconStore.js';

export const LATE_ICONS_MAX = 100;
export const LATE_ICONS_GAP_MS = 5000;
export const ICON_LIST_GAP_MS = 60_000;

/**
 * @param {string} key 顔の一覧の鍵
 * @param {() => boolean | Promise<boolean>} canWrite 今書いてよいか(拡張が入れ替わっていない・記録に同意済み)
 */
export function createLiveIconSaver(key, canWrite) {
  /**
   * @param {string} storageKey
   * @param {number} max
   * @param {number} gapMs
   */
  const store = (storageKey, max, gapMs) => {
    /** @type {Record<string, string>} まだ書いていない顔(新しい順) */
    let fresh = {};
    let timer = 0;
    const flush = async () => {
      if (timer) clearTimeout(timer);
      timer = 0;
      if (!Object.keys(fresh).length) return;
      const mine = fresh;
      fresh = {};
      try {
        if (!(await canWrite())) throw new Error('not_now');
        // ほかのタブ(別のチャンネル)が書いた分を消さないよう、書く直前に読んで合わせる
        const old = (await chrome.storage.local.get(storageKey))?.[storageKey];
        if (hasNewLiveIcon(old, mine)) await chrome.storage.local.set({ [storageKey]: mergeLiveIconStore(old, mine, max) });
      } catch {
        fresh = { ...mine, ...fresh }; // 書けなかった分は、次に顔が分かったときに一緒に書く
      }
    };
    return {
      /** @param {string} name @param {string} url */
      add(name, url) {
        rememberLiveIcon(fresh, name, url);
        if (!timer && Object.keys(fresh).length) timer = /** @type {any} */ (setTimeout(() => void flush(), gapMs));
      },
      flush,
    };
  };
  const list = store(key, LIVE_ICONS_MAX, ICON_LIST_GAP_MS);
  const late = store(lateLiveIconsKey(key), LATE_ICONS_MAX, LATE_ICONS_GAP_MS);
  return {
    /**
     * @param {string} name
     * @param {string} url
     * @param {boolean} isLate 顔なしで記録した人か
     */
    remember(name, url, isLate) {
      list.add(name, url);
      if (isLate) late.add(name, url);
    },
    /** タブを隠したとき・離れたとき。 */
    flush: () => Promise.all([list.flush(), late.flush()]),
  };
}
