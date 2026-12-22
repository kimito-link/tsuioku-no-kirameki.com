/** auto-pull-ext.mjs — Chrome がこのリポの extension/ を直接読んでいる PC(ノートPC)で、追憶を自動で新しくする。
 *
 *  会社PCの update-ext.mjs --watch(隔離ビルド→別フォルダへ配布)と違い、ビルドも node_modules も要らない。
 *  版上げ bot が dist まで作り終えたコミットまで git で早送りするだけ。読み直しは拡張の自己更新がやる。
 *
 *  node scripts/auto-pull-ext.mjs             … 1回だけ確かめて、新しい版があれば取り込む
 *  node scripts/auto-pull-ext.mjs --install   … 10分おきに動くタスクを Windows に登録する(管理者権限は不要)
 *  node scripts/auto-pull-ext.mjs --uninstall … 登録を外す
 */
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { compareVersions, isolatedGitEnvironment } from './copy-ext.mjs';
import { isBotGenerated } from './lib/bot-generated-files.mjs';
import { isDistGenerated, isSwStampOnlyDiff, SW_STAMP_FILE } from './lib/dist-generated-files.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TASK_NAME = 'kirameki-auto-pull';
const MANIFEST = 'extension/manifest.json';

function gitIn(cwd) {
  // 裏で動くので、認証や再試行の問いかけで止まらせない。
  const env = { ...isolatedGitEnvironment(), GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', GIT_ASK_YESNO: 'false' };
  return (args, input) => {
    const r = spawnSync('git', args, { cwd, encoding: 'utf8', input, windowsHide: true, env, maxBuffer: 64 * 1024 * 1024, timeout: 5 * 60_000 });
    if (r.status !== 0) throw new Error(`git ${args[0]}: ${String(r.stderr || r.error?.message || '').trim()}`);
    return r.stdout;
  };
}
const paths = (z) => z.split('\0').filter(Boolean);

export function pullOnce({ repository = root, git = gitIn(repository) } = {}) {
  const branch = git(['branch', '--show-current']).trim();
  if (branch !== 'master') return { action: 'skipped', reason: `ブランチが ${branch || '(なし)'} です。master のときだけ取り込みます。` };

  git(['fetch', '--no-tags', 'origin', '+refs/heads/master:refs/remotes/origin/master']);
  // master の先頭は「ソースは新しいが dist は前の版」のことがある。版を上げたコミットなら必ずそろっている。
  const target = git(['log', '-1', '--format=%H', 'origin/master', '--', MANIFEST]).trim();
  const version = JSON.parse(git(['show', `${target}:${MANIFEST}`])).version;
  const installed = JSON.parse(readFileSync(join(repository, MANIFEST), 'utf8')).version;
  if (compareVersions(version, installed) <= 0) return { action: 'latest', version: installed };

  if (git(['merge-base', 'HEAD', target]).trim() !== git(['rev-parse', 'HEAD']).trim()) {
    return { action: 'skipped', version: installed, reason: 'master に手元だけのコミットがあります。' };
  }

  const changed = new Set(paths(git(['diff', '--name-only', '--no-renames', '-z', 'HEAD', target])));
  const touched = () => new Set([
    ...paths(git(['diff', '--name-only', '--no-renames', '-z', 'HEAD'])),
    ...paths(git(['ls-files', '--others', '-z'])),
  ].filter((p) => changed.has(p)));

  const before = [...touched()];
  // 手元でビルドすると書き換わる生成物だけは退避(git stash)して取り込む。
  const lf = (text) => text.replaceAll('\r\n', '\n');
  const isBuildOutput = (p) => isDistGenerated(p) || isBotGenerated(p) || (p === SW_STAMP_FILE && existsSync(join(repository, p))
    && isSwStampOnlyDiff(lf(git(['show', `HEAD:${p}`])), lf(readFileSync(join(repository, p), 'utf8'))));
  const mine = before.filter((p) => !isBuildOutput(p));
  if (mine.length) return { action: 'skipped', version: installed, reason: `手元の変更とぶつかります: ${mine.slice(0, 5).join(', ')}` };
  if (before.length) {
    git(['stash', 'push', '--all', '-m', `kirameki-auto-pull ${installed}`, '--pathspec-from-file=-', '--pathspec-file-nul'], before.join('\0'));
  }

  try {
    git(['merge', '--ff-only', target]);
  } catch (e) {
    // Chrome がファイルを掴んでいて途中で止まると、書きかけが次回の取り込みを塞ぐ。
    // ここまでで変更が無いと確かめた対象だけを元の版へ戻し、次回やり直す。
    if (git(['rev-parse', 'HEAD']).trim() !== target) {
      const old = new Set(paths(git(['ls-tree', '-r', '--name-only', '-z', 'HEAD'])));
      for (const p of touched()) if (!old.has(p)) rmSync(join(repository, p), { force: true });
      git(['restore', '--source=HEAD', '--staged', '--worktree', '--pathspec-from-file=-', '--pathspec-file-nul'], [...changed].filter((p) => old.has(p)).join('\0'));
    }
    throw e;
  }
  return { action: 'updated', from: installed, version, ...(before.length ? { stashed: before.length } : {}) };
}

/** PowerShell の単一引用符文字列 */
const quote = (s) => `'${String(s).replaceAll("'", "''")}'`;

export function installCommand({ node = process.execPath, repository = root } = {}) {
  const script = join(repository, 'scripts', 'auto-pull-ext.mjs');
  // conhost --headless: 10分ごとに黒い窓を出さない。
  // StartWhenAvailable: 電源を切っていた・スリープしていた間の回を、次に使うときすぐ動かす。
  return [
    "$ErrorActionPreference = 'Stop'",
    `$action = New-ScheduledTaskAction -Execute 'conhost.exe' -Argument ${quote(`--headless "${node}" "${script}"`)} -WorkingDirectory ${quote(repository)}`,
    '$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date) -RepetitionInterval (New-TimeSpan -Minutes 10)',
    '$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 15)',
    `Register-ScheduledTask -TaskName '${TASK_NAME}' -Action $action -Trigger $trigger -Settings $settings -Force | Out-Null`,
  ].join('\n');
}

function powershell(command) {
  if (process.platform !== 'win32') throw new Error('タスクの登録は Windows だけです。');
  const r = spawnSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], { stdio: 'inherit', windowsHide: true });
  if (r.status !== 0) throw new Error(`PowerShell に失敗しました(exit=${r.status})`);
}

// %LOCALAPPDATA% はアプリの中から動かすと別の場所に書かれ、記録が2つに分かれるので使わない。
const LOG = join(root, '.artifacts', 'auto-pull-ext.log');
function log(line) {
  mkdirSync(dirname(LOG), { recursive: true });
  if (existsSync(LOG) && statSync(LOG).size > 200_000) writeFileSync(LOG, readFileSync(LOG, 'utf8').slice(-50_000));
  appendFileSync(LOG, `${new Date().toISOString()} ${line}\n`);
  console.log(line);
}

function main() {
  const [arg] = process.argv.slice(2);
  if (arg === '--uninstall') {
    powershell(`Unregister-ScheduledTask -TaskName '${TASK_NAME}' -Confirm:$false`);
    console.log('自動更新を止めました。');
    return;
  }
  if (arg && arg !== '--install') throw new Error('使い方: node scripts/auto-pull-ext.mjs [--install | --uninstall]');
  if (arg === '--install') {
    powershell(installCommand());
    console.log(`自動更新を登録しました(10分おき)。記録: ${LOG}`);
  }
  try {
    log(JSON.stringify(pullOnce()));
  } catch (e) {
    // ネットが無いときもここ。次の回でやり直す。
    log(`失敗: ${e.message}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
