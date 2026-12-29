// videoLoadDoneCue.js — 動画のコメントを全部読み終えた瞬間を1回だけ知らせる(効果音の合図)。
// りんく 2026-12-07「終わったら効果音ほしい」。
// 【この箱に入るもの】動画ごとの前回の読み込み状態を覚え、「読み込み中 → 完了」に変わったときだけ true を返すこと。
// 【この箱に入らないもの】状態の決め方(videoTopStats.js の videoLoadState)・音を鳴らすこと(effectSoundPlayer.js)。
// 決まり: 開いた時点で既に完了している動画では鳴らさない(読み込み中を一度見てから完了したときだけ)。同じ動画で2回鳴らさない。

const LOADING_STATES = new Set(['loading', 'waiting']);

/** 覚えておく動画の数の上限(古いものから捨てる) */
export const VIDEO_LOAD_DONE_CUE_MAX = 50;

export function createVideoLoadDoneCue() {
  /** @type {Map<string, string>} */
  const last = new Map();
  /** @type {Set<string>} */
  const cued = new Set();
  return {
    /**
     * @param {string} videoKey
     * @param {string} state
     * @returns {boolean} いま鳴らすなら true
     */
    observe(videoKey, state) {
      const key = String(videoKey || '');
      const s = String(state || '');
      if (!key || !s || s === 'none') return false;
      const prev = last.get(key);
      last.delete(key);
      last.set(key, s);
      while (last.size > VIDEO_LOAD_DONE_CUE_MAX) last.delete(/** @type {string} */ (last.keys().next().value));
      if ((s !== 'done' && s !== 'partial') || cued.has(key) || !prev || !LOADING_STATES.has(prev)) return false;
      cued.add(key);
      if (cued.size > VIDEO_LOAD_DONE_CUE_MAX) cued.delete(/** @type {string} */ (cued.values().next().value));
      return true;
    },
  };
}
