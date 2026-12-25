/**
 * 公式サイトのトップと説明ページ(2026-12-25 にトップから分けた)のつながりを守る。
 * 拡張のポップアップや SNS には「/#節」のリンクが残っているので、移した節の行き先を欠かさない。
 */
import path from 'node:path';
import vm from 'node:vm';
import { existsSync, readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';

const SITE = path.resolve('tsuioku-no-kirameki');
const read = (p) => readFileSync(path.join(SITE, p), 'utf8');
const DETAIL = ['features', 'guide', 'report', 'records', 'story'];
const pages = Object.fromEntries(['index', ...DETAIL].map((n) => [`${n}.html`, read(`${n}.html`)]));
const idsOf = (html) => [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
const ids = Object.fromEntries(Object.entries(pages).map(([n, html]) => [n, new Set(idsOf(html))]));

/** @param {string} hash */
function openTop(hash) {
  /** @type {string | null} */
  let to = null;
  vm.runInNewContext(read('assets/js/lp-moved.js'), {
    location: { hash, search: '', replace: (/** @type {string} */ u) => { to = u; } }
  });
  return to;
}

describe('公式サイトのトップと説明ページ', () => {
  it('説明ページの節は、トップの「/#節」からも同じ節へ行ける', () => {
    for (const n of DETAIL) {
      const sections = [...pages[`${n}.html`].matchAll(/<section[^>]*\sid="([^"]+)"/g)].map((m) => m[1]);
      expect(sections.length).toBeGreaterThan(1);
      for (const id of sections) expect(openTop(`#${id}`), id).toBe(`${n}.html#${id}`);
    }
  });

  it('一覧の行き先はすべて実在し、トップに残した節は送らない', () => {
    const table = [...read('assets/js/lp-moved.js').matchAll(/'([\w-]+)'(?=[,\n])/g)].map((m) => m[1]);
    expect(table.length).toBeGreaterThan(80);
    for (const id of table) {
      const [page, hash] = String(openTop(`#${id}`)).split('#');
      expect(ids[page]?.has(hash), id).toBe(true);
    }
    for (const id of ids['index.html']) expect(openTop(`#${id}`), id).toBe(null);
  });

  it('ページの中とページどうしの #リンク、メニューの行き先が実在する', () => {
    const check = (/** @type {string} */ from, /** @type {string} */ href) => {
      const m = href.match(/^(\.\/|[a-z]+\.html)?#(.+)$/);
      if (!m) return;
      const page = m[1] === './' ? 'index.html' : m[1] || from;
      expect(ids[page]?.has(m[2]), `${from} → ${href}`).toBe(true);
    };
    for (const [n, html] of Object.entries(pages)) {
      for (const m of html.matchAll(/href="([^"]*#[^"]+)"/g)) check(n, m[1]);
    }
    const nav = [...read('assets/js/site-chrome-lp.js').matchAll(/\['([^']+)', '[^']+'/g)].map((m) => m[1]);
    expect(nav.length).toBeGreaterThan(20);
    for (const h of nav) {
      check('index.html', h);
      if (/\.html$/.test(h)) expect(existsSync(path.join(SITE, h)), h).toBe(true);
    }
  });

  it('説明ページは自分の canonical を持ち、版の番号を頭に書かない(版上げで直す所を増やさない)', () => {
    for (const n of DETAIL) {
      const html = pages[`${n}.html`];
      expect(html).toContain(`<link rel="canonical" href="https://tsuioku-no-kirameki.com/${n}.html">`);
      expect(html.match(/<h1[ >]/g)).toHaveLength(1);
      expect(html.slice(0, html.indexOf('</head>'))).not.toMatch(/v0\.1\.\d+/);
      expect(html).not.toContain('data-version=');
      expect(pages['index.html']).toContain(`href="${n}.html"`);
      expect(read('sitemap.xml')).toContain(`https://tsuioku-no-kirameki.com/${n}.html`);
    }
  });
});
