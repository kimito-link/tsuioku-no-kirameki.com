/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { appendPageUi, setFixedLabel } from './noPageTranslate.js';

/** 配信ページの中で動く入口 */
const PAGE_ENTRIES = [
  'src/extension/content-entry.js',
  ...readdirSync('src/extension').filter((f) => /video-watch.*entry\.js$/.test(f)).map((f) => `src/extension/${f}`),
  ...readdirSync('extension-youtube/src')
    .filter((f) => /content.*entry\.js$|^venue-inline-entry\.js$/.test(f))
    .map((f) => `extension-youtube/src/${f}`),
];

/** 入口から読み込まれるファイルを全部たどる(部品を別のファイルに分けても漏れない) */
function filesReachedFrom(entries) {
  const seen = new Map();
  const queue = [...entries];
  while (queue.length) {
    const file = queue.pop();
    if (seen.has(file) || !file.endsWith('.js') || !existsSync(file)) continue;
    const text = readFileSync(file, 'utf8');
    seen.set(file, text);
    for (const [, spec] of text.matchAll(/(?:from\s+|import\(\s*|import\s+)['"](\.[^'"]+)['"]/g)) {
      queue.push(path.posix.join(path.posix.dirname(file), spec));
    }
  }
  return seen;
}

const ADD = '(?:append|appendChild|prepend|insertBefore)';
const PAGE_ROOT = String.raw`\b\w+\.(?:body|documentElement)`;

/** html / body の直下へ、印を付けずに足している行 */
export function directPageAppends(text) {
  const aliases = [...text.matchAll(new RegExp(String.raw`\b(?:const|let)\s+(\w+)\s*=\s*${PAGE_ROOT}\s*;`, 'g'))].map((m) => m[1]);
  const roots = [PAGE_ROOT, ...new Set(aliases)].join('|');
  const direct = new RegExp(String.raw`(?:${roots})\)?\.${ADD}\((?!style\b|link\b|script\b|s\))`);
  return text.split('\n').filter((l) => direct.test(l) && !/\.head\s*\|\|/.test(l) && !/^\s*(?:\/\/|\*)/.test(l)).map((l) => l.trim());
}

describe('配信ページに出す部品はページ翻訳の対象から外す', () => {
  it('印を付けてから足す。前に入れる場所も選べる', () => {
    const el = document.createElement('div');
    const first = document.createElement('p');
    appendPageUi(document.body, el);
    appendPageUi(document.body, first, el);
    expect([...document.body.children]).toEqual([first, el]);
    expect(el.getAttribute('translate')).toBe('no');
  });

  it('同じ文字のボタンは、文字と控えが一緒に入る', () => {
    const b = document.createElement('button');
    setFixedLabel(b, '送信');
    expect([b.textContent, b.dataset.nlsLabel]).toEqual(['送信', '送信']);
  });

  it('直接足す書き方を見分ける', () => {
    expect(directPageAppends('document.body.appendChild(box);')).toHaveLength(1);
    expect(directPageAppends('(deps.mount || doc.body || doc.documentElement).appendChild(root);')).toHaveLength(1);
    expect(directPageAppends('const mountRoot = doc.documentElement;\nmountRoot.appendChild(host);')).toHaveLength(1);
    expect(directPageAppends('(document.head || document.documentElement).appendChild(style);')).toEqual([]);
    expect(directPageAppends('appendPageUi(document.body, box);')).toEqual([]);
  });

  it('入口から読み込まれる全部のファイルで、html / body の直下に直接足さない', () => {
    const files = filesReachedFrom(PAGE_ENTRIES);
    expect(files.size).toBeGreaterThan(500);
    const found = [...files].flatMap(([file, text]) => directPageAppends(text).map((l) => `${file}: ${l}`));
    expect(found, '配信ページに足す部品は noPageTranslate.js の appendPageUi を通してください').toEqual([]);
  });

  // yt-*.html は、ここにある HTML からビルドで作られる
  const HTML = [
    ...readdirSync('extension').filter((f) => /^(?!yt-).*\.html$/.test(f)).map((f) => `extension/${f}`),
    'app/live-view.html', 'app/live.html', 'app/phone.html',
  ];
  it.each(HTML)('%s はページごと外す', (file) => {
    expect(readFileSync(file, 'utf8')).toMatch(/^<!doctype html>\s*<html [^>]*translate="no"/i);
  });
});
