// auto-pull-ext.test.js — ローカルの Git origin だけを使い、ノートPCの取り込みを通す。
import { it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { execFileSync } from 'node:child_process';
import { installCommand, pullOnce } from './auto-pull-ext.mjs';
import { isolatedGitEnvironment } from './copy-ext.mjs';

const roots = [];
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }); });
const git = (cwd, ...args) => execFileSync('git', ['-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgsign=false', ...args], { cwd, encoding: 'utf8', stdio: 'pipe', env: isolatedGitEnvironment() }).trim();
const write = (base, files) => {
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(dirname(join(base, name)), { recursive: true });
    writeFileSync(join(base, name), text);
  }
};
const read = (base, name) => readFileSync(join(base, name), 'utf8');
const manifest = (version) => JSON.stringify({ version });

function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'kirameki-auto-pull-')); roots.push(root);
  const dev = join(root, 'dev'); mkdirSync(dev);
  const push = (message, files) => {
    write(dev, files);
    git(dev, 'add', '-A'); git(dev, 'commit', '-m', message); git(dev, 'push', 'origin', 'master');
  };
  git(root, 'init', '--bare', '-b', 'master', 'origin.git');
  git(dev, 'init', '-b', 'master');
  git(dev, 'remote', 'add', 'origin', join(root, 'origin.git'));
  push('0.1.1', { 'extension/manifest.json': manifest('0.1.1'), 'extension/dist/a.js': 'a1', 'app/dist/a.js': 'a1', 'src/a.js': 's1', 'README.md': 'r1' });
  git(root, 'clone', join(root, 'origin.git'), 'note');
  const repository = join(root, 'note');
  git(repository, 'config', 'user.name', 'Test'); git(repository, 'config', 'user.email', 'test@example.invalid');
  const release = () => push('0.1.2', { 'extension/manifest.json': manifest('0.1.2'), 'extension/dist/a.js': 'a2', 'extension/dist/new.js': 'n2', 'app/dist/a.js': 'a2', 'src/a.js': 's2' });
  return { root, repository, push, release };
}

it('版が上がったコミットまで進み、dist ができていない先頭は取り込まない', () => {
  const f = fixture(); f.release();
  f.push('次の版の作業', { 'src/a.js': 's3' });
  expect(pullOnce(f)).toEqual({ action: 'updated', from: '0.1.1', version: '0.1.2' });
  expect(read(f.repository, 'extension/dist/a.js')).toBe('a2');
  expect(read(f.repository, 'src/a.js')).toBe('s2');
  expect(pullOnce(f)).toEqual({ action: 'latest', version: '0.1.2' });
});

it('手元でビルドした dist は退避して取り込み、退避は消さない', () => {
  const f = fixture(); f.release();
  write(f.repository, { 'extension/dist/a.js': '手元のビルド', 'extension/dist/new.js': '手元だけ', 'README.md': '書きかけ' });
  expect(pullOnce(f)).toMatchObject({ action: 'updated', version: '0.1.2', stashed: 2 });
  expect(read(f.repository, 'extension/dist/new.js')).toBe('n2');
  expect(read(f.repository, 'README.md')).toBe('書きかけ');
  expect(git(f.repository, 'show', 'stash@{0}:extension/dist/a.js')).toBe('手元のビルド');
  expect(git(f.repository, 'show', 'stash@{0}^3:extension/dist/new.js')).toBe('手元だけ');
});

it('ビルドが書き換える指紋は退避し、background.js に手の変更があれば止まる', () => {
  const f = fixture();
  const sw = (stamp, body = 'body') => `head\n// nls-sw-fingerprint: ${stamp}\n${body}\n`;
  f.push('指紋', { 'extension/background.js': sw('aaa'), '.dist-fingerprint.json': '1' });
  git(f.repository, 'pull');
  f.push('0.1.2', { 'extension/manifest.json': manifest('0.1.2'), 'extension/background.js': sw('bbb'), '.dist-fingerprint.json': '2' });
  write(f.repository, { 'extension/background.js': sw('ccc', '手の変更'), '.dist-fingerprint.json': '3' });
  expect(pullOnce(f).action).toBe('skipped');
  write(f.repository, { 'extension/background.js': sw('ccc') });
  expect(pullOnce(f)).toMatchObject({ action: 'updated', stashed: 2 });
  expect(read(f.repository, 'extension/background.js')).toBe(sw('bbb'));
});

it('dist 以外の手元の変更とぶつかるときは何も触らない', () => {
  const f = fixture(); f.release();
  write(f.repository, { 'src/a.js': '書きかけ', 'extension/dist/a.js': '手元のビルド' });
  expect(pullOnce(f)).toMatchObject({ action: 'skipped', version: '0.1.1' });
  expect(read(f.repository, 'src/a.js')).toBe('書きかけ');
  expect(read(f.repository, 'extension/dist/a.js')).toBe('手元のビルド');
  expect(git(f.repository, 'stash', 'list')).toBe('');
});

it('別ブランチや手元だけのコミットがあるときは進めない', () => {
  const f = fixture(); f.release();
  git(f.repository, 'switch', '-c', 'work');
  expect(pullOnce(f).action).toBe('skipped');
  git(f.repository, 'switch', 'master');
  write(f.repository, { 'README.md': 'local' }); git(f.repository, 'commit', '-am', 'local');
  expect(pullOnce(f).action).toBe('skipped');
  expect(read(f.repository, 'README.md')).toBe('local');
});

it('取り込みが途中で止まっても元の版へ戻し、次の回で取り込める', () => {
  const f = fixture(); f.release();
  write(f.repository, { 'README.md': '書きかけ' });
  const broken = (args, input) => {
    if (args[0] === 'merge') {
      write(f.repository, { 'extension/manifest.json': manifest('0.1.2'), 'extension/dist/new.js': 'n2' });
      throw new Error('unable to unlink');
    }
    return execFileSync('git', args, { cwd: f.repository, encoding: 'utf8', input, env: isolatedGitEnvironment() });
  };
  expect(() => pullOnce({ ...f, git: broken })).toThrow('unable to unlink');
  expect(read(f.repository, 'extension/manifest.json')).toBe(manifest('0.1.1'));
  expect(existsSync(join(f.repository, 'extension/dist/new.js'))).toBe(false);
  expect(read(f.repository, 'README.md')).toBe('書きかけ');
  expect(pullOnce(f)).toMatchObject({ action: 'updated', version: '0.1.2' });
});

it('ネットに出られないときは例外にして手元を変えない', () => {
  const f = fixture(); f.release();
  git(f.repository, 'remote', 'set-url', 'origin', join(f.root, 'missing.git'));
  expect(() => pullOnce(f)).toThrow('git fetch');
  expect(read(f.repository, 'extension/manifest.json')).toBe(manifest('0.1.1'));
});

it('登録の命令は、空白や引用符のある場所でも壊れず、スリープ後と電池でも動く', () => {
  const command = installCommand({ node: 'C:\\Program Files\\nodejs\\node.exe', repository: "C:\\it's here" });
  expect(command).toContain('"C:\\Program Files\\nodejs\\node.exe"');
  expect(command).toContain("C:\\it''s here");
  expect(command).toContain('-StartWhenAvailable -AllowStartIfOnBatteries');
});
