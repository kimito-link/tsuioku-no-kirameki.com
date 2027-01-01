import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import { transformSync } from 'esbuild';
import { findAbsolutePaths, occurrenceCounts, judgeAbsolutePaths, validatePathBaseline } from './lib/absolute-path-policy.mjs';
import { readRepositoryTextFiles, runAbsolutePathCheck } from './check-absolute-paths.mjs';
import { isolatedGitEnvironment } from './copy-ext.mjs';

const slash = String.fromCharCode(92);
const win = 'Q:' + slash + 'fictional' + slash + 'file.txt';
const unix = '/' + ['Users', 'fictional', 'repo'].join('/');
const quiet = { log() {}, error() {} };
const baseline = (entries = []) => ({ schemaVersion: 1, approvedSourceCommit: '0'.repeat(40), entries });
const ledger = (files) => baseline([...occurrenceCounts(files).values()].map(({ locations: _locations, ...entry }) => entry));

describe('machine-local absolute path detection', () => {
  it.each([
    [win, 'windows-drive'],
    [['Q:', 'fictional', 'file.txt'].join('/'), 'windows-drive'],
    [['Q:', '', 'fictional', 'file.txt'].join('/'), 'windows-drive'],
    ['FILE:' + '/'.repeat(3) + ['Q:', 'Users', 'fictional'].join('/'), 'file-uri'],
    [unix, 'unix-root'],
    [['', 'q', 'Users', 'fictional'].join('/'), 'unix-root'],
    ['file:' + '/'.repeat(2) + 'server/share', 'file-uri'],
    ['/' + ['home', 'fictional', 'repo'].join('/'), 'unix-root'],
    [slash.repeat(2) + 'server' + slash + 'share' + slash + 'file', 'unc'],
    ['file:' + '/'.repeat(3) + 'tmp/fictional', 'file-uri'],
    [slash.repeat(2) + '?' + slash + win, 'unc'],
  ])('detects a complete path without logging its value %#', (value, kind) => {
    expect(findAbsolutePaths(JSON.stringify(value))).toEqual([{ line: 1, column: 2, kind, value: JSON.stringify(value).slice(1, -1) }]);
  });
  it('API の URL の小文字の users は拾わず、Mac のホームの大文字の Users は今まで通り拾う', () => {
    const lower = ['users', '${id}', 'profile'].join('/');
    expect(findAbsolutePaths('`${WW_API_ORIGIN}/' + lower + '`')).toEqual([]);
    expect(findAbsolutePaths('GET /' + ['users', '<n>', 'profile'].join('/'))).toEqual([]);
    expect(findAbsolutePaths('`${MX}/api-web/live/events/${eventId}/' + ['users', 'ranking'].join('/') + '`')).toEqual([]);
    expect(findAbsolutePaths(JSON.stringify(unix))).toHaveLength(1);
    expect(findAbsolutePaths('/' + ['Users', 'fictional'].join('/'))).toHaveLength(1);
  });
  it('keeps escaped quotes inside an existing literal in its exact fingerprint', () => {
    const value = unix + '/it' + slash + "'" + 's/file';
    expect(findAbsolutePaths("'" + value + "'")[0].value).toBe(value);
  });
  it('handles spaces, unicode, CRLF and repeat occurrences', () => {
    const value = 'Q:' + slash + '架空 folder' + slash + '😀.txt';
    const text = ['first', JSON.stringify(value), JSON.stringify(value)].join(String.fromCharCode(13, 10));
    const hits = findAbsolutePaths(text);
    expect(hits.map((h) => h.line)).toEqual([2, 3]);
    expect(hits.every((h) => h.value.includes('架空 folder'))).toBe(true);
  });
  it('does not mistake escaped control-sequence strings for a UNC path', () => {
    expect(findAbsolutePaths(JSON.stringify(slash + 'r' + slash + 'n'))).toEqual([]);
  });
  it('does not mistake a JS unicode/hex escape right after a letter and colon for a drive path', () => {
    // esbuild emits non-ASCII text as escapes, e.g. "a:" followed by a katakana letter becomes a, colon, backslash, u30D7.
    const katakana = 'a:' + slash + 'u30D7' + slash + 'u30EC' + slash + 'u30D5';
    for (const value of [
      katakana,
      'n:' + slash + 'u533F' + slash + 'u540D',
      'Q:' + slash + 'u{1F600}',
      'Q:' + slash + 'x41' + slash + 'x42',
    ]) {
      expect(findAbsolutePaths(value)).toEqual([]);
      expect(findAbsolutePaths(JSON.stringify(value).replaceAll(slash + slash, slash))).toEqual([]);
      expect(findAbsolutePaths('const s = "184 / ' + value + '";')).toEqual([]);
    }
  });
  it.each([
    ['C:' + slash + 'Users' + slash + 'fictional'],
    ['D:' + slash + 'work'],
    [['C:', 'Users', 'fictional'].join('/')],
    ['Q:' + slash + 'usr' + slash + 'fictional'],
    ['Q:' + slash + 'u12' + slash + 'fictional'],
    ['Q:' + slash + 'xyz' + slash + 'fictional'],
  ])('still detects a real drive path whose first folder only resembles an escape %#', (value) => {
    expect(findAbsolutePaths(JSON.stringify(value)).map((h) => h.kind)).toEqual(['windows-drive']);
    expect(findAbsolutePaths(' ' + value + ' ').map((h) => h.kind)).toEqual(['windows-drive']);
  });
  it('still detects an escaped backslash followed by a folder or escape in a JS string literal', () => {
    // Source text "C:" + two backslashes + "users": the escaped backslash is a real separator.
    for (const value of [
      'C:' + slash.repeat(2) + 'users' + slash.repeat(2) + 'fictional',
      'Q:' + slash.repeat(2) + 'u30D7',
      'Q:' + slash.repeat(3) + 'u30D7' + slash + 'u30EC',
      'Q:' + slash.repeat(2) + 'x41',
    ]) {
      expect(findAbsolutePaths('"' + value + '"')).toEqual([{ line: 1, column: 2, kind: 'windows-drive', value }]);
    }
  });
  it('does not mistake URLs, web routes, regexes or relative files for local paths', () => {
    const text = ['https://example.test/home/fictional', 'https://example.test/?redirect=' + unix, 'chrome-extension://fake/home/fictional', 'assets/file.png', '../relative/file.txt', '/assets/file.png', 'const r = value ? x:/abc/.test(text);', 'const r = /abc/;', 'const r = /a/g;', JSON.stringify('file:' + '/'.repeat(2)), JSON.stringify('file:' + '/'.repeat(3)), 'HTTPS://example.test/?redirect=' + unix].join('\n');
    expect(findAbsolutePaths(text)).toEqual([]);
    expect(findAbsolutePaths('')).toEqual([]);
    expect(() => findAbsolutePaths(null)).toThrow();
  });
  it('walks many URLs and findings without treating remote paths as local', () => {
    const text = Array.from({ length: 2000 }, () => `https://example.test/home/fictional ${JSON.stringify(win)}`).join(' ');
    expect(findAbsolutePaths(text)).toHaveLength(2000);
  });
});

describe('fixed file/path/count ledger', () => {
  const files = [{ file: 'docs/example.md', text: JSON.stringify(win) }];
  it('allows only the approved exact value in the same file and count', () => {
    const approved = ledger(files);
    expect(judgeAbsolutePaths(files, approved)).toEqual([]);
    expect(judgeAbsolutePaths([{ ...files[0], text: 'moved\n' + files[0].text }], approved)).toEqual([]);
    expect(judgeAbsolutePaths([{ ...files[0], text: files[0].text + '\n' + files[0].text }], approved)[0].type).toBe('new-or-increased');
    expect(judgeAbsolutePaths([{ ...files[0], file: 'docs/copy.md' }], approved).some((i) => i.type === 'new-or-increased')).toBe(true);
    expect(judgeAbsolutePaths([{ ...files[0], text: JSON.stringify(win + '.changed') }], approved).some((i) => i.type === 'new-or-increased')).toBe(true);
  });
  it('requires removing dormant exceptions when a path is removed', () => {
    expect(judgeAbsolutePaths([], ledger(files))[0].type).toBe('stale-baseline');
    expect(judgeAbsolutePaths([], baseline())).toEqual([]);
  });
  it('rejects corrupt, duplicated and unbounded ledgers', () => {
    const entry = ledger(files).entries[0];
    for (const value of [null, {}, { ...baseline(), entries: null }, baseline([entry, entry]), baseline([{ ...entry, count: Infinity }]), baseline([{ ...entry, count: 0 }]), baseline([{ ...entry, file: '../escape' }]), baseline([{ ...entry, pathHash: '*' }])]) {
      expect(() => validatePathBaseline(value)).toThrow();
    }
  });
});

function removeFixture(dir) {
  const actual = fs.realpathSync(dir);
  if (path.relative(fs.realpathSync(os.tmpdir()), path.dirname(actual)) || !path.basename(actual).startsWith('ci-path-guard-') || fs.lstatSync(dir).isSymbolicLink()) throw new Error('Unsafe fixture cleanup target');
  fs.rmSync(actual, { recursive: true, force: true });
}

function fixture(callback) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-path-guard-'));
  try {
    execFileSync('git', ['init', '--quiet'], { cwd: dir, env: isolatedGitEnvironment(), timeout: 10000 });
    fs.writeFileSync(path.join(dir, 'absolute-path-baseline.json'), JSON.stringify(baseline()));
    return callback(dir);
  } finally {
    removeFixture(dir);
  }
}

describe('repository CLI (tracked/untracked, fail-closed)', () => {
  const checker = fileURLToPath(new URL('./check-absolute-paths.mjs', import.meta.url));
  const cli = (dir) => spawnSync(process.execPath, [checker], { cwd: dir, env: { ...isolatedGitEnvironment(), GIT_DIR: path.join(dir, 'wrong-repo') }, encoding: 'utf8', timeout: 10000 });
  it('is green for clean files and red for a newly added local path; values stay out of logs', () => fixture((dir) => {
    fs.writeFileSync(path.join(dir, 'README.md'), 'relative/file.txt');
    expect(runAbsolutePathCheck(dir, quiet)).toBe(0);
    fs.writeFileSync(path.join(dir, 'README.md'), JSON.stringify(win));
    const result = cli(dir);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain('README.md:1:');
    expect(result.stderr).not.toContain('fictional');
    expect(result.stderr).not.toContain(win);
  }), 30000);
  it('scans UTF16 text and skips binary', () => fixture((dir) => {
    const content = Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(JSON.stringify(win), 'utf16le')]);
    fs.writeFileSync(path.join(dir, 'note.txt'), content);
    fs.writeFileSync(path.join(dir, 'binary.bin'), Buffer.concat([Buffer.from([0]), Buffer.from(win)]));
    const files = [...readRepositoryTextFiles(dir)];
    expect(files.find((f) => f.file === 'note.txt').text).toBe(JSON.stringify(win));
    expect(files.some((f) => f.file === 'binary.bin')).toBe(false);
    expect(runAbsolutePathCheck(dir, quiet)).toBe(1);
  }), 30000);
  it('missing or malformed ledger is a failure, not a skip', () => fixture((dir) => {
    fs.unlinkSync(path.join(dir, 'absolute-path-baseline.json'));
    expect(runAbsolutePathCheck(dir, quiet)).toBe(1);
    fs.writeFileSync(path.join(dir, 'absolute-path-baseline.json'), '{');
    expect(runAbsolutePathCheck(dir, quiet)).toBe(1);
  }), 30000);
});

describe('正規表現がビルド後にパスと誤認されない', () => {
  // 0.1.2719: 文字クラスの \s の直後に句読点を書くと、ビルドで句読点が Unicode エスケープになり UNC パスに見えた。
  it('commentIntentTally.js をビルドと同じ設定で変換してもパスが出ない', () => {
    const source = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../src/lib/commentIntentTally.js'), 'utf8');
    const { code } = transformSync(source, { target: 'chrome111', minifyWhitespace: true, minifySyntax: true });
    expect(findAbsolutePaths(code)).toEqual([]);
  });
});
