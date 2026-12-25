// pfEmoteStore.js — Twitch/Kick の視聴ページ(content)で見た絵文字の「名前 → 画像」を storage に覚える。
//   顔(liveIconSaver.js)と同じく視聴ページから直接書く。画面(ytNicoShim.js)が読んで本文を画像にする。
//   一覧を書くたびに全文が拡張の全部の画面へ知らせとして届くので、このタブで初めて見た絵文字があるときだけ、
//   10秒に1回まで書く。配信が違うタブどうしは一覧(最大600)から相手の分を押し出し合うので、使われ続けている
//   絵文字は1分に1回確かめ、消えていたら書き戻す。
import { mergeEmoteDict } from '../lib/platform/streamEmotes.js';

export const EMOTE_FIRST_SAVE_MS = 300;
export const EMOTE_SAVE_GAP_MS = 10_000;
export const EMOTE_KEEP_GAP_MS = 60_000;

/**
 * @param {string} storageKey yt_tw_emotes / yt_kk_emotes
 */
export function createEmoteSaver(storageKey) {
  /** @type {Map<string, string>} このタブで見た絵文字 */
  const seen = new Map();
  /** @type {Map<string, string>} 前に書いてから使われた絵文字(最後に使われた順) */
  let used = new Map();
  let timer = 0;
  let dueAt = 0;
  let savedOnce = false;
  const save = async () => {
    timer = 0;
    const mine = used;
    used = new Map();
    try {
      // 別のタブが覚えた分も残す(読んでから足す)
      const old = (await chrome.storage.local.get(storageKey))?.[storageKey];
      const saved = old && typeof old === 'object' ? /** @type {Record<string, string>} */ (old) : {};
      savedOnce = true;
      if (![...mine].some(([name, url]) => saved[name] !== url)) return;
      // 使われた絵文字は、変わっていなくても新しい側へ置き直す(上限で捨てるのは使われていないものから)
      const rest = Object.fromEntries(Object.entries(saved).filter(([name]) => !mine.has(name)));
      await chrome.storage.local.set({ [storageKey]: mergeEmoteDict(rest, [...mine].map(([name, url]) => ({ name, url }))) });
    } catch {
      // 書けなかった分は、次に絵文字が使われたときに一緒に書く
      used = new Map([...mine, ...used]);
    }
  };
  return {
    /**
     * 記録の行から絵文字の対応を覚える。行の emotes は残す。
     * 保存(IndexedDB)では prepareYtCommentsForIdb が emotes を落とす。
     * 会場へ先に届ける行には残し、吹き出しが名前を文字にしない。
     * @param {any[]} items
     * @returns {number} 覚えている数
     */
    takeFrom(items) {
      let fresh = false;
      for (const r of items) {
        for (const e of Array.isArray(r?.emotes) ? r.emotes : []) {
          if (!e?.name || !e.url) continue;
          if (seen.get(e.name) !== e.url) {
            seen.set(e.name, e.url);
            fresh = true;
          }
          used.delete(e.name);
          used.set(e.name, e.url);
        }
      }
      if (used.size) {
        const wait = !fresh ? EMOTE_KEEP_GAP_MS : savedOnce ? EMOTE_SAVE_GAP_MS : EMOTE_FIRST_SAVE_MS;
        const due = Date.now() + wait;
        if (!timer || due < dueAt) {
          if (timer) clearTimeout(timer);
          dueAt = due;
          timer = /** @type {any} */ (setTimeout(() => { void save(); }, wait));
        }
      }
      return seen.size;
    },
  };
}
