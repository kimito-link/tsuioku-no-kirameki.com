#!/usr/bin/env node
/**
 * 先生役のモデル(PC の Ollama)でコメントに 赤/青/灰 の印を付ける。
 *
 * 送り先は 127.0.0.1 の Ollama だけ。それ以外の宛先は止める(コメント本文を外へ出さない)。
 * 印の基準は eval/comment-emotion/set.mjs の冒頭と同じ。
 *
 *   node scripts/emotion-teacher-label.mjs [--in .artifacts/emotion-teacher/texts.jsonl]
 *     [--out .artifacts/emotion-teacher/labels.jsonl] [--model qwen4:35b-a3b] [--batch 25]
 * 途中で止めても、もう一度動かせば続きから付ける。
 *
 *   node scripts/emotion-teacher-label.mjs --eval [--model ...]
 * 先生役を3つの試験(自作の文・実際のコメントではない)で採点するだけ。学習の前にまずこれで当たり方を見る。
 */
import fs from 'node:fs';
import path from 'node:path';
import { REPO_ROOT, parseArgs } from './perf-ab/common.mjs';

const args = parseArgs();
const IN = path.resolve(REPO_ROOT, args.in || '.artifacts/emotion-teacher/texts.jsonl');
const OUT = path.resolve(REPO_ROOT, args.out || '.artifacts/emotion-teacher/labels.jsonl');
const MODEL = args.model || 'qwen4:35b-a3b';
const BATCH = Number(args.batch || 25);
const HOST = args.host || 'http://127.0.0.1:11434';
if (!['127.0.0.1', 'localhost', '[::1]'].includes(new URL(HOST).hostname)) {
  console.error('先生役は PC の中のモデルだけに限っています(127.0.0.1)。');
  process.exit(2);
}

const RULES = `あなたは日本の配信コメントの印付け係です。各コメントを、配信者が読んだときに受ける気持ちで3つに分けます。
- positive: 褒める・笑う・拍手・盛り上げ・応援・感謝(草、www、888、かわいい も positive)
- negative: 罵る・嫌う・詰る・呆れる・非難(下手、馬鹿 は negative)
- neutral: 挨拶・事実・質問・手順・実況だけの語
決まり: 質問は negative にしない。仲間内の軽いいじり(「草」「下手で草」のような笑い)は negative にしない。
否定は意味で判断する(好きじゃない=negative、悪くない=positive)。裸の「やばい」は positive。
迷ったら neutral。`;

if (args.eval) {
  const fmt = (r) => `正解 ${r.ok}/${r.n}・違う色 ${r.wrongColor}・灰 ${r.gray}`;
  const t0 = Date.now();
  for (const name of ['set', 'holdout', 'neutral']) {
    const { ITEMS } = await import(`../eval/comment-emotion/${name}.mjs`);
    const r = { ok: 0, wrongColor: 0, gray: 0, n: ITEMS.length };
    const misses = [];
    for (let i = 0; i < ITEMS.length; i += BATCH) {
      const batch = ITEMS.slice(i, i + BATCH);
      const labels = await labelBatch(batch.map((it) => it.text));
      batch.forEach((it, k) => {
        const got = labels[k];
        if (got === 'neutral') r.gray += 1;
        if (got === it.gold) r.ok += 1;
        else {
          if (got !== 'neutral') r.wrongColor += 1;
          misses.push(`${it.gold}→${got} ${it.text}`);
        }
      });
    }
    console.log(`${name}: ${fmt(r)}`);
    for (const m of misses) console.log(`  ${m}`);
  }
  console.log(`かかった時間 ${((Date.now() - t0) / 1000).toFixed(0)} 秒(${MODEL})`);
  process.exit(0);
}

const done = new Set();
if (fs.existsSync(OUT)) {
  for (const line of fs.readFileSync(OUT, 'utf8').split('\n')) {
    if (line) done.add(JSON.parse(line).text);
  }
}
const todo = fs
  .readFileSync(IN, 'utf8')
  .split('\n')
  .filter(Boolean)
  .map((l) => JSON.parse(l).text)
  .filter((t) => !done.has(t));
console.log(`印付け済み ${done.size} 件・残り ${todo.length} 件(${MODEL})`);

/**
 * variant 0 は positive/negative/neutral で、variant 1 は 赤/青/灰 で、並びも逆にして聞く。
 * 言い方と順番を変えても同じ答えになった印だけを学習に使う(先生役の気まぐれを落とす)。
 */
const VARIANT_WORD = { 赤: 'positive', 青: 'negative', 灰: 'neutral' };
async function labelBatch(batch, variant = 0) {
  const items = variant === 1 ? [...batch].reverse() : batch;
  const numbered = items.map((t, i) => `${i + 1}. ${t.replace(/\s+/g, ' ')}`).join('\n');
  const ask =
    variant === 1
      ? `次の ${items.length} 件を、配信者が赤(うれしい)・青(いやな気持ち)・灰(どちらでもない)のどれと受け取るかで分け、{"labels":["赤"|"青"|"灰", ...]} の JSON だけを番号順に返してください。\n${numbered}`
      : `次の ${items.length} 件に印を付け、{"labels":["positive"|"negative"|"neutral", ...]} の JSON だけを番号順に返してください。\n${numbered}`;
  const res = await fetch(`${HOST}/api/chat`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      model: MODEL,
      stream: false,
      format: 'json',
      options: { temperature: 0 },
      messages: [
        { role: 'system', content: RULES },
        { role: 'user', content: ask },
      ],
    }),
  });
  if (!res.ok) throw new Error(`Ollama ${res.status}`);
  const body = await res.json();
  let labels = JSON.parse(body.message.content).labels;
  if (!Array.isArray(labels) || labels.length !== batch.length) throw new Error('印の数が合わない');
  if (variant === 1) labels = labels.map((l) => VARIANT_WORD[l] ?? l).reverse();
  return labels;
}

const fd = fs.openSync(OUT, 'a');
const started = Date.now();
let n = 0;
let disagree = 0;
async function tryLabel(batch, variant) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await labelBatch(batch, variant);
    } catch (e) {
      console.warn(`やり直し(${e.message})`);
    }
  }
  return null;
}
for (let i = 0; i < todo.length; i += BATCH) {
  const batch = todo.slice(i, i + BATCH);
  const labels = await tryLabel(batch, 0);
  const second = labels && (await tryLabel(batch, 1));
  if (!labels || !second) continue;
  for (let k = 0; k < batch.length; k += 1) {
    if (!['positive', 'negative', 'neutral'].includes(labels[k])) continue;
    if (labels[k] !== second[k]) {
      disagree += 1;
      continue;
    }
    fs.writeSync(fd, `${JSON.stringify({ text: batch[k], label: labels[k] })}\n`);
    n += 1;
  }
  if ((i / BATCH) % 20 === 0) {
    const rate = n / ((Date.now() - started) / 1000);
    console.log(`${n} 件(${rate.toFixed(2)} 件/秒・答えがそろわず捨てた ${disagree} 件)`);
  }
}
fs.closeSync(fd);
console.log(`この回で ${n} 件に印を付けました(そろわず捨てた ${disagree} 件): ${OUT}`);
