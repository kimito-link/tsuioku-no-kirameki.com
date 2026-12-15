/**
 * フォロー先リストの横断キャッシュ(nls_commenter_following_list_v1)を書く所は、必ず上限を通る。
 *
 * なぜ要るか: 上限(commenterFollowingListCap.js)は upsertFollowingListEntry の中でかけている。
 *   書く所が upsert を通らずに map をいじったり、新しい書き手が増えたりすると、また上限なしで太り続ける。
 *   書き手は content(配信中に 1 名ずつ)と HTML レポート(最大 7 名)の 2 か所だけ、を断言する。
 */
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { readDirEntriesIfPresent, readSourceIfPresent } from '../../tests/helpers/scanSourceFs.js';

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
/** @param {string} rel */
const read = (rel) => String(readSourceIfPresent(path.join(repoRoot, rel)) || '').replace(/\r\n/g, '\n');

const WRITERS = Object.freeze([
  { file: 'src/extension/content-entry.js', fn: 'async function maybeFetchCommenterFollowingListBatchOnce(' },
  { file: 'src/extension/popup/report/htmlReportDocument.js', fn: 'async function attachCommenterFollowingListToReport(' }
]);

/** 書き込みの形: `[KEY…]: x` / `save[KEY…] = x` */
const WRITE_RE = /\[KEY_COMMENTER_FOLLOWING_LIST_CACHE\]\s*(?::|=(?!=))\s*([A-Za-z_$][\w$]*)/g;

/** @param {string} dir @param {string[]} out */
function walk(dir, out) {
  for (const e of readDirEntriesIfPresent(dir)) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== 'dist' && e.name !== 'node_modules') walk(p, out);
    } else if (/\.m?js$/.test(e.name) && !/\.test\.m?js$/.test(e.name)) {
      out.push(p);
    }
  }
  return out;
}

/** @param {string} src @param {string} head 関数の書き出し */
function functionBody(src, head) {
  const start = src.indexOf(head);
  if (start < 0) throw new Error(`関数が見つからない: ${head}`);
  const open = src.indexOf('{', src.indexOf(')', start));
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth += 1;
    else if (src[i] === '}' && --depth === 0) return src.slice(open, i + 1);
  }
  throw new Error(`関数の終わりが見つからない: ${head}`);
}

describe('フォロー先リストの横断キャッシュを書く所は上限を通る', () => {
  it('書き手は content と HTML レポートの 2 か所だけ(キー文字列の直書きも無い)', () => {
    /** @type {string[]} */
    const writers = [];
    for (const f of walk(path.join(repoRoot, 'src'), [])) {
      const text = readSourceIfPresent(f);
      if (text === null) continue;
      const rel = path.relative(repoRoot, f).split(path.sep).join('/');
      if (rel !== 'src/lib/storageKeys.js' && text.includes("'nls_commenter_following_list_v1'")) writers.push(`${rel}(直書き)`);
      if ([...text.matchAll(WRITE_RE)].length) writers.push(rel);
    }
    expect(writers.sort()).toEqual(WRITERS.map((w) => w.file).sort());
  });

  for (const w of WRITERS) {
    it(`${w.file}: 読んだ map を upsertFollowingListEntry だけで変え、その map を書く`, () => {
      const body = functionBody(read(w.file), w.fn);
      expect(body).toMatch(/const followingListMap = normalizeFollowingListMap\(/);
      const written = [...body.matchAll(WRITE_RE)].map((m) => m[1]);
      expect(written).toEqual(['followingListMap']);
      // map を直接いじらない(上限を通らない変更を作らない)
      expect(body).not.toMatch(/followingListMap\s*\[[^\]]*\]\s*=(?!=)/);
      expect(body).not.toMatch(/delete\s+followingListMap/);
      expect(body).not.toMatch(/Object\.assign\(\s*followingListMap/);
      // 書く合図は upsert が true を返したときだけ立つ
      expect(body).toMatch(/if \(entry && upsertFollowingListEntry\(followingListMap, uid, entry\)\) \{\s*listTouched = true;/);
      expect((body.match(/listTouched = true/g) || []).length).toBe(1);
    });
  }

  it('upsertFollowingListEntry は入れたあと capFollowingListMap をかける', () => {
    const body = functionBody(read('src/lib/commenterFollowingListCache.js'), 'export function upsertFollowingListEntry(');
    expect(body).toMatch(/map\[id\] = entry;\s*[\s\S]*capFollowingListMap\(map,/);
    expect(body.indexOf('map[id] = entry')).toBeLessThan(body.indexOf('capFollowingListMap('));
  });
});
