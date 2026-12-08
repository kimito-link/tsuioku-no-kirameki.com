// bisect-judge.test.js — 判定の線(良い/悪い/境界)と、わざと悪くした履歴で犯人のコミットを当てられるか。
import { it, expect, afterEach } from 'vitest';
import { cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { verdict, GOOD, BAD, SKIP } from './bisect-judge.mjs';
import { isolatedGitEnvironment } from './copy-ext.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const roots = [];
afterEach(() => { for (const dir of roots.splice(0)) rmSync(dir, { recursive: true, force: true }); });

it('良い側・悪い側に近い数だけ判定し、間の3分の1と未測定は飛ばす', () => {
  const line = { good: 1300, bad: 2600 };
  expect(verdict(1250, line)).toBe(GOOD);
  expect(verdict(1700, line)).toBe(GOOD);
  expect(verdict(1950, line)).toBe(SKIP);
  expect(verdict(2200, line)).toBe(BAD);
  expect(verdict(null, line)).toBe(SKIP);
  expect(verdict(0, { good: 0, bad: 1 })).toBe(GOOD);
  expect(verdict(3, { good: 0, bad: 1 })).toBe(BAD);
  expect(() => verdict(1, { good: 2, bad: 2 })).toThrow(/--bad/);
});

it('わざと悪くしたコミットを git bisect run が名指しする', () => {
  const dir = mkdtempSync(join(tmpdir(), 'kirameki-bisect-test-')); roots.push(dir);
  const env = isolatedGitEnvironment();
  const git = (...args) => execFileSync('git', args, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], env }).trim();
  git('init', '-b', 'master'); git('config', 'user.name', 'Bisect Test'); git('config', 'user.email', 'test@example.invalid');
  writeFileSync(join(dir, '.gitignore'), 'node_modules\n.bisect-tools\n');
  writeFileSync(join(dir, 'package-lock.json'), '{"lockfileVersion":3}');
  writeFileSync(join(dir, 'package.json'), '{"type":"module"}');
  const commit = (message, files) => {
    for (const [name, text] of Object.entries(files)) { mkdirSync(dirname(join(dir, name)), { recursive: true }); writeFileSync(join(dir, name), text); }
    git('add', '.'); git('commit', '-m', message);
    return git('rev-parse', 'HEAD');
  };
  const count = (body) => `export const badgeCount = (rows) => ${body};\n`;
  commit('0 まだ数える関数が無い', { 'README.md': 'x' });
  const good = commit('1 直近だけ数える', { 'src/count.js': count('rows.filter((r) => r.recent).length') });
  commit('2 古い版の試験が入る', { 'src/count.test.js': "import { it } from 'vitest';\nit('古い試験', () => {});\n" });
  const culprit = commit('3 全部数えてしまう', { 'src/count.js': count('rows.length') });
  commit('4 関係ない変更', { 'README.md': 'z' });
  const bad = commit('5 関係ない変更', { 'README.md': 'w' });
  // 今の版の判定と試験を .bisect-tools に写す(本番と同じ手順)。依存は今のリポのものを使う。
  mkdirSync(join(dir, '.bisect-tools'));
  cpSync(join(root, 'scripts/bisect-judge.mjs'), join(dir, '.bisect-tools/bisect-judge.mjs'));
  // 試験は本物と同じく隣のファイルを相対 import する。途中のコミットには古い版の試験もある(今の版で上書きして走らせる)。
  mkdirSync(join(dir, '.bisect-tools/tests/src'), { recursive: true });
  writeFileSync(join(dir, '.bisect-tools/tests/src/count.test.js.copy'), "import { it, expect } from 'vitest';\nimport { badgeCount } from './count.js';\nit('直近の行だけ数える', () => expect(badgeCount([{ recent: true }, { recent: false }])).toBe(1));\n");
  symlinkSync(join(root, 'node_modules'), join(dir, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
  git('bisect', 'start', bad, good);
  const log = git('bisect', 'run', process.execPath, '.bisect-tools/bisect-judge.mjs', '--test', 'src/count.test.js', '--needs', 'src/count.js', '--no-install');
  // 結果は git の文言でなく bisect の印から読む(git の版で文言が変わる)。
  expect(log).toMatch(/first '?bad'? commit/);
  expect(git('rev-parse', 'refs/bisect/bad')).toBe(culprit);
  expect(git('status', '--porcelain')).toBe(''); // 置いた試験を残さない
}, 120_000);
