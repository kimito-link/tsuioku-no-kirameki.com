#!/usr/bin/env node
/**
 * 先生役の印から「よく出る定型文の答え表」を作る(PC の中で動かす)。
 *
 * 入れるのは、多くの配信・多くの人が書いた短い文だけ。名前・URL・@ を含む文は入れない。
 * 鍵は読みをそろえた形(foldReading)。同じ鍵で印が割れたら、出た回数の多い印を採る。
 * 出力: src/lib/emotionAnswerTable.data.js(このスクリプトだけが書く)
 *
 *   node scripts/emotion-answer-table.mjs [--labels ...] [--texts ...] [--min-lives 20] [--min-users 20] [--max-len 20]
 */
import fs from 'node:fs';
import path from 'node:path';
import { foldReading } from '../src/lib/commentEmotionHeatmap.js';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : def;
};
const LABELS = path.resolve(opt('labels', '.artifacts/emotion-teacher/labels.jsonl'));
const TEXTS = path.resolve(opt('texts', '.artifacts/emotion-teacher/texts.jsonl'));
const OUT = path.resolve(opt('out', 'src/lib/emotionAnswerTable.data.js'));
const MIN_LIVES = Number(opt('min-lives', 20));
const MIN_USERS = Number(opt('min-users', 20));
const MAX_LEN = Number(opt('max-len', 20));

const readJsonl = (p) =>
  fs.readFileSync(p, 'utf8').split(/\r?\n/).filter(Boolean).map((l) => JSON.parse(l));
const info = new Map(readJsonl(TEXTS).map((r) => [r.text, r]));

// 人や場所を指しそうな文は入れない
const PERSONAL = /https?:|www\.|@|＠|さん|くん|ちゃん|様|氏|先生|\d{4,}/i;

const byKey = new Map();
let skipped = 0;
for (const r of readJsonl(LABELS)) {
  const i = info.get(r.text);
  if (!i || !['positive', 'negative', 'neutral'].includes(r.label)) continue;
  if ((i.lives ?? 0) < MIN_LIVES || (i.users ?? 0) < MIN_USERS || Array.from(r.text).length > MAX_LEN || PERSONAL.test(r.text)) {
    skipped += 1;
    continue;
  }
  const key = foldReading(r.text).trim();
  if (!key) continue;
  const votes = byKey.get(key) || { positive: 0, negative: 0, neutral: 0 };
  votes[r.label] += i.seen || 1;
  byKey.set(key, votes);
}

const lists = { positive: [], negative: [], neutral: [] };
for (const [key, v] of [...byKey.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1))) {
  const label = Object.entries(v).sort((a, b) => b[1] - a[1])[0][0];
  lists[label].push(key);
}

const asLiteral = (arr) => JSON.stringify(arr.join('\n'));
fs.writeFileSync(
  OUT,
  `/**
 * 【層】L0 判定層(純粋関数・I/O禁止)
 * 【この箱に入るもの】よく出る定型文の答え表(生成物)
 * 【この箱に入らないもの】fetch / storage / DOM / chrome.*
 * 【書けるstorageキー】なし
 * 【正本宣言】scripts/emotion-answer-table.mjs だけが書く(手で直さない)
 *
 * emotionAnswerTable.data.js — ${MIN_LIVES}配信以上・${MIN_USERS}人以上が書いた${MAX_LEN}文字以内の文だけ。鍵は foldReading。
 * 赤 ${lists.positive.length} / 青 ${lists.negative.length} / 灰 ${lists.neutral.length}
 */
export const ANSWER_TABLE_POSITIVE = ${asLiteral(lists.positive)};
export const ANSWER_TABLE_NEGATIVE = ${asLiteral(lists.negative)};
export const ANSWER_TABLE_NEUTRAL = ${asLiteral(lists.neutral)};
`,
);
console.log(
  `答え表: 赤 ${lists.positive.length}・青 ${lists.negative.length}・灰 ${lists.neutral.length}(条件に合わず外した ${skipped})→ ${OUT}`,
);
