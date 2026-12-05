/**
 * release-from-pending.mjs — .pending-changelog/ のメモを集めて、次の 0.1.N を 1 回だけ付ける。
 *
 * 呼び手: .github/workflows/release-on-master.yml（master への push のあと）。手で走らせてもよい。
 * 純関数は src/lib/pendingChangelog.js。ここはファイルの読み書きと既存スクリプトの呼び出しだけ。
 *
 * 手順:
 *   1. メモを読む。1 件も無ければ何もせず終わる（版上げコミット自身で再び動いても空振りする＝二重の版上げ防止）
 *   2. メモを検査してまとめる（1 件でも不合格なら何も書かずに exit 1）
 *   3. package / manifest / changelog / LP を書き換える
 *   4. split-changelog.mjs で 20 版を超えた分を changelog-archive.js へ移す（LP の changelog.html は build が全履歴で作り直す）
 *   5. 使ったメモを片づける（中身は changelog に移ったので、git の履歴にも残る）。git の索引からも外す（tree-map が索引を見るため）
 *
 * 使い方:
 *   node scripts/release-from-pending.mjs            書き換える。最後の行に RELEASED=<版> を出す
 *   node scripts/release-from-pending.mjs --dry-run  書かずに、付く版と中身を見るだけ
 *   node scripts/release-from-pending.mjs --root <dir>  別のディレクトリで（テスト用）
 *
 * 終了コード: 0 = 版を付けた / メモが無かった（RELEASED= は出さない）、1 = メモが不合格・書き換えに失敗
 */
import { readFileSync, writeFileSync, readdirSync, existsSync, unlinkSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PENDING_DIR,
  isPendingNoteFileName,
  combinePendingNotes,
  nextVersion,
  jstDate,
  applyVersionJson,
  insertChangelogEntry,
  updateLpIndex
} from '../src/lib/pendingChangelog.js';

const argv = process.argv.slice(2);
const DRY = argv.includes('--dry-run');
const rootArg = argv.indexOf('--root');
const ROOT = rootArg >= 0 ? resolve(argv[rootArg + 1]) : resolve(dirname(fileURLToPath(import.meta.url)), '..');

const P = {
  pkg: join(ROOT, 'package.json'),
  manifest: join(ROOT, 'extension/manifest.json'),
  changelog: join(ROOT, 'src/lib/changelog.js'),
  lp: join(ROOT, 'tsuioku-no-kirameki/index.html'),
  pending: join(ROOT, PENDING_DIR)
};

const read = (p) => readFileSync(p, 'utf8');

const names = existsSync(P.pending) ? readdirSync(P.pending).filter(isPendingNoteFileName) : [];
if (names.length === 0) {
  console.log(`[release] ${PENDING_DIR}/ にメモが無い。版は上げない`);
  process.exit(0);
}

const { entry, used, violations } = combinePendingNotes(names.map((name) => ({ name, text: read(join(P.pending, name)) })));
if (!entry || violations.length) {
  console.error('[release] メモが不合格。何も書かない:');
  for (const v of violations) console.error(`  - ${v}`);
  process.exit(1);
}

const current = JSON.parse(read(P.pkg)).version;
const version = nextVersion(current);
const full = { version, date: jstDate(), ...entry };
console.log(`[release] ${current} → ${version}（メモ ${used.length} 件: ${used.join(', ')}）`);
console.log(`[release] 一言: ${entry.summary}`);
for (const it of entry.items) console.log(`[release]   - ${it}`);
if (DRY) {
  console.log('[release] --dry-run なので書かない');
  process.exit(0);
}

writeFileSync(P.pkg, applyVersionJson(read(P.pkg), version));
writeFileSync(P.manifest, applyVersionJson(read(P.manifest), version));
writeFileSync(P.changelog, insertChangelogEntry(read(P.changelog), full));
writeFileSync(P.lp, updateLpIndex(read(P.lp), full));

const split = spawnSync(process.execPath, [join(ROOT, 'scripts/split-changelog.mjs')], { cwd: ROOT, stdio: 'inherit' });
if (split.status !== 0) {
  console.error('[release] split-changelog.mjs が失敗した');
  process.exit(1);
}

for (const name of used) unlinkSync(join(P.pending, name));

// ★片づけた削除を git の索引にも載せる（2026-12-05・自動リリースが 12/4 から 8 回連続で止まった真因）。
//   tree-map は `git ls-files`（索引）からつくるので、ファイルを消しただけだと地図にメモが残ったまま。
//   後の `git add -A` で索引から消えた瞬間に地図が古くなり、pre-commit の tree-map ゲートが止める。
//   ここで索引も消しておけば、この後の build / tree-map / verify がコミットと同じ中身を見る。
//   ROOT が git のトップのときだけ（--root のテスト用写しなど、git でない場所では何もしない）。
const top = spawnSync('git', ['rev-parse', '--show-toplevel'], { cwd: ROOT, encoding: 'utf8' });
if (top.status === 0 && resolve(top.stdout.trim()) === ROOT) {
  const rels = used.map((name) => `${PENDING_DIR}/${name}`);
  const rm = spawnSync('git', ['rm', '--cached', '--quiet', '--ignore-unmatch', '--', ...rels], { cwd: ROOT, stdio: 'inherit' });
  if (rm.status !== 0) {
    console.error('[release] 片づけたメモを git の索引から外せなかった');
    process.exit(1);
  }
}
console.log(`RELEASED=${version}`);
