// PR が版上げ bot の生成物(地図)を変えていないか確かめる。変えていたら赤。
// 正本と理由: scripts/lib/bot-generated-files.mjs
//
//   node scripts/check-bot-generated-not-in-pr.mjs --base origin/master   … PR の差分を見る(CI)
//   node scripts/check-bot-generated-not-in-pr.mjs --staged               … ステージを見て、あれば外す(pre-commit)
//   node scripts/check-bot-generated-not-in-pr.mjs --selftest
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { isBotGenerated } from './lib/bot-generated-files.mjs';

const args = process.argv.slice(2);
const git = (...a) => execFileSync('git', a, { encoding: 'utf8' });
const lines = (s) => s.split('\n').map((x) => x.trim()).filter(Boolean);

if (args.includes('--selftest')) {
  const ok = isBotGenerated('docs/code-tree.md') && isBotGenerated('docs/feature-map/impact-map.json')
    && isBotGenerated('./docs/repo-tree-map.html') && isBotGenerated('docs/layer-map.html') && !isBotGenerated('docs/MAP.md')
    && !isBotGenerated('scripts/repo-tree-map.mjs') && !isBotGenerated('docs/feature-map-notes.md');
  if (!ok) { console.error('[bot-generated] selftest 失敗'); process.exit(1); }
  console.log('[bot-generated] selftest ok');
  process.exit(0);
}

// 版上げ bot 自身のコミット・マージ中(master の生成物を取り込む途中)は対象外
const gitDir = git('rev-parse', '--git-dir').trim();
if (process.env.RELEASE_BOT === '1') process.exit(0);

if (args.includes('--staged')) {
  if (existsSync(join(gitDir, 'MERGE_HEAD'))) process.exit(0);
  // master と同じ中身へ戻すのは「持ち込み」ではないので通す(PR から生成物を外す直し方そのもの)
  const blob = (ref) => { try { return git('rev-parse', '--verify', '-q', ref).trim(); } catch { return ''; } };
  const hit = lines(git('diff', '--cached', '--name-only')).filter(isBotGenerated)
    .filter((f) => { const m = blob(`origin/master:${f}`); return !m || blob(`:${f}`) !== m; });
  if (!hit.length) process.exit(0);
  execFileSync('git', ['restore', '--staged', '--', ...hit]);
  console.log(`[bot-generated] 地図の生成物 ${hit.length} 件をコミットから外しました(master に入ったあと版上げ bot が作り直します):`);
  for (const h of hit) console.log(`  - ${h}`);
  process.exit(0);
}

const i = args.indexOf('--base');
const base = i >= 0 ? args[i + 1] : 'origin/master';
const head = process.env.GITHUB_HEAD_REF || '';
if (head.startsWith('release/')) process.exit(0);
const hit = lines(git('diff', '--name-only', `${base}...HEAD`)).filter(isBotGenerated);
if (hit.length) {
  console.error('[bot-generated] この PR が地図の生成物を変えています。PR では持たず、master に入ったあと版上げ bot が作り直します。');
  for (const h of hit) console.error(`  - ${h}`);
  console.error(`直し方: git checkout ${base} -- ${hit.join(' ')} && git commit`);
  process.exit(1);
}
console.log('[bot-generated] PR は地図の生成物を変えていません。');
