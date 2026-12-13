// reactionHeat.js — 顔のタイルに「反応の温度」(いいね・返信の多さ)を枠の濃さで付ける(全サービス共通)。
// りんく 12-06: サーモグラフィのように反応の大きい人が一目で分かるように。低い性能の PC でも軽く(枠だけ・ぼかし無し)。
// 段は、その画面に出ている人たちの実際の数から決める(決め打ちの数にしない)。
// 「気持ちの色」(青〜赤の色相)とぶつからないよう、色相は 1 つ(濃い琥珀)に固定し、濃さと太さだけで段を分ける。
// 【この箱に入るもの】点数の出し方・段の決め方・段を印に付けること・その CSS。
// 【この箱に入らないもの】いいね・返信の数え方(viewerBehaviorLiveLayout.js / venueVideoGrid.js)。

/** 返信は 1 件をいいね 3 つ分に数える(返信は書く手間がかかるため) */
export const REACTION_HEAT_REPLY_WEIGHT = 3;

/**
 * @param {{ likes?: number, replies?: number } | null | undefined} rx
 * @returns {number}
 */
export function reactionHeatScore(rx) {
  const likes = Number(rx?.likes) > 0 ? Math.floor(Number(rx?.likes)) : 0;
  const replies = Number(rx?.replies) > 0 ? Math.floor(Number(rx?.replies)) : 0;
  return likes + replies * REACTION_HEAT_REPLY_WEIGHT;
}

/**
 * 並べた点数の p 分位(0〜1)。
 * @param {number[]} sorted 小さい順
 * @param {number} p
 */
function quantile(sorted, p) {
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil(p * sorted.length) - 1));
  return sorted[i];
}

/**
 * 画面に出ている人たちの点数から、点数→段(0〜3)の関数を作る。
 * 反応のある人が 4 人未満のときは比べる元が無いので、反応があれば 1 段だけ。
 * 段 1 = 反応あり / 段 2 = 上位 20% / 段 3 = 上位 5%(同点はまとめて上の段)。
 * @param {number[]} scores
 * @returns {(score: number) => 0 | 1 | 2 | 3}
 */
export function createReactionHeatStepper(scores) {
  const nz = scores.filter((s) => Number.isFinite(s) && s > 0).sort((a, b) => a - b);
  if (nz.length < 4) return (s) => (s > 0 ? 1 : 0);
  const t2 = Math.max(quantile(nz, 0.8), nz[0] + 1);
  const t3 = Math.max(quantile(nz, 0.95), t2 + 1);
  return (s) => {
    if (!(s > 0)) return 0;
    if (s >= t3) return 3;
    if (s >= t2) return 2;
    return 1;
  };
}

/** @type {Record<number, string>} */
const STEP_WORD = { 1: '反応あり', 2: '反応が多い', 3: '反応がとても多い' };

/**
 * タイルに段を付ける(0 なら外す)。title に一言足す。
 * @param {Element} tileEl
 * @param {number} step
 */
export function applyReactionHeat(tileEl, step) {
  if (!tileEl || typeof tileEl.setAttribute !== 'function') return;
  if (!(step >= 1 && step <= 3)) {
    tileEl.removeAttribute('data-heat');
    return;
  }
  tileEl.setAttribute('data-heat', String(step));
  const word = STEP_WORD[step];
  const cur = String(tileEl.getAttribute('title') || '');
  if (!cur.includes(word)) tileEl.setAttribute('title', cur ? `${cur} / ${word}` : word);
}

/**
 * 枠と、顔の下の 👍・💬 の札の CSS。img と頭文字アイコンの両方に効かせる。
 *   札は横の欄でも会場(暗い板)でも同じ見た目=地を不透明にして、下の色に左右されない(2026-12-10・会場で白地に白文字だった)。
 * @param {string} [scope] 前に付ける選択子(空なら全体)
 * @returns {string}
 */
export function reactionHeatCss(scope = '') {
  const s = scope ? `${scope} ` : '';
  const face = (/** @type {number} */ n) =>
    `${s}.nl-story-userlane-cell[data-heat="${n}"] img,${s}.nl-story-userlane-cell[data-heat="${n}"] .nl-story-userlane-avatar`;
  return (
    `${face(1)}{outline:2px solid rgb(146 64 14 / 30%);outline-offset:1px;}` +
    `${face(2)}{outline:2px solid rgb(146 64 14 / 65%);outline-offset:1px;}` +
    `${face(3)}{outline:3px solid rgb(146 64 14);outline-offset:1px;}` +
    `${s}.nl-story-userlane-like-badge,${s}.nl-story-userlane-reply-badge{display:inline-block;padding:0 3px;border-radius:6px;background:#fdf0cc;color:#5a4a32;font-weight:700;white-space:nowrap;}` +
    `${s}.nl-story-userlane-reply-badge{background:#dde8fb;color:#1d4ed8;}`
  );
}
