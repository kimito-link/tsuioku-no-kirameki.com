import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// extension/background.js(直書きの SW)から、更新のときにタブを読み直す部分を切り出して動かす
const here = dirname(fileURLToPath(import.meta.url));
const sw = readFileSync(join(here, '../../extension/background.js'), 'utf8');
const cut = (from, to) => {
  const i = sw.indexOf(from);
  const j = sw.indexOf(to, i);
  expect(i).toBeGreaterThan(-1);
  expect(j).toBeGreaterThan(i);
  return sw.slice(i, j);
};
const block = [
  "const MATCH_PATTERNS = ['https://*.nicovideo.jp/*'];",
  cut('async function queryTargetTabs', 'const NLS_BOOT_FILES'),
  cut('async function reloadExistingWatchTabs', '\n/**\n * manifest に side_panel'),
].join('\n');

/** @param {string[]} urls @param {{ store?: boolean }} [opts] */
async function runUpdate(urls, { store = true } = {}) {
  const reloaded = [];
  const tabs = urls.map((url, i) => ({ id: i + 1, url }));
  const chrome = {
    tabs: {
      TAB_ID_NONE: -1,
      query: async (q) => (q && q.active ? [tabs[0]] : tabs),
      reload: async (id) => reloaded.push(tabs[id - 1].url),
    },
    runtime: { getManifest: () => (store ? { update_url: 'https://clients2.google.com/service/update2/crx' } : {}) },
    storage: { local: { set: async () => {} } },
  };
  const fn = new Function('chrome', `${block}\nreturn reloadExistingWatchTabs;`);
  await fn(chrome)('update');
  return reloaded;
}

describe('ストアの更新で読み直すタブ', () => {
  it('ニコ生の配信のページは読み直す(古い記録の仕組みを残さない)', async () => {
    const r = await runUpdate(['https://live.nicovideo.jp/watch/lv123456']);
    expect(r).toEqual(['https://live.nicovideo.jp/watch/lv123456']);
  });

  it('ニコニコ動画の視聴ページも読み直す(会場モードが載るため)', async () => {
    const r = await runUpdate(['https://www.nicovideo.jp/watch/sm9']);
    expect(r).toEqual(['https://www.nicovideo.jp/watch/sm9']);
  });

  it('トップ・大百科・設定など、記録と関係ないニコニコのページは読み直さない(書きかけが消える)', async () => {
    const r = await runUpdate([
      'https://www.nicovideo.jp/',
      'https://dic.nicovideo.jp/a/test',
      'https://account.nicovideo.jp/my/account',
      'https://seiga.nicovideo.jp/',
      'https://www.nicovideo.jp/my/history',
    ]);
    expect(r).toEqual([]);
  });
});
