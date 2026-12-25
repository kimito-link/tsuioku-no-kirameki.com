import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = join(__dirname, '..', '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

/** @param {string} dir */
function walk(dir) {
  /** @type {string[]} */
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (/\.(js|mjs)$/.test(name) && !name.includes('.test.')) out.push(p);
  }
  return out;
}

describe('影響力の人数の控え(nls_influence_v1)を書くのは裏方だけ', () => {
  it('src と YouTube 同梱分のどこも控えを直接書かない(書く中身を作るのは influenceCacheOwner.js の1か所)', () => {
    const files = [...walk(join(ROOT, 'src')), ...walk(join(ROOT, 'extension-youtube', 'src'))];
    const writers = files
      .filter((p) => /\[INFLUENCE_(?:CACHE|NEW)_KEY\]\s*:|['"]nls_influence_(?:new_)?v1['"]\s*\]?\s*:/.test(readFileSync(p, 'utf8')))
      .map((p) => relative(ROOT, p).replace(/\\/g, '/'));
    expect(writers).toEqual(['src/lib/influenceCacheOwner.js']);
  });

  it('控えを読む所は、2つの鍵を influenceMapFromBag で1つにする(片方だけ読むと、最近足した人が出ない)', () => {
    const files = [...walk(join(ROOT, 'src')), ...walk(join(ROOT, 'extension-youtube', 'src'))];
    const readers = files
      .filter((p) => /\[INFLUENCE_(?:CACHE|NEW)_KEY\](?!\s*:)/.test(readFileSync(p, 'utf8')))
      .map((p) => relative(ROOT, p).replace(/\\/g, '/'));
    expect(readers.sort()).toEqual(['src/extension/influenceMarks.js', 'src/lib/influenceCacheOwner.js', 'src/lib/influentialViewer.js']);
  });

  it('裏方が読み込まれ、ページ側は人数をメッセージで送る', () => {
    expect(read('extension/background.js')).toContain("importScripts('dist/influence-cache-sw.js')");
    expect(read('scripts/build.mjs')).toContain("outfile: 'extension/dist/influence-cache-sw.js'");
    expect(read('src/extension/influence-cache-sw-entry.js')).toContain('createInfluenceCacheOwner');
    const client = read('src/extension/influenceCacheClient.js');
    expect(client).toContain('sendInfluencePairs(');
    expect(client).not.toMatch(/store\.set\(/);
  });
});
