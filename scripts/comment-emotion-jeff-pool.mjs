/**
 * 開発側の評価だけ。製品には入れない。
 *
 * Jeff（mstrasser/jeff-base v1.4、重み Apache-2.0、コード MIT、Qwen3.5-0.8B）で
 * 自作の合成コメントを採点した記録を読む。Jeff のラベルは正解にしない。
 * 正解に残したのは、採点の前に固定した語幹規則が、正本か Jeff のどちらかと一致した食い違いだけ。
 * 正本は classifyCommentEmotion。迷惑の出力は正本に無いので、正本側は常に迷惑でない。
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { classifyCommentEmotion } from '../src/lib/commentEmotionHeatmap.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
export const jeffPoolPath = join(root, 'eval/comment-emotion/jeff-pool.json');

export function threeOfKind(kind) {
  if (kind === 'cheer' || kind === 'moved' || kind === 'wow' || kind === 'fun') return 'positive';
  if (kind === 'sad' || kind === 'harsh') return 'negative';
  return 'neutral';
}

export function canonicalOf(text) {
  return threeOfKind(classifyCommentEmotion(text).kind);
}

export function loadJeffPool() {
  return JSON.parse(readFileSync(jeffPoolPath, 'utf8'));
}

function pushProblem(problems, message) {
  if (problems.length < 12) problems.push(message);
}

export function checkJeffPool(doc, labelOf = canonicalOf) {
  const problems = [];
  const items = doc.items;
  if (!Array.isArray(items) || items.length < 2000) pushProblem(problems, 'pool');
  const seen = new Set();
  let emotionAgree = 0;
  let emotionDisagree = 0;
  let adoptedEmotion = 0;
  let grammarJeff = 0;
  let grammarCanon = 0;
  let unresolved = 0;
  let nuisanceJeffTrue = 0;
  let grammarNuisanceTrue = 0;
  for (const row of items || []) {
    if (seen.has(row.text)) pushProblem(problems, `dup ${row.text}`);
    seen.add(row.text);
    if (labelOf(row.text) !== row.canonical) pushProblem(problems, `canonical ${row.text}`);
    const g = row.grammarEmotion;
    if (row.jeffEmotion === row.canonical) {
      emotionAgree += 1;
      if (row.adoptedEmotion) pushProblem(problems, `agreed ${row.text}`);
    } else {
      emotionDisagree += 1;
      if (g !== row.canonical && g !== row.jeffEmotion) {
        unresolved += 1;
        if (row.adoptedEmotion) pushProblem(problems, `unresolved ${row.text}`);
      } else if (row.adoptedEmotion === 'jeff' && g === row.jeffEmotion) {
        adoptedEmotion += 1;
        grammarJeff += 1;
      } else if (row.adoptedEmotion === 'canonical' && g === row.canonical) {
        adoptedEmotion += 1;
        grammarCanon += 1;
      } else {
        pushProblem(problems, `side ${row.text}`);
      }
    }
    if (row.jeffNuisanceP >= 0.5) {
      nuisanceJeffTrue += 1;
      if (row.adoptedNuisance !== true) pushProblem(problems, `nuisance ${row.text}`);
      if (row.grammarNuisance === true) grammarNuisanceTrue += 1;
    } else if (row.adoptedNuisance) {
      pushProblem(problems, `nuisance-low ${row.text}`);
    }
  }
  const stats = {
    pool: items.length,
    emotionAgree,
    emotionDisagree,
    adoptedEmotion,
    unresolvedEmotion: unresolved,
    nuisanceJeffTrue,
    adoptedNuisance: nuisanceJeffTrue,
    grammarJeff,
    grammarCanon,
    grammarNuisanceTrue,
  };
  for (const key of ['pool', 'emotionAgree', 'emotionDisagree', 'adoptedEmotion', 'unresolvedEmotion', 'nuisanceJeffTrue', 'adoptedNuisance']) {
    if (doc.stats[key] !== stats[key]) pushProblem(problems, `stats ${key}`);
  }
  return { problems, stats };
}

const isDirect = process.argv[1] && process.argv[1].endsWith('comment-emotion-jeff-pool.mjs');
if (isDirect) {
  const { problems, stats } = checkJeffPool(loadJeffPool());
  console.log(JSON.stringify({ problems, stats }));
  if (problems.length) process.exit(1);
}
