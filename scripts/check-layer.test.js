import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import {
  scanLibTree,
  judgeSubfolderBaseline,
  validateSubfolderBaseline,
  loadSubfolderBaseline,
  isSubfolderLibPath
} from './check-layer.mjs';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/**
 * @param {Record<string, string>} files
 * @param {(lib: string) => void} fn
 */
function withLib(files, fn) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'layer-unit-'));
  const lib = path.join(root, 'lib');
  try {
    for (const [rel, text] of Object.entries(files)) {
      const abs = path.join(lib, rel);
      fs.mkdirSync(path.dirname(abs), { recursive: true });
      fs.writeFileSync(abs, text);
    }
    fn(lib);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

describe('src/lib サブフォルダの層検査', () => {
  it('新しい chrome.* は失敗、ベースライン済みは通過、解消は stale-baseline', () => {
    withLib({
      'keep/io.js': 'export const x = () => document.title;\n',
      'platform/deep/poison.js': 'export const x = () => chrome.runtime.getURL("/");\n',
      'old/clean.js': 'export const n = 1;\n',
      'old/skip.test.js': 'export const x = () => chrome.runtime.getURL("/");\n',
      'old/note.js': "export const s = 'chrome.runtime.getURL(\"/\")';\n/* document.title */\n// window.open()\n"
    }, (lib) => {
      const found = scanLibTree(lib).impure.filter((r) => r.path.includes('/'));
      expect(found.map((r) => r.path).sort()).toEqual(['keep/io.js', 'platform/deep/poison.js']);
      const issues = judgeSubfolderBaseline(found, [
        { path: 'src/lib/keep/io.js', reason: 'document。画面の文字を読む' },
        { path: 'src/lib/old/clean.js', reason: 'fetch。もう呼ばない' }
      ]);
      expect(issues).toEqual([
        { path: 'src/lib/old/clean.js', type: 'stale-baseline', reason: 'fetch。もう呼ばない' },
        { path: 'src/lib/platform/deep/poison.js', type: 'new', kinds: ['chrome.runtime'] }
      ]);
    });
  });

  it('直下のファイルはサブフォルダの baseline に混ぜない', () => {
    withLib({
      'top.js': 'export const x = () => document.title;\n',
      'nested/pure.js': 'export const n = 1;\n'
    }, (lib) => {
      const tree = scanLibTree(lib);
      expect(tree.impure.map((r) => r.path)).toEqual(['top.js']);
      expect(judgeSubfolderBaseline(tree.impure.filter((r) => r.path.includes('/')), [])).toEqual([]);
    });
  });

  it('壊れた baseline は受け取らない', () => {
    const ok = {
      schemaVersion: 1,
      entries: [{ path: 'src/lib/kick/kkVodCommentSeed.js', reason: 'fetch' }]
    };
    expect(validateSubfolderBaseline(ok).entries).toHaveLength(1);
    expect(isSubfolderLibPath('src/lib/foo.js')).toBe(false);
    expect(isSubfolderLibPath('src/lib/kick/a.test.js')).toBe(false);
    for (const value of [
      null,
      {},
      { schemaVersion: 2, entries: [] },
      { schemaVersion: 1, entries: [{ path: 'src/lib/foo.js', reason: 'x' }] },
      { schemaVersion: 1, entries: [{ path: 'src/lib/kick/a.js', reason: '  ' }] },
      {
        schemaVersion: 1,
        entries: [
          { path: 'src/lib/kick/a.js', reason: 'fetch' },
          { path: 'src/lib/kick/a.js', reason: 'fetch' }
        ]
      }
    ]) {
      expect(() => validateSubfolderBaseline(value)).toThrow();
    }
  });

  it('今のサブフォルダの副作用は baseline と過不足がない', () => {
    const baseline = loadSubfolderBaseline(repoRoot);
    const tree = scanLibTree(path.join(repoRoot, 'src', 'lib'));
    const found = tree.impure.filter((r) => r.path.includes('/'));
    expect(tree.subTotal).toBeGreaterThan(found.length);
    expect(new Set(found.map((r) => r.path))).toEqual(
      new Set(baseline.entries.map((e) => e.path.slice('src/lib/'.length)))
    );
    expect(judgeSubfolderBaseline(found, baseline.entries)).toEqual([]);
  });

  it('実ツリーのサブフォルダに chrome.* を足すと check が落ち、消すと通る', () => {
    /*
     * ★実ツリー(src/lib)へ毒を書かない。os.tmpdir() に検査器・ベースライン・最小限の src/lib を用意し、
     *   写した作業場を作り、写した検査器をそこで走らせる(検査器は自分の置き場所から根を決める)。
     *   以前は src/lib/__layer_poison_test__/ に書いて消していたため、並行して src を走査する
     *   見張りテスト(broadcastIdGateGuard など)が「一覧に出たのに読むと無い」で時々落ちていた。
     */
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'layer-poison-'));
    try {
      const copy = (rel, filter) => fs.cpSync(path.join(repoRoot, rel), path.join(root, rel), { recursive: true, filter });
      copy('scripts/check-layer.mjs');
      copy('scripts/lib/instrument-core.mjs');
      copy('scripts/layer-subfolder-baseline.json');
      const baseline = JSON.parse(fs.readFileSync(path.join(repoRoot, 'scripts', 'layer-subfolder-baseline.json'), 'utf8'));
      for (const entry of baseline.entries) {
        const source = path.join(repoRoot, entry.path);
        const target = path.join(root, entry.path);
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.copyFileSync(source, target);
      }
      const lib = path.join(root, 'src', 'lib');
      fs.mkdirSync(lib, { recursive: true });
      fs.writeFileSync(path.join(lib, 'fixture.js'), 'export const fixture = true;\n');
      const dir = path.join(root, 'src', 'lib', '__layer_poison_test__');
      const run = () => spawnSync(process.execPath, [path.join(root, 'scripts', 'check-layer.mjs'), '--check'], {
        cwd: root,
        encoding: 'utf8',
        timeout: 30000
      });
      const clean = run();
      expect(clean.status, clean.stdout + clean.stderr).toBe(0);
      expect(clean.stdout).toContain('合格');
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'poison.js'), 'export const x = () => chrome.runtime.getURL("/");\n');
      const bad = run();
      expect(bad.status).toBe(1);
      expect(bad.stdout).toContain('src/lib/__layer_poison_test__/poison.js');
      expect(bad.stdout).toContain('chrome.runtime');
      expect(bad.stdout).not.toContain('stale-baseline:');
      fs.rmSync(dir, { recursive: true, force: true });
      const good = run();
      expect(good.status).toBe(0);
      expect(good.stdout).toContain('合格');
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
    expect(fs.existsSync(path.join(repoRoot, 'src', 'lib', '__layer_poison_test__')), '実ツリーに毒が残っていない').toBe(false);
  }, 60000);

});
