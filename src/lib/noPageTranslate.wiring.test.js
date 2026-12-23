/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { appendPageUi } from './noPageTranslate.js';

/** 配信ページの中で動くファイル(拡張の画面だけで動くものは含めない) */
const PAGE_FILES = [
  'src/extension/content-entry.js',
  'src/extension/venueBar.js',
  'src/lib/venueOverlayHost.js',
  ...readdirSync('extension-youtube/src')
    .filter((f) => /content.*entry\.js$|^venue-inline-entry\.js$|^ytVenueVideoFallback\.js$/.test(f))
    .map((f) => `extension-youtube/src/${f}`),
];

describe('配信ページに出す部品はページ翻訳の対象から外す', () => {
  it('印を付けてから足す', () => {
    const el = document.createElement('div');
    appendPageUi(document.body, el);
    expect(el.parentElement).toBe(document.body);
    expect(el.getAttribute('translate')).toBe('no');
  });

  it.each(PAGE_FILES)('%s は html / body の直下に直接足さない', (file) => {
    const src = readFileSync(file, 'utf8');
    expect(src.match(/(?<!\|\| \w+\.|\|\| )\b\w+\.(?:body|documentElement)\.(?:append|appendChild|prepend|insertBefore)\(.*/g) || []).toEqual([]);
  });

  it.each(['popup', 'sidepanel', 'venue', 'comeview'])('%s.html はページごと外す', (name) => {
    expect(readFileSync(`extension/${name}.html`, 'utf8')).toMatch(/^<!DOCTYPE html><html lang="ja"[^>]* translate="no">/);
  });
});
