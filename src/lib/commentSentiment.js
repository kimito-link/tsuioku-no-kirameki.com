// commentSentiment.js — コメントの文字だけで「前向き / ふつう / 気になる点」を決める(純関数)。
// v0.1.2270(TNKC-50): 会場モードの動画の吹き出しの枠の色に使う。
// v0.1.2278: 中身は commentEmotionHeatmap の温度判定。legacySentiment だけを返す(互換)。
//   ★外の AI にも通信にも出さない。

import { classifyCommentEmotion } from './commentEmotionHeatmap.js';

/**
 * @typedef {'positive' | 'neutral' | 'negative'} CommentSentiment
 */

/**
 * コメントの文字から、3 色の種類を決める。空・分からない・両方ある → 'neutral'。
 * @param {unknown} text
 * @returns {CommentSentiment}
 */
export function commentSentiment(text) {
  return classifyCommentEmotion(text).legacySentiment;
}
