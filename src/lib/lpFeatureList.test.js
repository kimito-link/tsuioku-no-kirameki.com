/**
 * 紹介ページの「全部の機能」に、拡張へ足した機能の書き忘れが無いか。
 * 画面(HTML)にあるボタン・設定は必ず scripts/lp-feature-controls.json のどこかに載せる。
 * JS が作るボタン(会場など)は見ていない。
 */
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

const PAGES = ['popup', 'yt-sidepanel', 'status', 'comeview', 'yt-comeview'];
const controls = JSON.parse(readFileSync('scripts/lp-feature-controls.json', 'utf8'));
const listed = [...Object.values(controls.features).flat(), ...controls.notListed];

/** @param {string} html */
function controlIds(html) {
  return [...html.replace(/<!--[\s\S]*?-->/g, '').matchAll(/<(?:button|input|select|textarea)\b([^>]*)>/g)]
    .map((m) => m[1].match(/\sid="([^"]+)"/)?.[1])
    .filter((id) => id !== undefined);
}

describe('紹介ページの「全部の機能」', () => {
  const inScreens = new Set(PAGES.flatMap((p) => controlIds(readFileSync(`extension/${p}.html`, 'utf8'))));

  it('拡張の画面のボタン・設定は、どの機能の物かが全部書いてある', () => {
    expect(inScreens.size).toBeGreaterThan(100);
    expect(
      [...inScreens].filter((id) => !listed.includes(id)),
      '新しい機能なら紹介ページの「全部の機能」に1行足し、scripts/lp-feature-controls.json にも書く'
    ).toEqual([]);
  });

  it('消えたボタンや、2か所に書いたボタンが残っていない', () => {
    expect(listed.filter((id) => !inScreens.has(id))).toEqual([]);
    expect(listed.filter((id, i) => listed.indexOf(id) !== i)).toEqual([]);
  });

  it('機能の名前は、紹介ページの一覧の行にある', () => {
    const page = readFileSync('tsuioku-no-kirameki/index.html', 'utf8');
    const list = page.slice(page.indexOf('id="lp-sb-all"'), page.indexOf('id="lp-sb-trust"'));
    const rows = [...list.matchAll(/<th scope="row">([^<]+)<\/th>/g)].map((m) => m[1]);
    expect(Object.keys(controls.features).filter((name) => !rows.includes(name))).toEqual([]);
  });
});
