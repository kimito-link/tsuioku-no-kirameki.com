import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyTextWithFallback } from '../lib/copyTextWithFallback.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(here, 'comeview-entry.js'), 'utf8');

// コメビュの「コピー」は navigator.clipboard.writeText を同期の try で呼んでいたため、
// Promise の失敗(窓にフォーカスが無い・OBS など)を拾えず、予備のコピーに進まないまま何も写らなかった。
describe('コメビュのコピーは writeText が失敗しても予備のコピーに進む', () => {
  it('writeText を投げっぱなしにしない', () => {
    expect(src).not.toMatch(/void navigator\.clipboard\.writeText/);
    expect(src).toMatch(/return copyTextWithFallback\(String\(text \|\| ''\)\);/);
  });

  it('ID の「コピー」ボタンは結果を表示して元の文言に戻す', () => {
    expect(src).toMatch(/const r = await copyTextToClipboard\(copyValue\);/);
    expect(src).toMatch(/setTimeout\(\(\) => \{ cp\.textContent = 'コピー'; \}, 1500\);/);
  });

  it('writeText が Promise で失敗したら execCommand で写す', async () => {
    const copied = [];
    const ta = { value: '', style: {}, focus() {}, select() {}, remove() {} };
    const doc = {
      body: { appendChild: () => {} },
      createElement: () => ta,
      execCommand: (cmd) => {
        copied.push([cmd, ta.value]);
        return true;
      }
    };
    const clipboard = { writeText: () => Promise.reject(new Error('Document is not focused.')) };
    const r = await copyTextWithFallback('12345', { clipboard, doc });
    expect(r).toBe('execCommand');
    expect(copied).toEqual([['copy', '12345']]);
  });
});
