import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import {
  extensionHandScripts,
  findStrayUnbuilt,
  findUnbuiltEdits,
  findUncalledExports,
  isGuardedCodePath,
  staleAllowEntries
} from './unbuilt-edits.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '../..');

describe('どの束にも入らないファイルの書き換えを見つける', () => {
  it('#1473 の2ファイル(束に入らない入口と、そこからしか使われない部品)は赤', () => {
    const bad = findUnbuiltEdits({
      changed: ['extension-youtube/src/sidepanel-entry.js', 'src/lib/youtube/ytReportHtml.js', 'src/extension/popup-entry.js'],
      reachable: new Set(['src/extension/popup-entry.js']),
      allow: {}
    });
    expect(bad).toEqual(['extension-youtube/src/sidepanel-entry.js', 'src/lib/youtube/ytReportHtml.js']);
  });

  it('テスト・fixtures・dist・見張る外のフォルダ・許可一覧のファイルは数えない', () => {
    for (const p of ['src/lib/a.test.js', 'src/lib/youtube/fixtures/x.js', 'src/extension/self-update.kit-test.mjs', 'src/build-globals.d.ts', 'extension/dist/popup.js', 'scripts/x.mjs', 'app/app.js', 'docs/a.md', 'extension/popup.html']) {
      expect(isGuardedCodePath(p), p).toBe(false);
    }
    expect(findUnbuiltEdits({ changed: ['src/lib/registry.js'], reachable: new Set(), allow: { 'src/lib/registry.js': 'テストが読む台帳' } })).toEqual([]);
  });

  it('許可一覧の古い行(束に入った・消えた・理由が空)は消させる', () => {
    const stale = staleAllowEntries({
      allow: { 'src/lib/a.js': '理由', 'src/lib/gone.js': '理由', 'src/lib/empty.js': '', 'src/lib/ok.js': '理由' },
      reachable: new Set(['src/lib/a.js']),
      exists: new Set(['src/lib/a.js', 'src/lib/empty.js', 'src/lib/ok.js'])
    });
    expect(stale.map((s) => s.path).sort()).toEqual(['src/lib/a.js', 'src/lib/empty.js', 'src/lib/gone.js']);
  });

  it('書き換えていなくても、一覧に無い使われていないファイルは見つける', () => {
    const all = ['src/lib/a.js', 'src/lib/old.js', 'src/lib/known.js', 'src/lib/registry.js', 'src/lib/old.test.js', 'docs/a.md'];
    const input = { all, reachable: new Set(['src/lib/a.js']), allow: { 'src/lib/registry.js': 'テストが読む台帳' }, known: ['src/lib/known.js'] };
    expect(findStrayUnbuilt(input)).toEqual(['src/lib/old.js']);
  });

  it('テストしか呼ばない export 関数を見つける(説明文に名前があるだけでは使っていることにしない)', () => {
    const uncalled = findUncalledExports({
      'src/lib/a.js': 'export function used() {}\n/** onlyTest の説明 */\nexport async function onlyTest() {}\n// onlyTest\nexport function clearForTest() {}\nexport function self() {}\nself();',
      'src/lib/b.js': "import { used } from './a.js';\nused();"
    });
    expect(uncalled).toEqual([{ path: 'src/lib/a.js', name: 'onlyTest' }]);
  });

  it('extension/ に手で置いたプログラム(manifest・<script>・importScripts)を拾う', () => {
    const ext = join(root, 'extension');
    const hand = extensionHandScripts({
      manifest: JSON.parse(readFileSync(join(ext, 'manifest.json'), 'utf8')),
      htmlTexts: ['marketing-export.html', 'status.html', 'yt-sidepanel.html'].map((f) => readFileSync(join(ext, f), 'utf8')),
      backgroundText: readFileSync(join(ext, 'background.js'), 'utf8')
    });
    for (const p of ['extension/background.js', 'extension/marketing-export-guard.js', 'extension/status-guard.js', 'extension/yt-loading-boot.js', 'extension/dist/yt-background.js']) {
      expect(hand.has(p), p).toBe(true);
    }
  });

  it('CI の PR で、build(npm run verify)のあとに走る', () => {
    const ci = readFileSync(join(root, '.github/workflows/ci.yml'), 'utf8');
    const verify = ci.indexOf('run: npm run verify');
    const check = ci.indexOf('run: node scripts/check-unbuilt-edits.mjs --base HEAD^1');
    expect(verify).toBeGreaterThan(0);
    expect(check).toBeGreaterThan(verify);
    expect(ci).toContain('npm run check:unbuilt-edits:selftest');
  });
});
