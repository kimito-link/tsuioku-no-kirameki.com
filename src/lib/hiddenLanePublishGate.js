/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】隠れた横の欄が会場の鏡のために応援レーンを作り直すかの判定
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】隠れた横の欄の作り直しを間引く判断根拠はこのファイルのみ
 *
 * hiddenLanePublishGate.js — 材料が同じなら隠れた横の欄の作り直しを省く。
 */
// hiddenLanePublishGate.js — 隠れている横の欄(視聴ページに埋め込んだ popup.html)が、会場へ席の鏡を書くために
//   応援レーンを作り直す回数を、元の材料が変わったときだけに絞る(2026-12-06 遅い PC)。
//
// なぜ: 会場を開いている間、隠れた横の欄は独立 tick(コメントの保存のたびに 700ms 間引き)で毎回
//   renderStoryUserLane を呼んでいた。隠れているときの tick は材料(記録の行・集計)を読み直さないので、
//   材料が同じなら作り直しても同じ鏡になる(鏡の書き込みは署名で弾かれる)。それでも約1,100人ぶんの
//   候補作り(タイルの段の判定・顔の URL)を毎回やり、拡張のプロセス(会場と同じ)で
//   CPU 4倍遅く・45秒に約5秒と、ごみ集めの元(割り当て)の半分近くを使っていた。
// 決まり: 材料(配列などの入れ物)が1つでも入れ替わっていれば作り直す。同じなら作り直さない。
//   ただし最後の作り直しから maxQuietMs(既定10秒)経ったら作り直す(材料の外で変わる顔の確かめ結果などを拾う保険)。

export const HIDDEN_LANE_PUBLISH_MAX_QUIET_MS = 10_000;

/**
 * @param {{ maxQuietMs?: number }} [opts]
 */
export function createHiddenLanePublishGate(opts = {}) {
  const maxQuiet = Math.max(0, Number(opts.maxQuietMs ?? HIDDEN_LANE_PUBLISH_MAX_QUIET_MS));
  /** @type {unknown[] | null} */
  let lastParts = null;
  let lastAt = 0;
  return {
    /**
     * 今、作り直すべきか。作り直すと答えたら、その材料と時刻を覚える。
     * @param {unknown[]} parts 材料(入れ物そのもの・文字列・数)。順番も比べる。
     * @param {number} nowMs
     * @returns {boolean}
     */
    shouldRender(parts, nowMs) {
      const now = Number(nowMs) || 0;
      const same =
        lastParts !== null &&
        lastParts.length === parts.length &&
        parts.every((p, i) => Object.is(p, /** @type {unknown[]} */ (lastParts)[i]));
      if (same && now - lastAt < maxQuiet) return false;
      lastParts = parts.slice();
      lastAt = now;
      return true;
    },
    /** 見えている描画などで作り直した後は、次の隠れた tick でもう一度作らなくてよい */
    note(/** @type {unknown[]} */ parts, /** @type {number} */ nowMs) {
      lastParts = parts.slice();
      lastAt = Number(nowMs) || 0;
    },
  };
}
