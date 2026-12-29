/**
 * 公式サイトの説明ページが「ポップアップの「◯◯」ボタン」と案内するとき、その名前のボタンが
 * いまのポップアップ（extension/popup.html）に本当にあるかを見る。
 * 2026-12-24 にポップアップの保存ボタンを「レポート」に改めたのに、report.html は前の「📊 マーケ」の
 * ままで、利用者が無いボタンを探すことになっていた。
 */
import path from 'node:path';
import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { Window } from 'happy-dom';

const read = (/** @type {string} */ p) => readFileSync(path.resolve(p), 'utf8');

/** @param {string} html */
function parse(html) {
  const w = new Window({ settings: { disableJavaScriptEvaluation: true, disableCSSFileLoading: true, disableJavaScriptFileLoading: true } });
  w.document.write(html);
  return w.document;
}

const norm = (/** @type {string} */ s) => s.replace(/\s+/g, ' ').trim();

/** ポップアップで見えるボタンの名前（隠したボタンは除く）。 */
function popupButtonNames() {
  const doc = parse(read('extension/popup.html'));
  const names = new Set();
  for (const b of doc.querySelectorAll('button')) {
    if (b.hasAttribute('hidden')) continue;
    names.add(norm(b.textContent || ''));
  }
  return names;
}

const PAGES = ['index', 'features', 'guide', 'report', 'records', 'story'].map((n) => `tsuioku-no-kirameki/${n}.html`);

/** @param {string} file */
function popupButtonMentions(file) {
  const text = norm(parse(read(file)).body.textContent || '');
  return [...text.matchAll(/ポップアップの「([^」]{1,30})」ボタン/g)].map((m) => m[1]);
}

describe('説明ページが名指しするポップアップのボタン', () => {
  it('レポートの保存ボタンの名前を「レポート」と書く（いまのポップアップと同じ）', () => {
    expect(popupButtonNames().has('レポート')).toBe(true);
    expect(popupButtonMentions('tsuioku-no-kirameki/report.html')).toContain('レポート');
  });

  it('「ポップアップの「◯◯」ボタン」の◯◯は、どのページでもいまのポップアップにあるボタン', () => {
    const names = popupButtonNames();
    for (const file of PAGES) {
      for (const name of popupButtonMentions(file)) expect(names.has(norm(name)), `${file}: 「${name}」`).toBe(true);
    }
  });
});
