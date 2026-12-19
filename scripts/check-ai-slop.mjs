/**
 * AI っぽいコード(docs/policies/NO-AI-SLOP.md の「機械で見る項目」)が増えていないか。
 * 既存の数は scripts/ai-slop-baseline.json。ファイル×項目の数が増えたら赤、減ったら baseline を下げるよう促す。
 *
 *   node scripts/check-ai-slop.mjs                  # 判定
 *   node scripts/check-ai-slop.mjs --list <項目ID>  # その項目の場所を全部出す
 *   node scripts/check-ai-slop.mjs --write-baseline # 直したあと baseline を下げる
 *   node scripts/check-ai-slop.mjs --selftest
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SLOP_RULES, countSlop } from './lib/ai-slop-rules.mjs';
import { isDistGenerated } from './lib/dist-generated-files.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const BASE_PATH = resolve(ROOT, 'scripts/ai-slop-baseline.json');
const SCOPE = ['extension', 'extension-youtube/src', 'src', 'app', 'tsuioku-no-kirameki'];
const SKIP = /\/dist\/|__snapshots__|fixtures|\.test\.|\.spec\.|\.d\.ts$/;

function targetFiles() {
  return execFileSync('git', ['ls-files', ...SCOPE], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    .filter((f) => /\.(css|html|js|mjs|ts)$/.test(f) && !SKIP.test(f) && !isDistGenerated(f) && existsSync(resolve(ROOT, f)));
}

function scan() {
  /** @type {Record<string, Record<string, number>>} */
  const counts = {};
  for (const file of targetFiles()) {
    const found = countSlop(readFileSync(resolve(ROOT, file), 'utf8'));
    if (Object.keys(found).length) counts[file] = found;
  }
  return counts;
}

function selftest() {
  const bad = countSlop([
    '.a{background:rgba(0, 0, 0, 0.5);transition:opacity 0.31s}',
    '@media (max-width: 600px){.b{transform:scale(1.078)}}',
    '<div role="dialog" aria-modal="true"></div><button role="button">x</button>',
    '<nav aria-label="メインナビゲーション"></nav>',
    "if (typeof ResizeObserver === 'undefined') return;"
  ].join('\n'));
  const good = countSlop([
    '.a{background:rgb(0 0 0 / 50%);transition:opacity 0.3s, transform 150ms}',
    '@media (width <= 600px){.b{transform:scale(1.1)}}',
    '<dialog></dialog><nav aria-label="目次"></nav><ol data-x-role="list"></ol>',
    "if (typeof ResizeObserver === 'undefined') return; // slop-ok: vitest に無い"
  ].join('\n'));
  const want = SLOP_RULES.map((r) => r.id);
  const ok = want.every((id) => bad[id] > 0) && Object.keys(good).length === 0;
  console.log(ok ? 'ai-slop selftest OK' : 'ai-slop selftest FAILED');
  if (!ok) console.error({ bad, good });
  process.exit(ok ? 0 : 1);
}

if (process.argv.includes('--selftest')) selftest();

const listAt = process.argv.indexOf('--list');
if (listAt > 0) {
  const id = process.argv[listAt + 1];
  const rule = SLOP_RULES.find((r) => r.id === id);
  if (!rule) {
    console.error(`項目ID: ${SLOP_RULES.map((r) => r.id).join(', ')}`);
    process.exit(1);
  }
  for (const file of targetFiles()) {
    const text = readFileSync(resolve(ROOT, file), 'utf8');
    text.split('\n').forEach((line, i) => {
      if (!line.includes('slop-ok:') && rule.test(line)) console.log(`${file}:${i + 1}: ${line.trim().slice(0, 140)}`);
    });
  }
  process.exit(0);
}

const current = scan();
if (process.argv.includes('--write-baseline')) {
  writeFileSync(BASE_PATH, `${JSON.stringify(current, null, 2)}\n`);
  console.log('baseline を書きました');
  process.exit(0);
}

/** @type {Record<string, Record<string, number>>} */
const baseline = JSON.parse(readFileSync(BASE_PATH, 'utf8'));
const worse = [];
let fewer = 0;
for (const file of new Set([...Object.keys(current), ...Object.keys(baseline)])) {
  for (const rule of SLOP_RULES) {
    const now = current[file]?.[rule.id] || 0;
    const was = baseline[file]?.[rule.id] || 0;
    if (now > was) worse.push(`  +${now - was} ${file} ${rule.label}`);
    if (now < was) fewer += was - now;
  }
}
const total = (obj) => Object.values(obj).reduce((s, r) => s + Object.values(r).reduce((a, b) => a + b, 0), 0);
if (worse.length) {
  console.error('AI っぽい書き方が増えています(docs/policies/NO-AI-SLOP.md)。場所は --list <項目ID> で見られます。');
  console.error(worse.join('\n'));
  console.error('理由があって残すときは、その行に `slop-ok: 理由` を書く。');
  process.exit(1);
}
const hint = fewer ? `・${fewer} 件減った → node scripts/check-ai-slop.mjs --write-baseline で下げる` : '';
console.log(`ai-slop OK(baseline ${total(baseline)} / 今 ${total(current)}${hint})`);
