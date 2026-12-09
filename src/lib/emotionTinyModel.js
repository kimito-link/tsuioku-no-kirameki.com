/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】小さな判定器の特徴の作り方と判定
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】小さな判定器の特徴(文字のまとまり)と判定の式はこのファイルのみ
 *
 * emotionTinyModel.js — 小さなコメント判定器(赤=positive・青=negative・灰=neutral)。
 *
 * 文字の1〜3文字のまとまりを決まった数の箱に振り分け、箱ごとの重みを足して3択を選ぶ。
 * 重みは scripts/emotion-tiny-train.mjs が作る(先生役の印を PC の中で学習)。
 * 外部へは何も送らない。1件の判定は数十回の足し算で終わる。
 *
 * 読みのそろえ方は辞書と同じ foldReading(正本は commentEmotionHeatmap.js)。
 */
import { foldReading } from './commentEmotionHeatmap.js';

export const TINY_LABELS = Object.freeze(['positive', 'negative', 'neutral']);

/**
 * @param {string} s
 * @param {number} buckets 2 のべき乗
 * @returns {number}
 */
function bucketOf(s, buckets) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0) & (buckets - 1);
}

/**
 * 文の特徴(箱の番号の一覧・重複あり)。前後に印を付けて文頭・文末のまとまりも取る。
 * @param {string} text
 * @param {number} buckets
 * @returns {number[]}
 */
export function tinyFeatures(text, buckets) {
  const chars = Array.from(`^${foldReading(String(text ?? '')).trim()}$`);
  const out = [];
  for (let n = 1; n <= 3; n += 1) {
    for (let i = 0; i + n <= chars.length; i += 1) {
      const gram = chars.slice(i, i + n).join('');
      if (gram === '^' || gram === '$') continue;
      out.push(bucketOf(`${n}:${gram}`, buckets));
    }
  }
  return out;
}

/**
 * 保存形(base64 の int8)から使える形に戻す。
 * @param {{ buckets: number, scale: number, bias: number[], weights: string }} packed
 */
export function unpackTinyModel(packed) {
  const bin = atob(packed.weights);
  const w = new Int8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) w[i] = (bin.charCodeAt(i) << 24) >> 24;
  return Object.freeze({ buckets: packed.buckets, scale: packed.scale, bias: packed.bias.slice(), w });
}

/**
 * @param {{ buckets: number, scale: number, bias: number[], w: Int8Array | Float32Array }} model
 * @param {string} text
 * @returns {{ label: 'positive'|'negative'|'neutral', p: number, probs: number[] }}
 */
export function predictTiny(model, text) {
  const feats = tinyFeatures(text, model.buckets);
  const z = model.bias.slice();
  for (const f of feats) {
    const base = f * 3;
    z[0] += model.w[base] * model.scale;
    z[1] += model.w[base + 1] * model.scale;
    z[2] += model.w[base + 2] * model.scale;
  }
  const m = Math.max(z[0], z[1], z[2]);
  const e = z.map((v) => Math.exp(v - m));
  const sum = e[0] + e[1] + e[2];
  const probs = e.map((v) => v / sum);
  let best = 0;
  if (probs[1] > probs[best]) best = 1;
  if (probs[2] > probs[best]) best = 2;
  return { label: /** @type {any} */ (TINY_LABELS[best]), p: probs[best], probs };
}
