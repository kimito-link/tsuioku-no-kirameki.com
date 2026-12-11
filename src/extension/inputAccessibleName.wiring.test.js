import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * 文字を入れる欄(text / search)に名前があるか。placeholder は打ち始めると消えるので名前にならない。
 * aria-label・aria-labelledby・title・<label for>・<label> の内側のどれかがあれば合格。
 * @param {string} html
 */
function unnamedTextInputs(html) {
  const out = [];
  for (const m of html.matchAll(/<input\b[^>]*>/g)) {
    const tag = m[0];
    const type = (tag.match(/\btype="([^"]+)"/) || [])[1] || 'text';
    if (type !== 'text' && type !== 'search') continue;
    if (/\baria-label(ledby)?=|\btitle=/.test(tag)) continue;
    const id = (tag.match(/\bid="([^"]+)"/) || [])[1];
    if (id && html.includes(`for="${id}"`)) continue;
    const before = html.slice(0, m.index);
    if (before.lastIndexOf('<label') > before.lastIndexOf('</label>')) continue;
    out.push(tag.replace(/\s+/g, ' ').slice(0, 80));
  }
  return out;
}

const root = resolve(__dirname, '../..');

describe('文字を入れる欄には読み上げ用の名前がある', () => {
  const htmlFiles = readdirSync(resolve(root, 'extension')).filter((f) => f.endsWith('.html'));
  for (const f of htmlFiles) {
    it(`extension/${f}`, () => {
      expect(unnamedTextInputs(readFileSync(resolve(root, 'extension', f), 'utf8'))).toEqual([]);
    });
  }

  it('保存した記録ページの横断検索欄', () => {
    const src = readFileSync(resolve(root, 'src/extension/popup/report/htmlReportDocument.js'), 'utf8');
    expect(unnamedTextInputs(src)).toEqual([]);
  });
});
