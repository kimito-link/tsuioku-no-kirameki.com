/** update-ext.mjs — 既存origin/masterを隔離ビルドし、配布先へ入れ替える任意起動のホスト側更新。
 *  ★2026-12-06: 既定は Chrome を開いたまま入れ替える(自己更新が2分以内に読み直す・copy-ext.mjs 冒頭)。閉じてから配るのは --require-closed。 */
import { readFileSync, writeFileSync, existsSync, mkdtempSync, symlinkSync, realpathSync, rmSync } from 'node:fs';
import { resolve, dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { parseEnv } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { readFollowTarget } from './lib/follow-target.mjs';
import { assertBrowserClosed, compareVersions, copyExtension, checkSourceFresh, isolatedGitEnvironment, runtimeNote, wantsRequireClosed } from './copy-ext.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
function run(command, args, cwd, capture = false, env = process.env) {
  const r = spawnSync(command, args, { cwd, encoding: 'utf8', stdio: capture ? 'pipe' : 'inherit', windowsHide: true, env: isolatedGitEnvironment(env) });
  if (r.status !== 0) throw new Error(`${command} ${args[0]} に失敗しました(exit=${r.status})`);
  return String(r.stdout || '').trim();
}

export async function updateOnce({ repository = root, destination, requireClosed = false, checkClosed = requireClosed ? assertBrowserClosed : () => {}, execute = run, deploy = copyExtension, fresh = checkSourceFresh, follow = readFollowTarget }) {
  if (!destination) throw new Error('配布先を --dest で明示してください。');
  destination = resolve(destination);
  checkClosed(); // 使用中はfetch/buildも始めない。次回に保留。
  // 追従先は設定1か所(普段 master・戻すときだけ known-good/<版> のタグ)。
  const target = follow(destination);
  const pinned = target.ref !== 'master';
  const remoteRef = pinned ? `refs/tags/${target.ref}` : 'refs/heads/master';
  const remoteHead = () => {
    const output = execute('git', ['ls-remote', '--exit-code', 'origin', remoteRef], repository, true);
    const match = output.split('\n').find((line) => line.endsWith(`\t${remoteRef}`) || line.endsWith(` ${remoteRef}`))?.match(/^([a-f0-9]{40,64})\s/);
    if (!match) throw new Error('取得コミットを確認できません。');
    return match[1];
  };
  const revision = remoteHead();
  // FETCH_HEADは他worktreeと共有されるので使わない。remoteで確認したSHAに固定する。
  execute('git', ['fetch', '--no-tags', '--no-write-fetch-head', 'origin', revision], repository);
  const latest = JSON.parse(execute('git', ['show', `${revision}:extension/manifest.json`], repository, true));
  if (!/^\d+(\.\d+){1,3}$/.test(latest.version || '') || typeof latest.key !== 'string' || !latest.key || latest.update_url) throw new Error('取得したmanifestは開発版ではありません。');
  if (pinned && latest.version !== target.version) throw new Error(`タグ ${target.ref} の中身は ${latest.version} です。固定先と版が合いません。`);
  if (existsSync(join(destination, 'manifest.json'))) {
    const installed = JSON.parse(readFileSync(join(destination, 'manifest.json'), 'utf8'));
    if (!/^\d+(\.\d+){1,3}$/.test(installed.version || '') || installed.key !== latest.key || installed.update_url) throw new Error('配布先のmanifest・公開鍵が一致しません。');
    if (pinned && compareVersions(latest.version, installed.version) === 0) {
      return { action: 'pinned', revision, follow: target.ref, diskVersion: installed.version, runtime: `${target.ref} に固定中。最新へは進めません。` };
    }
    if (!pinned && compareVersions(latest.version, installed.version) <= 0) {
      return { action: 'not-newer', revision, sourceVersion: latest.version, diskVersion: installed.version, runtime: '未確認。同版の再配布はしません。' };
    }
  }
  const scratch = mkdtempSync(join(tmpdir(), 'kirameki-update-'));
  const checkout = join(scratch, 'source');
  let added = false;
  try {
    execute('git', ['worktree', 'add', '--detach', checkout, revision], repository);
    added = true;
    // 新規レジストリ通信はしない。同じlockfileの既存依存だけを利用する。
    if (!readFileSync(join(repository, 'package-lock.json')).equals(readFileSync(join(checkout, 'package-lock.json')))) throw new Error('依存のlockfileが変わりました。元リポで依存を整えてから再試行してください。');
    symlinkSync(realpathSync(join(repository, 'node_modules')), join(checkout, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
    // .envは配布物にコピーせず子process環境だけへ継承する。既存環境変数が優先。
    const envFile = join(repository, '.env');
    const env = { ...(existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {}), ...process.env };
    execute(process.execPath, [join(checkout, 'scripts/build.mjs')], checkout, false, env);
    fresh(checkout);
    // fetch/buildの間にmasterが進んだら、その版を配らず次回やり直す。
    if (remoteHead() !== revision) throw new Error(pinned ? `ビルド中にタグ ${target.ref} が動きました。印は動かさない決まりです。確認してください。` : 'ビルド中にmasterが進みました。次回、最新版からやり直します。');
    checkClosed();
    // 固定中は「この版へ戻す」の印を入れる。動いている新しい版はこの印があるときだけ古い版へ読み直す(self-update.js)。
    if (pinned) writeFileSync(join(checkout, 'extension/revert-to.json'), `${JSON.stringify({ version: target.version, ref: target.ref })}\n`);
    const result = deploy({ source: join(checkout, 'extension'), destination, requireClosed, ...(pinned ? { revertTo: target.version } : {}) });
    return { ...result, revision, destination, ...(pinned ? { follow: target.ref } : {}), runtime: runtimeNote(result) };
  } finally {
    if (added) {
      // 自分で作ったjunctionだけを外す。共有node_modulesへ再帰削除しない。
      const link = join(checkout, 'node_modules');
      if (existsSync(link)) rmSync(link, { recursive: false });
      // 自分の一時ビルドだけを削除。force-pushとは無関係なworktree削除。
      execute('git', ['worktree', 'remove', '--force', checkout], repository);
    }
    rmSync(scratch, { recursive: true });
  }
}

async function main() {
  const args = process.argv.slice(2);
  const watch = args.includes('--watch');
  const at = args.indexOf('--dest');
  const destination = at >= 0 ? args[at + 1] : process.env.NL_EXT_DEST;
  const requireClosed = wantsRequireClosed(args);
  const known = new Set(['--watch', '--dest', '--require-closed']);
  if (!destination || destination.startsWith('--') || args.some((a, i) => !known.has(a) && i !== at + 1)) throw new Error('使い方: node scripts/update-ext.mjs --dest <同期外フォルダ> [--watch] [--require-closed]');
  do {
    try { console.log(JSON.stringify(await updateOnce({ destination, requireClosed }))); }
    catch (e) {
      console.error(e.message);
      if (!watch) { process.exitCode = e.code === 'BROWSER_BUSY' ? 2 : 1; return; }
    }
    if (watch) await delay(120_000);
  } while (watch);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
