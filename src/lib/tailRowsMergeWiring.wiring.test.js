import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * テール(未畳み込みの新着)を表示用の行へ足す箇所は、すべて mergeTailRowsIntoDisplay を通す(v0.1.1678)。
 *   生の `.concat(tail…)` が残ると、csummary.recent と ctail の重なりで表示行が二重(25→50)になり、
 *   単調増加ゲートで過大な記録件数が居座る(e2e snapshot-fetch-hang-resilient で再現)。
 */
const read = (rel) => readFileSync(path.join(process.cwd(), rel), 'utf8').replace(/\r\n/g, '\n');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');

// popup の全件読み(readAllCommentsForLive)は共有の lib/readAllCommentsForLive.js へ任せた(取り置きも足す)ので、
//   その1か所は lib 側で数える(合計 6 か所は変わらない)。
//   popup の描き直しの2か所は withTailRows(控えを覚えてから足す)1つにまとめたので、生の呼び出しは 2 か所。
const SITES = [
  { file: 'src/extension/popup-entry.js', min: 2 },
  { file: 'src/lib/readAllCommentsForLive.js', min: 3 }
];

describe('テールの連結は mergeTailRowsIntoDisplay を通す', () => {
  for (const { file, min } of SITES) {
    it(`★${file}: 生の concat(tail…) が残っておらず、helper を ${min} 回以上使う`, () => {
      const src = strip(read(file));
      expect(src).not.toMatch(/\.concat\(\s*(tailDisplayRows|tail)\s*\)/);
      expect(src).toContain("from '../lib/mergeTailRowsIntoDisplay.js'".replace('../lib/', file.startsWith('src/lib/') ? './' : '../lib/'));
      const uses = src.match(/mergeTailRowsIntoDisplay\(/g) || [];
      expect(uses.length).toBeGreaterThanOrEqual(min);
      if (file.endsWith('popup-entry.js')) expect((src.match(/arr = withTailRows\(arr[,)]/g) || []).length).toBe(2);
    });
  }

  it('書き出し画面は全件読み(readCommentsForExport)に任せ、テールを生で連結しない', () => {
    const src = strip(read('src/extension/marketing-export-entry.js'));
    expect(src).not.toMatch(/\.concat\(\s*(tailDisplayRows|tail)\s*\)/);
    expect(src).toContain('readCommentsForExport(');
    expect(src).not.toContain('mergeTailRowsIntoDisplay(');
  });
});
