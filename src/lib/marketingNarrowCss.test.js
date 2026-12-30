// 2026-12-31: 横の欄を開いた幅とスマホの幅で、レポートの棒がつぶれ、表が幅の途中で切れて横スクロールになっていた。
//   見え方は tests/e2e/marketing-report-narrow.spec.js が全サービスで測る。ここは、原因だった指定が戻ったらすぐ赤くする。
import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

const read = (/** @type {string} */ name) => readFileSync(new URL(name, import.meta.url), 'utf8');

describe('狭い幅のレポートの表', () => {
  it('ランキングの表に、画面より広い最小幅を付けない', () => {
    const css = read('./marketingChartsHtml.js');
    expect(css).not.toMatch(/\.mkt-rank\s*\{[^}]*min-width:\s*\d{3}/);
    expect(css).not.toMatch(/\.mkt-rank-table\s*\{[^}]*display:\s*block/);
    expect(css).toContain('.mkt-rank tbody th{white-space:normal}');
  });
  it('メディアキットの表は、狭い幅で折り返す', () => {
    const src = read('./mediaKitHtml.js');
    const narrow = src.slice(src.search(/@media[^{]*640px/));
    expect(narrow).toMatch(/table\s*\{\s*min-width:\s*0;/);
    expect(narrow).toMatch(/tbody td\s*\{\s*white-space:\s*normal;/);
  });
});
