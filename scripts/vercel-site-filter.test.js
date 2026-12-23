// vercel-site-filter.test.js — 本番は版上げ待ちのメモがあるとき作らない(版上げのコミットで1回だけ作る)。
import { afterEach, describe, expect, test } from 'vitest';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { filterChanged, hasPendingRelease } from './vercel-site-filter.mjs';

const dirs = [];
function pendingDir(files) {
  const d = mkdtempSync(join(tmpdir(), 'vsf-pending-'));
  dirs.push(d);
  for (const f of files) writeFileSync(join(d, f), 'x');
  return d;
}
afterEach(() => { while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true }); });

describe('版上げ待ちのメモ', () => {
  test('メモがあれば本番はメモだけ残す(=サイトのファイルに当たらず作らない)', () => {
    const dir = pendingDir(['README.md', 'feat-x.md']);
    expect(hasPendingRelease(dir)).toBe(true);
    expect(filterChanged(['tsuioku-no-kirameki/index.html', 'api/x.js', '.pending-changelog/feat-x.md'], { env: 'production', pendingDir: dir }))
      .toEqual(['.pending-changelog/feat-x.md']);
  });
  test('版上げのコミットは、次の版のメモが積まれていても作る', () => {
    const changed = ['tsuioku-no-kirameki/privacy.html', '.pending-changelog/feat-x.md'];
    const opts = { env: 'production', pendingDir: pendingDir(['feat-x.md']) };
    expect(filterChanged(changed, { ...opts, message: 'chore(release): 0.1.2563 [release-bot]' })).toEqual(changed);
    expect(filterChanged(changed, { ...opts, message: 'Merge pull request #1786 from x' })).toEqual(['.pending-changelog/feat-x.md']);
  });
  test('メモが差分に無ければ(前から残っている)いつもどおり', () => {
    const dir = pendingDir(['feat-x.md']);
    expect(filterChanged(['api/x.js'], { env: 'production', pendingDir: dir })).toEqual(['api/x.js']);
  });
  test('README だけ・フォルダが無いときは本番もそのまま作る', () => {
    const dir = pendingDir(['README.md']);
    expect(hasPendingRelease(dir)).toBe(false);
    expect(hasPendingRelease(join(dir, 'nothing'))).toBe(false);
    expect(filterChanged(['api/x.js'], { env: 'production', pendingDir: dir })).toEqual(['api/x.js']);
  });
  test('プレビューはメモがあっても今までどおり', () => {
    const dir = pendingDir(['feat-x.md']);
    expect(filterChanged(['api/x.js'], { env: 'preview', pendingDir: dir })).toEqual(['api/x.js']);
  });
});
