// update-ext.test.js — ローカルGit originだけを使い、最新取得→隔離ビルド→配布を通す。
import { it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { updateOnce } from './update-ext.mjs';
import { copyExtension, isolatedGitEnvironment } from './copy-ext.mjs';
import { readFollowTarget, pinFollowTarget, resumeFollowTarget, followFile } from './lib/follow-target.mjs';

const roots = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
const git = (cwd, ...args) => execFileSync('git', ['-c', 'tag.gpgsign=false', ...args], { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env: isolatedGitEnvironment() }).trim();
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'kirameki-update-test-')); roots.push(root);
  const repository = join(root, 'repo'); mkdirSync(repository);
  git(repository, 'init', '-b', 'master');
  git(repository, 'config', 'user.name', 'Update Test');
  git(repository, 'config', 'user.email', 'test@example.invalid');
  mkdirSync(join(repository, 'extension/dist'), { recursive: true });
  mkdirSync(join(repository, 'scripts'));
  mkdirSync(join(repository, 'node_modules'));
  writeFileSync(join(repository, '.gitignore'), 'node_modules/\n');
  writeFileSync(join(repository, 'node_modules/keep'), 'shared-dependencies');
  writeFileSync(join(repository, 'package-lock.json'), '{"lockfileVersion":3}');
  writeFileSync(join(repository, 'extension/manifest.json'), JSON.stringify({ version: '0.1.2284', key: 'public-key' }));
  writeFileSync(join(repository, 'extension/dist/popup.js'), 'old-build');
  writeFileSync(join(repository, 'scripts/build.mjs'), "import{writeFileSync}from'node:fs';writeFileSync('extension/dist/popup.js','new-isolated-build');if(process.env.KIRAMEKI_TEST_SETTING)writeFileSync('extension/dist/env-proof',process.env.KIRAMEKI_TEST_SETTING);");
  git(repository, 'add', '.'); git(repository, 'commit', '-m', 'fixture');
  const revision = git(repository, 'rev-parse', 'HEAD');
  const origin = join(root, 'origin.git'); git(root, 'clone', '--bare', repository, origin);
  git(repository, 'remote', 'add', 'origin', origin);
  // 元の作業フォルダは意図的にdirty。updaterはここをcheckout/buildしない。
  writeFileSync(join(repository, 'extension/dist/popup.js'), 'keep-dirty-build');
  const destination = join(root, 'installed'); mkdirSync(destination);
  writeFileSync(join(destination, 'manifest.json'), JSON.stringify({ version: '0.1.2262', key: 'public-key' }));
  const fresh = (checkout) => expect(readFileSync(join(checkout, 'extension/dist/popup.js'), 'utf8')).toBe('new-isolated-build');
  const deploy = (args) => copyExtension({ ...args, isBrowserRunning: () => false });
  return { repository, destination, checkClosed: () => {}, fresh, deploy, root, revision };
}

it('最新originを隔離ビルド・配布し、元branch/dirty内容/共有依存を保持する', async () => {
  const f = fixture(); const before = git(f.repository, 'status', '--porcelain');
  const result = await updateOnce(f);
  expect(result.action).toBe('copied');
  expect(result.revision).toBe(f.revision);
  expect(readFileSync(join(f.destination, 'dist/popup.js'), 'utf8')).toBe('new-isolated-build');
  expect(git(f.repository, 'status', '--porcelain')).toBe(before);
  expect(git(f.repository, 'branch', '--show-current')).toBe('master');
  expect(readFileSync(join(f.repository, 'node_modules/keep'), 'utf8')).toBe('shared-dependencies');
  expect(git(f.repository, 'worktree', 'list', '--porcelain').match(/^worktree /gm)).toHaveLength(1);
  expect(readdirSync(f.root).sort()).toEqual(['installed', 'origin.git', 'repo']);
}, 60000);

it('--require-closed で使用中ならネットワーク取得すら始めない', async () => {
  let executed = false;
  await expect(updateOnce({ destination: 'unused', requireClosed: true, checkClosed: () => { throw new Error('busy'); }, execute: () => { executed = true; } })).rejects.toThrow('busy');
  expect(executed).toBe(false);
});

it('ビルドの鮮度が赤なら配布せず一時worktreeを片付ける', async () => {
  const f = fixture();
  await expect(updateOnce({ ...f, fresh: () => { throw new Error('stale'); } })).rejects.toThrow('stale');
  expect(JSON.parse(readFileSync(join(f.destination, 'manifest.json'))).version).toBe('0.1.2262');
  expect(existsSync(join(f.repository, 'node_modules/keep'))).toBe(true);
  expect(git(f.repository, 'worktree', 'list', '--porcelain').match(/^worktree /gm)).toHaveLength(1);
}, 60000);

it('同版・新しい配布先には再ビルドも上書きもしない', async () => {
  const f = fixture(); writeFileSync(join(f.destination, 'manifest.json'), JSON.stringify({ version: '0.1.2284', key: 'public-key' }));
  const result = await updateOnce({ ...f, fresh: () => { throw new Error('must not build'); } });
  expect(result.action).toBe('not-newer');
  expect(result.runtime).toContain('未確認');
}, 60000);

it('配布先省略は停止する', async () => {
  await expect(updateOnce({})).rejects.toThrow('--dest');
});

it('ビルド中にmasterが進んでも、組み上がった版を配る', async () => {
  const f = fixture(); let advanced = '';
  const execute = (command, args, cwd, capture = false) => {
    const out = execFileSync(command, args, { cwd, encoding: 'utf8', stdio: capture ? 'pipe' : ['ignore', 'pipe', 'pipe'], env: isolatedGitEnvironment() }).trim();
    if (args[0].endsWith?.('build.mjs')) {
      const git = (...a) => execFileSync('git', a, { cwd: f.repository, encoding: 'utf8', env: isolatedGitEnvironment() }).trim();
      git('-c', 'user.name=t', '-c', 'user.email=t@example.test', 'commit', '--allow-empty', '-m', 'next');
      git('push', 'origin', 'HEAD:refs/heads/master');
      advanced = git('rev-parse', 'HEAD');
    }
    return out;
  };
  const result = await updateOnce({ ...f, execute });
  expect(advanced).toMatch(/^[a-f0-9]{40}$/);
  expect(result.revision).not.toBe(advanced);
  expect(JSON.parse(readFileSync(join(f.destination, 'manifest.json'))).version).not.toBe('0.1.2262');
}, 60000);

it('ビルド中にブラウザが起動したら旧版のまま保留する', async () => {
  const f = fixture(); let checks = 0;
  await expect(updateOnce({ ...f, checkClosed: () => { if (++checks > 1) throw new Error('busy after build'); } })).rejects.toThrow('busy after build');
  expect(JSON.parse(readFileSync(join(f.destination, 'manifest.json'))).version).toBe('0.1.2262');
}, 60000);

it('lockfileの異なる依存を使って配布しない', async () => {
  const f = fixture(); writeFileSync(join(f.repository, 'package-lock.json'), 'changed locally');
  await expect(updateOnce(f)).rejects.toThrow('lockfileが変わりました');
  expect(JSON.parse(readFileSync(join(f.destination, 'manifest.json'))).version).toBe('0.1.2262');
}, 60000);

it('既存.envを子ビルド環境へ継承し、秘密ファイルを配布しない', async () => {
  const f = fixture();
  writeFileSync(join(f.repository, '.env'), 'KIRAMEKI_TEST_SETTING=test-local-setting');
  await updateOnce(f);
  expect(readFileSync(join(f.destination, 'dist/env-proof'), 'utf8')).toBe('test-local-setting');
  expect(existsSync(join(f.destination, '.env'))).toBe(false);
  expect(process.env.KIRAMEKI_TEST_SETTING).toBeUndefined();
}, 60000);


it('Git hookの環境を継承しても元リポの設定・履歴を変更しない', async () => {
  const f = fixture();
  const vars = { GIT_DIR: join(f.repository, '.git'), GIT_WORK_TREE: f.repository,
    GIT_INDEX_FILE: join(f.repository, '.git/index'), GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'core.bare', GIT_CONFIG_VALUE_0: 'true' };
  const saved = Object.fromEntries(Object.keys(vars).map((key) => [key, process.env[key]]));
  Object.assign(process.env, vars);
  try {
    expect((await updateOnce(f)).action).toBe('copied');
    expect(git(f.repository, 'rev-parse', 'HEAD')).toBe(f.revision);
    expect(git(f.repository, 'config', 'core.bare')).toBe('false');
    expect(git(f.repository, 'config', 'user.name')).toBe('Update Test');
    expect(readFileSync(join(f.repository, 'extension/dist/popup.js'), 'utf8')).toBe('keep-dirty-build');
    expect(process.env.GIT_DIR).toBe(vars.GIT_DIR);
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key]; else process.env[key] = value;
    }
  }
}, 60000);

it('追従先を known-good のタグに固定すると古い版へ戻し、固定を外すと最新へ進む', async () => {
  const f = fixture();
  // origin に 0.1.2284 の印を付けてから master を 0.1.2290 へ進め、配布先は 0.1.2290 にしておく。
  git(f.repository, 'stash');
  git(f.repository, 'tag', 'known-good/0.1.2284'); git(f.repository, 'push', 'origin', 'known-good/0.1.2284');
  writeFileSync(join(f.repository, 'extension/manifest.json'), JSON.stringify({ version: '0.1.2290', key: 'public-key' }));
  git(f.repository, 'commit', '-am', 'newer'); git(f.repository, 'push', 'origin', 'master');
  expect((await updateOnce(f)).version).toBe('0.1.2290');

  // 固定なしでは古い版を置けない(手で古いフォルダを配っても拒否)。
  const old = join(f.root, 'old'); mkdirSync(old);
  writeFileSync(join(old, 'manifest.json'), JSON.stringify({ version: '0.1.2284', key: 'public-key' }));
  expect(() => f.deploy({ source: old, destination: f.destination })).toThrow(/古い版への上書きは禁止/);

  pinFollowTarget(f.destination, 'known-good/0.1.2284', '0.1.2290 で札が全員に付いた');
  const back = await updateOnce(f);
  expect(back).toMatchObject({ action: 'copied', version: '0.1.2284', revertedFrom: '0.1.2290', follow: 'known-good/0.1.2284' });
  expect(JSON.parse(readFileSync(join(f.destination, 'revert-to.json'), 'utf8')).version).toBe('0.1.2284');
  // 固定中は最新へ進めない。
  expect((await updateOnce(f)).action).toBe('pinned');
  expect(JSON.parse(readFileSync(join(f.destination, 'manifest.json'), 'utf8')).version).toBe('0.1.2284');

  resumeFollowTarget(f.destination);
  const forward = await updateOnce(f);
  expect(forward).toMatchObject({ action: 'copied', version: '0.1.2290' });
  expect(existsSync(join(f.destination, 'revert-to.json'))).toBe(false);
}, 60000);

it('追従先は known-good のタグにしか固定できず、理由が要る。壊れた設定では止まる', () => {
  const f = fixture();
  expect(readFollowTarget(f.destination)).toEqual({ ref: 'master' });
  expect(() => pinFollowTarget(f.destination, 'some-branch', '理由')).toThrow(/known-good/);
  expect(() => pinFollowTarget(f.destination, 'known-good/0.1.2284', ' ')).toThrow(/理由/);
  writeFileSync(followFile(f.destination), '{broken');
  expect(() => readFollowTarget(f.destination)).toThrow(/読めません/);
});
