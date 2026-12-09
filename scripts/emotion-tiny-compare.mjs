#!/usr/bin/env node
/**
 * 辞書だけ と 辞書+小さな判定器 を3つの試験で比べる。
 *
 * 判定器は辞書が「ふつう」(灰)にした文だけに使う。疑問(ask)には使わない(疑問はマイナスにしない)。
 * 判定器の自信が門(--min-p)より低いときは灰のまま。
 *
 *   node scripts/emotion-tiny-compare.mjs [--weights src/lib/emotionTinyModel.weights.js] [--min-p 0.7]
 */
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { classifyCommentEmotion } from '../src/lib/commentEmotionHeatmap.js';
import { predictTiny, unpackTinyModel } from '../src/lib/emotionTinyModel.js';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const weightsPath = resolve(opt('weights', 'src/lib/emotionTinyModel.weights.js'));
const { TINY_MODEL_PACKED } = await import(pathToFileURL(weightsPath).href);
const model = unpackTinyModel(TINY_MODEL_PACKED);
const sweep = args.includes('--sweep') ? [0.5, 0.6, 0.7, 0.8, 0.9] : [Number(opt('min-p', 0.7))];

const toThree = (kind) =>
  ['cheer', 'moved', 'wow', 'fun'].includes(kind) ? 'positive' : kind === 'sad' || kind === 'harsh' ? 'negative' : 'neutral';

const sets = {};
for (const name of ['set', 'holdout', 'neutral']) {
  sets[name] = (await import(`../eval/comment-emotion/${name}.mjs`)).ITEMS;
}

function judge(text, minP) {
  const kind = classifyCommentEmotion(text).kind;
  const dict = toThree(kind);
  if (kind !== 'plain' || minP === null) return dict;
  const t = predictTiny(model, text);
  return t.label !== 'neutral' && t.p >= minP ? t.label : 'neutral';
}

function score(items, minP) {
  let ok = 0;
  let wrongColor = 0;
  let gray = 0;
  for (const it of items) {
    const got = judge(it.text, minP);
    if (got === 'neutral') gray += 1;
    if (got === it.gold) ok += 1;
    else if (got !== 'neutral') wrongColor += 1;
  }
  return { ok, wrongColor, gray, n: items.length };
}

const fmt = (r) => `正解 ${r.ok}/${r.n}・違う色 ${r.wrongColor}・灰 ${r.gray}`;
console.log('辞書だけ');
for (const [name, items] of Object.entries(sets)) console.log(`  ${name}: ${fmt(score(items, null))}`);
for (const minP of sweep) {
  console.log(`辞書+判定器(自信 ${minP} 以上)`);
  for (const [name, items] of Object.entries(sets)) console.log(`  ${name}: ${fmt(score(items, minP))}`);
}

const texts = Object.values(sets).flat().map((it) => it.text);
const rounds = 200;
const t0 = performance.now();
for (let r = 0; r < rounds; r += 1) for (const t of texts) predictTiny(model, t);
const perUs = ((performance.now() - t0) * 1000) / (rounds * texts.length);
console.log(`判定器の時間: 1件あたり ${perUs.toFixed(1)} µs(この機械・遅い PC の目安はこの4倍)`);
console.log(`重みの大きさ: ${(TINY_MODEL_PACKED.weights.length / 1024).toFixed(0)} KB`);
