// サイトとサポーター申し込みの通し確認(2026-12-05)で直した所が戻らないための見張り。
//   - プライバシーポリシー・技術記事: スマホ幅(360px)で長い URL・コード・表・画像が横にはみ出していた
//   - サポーターの申し込みページ: 押してから Stripe が開くまで何も変わらず二度押しできた・空のコードで問い合わせていた
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '..', '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

function articleFiles(dir) {
  /** @type {string[]} */
  const out = [];
  for (const name of readdirSync(join(ROOT, dir))) {
    const rel = join(dir, name);
    if (statSync(join(ROOT, rel)).isDirectory()) out.push(...articleFiles(rel));
    else if (name.endsWith('.html')) out.push(rel);
  }
  return out;
}

describe('スマホ幅で横にはみ出さない', () => {
  it('プライバシーポリシーの code は折り返す', () => {
    expect(read('tsuioku-no-kirameki/privacy.html')).toMatch(/code, kbd\{[^}]*overflow-wrap:anywhere/);
  });
  it('技術記事はコード・リンク・表・画像を画面幅に収める', () => {
    const files = articleFiles('tsuioku-no-kirameki/articles');
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const html = read(f);
      expect(html, f).toContain('pre.code{max-width:100%}');
      expect(html, f).toContain('img{max-width:100%;height:auto}');
      expect(html, f).toContain(':not(pre)>code,a{overflow-wrap:anywhere}');
    }
  });
});

describe('サポーターの申し込みページ', () => {
  const js = read('app/supporter.js');
  const html = read('app/supporter.html');
  it('申し込み・契約の画面・PC を移すは押している間ふさぐ', () => {
    expect(js).toContain("busy(btn, true, 'Stripe の画面を開いています…')");
    expect(js).toContain("busy(btn, true, '開いています…')");
    expect(js).toContain("busy(btn, true, '準備しています…')");
    expect(js).toMatch(/addEventListener\('pageshow'/);
  });
  it('コードが空なら問い合わせずに案内する', () => {
    expect(js).toMatch(/if \(!code\) \{ show\(\$\('portalErr'\)/);
    expect(js).toMatch(/if \(!code\) \{ show\(\$\('moveMsg'\)/);
  });
  it('Stripe から戻ったら料金がかかっていないと伝える', () => {
    expect(js).toContain("params.get('canceled') === '1'");
    expect(html).toContain('id="joinInfo"');
  });
});
