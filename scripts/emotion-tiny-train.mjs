#!/usr/bin/env node
/**
 * 小さな判定器を学習する(PC の中だけで動かす)。
 *
 * 入力: 1行1件の JSONL `{"text": "...", "label": "positive"|"negative"|"neutral"}`
 *       (先生役のモデルが PC の中で付けた印。実際のコメントなのでリポには入れない)
 * 出力: src/lib/emotionTinyModel.weights.js(int8 の重みだけ。文は入らない)
 *
 * 試験の3セット(eval/comment-emotion)は学習に使わない。混ざっていたら止める。
 *
 *   node scripts/emotion-tiny-train.mjs <labels.jsonl> [--buckets 16384] [--epochs 12] [--out path] [--keep-test]
 * 既定では scripts/lib/emotion-split.mjs の試験用と補正用(合わせて5件に2件)を学習から外す(scripts/emotion-mood-eval.mjs が使う)。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { tinyFeatures, TINY_LABELS } from '../src/lib/emotionTinyModel.js';
import { splitOf } from './lib/emotion-split.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const input = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
if (!input) {
  console.error('使い方: node scripts/emotion-tiny-train.mjs <labels.jsonl> [--buckets 16384] [--epochs 12] [--out path]');
  process.exit(2);
}
const BUCKETS = Number(opt('buckets', 16384));
const EPOCHS = Number(opt('epochs', 12));
const L2 = Number(opt('l2', 1e-6));
const OUT = resolve(opt('out', 'src/lib/emotionTinyModel.weights.js'));

const evalTexts = new Set();
for (const name of ['set', 'holdout', 'neutral']) {
  const { ITEMS } = await import(`../eval/comment-emotion/${name}.mjs`);
  for (const it of ITEMS) evalTexts.add(it.text.normalize('NFKC').trim());
}
let leaked = 0;
const rows = readFileSync(input, 'utf8')
  .split(/\r?\n/)
  .filter(Boolean)
  .map((line) => JSON.parse(line))
  .filter((r) => typeof r.text === 'string' && TINY_LABELS.includes(r.label))
  .filter((r) => args.includes('--keep-test') || splitOf(r.text) === 'train')
  .filter((r) => {
    // 3つの試験と同じ文は学習に使わない(試験の点が水増しになるため)
    if (!evalTexts.has(r.text.normalize('NFKC').trim())) return true;
    leaked += 1;
    return false;
  });
if (leaked) console.log(`試験と同じ文 ${leaked} 件を学習から外しました`);

const data = rows.map((r) => ({ f: tinyFeatures(r.text, BUCKETS), y: TINY_LABELS.indexOf(r.label) }));
const counts = [0, 0, 0];
for (const d of data) counts[d.y] += 1;
// 件数の少ない印が埋もれないよう、印ごとに重みを付ける
const classWeight = counts.map((c) => (c ? data.length / (3 * c) : 0));

const w = new Float32Array(BUCKETS * 3);
const g2 = new Float32Array(BUCKETS * 3).fill(1e-8);
const bias = [0, 0, 0];
const bg2 = [1e-8, 1e-8, 1e-8];
const LR = 0.3;

let seed = 1;
const rand = () => ((seed = Math.imul(seed, 48271) % 0x7fffffff) & 0x7fffffff) / 0x7fffffff;

for (let epoch = 0; epoch < EPOCHS; epoch += 1) {
  for (let i = data.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rand() * (i + 1));
    [data[i], data[j]] = [data[j], data[i]];
  }
  let loss = 0;
  for (const { f, y } of data) {
    const z = bias.slice();
    for (const k of f) for (let c = 0; c < 3; c += 1) z[c] += w[k * 3 + c];
    const m = Math.max(...z);
    const e = z.map((v) => Math.exp(v - m));
    const s = e[0] + e[1] + e[2];
    const p = e.map((v) => v / s);
    loss -= Math.log(p[y] + 1e-12) * classWeight[y];
    for (let c = 0; c < 3; c += 1) {
      const grad = (p[c] - (c === y ? 1 : 0)) * classWeight[y];
      bg2[c] += grad * grad;
      bias[c] -= (LR * grad) / Math.sqrt(bg2[c]);
      for (const k of f) {
        const idx = k * 3 + c;
        const gk = grad + L2 * w[idx];
        g2[idx] += gk * gk;
        w[idx] -= (LR * gk) / Math.sqrt(g2[idx]);
      }
    }
  }
  console.log(`epoch ${epoch + 1}: loss ${(loss / data.length).toFixed(4)}`);
}

let maxAbs = 0;
for (const v of w) maxAbs = Math.max(maxAbs, Math.abs(v));
const scale = maxAbs / 127 || 1;
const q = new Int8Array(w.length);
for (let i = 0; i < w.length; i += 1) q[i] = Math.max(-127, Math.min(127, Math.round(w[i] / scale)));
const b64 = Buffer.from(q.buffer).toString('base64');

writeFileSync(
  OUT,
  `/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】小さな判定器の重み(生成物)
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】重みは scripts/emotion-tiny-train.mjs だけが書く(手で直さない)
 *
 * emotionTinyModel.weights.js — 学習 ${data.length} 件(positive ${counts[0]} / negative ${counts[1]} / neutral ${counts[2]})。
 */
export const TINY_MODEL_PACKED = Object.freeze({
  buckets: ${BUCKETS},
  scale: ${scale},
  bias: [${bias.map((b) => b.toFixed(6)).join(', ')}],
  weights: '${b64}',
});
`,
);
console.log(`書き出し: ${OUT}(${(b64.length / 1024).toFixed(0)} KB)`);
