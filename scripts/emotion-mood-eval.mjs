#!/usr/bin/env node
/**
 * 温度計の計器: 1件ずつの正解ではなく「温度計がどれだけ先生役とずれるか」を、実際の配信の文で測る(PC の中だけ)。
 *
 * 材料: .artifacts/emotion-teacher/labels.jsonl(先生役の印)と texts.jsonl(各文が何回出たか)。
 * 試験用・補正用は scripts/lib/emotion-split.mjs の決まり(どちらも学習に使っていない分)。
 * 試験用の文から、出た回数に比例して200件を選ぶ「配信の窓」を何百回も作り、
 * 先生役の温度と各方式の温度の差を出す。温度 = (赤 − 青) / (赤 + 青 + 3)(ふつうは数えない・本体と同じならし)。
 *
 * 方式:
 *   辞書            … 今の本体
 *   辞書+補正        … 辞書の間違え方の表(学習用の側で作る)から割合を逆算(src/lib/moodPrevalence.js)
 *   辞書+判定器      … 辞書が灰にした文だけ判定器(--weights があれば)
 *   辞書+判定器+補正
 *   辞書+答え表      … よく出る文(書き出しの top)は先生役の印をそのまま使う(答え表のまね・当たる割合は配信の出方どおり)
 *
 *   node scripts/emotion-mood-eval.mjs [--labels ...] [--texts ...] [--weights src/lib/emotionTinyModel.weights.js] [--min-p 0.9]
 * 出力は数字だけ(文は出さない)。
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { classifyCommentEmotion } from '../src/lib/commentEmotionHeatmap.js';
import { predictTiny, unpackTinyModel } from '../src/lib/emotionTinyModel.js';
import { buildConfusion, correctCounts } from '../src/lib/moodPrevalence.js';
import { ANSWER_TABLE_SIZE, directionOfKind, kindWithAnswer } from '../src/lib/emotionAnswerTable.js';
import { foldReading } from '../src/lib/commentEmotionHeatmap.js';
import { splitOf } from './lib/emotion-split.mjs';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const LABELS = path.resolve(opt('labels', '.artifacts/emotion-teacher/labels.jsonl'));
const TEXTS = path.resolve(opt('texts', '.artifacts/emotion-teacher/texts.jsonl'));
const WEIGHTS = opt('weights', 'src/lib/emotionTinyModel.weights.js');
const MIN_P = Number(opt('min-p', 0.9));
const WINDOWS = Number(opt('windows', 500));
const WINDOW = 200;

const readJsonl = (p) =>
  fs.readFileSync(p, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
const seen = new Map(readJsonl(TEXTS).map((r) => [r.text, r.seen || 1]));
const labeled = readJsonl(LABELS).filter((r) => ['positive', 'negative', 'neutral'].includes(r.label));

let model = null;
if (fs.existsSync(path.resolve(WEIGHTS))) {
  model = unpackTinyModel((await import(pathToFileURL(path.resolve(WEIGHTS)).href)).TINY_MODEL_PACKED);
}

const toThree = (kind) =>
  ['cheer', 'moved', 'wow', 'fun'].includes(kind) ? 'positive' : kind === 'sad' || kind === 'harsh' ? 'negative' : 'neutral';
const dictOf = (text) => classifyCommentEmotion(text).kind;
const withTiny = (text) => {
  const kind = dictOf(text);
  if (!model || kind !== 'plain') return toThree(kind);
  const t = predictTiny(model, text);
  return t.label !== 'neutral' && t.p >= MIN_P ? t.label : 'neutral';
};

const part = new Map(readJsonl(TEXTS).map((r) => [r.text, r.part]));
const calib = labeled.filter((r) => splitOf(r.text) === 'calib');
const test = labeled.filter((r) => splitOf(r.text) === 'test');
const answerTable = new Map(labeled.filter((r) => part.get(r.text) === 'top').map((r) => [r.text, r.label]));

const methods = {
  辞書: { judge: (t) => toThree(dictOf(t)) },
  '辞書+補正': { judge: (t) => toThree(dictOf(t)), correct: true },
  '辞書+答え表': { judge: (t) => answerTable.get(t) ?? toThree(dictOf(t)) },
  '辞書+答え表+補正': { judge: (t) => answerTable.get(t) ?? toThree(dictOf(t)), correct: true },
};
if (ANSWER_TABLE_SIZE) {
  // 本体に入れる答え表(絞り込み済み)をそのまま使う
  methods[`辞書+同梱の答え表(${ANSWER_TABLE_SIZE}文)`] = {
    judge: (t) => directionOfKind(kindWithAnswer(dictOf(t), foldReading(t).trim())),
  };
}
if (model) {
  methods['辞書+判定器'] = { judge: withTiny };
  methods['辞書+判定器+補正'] = { judge: withTiny, correct: true };
}
// 補正の表は補正用の側(学習に使っていない文)で、その方式の判定から作る
for (const m of Object.values(methods)) {
  if (m.correct) m.confusion = buildConfusion(calib.map((r) => [r.label, m.judge(r.text)]));
}

const IDX = { positive: 0, negative: 1, neutral: 2 };
const temp = (c) => (c[0] - c[1]) / (c[0] + c[1] + 3);
const tone = (t) => (t >= 0.45 ? 2 : t >= 0.15 ? 1 : t <= -0.45 ? -2 : t <= -0.15 ? -1 : 0);

// 出た回数に比例して選ぶ(決まった種で毎回同じ窓)
const weights = test.map((r) => seen.get(r.text) || 1);
const totalW = weights.reduce((a, b) => a + b, 0);
const cum = [];
weights.reduce((acc, w, i) => (cum[i] = acc + w), 0);
let seed = 11;
const rand = () => ((seed = Math.imul(seed, 48271) % 0x7fffffff) & 0x7fffffff) / 0x7fffffff;
const pick = () => {
  const x = rand() * totalW;
  let lo = 0;
  let hi = cum.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return test[lo];
};
const windows = Array.from({ length: WINDOWS }, () => Array.from({ length: WINDOW }, pick));

console.log(`先生役の印: 補正用 ${calib.length} 件・試験用 ${test.length} 件・答え表 ${answerTable.size} 文(窓 ${WINDOW} 件 × ${WINDOWS} 回)`);
const perComment = (judge) => {
  let ok = 0;
  let wrong = 0;
  for (const r of test) {
    const g = judge(r.text);
    if (g === r.label) ok += 1;
    else if (g !== 'neutral') wrong += 1;
  }
  return `1件ずつ 正解 ${ok}/${test.length}・違う色 ${wrong}`;
};
for (const [name, m] of Object.entries(methods)) {
  let absErr = 0;
  let toneSame = 0;
  let flip = 0;
  for (const w of windows) {
    const truth = [0, 0, 0];
    let pred = [0, 0, 0];
    for (const r of w) {
      truth[IDX[r.label]] += 1;
      pred[IDX[m.judge(r.text)]] += 1;
    }
    if (m.correct) pred = correctCounts(pred, m.confusion);
    const tt = temp(truth);
    const tp = temp(pred);
    absErr += Math.abs(tt - tp);
    if (tone(tt) === tone(tp)) toneSame += 1;
    if (Math.sign(tone(tt)) * Math.sign(tone(tp)) < 0) flip += 1;
  }
  console.log(
    `${name}: 温度のずれ平均 ${(absErr / WINDOWS).toFixed(3)}・温度計の言葉が先生と同じ ${((toneSame / WINDOWS) * 100).toFixed(0)}%・赤青が逆 ${flip} 回・${perComment(m.judge)}`,
  );
}
