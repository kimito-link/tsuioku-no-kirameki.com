/**
 * release-from-pending.mjs を本物の版ファイルの写しで走らせる（リポ本体には触らない）。
 * 見ること: 版が 1 つ進む／4 か所がそろう／20 版を超えた分が archive へ移る／メモが片づく／2 回目は何もしない。
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, existsSync, rmSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { readVersions } from '../src/lib/pendingChangelog.js';
import { isolatedGitEnvironment } from './copy-ext.mjs';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPT = join(REPO, 'scripts/release-from-pending.mjs');
const FILES = ['package.json', 'extension/manifest.json', 'src/lib/changelog.js', 'src/lib/changelog-archive.js', 'tsuioku-no-kirameki/index.html', 'scripts/split-changelog.mjs'];
const NOTE = '---\nsummary: テスト用の一言です\nplatforms: youtube\n---\n- テスト用の項目です。二十字を超える長さで書いています\n';

/** @type {string} */
let dir;
const run = (...args) => spawnSync(process.execPath, [SCRIPT, '--root', dir, ...args], { encoding: 'utf8', env: isolatedGitEnvironment() });
const read = (p) => readFileSync(join(dir, p), 'utf8');

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'release-pending-'));
  for (const f of FILES) {
    mkdirSync(dirname(join(dir, f)), { recursive: true });
    copyFileSync(join(REPO, f), join(dir, f));
  }
  mkdirSync(join(dir, '.pending-changelog'));
  writeFileSync(join(dir, '.pending-changelog/README.md'), '説明');
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('release-from-pending.mjs', () => {
  it('メモが無ければ何も書かない（版上げコミットで再び動いても空振り）', () => {
    const before = read('package.json');
    const r = run();
    expect(r.status).toBe(0);
    expect(r.stdout).not.toMatch(/RELEASED=/);
    expect(read('package.json')).toBe(before);
  });

  it('メモから次の版を付け、4 か所をそろえ、archive へ移し、メモを片づける', () => {
    const cur = JSON.parse(read('package.json')).version;
    const next = cur.replace(/\d+$/, (n) => String(Number(n) + 1));
    writeFileSync(join(dir, '.pending-changelog/yt.md'), NOTE);
    const archiveBefore = read('src/lib/changelog-archive.js');
    const oldest = [...read('src/lib/changelog.js').matchAll(/^ {4}version: '([^']+)'/gm)].pop()?.[1];

    const r = run();
    expect(r.stderr).toBe('');
    expect(r.status).toBe(0);
    expect(r.stdout).toContain(`RELEASED=${next}`);
    expect(JSON.parse(read('package.json')).version).toBe(next);
    expect(JSON.parse(read('extension/manifest.json')).version).toBe(next);
    const cl = read('src/lib/changelog.js');
    expect(readVersions({ changelogJs: cl }).changelog).toBe(next);
    expect((cl.match(/^ {2}Object\.freeze\(\{/gm) || []).length).toBe(20);
    expect(read('src/lib/changelog-archive.js')).not.toBe(archiveBefore);
    expect(read('src/lib/changelog-archive.js')).toContain(`'${oldest}'`);
    expect(cl).not.toContain(`version: '${oldest}'`);
    const lp = read('tsuioku-no-kirameki/index.html');
    expect(lp).toContain(`data-whats-new-version="${next}"`);
    expect(lp).toContain(`data-whats-new-recent="${cur}"`);
    expect(lp).toContain('テスト用の一言です');
    expect(readdirSync(join(dir, '.pending-changelog'))).toEqual(['README.md']);

    const again = run();
    expect(again.status).toBe(0);
    expect(again.stdout).not.toMatch(/RELEASED=/);
  });

  it('git のリポでは、片づけたメモを索引からも外す（tree-map が索引を見るので、地図とコミットがずれない）', () => {
    // pre-push の GIT_DIR 等で、本体リポを一時リポと取り違えない。
    const git = (...a) => spawnSync('git', a, { cwd: dir, encoding: 'utf8', env: isolatedGitEnvironment() });
    expect(git('init', '-q').status).toBe(0);
    expect(resolve(git('rev-parse', '--show-toplevel').stdout.trim())).toBe(resolve(dir));
    git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'add', '-A');
    writeFileSync(join(dir, '.pending-changelog/yt.md'), NOTE);
    git('add', '-A');
    git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'init');
    expect(git('ls-files', '.pending-changelog').stdout.trim().split('\n').sort()).toEqual(['.pending-changelog/README.md', '.pending-changelog/yt.md']);

    const r = run();
    expect(r.status).toBe(0);
    expect(r.stdout).toMatch(/RELEASED=/);
    expect(git('ls-files', '.pending-changelog').stdout.trim()).toBe('.pending-changelog/README.md');
    expect(git('diff', '--cached', '--name-status').stdout.trim()).toBe('D\t.pending-changelog/yt.md');
  }, 60000);

  it('メモが不合格なら何も書かずに exit 1（メモも残す）', () => {
    writeFileSync(join(dir, '.pending-changelog/bad.md'), NOTE.replace('youtube', 'nico'));
    const before = read('package.json');
    const r = run();
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/知らない ID/);
    expect(read('package.json')).toBe(before);
    expect(existsSync(join(dir, '.pending-changelog/bad.md'))).toBe(true);
  });

  it('--dry-run は書かずに付く版を見せる', () => {
    writeFileSync(join(dir, '.pending-changelog/yt.md'), NOTE);
    const before = read('src/lib/changelog.js');
    const r = run('--dry-run');
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('--dry-run なので書かない');
    expect(read('src/lib/changelog.js')).toBe(before);
  });
});
