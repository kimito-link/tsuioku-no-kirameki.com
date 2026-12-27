/**
 * split-changelog.mjs を一時フォルダの写しで走らせる（リポ本体には触らない）。
 * 見ること: CRLF のリポで何回走らせても、書庫（changelog-archive.js）の改行が重ならず、溜まった空行は消える。
 *
 * ★2026-12-27: 書庫は 1,167,721 行のうち 1,145,091 行が空行になっていた（0.1.1237 は1行ごとに101行）。
 *   changelog.js は読むときに \r\n → \n へ直すのに、既存の書庫は直さずに toEol() で \r\n へ変換していたため、
 *   CRLF の環境で書くたびに \r\n が \r\r\n になって改行が重なった。
 */
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** @type {string} */
let dir;
const read = (p) => readFileSync(join(dir, p), 'utf8');
const run = () => spawnSync(process.execPath, [join(dir, 'scripts/split-changelog.mjs')], { encoding: 'utf8' });
const crlf = (s) => s.split('\n').join('\r\n');

/** @param {number} n */
const entry = (n) =>
  [
    '  Object.freeze({',
    `    version: '0.1.${n}',`,
    "    date: '2026-12-27',",
    `    summary: '版 ${n} の一言',`,
    '    items: Object.freeze([',
    `      '版 ${n} の項目です。\`コード\` と "引用" を含みます',`,
    '    ]),',
    '  })',
  ].join('\n');

/** @param {number[]} nums */
const changelogJs = (nums) =>
  [
    '/** @type {readonly ChangelogEntry[]} */',
    'export const EXTENSION_CHANGELOG = Object.freeze([',
    nums.map(entry).join(',\n'),
    ']);',
    'export function getLatestChangelogEntry() {',
    '  return EXTENSION_CHANGELOG[0];',
    '}',
    "export { compareSemver } from './compareSemver.js';",
    '',
  ].join('\n');

/** @param {number[]} nums */
const archiveJs = (nums) =>
  ['/** @type {ChangelogEntry[]} */', 'const ARCHIVE_ENTRIES = [', nums.map(entry).join(',\n'), '];', ''].join('\n');

/** 版の数（降順） */
const range = (from, to) => Array.from({ length: from - to + 1 }, (_, i) => from - i);

/** 書庫の行のうち、中身の無い行の数（\r だけの改行も1行と数える） */
const blankLines = (text) => text.split(/\r\n|\r|\n/).filter((l) => l.trim() === '').length;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'split-changelog-'));
  mkdirSync(join(dir, 'scripts'), { recursive: true });
  mkdirSync(join(dir, 'src/lib'), { recursive: true });
  copyFileSync(join(REPO, 'scripts/split-changelog.mjs'), join(dir, 'scripts/split-changelog.mjs'));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe('split-changelog.mjs', () => {
  it('CRLF のリポで2回走らせても、書庫の改行が重ならず空行も増えない', () => {
    // 25版の changelog（直近20版を超える5版が書庫へ移る）と、既存の書庫3版。どちらも CRLF。
    writeFileSync(join(dir, 'src/lib/changelog.js'), crlf(changelogJs(range(130, 106))));
    writeFileSync(join(dir, 'src/lib/changelog-archive.js'), crlf(archiveJs(range(105, 103))));

    const first = run();
    expect(first.stderr).toBe('');
    expect(first.status).toBe(0);
    const afterFirst = read('src/lib/changelog-archive.js');
    const blanksFirst = blankLines(afterFirst);

    const second = run();
    expect(second.stderr).toBe('');
    expect(second.status).toBe(0);
    const afterSecond = read('src/lib/changelog-archive.js');

    // 改行は元のまま CRLF で、\r が重ならない
    expect(afterSecond).toContain('\r\n');
    expect(afterSecond).not.toMatch(/\r\r/);
    expect(afterSecond.replace(/\r\n/g, '')).not.toMatch(/[\r\n]/);
    // 2回目は1文字も変わらない（空行が増えない）
    expect(blankLines(afterSecond)).toBe(blanksFirst);
    expect(afterSecond).toBe(afterFirst);
    // 版は8つ（移った5版＋既存3版）がそろい、新しい順
    const versions = [...afterSecond.matchAll(/version: '([\d.]+)'/g)].map((m) => m[1]);
    expect(versions).toEqual(range(110, 103).map((n) => `0.1.${n}`));
  });

  it('LF のリポでは LF のまま書き、2回目は1文字も変わらない', () => {
    writeFileSync(join(dir, 'src/lib/changelog.js'), changelogJs(range(130, 106)));
    writeFileSync(join(dir, 'src/lib/changelog-archive.js'), archiveJs(range(105, 103)));

    expect(run().status).toBe(0);
    const afterFirst = read('src/lib/changelog-archive.js');
    expect(afterFirst).not.toContain('\r');
    expect(run().status).toBe(0);
    expect(read('src/lib/changelog-archive.js')).toBe(afterFirst);
  });

  it('溜まった空行は書き直すときに消え、版の中身は1文字も変わらない', async () => {
    writeFileSync(join(dir, 'src/lib/changelog.js'), changelogJs(range(130, 106)));
    writeFileSync(join(dir, 'src/lib/changelog-archive.js'), archiveJs(range(105, 103)));
    expect(run().status).toBe(0);
    const clean = read('src/lib/changelog-archive.js');
    const start = clean.indexOf('const ARCHIVE_ENTRIES = [');
    const padded = clean.slice(0, start) + clean.slice(start).split('\n').join('\n\n \n');
    writeFileSync(join(dir, 'src/lib/changelog-archive.js'), padded);

    expect(run().status).toBe(0);
    expect(read('src/lib/changelog-archive.js')).toBe(clean);
  });
});
