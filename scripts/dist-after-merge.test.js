/**
 * dist-after-merge.test.js — PR で dist 再生成差分を持たず、必要に応じて build して検証できることを確かめる。
 */
import { describe, it, expect, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  isDistGenerated,
  isSwStampOnlyDiff,
  hasSwStampChanged
} from './lib/dist-generated-files.mjs';
import { ensureDistFresh } from './ensure-dist-fresh.mjs';
import { isolatedGitEnvironment } from './copy-ext.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CHECK_PR_SCRIPT = join(REPO, 'scripts', 'check-dist-not-in-pr.mjs');

/**
 * 検査スクリプトに渡す環境。CI の release/* PR では GITHUB_HEAD_REF が付き、
 * 検査が自分を飛ばして緑を返すので、テストでは外す。
 * @param {Record<string, string>} [extra]
 */
function checkEnv(extra = {}) {
  const env = { ...isolatedGitEnvironment() };
  delete env.GITHUB_HEAD_REF;
  delete env.RELEASE_BOT;
  return { ...env, ...extra };
}

/** @type {string[]} */
const cleanupDirs = [];
afterEach(() => {
  for (const d of cleanupDirs.splice(0)) {
    rmSync(d, { recursive: true, force: true });
  }
});

/** @param {string} cwd @param {string[]} args */
function git(cwd, ...args) {
  return execFileSync('git', args, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: isolatedGitEnvironment()
  }).trim();
}

function makeTempGitRepo() {
  const root = mkdtempSync(join(tmpdir(), 'dist-after-merge-git-'));
  cleanupDirs.push(root);
  git(root, 'init', '-b', 'master');
  git(root, 'config', 'user.name', 'Test User');
  git(root, 'config', 'user.email', 'test@example.invalid');
  mkdirSync(join(root, 'extension/dist'), { recursive: true });
  mkdirSync(join(root, 'app/dist'), { recursive: true });
  mkdirSync(join(root, 'src'), { recursive: true });
  writeFileSync(join(root, 'src/index.js'), 'export const v = 1;\n');
  writeFileSync(join(root, 'extension/dist/.gitkeep'), '');
  writeFileSync(join(root, 'extension/dist/popup.js'), 'old-popup');
  writeFileSync(join(root, 'app/dist/app.js'), 'old-app');
  writeFileSync(join(root, '.dist-fingerprint.json'), '{"schema":1,"fingerprint":"aaa"}\n');
  writeFileSync(
    join(root, 'extension/background.js'),
    '/** SW */\n// nls-sw-fingerprint: 111111111111\nconsole.log("sw");\n'
  );
  git(root, 'add', '-A');
  git(root, 'commit', '-m', 'init');
  // origin/master 参照をローカルに作る
  const masterSha = git(root, 'rev-parse', 'HEAD');
  git(root, 'update-ref', 'refs/remotes/origin/master', masterSha);
  git(root, 'checkout', '-b', 'feat/sample');
  return root;
}

describe('dist-generated-files 判定', () => {
  it('dist 配下・fingerprint・vercel-site-inputs・changelog.html・yt-*.html を生成物と判定する', () => {
    expect(isDistGenerated('extension/dist/popup.js')).toBe(true);
    expect(isDistGenerated('app/dist/live-view.js')).toBe(true);
    expect(isDistGenerated('.dist-fingerprint.json')).toBe(true);
    expect(isDistGenerated('scripts/vercel-site-inputs.json')).toBe(true);
    expect(isDistGenerated('tsuioku-no-kirameki/changelog.html')).toBe(true);
    expect(isDistGenerated('extension/yt-sidepanel.html')).toBe(true);
    expect(isDistGenerated(['extension', 'dist', 'content.js'].join('\\'))).toBe(true);
  });

  it('ソースや .gitkeep は生成物に含めない', () => {
    expect(isDistGenerated('extension/dist/.gitkeep')).toBe(false);
    expect(isDistGenerated('src/extension/popup-entry.js')).toBe(false);
    expect(isDistGenerated('extension/manifest.json')).toBe(false);
    expect(isDistGenerated('extension/background.js')).toBe(false);
  });

  it('background.js の stamp のみ変更と実コード変更を区別する', () => {
    const a = '/** SW */\n// nls-sw-fingerprint: 111111111111\nconsole.log(1);\n';
    const b = '/** SW */\n// nls-sw-fingerprint: 222222222222\nconsole.log(1);\n';
    const c = '/** SW */\n// nls-sw-fingerprint: 222222222222\nconsole.log(2);\n';
    expect(isSwStampOnlyDiff(a, b)).toBe(true);
    expect(isSwStampOnlyDiff(a, c)).toBe(false);
    expect(hasSwStampChanged(a, b)).toBe(true);
    expect(hasSwStampChanged(a, c)).toBe(true);
    expect(hasSwStampChanged(a, a)).toBe(false);
    const noStamp = '/** SW */\nconsole.log(1);\n';
    expect(hasSwStampChanged(a, noStamp)).toBe(true);
    expect(hasSwStampChanged(noStamp, a)).toBe(true);
    expect(hasSwStampChanged(noStamp, noStamp)).toBe(false);
  });
});

describe('check-dist-not-in-pr.mjs', () => {
  function advanceMasterStamp(repo) {
    git(repo, 'checkout', 'master');
    writeFileSync(join(repo, 'extension/background.js'),
      '/** SW */\n// nls-sw-fingerprint: 222222222222\nconsole.log("sw");\n');
    git(repo, 'add', 'extension/background.js');
    git(repo, 'commit', '-m', 'release stamp');
    git(repo, 'update-ref', 'refs/remotes/origin/master', git(repo, 'rev-parse', 'HEAD'));
    git(repo, 'checkout', 'feat/sample');
  }

  it('masterの指紋だけ進んでも、PRのソースだけの差分は通す', () => {
    const repo = makeTempGitRepo();
    advanceMasterStamp(repo);
    writeFileSync(join(repo, 'extension/background.js'),
      '/** SW */\n// nls-sw-fingerprint: 111111111111\nconsole.log("source change");\n');
    git(repo, 'add', 'extension/background.js');
    const staged = spawnSync(process.execPath, [CHECK_PR_SCRIPT, '--staged'], {
      cwd: repo, encoding: 'utf8', env: checkEnv(),
    });
    expect(staged.status, staged.stderr).toBe(0);
    git(repo, 'commit', '-m', 'source only');
    const diff = spawnSync(process.execPath, [CHECK_PR_SCRIPT, '--base', 'origin/master'], {
      cwd: repo, encoding: 'utf8', env: checkEnv(),
    });
    expect(diff.status, diff.stderr).toBe(0);
  }, 60000);

  it('現在のmasterと同じ指紋でも、PRが分岐点から変えた指紋は拒否する', () => {
    const repo = makeTempGitRepo();
    advanceMasterStamp(repo);
    writeFileSync(join(repo, 'extension/background.js'),
      '/** SW */\n// nls-sw-fingerprint: 222222222222\nconsole.log("source change");\n');
    git(repo, 'add', 'extension/background.js');
    git(repo, 'commit', '-m', 'source and stamp');
    const diff = spawnSync(process.execPath, [CHECK_PR_SCRIPT, '--base', 'origin/master'], {
      cwd: repo, encoding: 'utf8', env: checkEnv(),
    });
    expect(diff.status).toBe(1);
  });

  it('--staged は dist 生成物と stamp のみ変更された background.js を自動で外す', () => {
    const repo = makeTempGitRepo();
    writeFileSync(join(repo, 'src/index.js'), 'export const v = 2;\n');
    writeFileSync(join(repo, 'extension/dist/popup.js'), 'new-popup');
    writeFileSync(join(repo, '.dist-fingerprint.json'), '{"schema":1,"fingerprint":"bbb"}\n');
    writeFileSync(
      join(repo, 'extension/background.js'),
      '/** SW */\n// nls-sw-fingerprint: 222222222222\nconsole.log("sw");\n'
    );
    git(repo, 'add', '-A');

    const res = spawnSync(process.execPath, [CHECK_PR_SCRIPT, '--staged'], {
      cwd: repo,
      encoding: 'utf8',
      env: checkEnv()
    });
    expect(res.status, res.stderr).toBe(0);
    const staged = git(repo, 'diff', '--cached', '--name-only').split('\n').filter(Boolean);
    expect(staged).toEqual(['src/index.js']);
  });

  it('--staged は dist 生成物だけがステージされている場合はコミットを止める', () => {
    const repo = makeTempGitRepo();
    writeFileSync(join(repo, 'extension/dist/popup.js'), 'new-popup');
    git(repo, 'add', 'extension/dist/popup.js');

    const res = spawnSync(process.execPath, [CHECK_PR_SCRIPT, '--staged'], {
      cwd: repo,
      encoding: 'utf8',
      env: checkEnv()
    });
    expect(res.status).toBe(1);
    expect(git(repo, 'diff', '--cached', '--name-only')).toBe('');
  });

  it('--staged は background.js に実コード編集と stamp 変更が混在していれば赤で止める', () => {
    const repo = makeTempGitRepo();
    writeFileSync(
      join(repo, 'extension/background.js'),
      '/** SW */\n// nls-sw-fingerprint: 222222222222\nconsole.log("changed");\n'
    );
    git(repo, 'add', 'extension/background.js');

    const res = spawnSync(process.execPath, [CHECK_PR_SCRIPT, '--staged'], {
      cwd: repo,
      encoding: 'utf8',
      env: checkEnv()
    });
    expect(res.status).toBe(1);
    expect(res.stderr).toContain('nls-sw-fingerprint');
  });

  it('--base は PR 差分に dist が含まれていれば赤、ソースのみなら緑になる', () => {
    const repo = makeTempGitRepo();
    writeFileSync(join(repo, 'src/index.js'), 'export const v = 2;\n');
    git(repo, 'add', 'src/index.js');
    git(repo, 'commit', '-m', 'src only');

    const okRes = spawnSync(process.execPath, [CHECK_PR_SCRIPT, '--base', 'origin/master'], {
      cwd: repo,
      encoding: 'utf8',
      env: checkEnv()
    });
    expect(okRes.status, okRes.stderr).toBe(0);

    writeFileSync(join(repo, 'extension/dist/popup.js'), 'polluted');
    git(repo, 'add', 'extension/dist/popup.js');
    git(repo, 'commit', '-m', 'add dist');

    const ngRes = spawnSync(process.execPath, [CHECK_PR_SCRIPT, '--base', 'origin/master'], {
      cwd: repo,
      encoding: 'utf8',
      env: checkEnv()
    });
    expect(ngRes.status).toBe(1);
    expect(ngRes.stderr).toContain('extension/dist/popup.js');

    // RELEASE_BOT=1 は許可される
    const botRes = spawnSync(process.execPath, [CHECK_PR_SCRIPT, '--base', 'origin/master'], {
      cwd: repo,
      encoding: 'utf8',
      env: checkEnv({ RELEASE_BOT: '1' })
    });
    expect(botRes.status).toBe(0);
  }, 60000);
});

describe('ensure-dist-fresh.mjs', () => {
  function makeBuildFixture({ failBuild = false } = {}) {
    const dir = mkdtempSync(join(tmpdir(), 'ensure-dist-fresh-'));
    cleanupDirs.push(dir);
    mkdirSync(join(dir, 'scripts'), { recursive: true });
    writeFileSync(join(dir, 'src.txt'), 'v1');
    writeFileSync(
      join(dir, 'scripts/check-dist-fresh.mjs'),
      `import { existsSync, readFileSync } from 'node:fs';
const src = readFileSync('src.txt', 'utf8');
if (!existsSync('dist.txt') || readFileSync('dist.txt', 'utf8') !== 'built:' + src) {
  console.error('stale or missing');
  process.exit(1);
}
process.exit(0);
`
    );
    writeFileSync(
      join(dir, 'scripts/build.mjs'),
      failBuild
        ? `console.error('simulated build failure'); process.exit(1);\n`
        : `import { readFileSync, writeFileSync } from 'node:fs';
const src = readFileSync('src.txt', 'utf8');
writeFileSync('dist.txt', 'built:' + src);
`
    );
    return dir;
  }

  it('dist が無い状態でも build して最新化し、2回目は再 build せず通る', () => {
    const dir = makeBuildFixture();
    expect(existsSync(join(dir, 'dist.txt'))).toBe(false);
    const first = ensureDistFresh({ root: dir, quiet: true });
    expect(first.rebuilt).toBe(true);
    expect(readFileSync(join(dir, 'dist.txt'), 'utf8')).toBe('built:v1');

    const second = ensureDistFresh({ root: dir, quiet: true });
    expect(second.rebuilt).toBe(false);
  });

  it('dist が古い状態でも再 build して最新化する', () => {
    const dir = makeBuildFixture();
    writeFileSync(join(dir, 'dist.txt'), 'built:old');
    const res = ensureDistFresh({ root: dir, quiet: true });
    expect(res.rebuilt).toBe(true);
    expect(readFileSync(join(dir, 'dist.txt'), 'utf8')).toBe('built:v1');
  });

  it('build に失敗したときは必ず赤(例外)になる', () => {
    const dir = makeBuildFixture({ failBuild: true });
    expect(() => ensureDistFresh({ root: dir, quiet: true })).toThrow(/build に失敗/);
  });
});
