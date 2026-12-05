/**
 * git フック（pre-push など）の中で `npm test` を回しても、テストの git が外のリポに触らない約束。
 * 外から GIT_DIR などを渡されても、テストの中では消えている（tests/setup/isolateGitEnv.js）。
 * 2026-12-05: これが無く、pre-push の中で一時リポ向けの commit が本物の枝に積まれた。
 */
import { describe, it, expect } from 'vitest';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

describe('テストの中の git は外のリポから切り離されている', () => {
  it('GIT_DIR・GIT_INDEX_FILE・GIT_WORK_TREE などがテストの環境に無い', () => {
    for (const k of ['GIT_DIR', 'GIT_INDEX_FILE', 'GIT_WORK_TREE', 'GIT_COMMON_DIR', 'GIT_PREFIX', 'GIT_OBJECT_DIRECTORY']) {
      expect(process.env[k], k).toBeUndefined();
    }
  });

  it('一時フォルダで git init → commit すると、その一時リポに積まれる', () => {
    const dir = mkdtempSync(join(tmpdir(), 'git-iso-'));
    try {
      const git = (...a) => spawnSync('git', a, { cwd: dir, encoding: 'utf8' });
      git('init', '-q');
      writeFileSync(join(dir, 'a.txt'), 'a');
      git('add', '-A');
      expect(git('-c', 'user.name=t', '-c', 'user.email=t@example.invalid', 'commit', '-q', '-m', 'iso').status).toBe(0);
      expect(resolve(dir, git('rev-parse', '--git-dir').stdout.trim())).toBe(resolve(dir, '.git'));
      expect(git('log', '--format=%s').stdout.trim()).toBe('iso');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('vitest の setupFiles に isolateGitEnv.js が入っている', () => {
    const cfg = readFileSync(resolve(import.meta.dirname, '../../vitest.config.js'), 'utf8');
    expect(cfg).toMatch(/setupFiles:\s*\[[^\]]*'tests\/setup\/isolateGitEnv\.js'/);
  });
});
