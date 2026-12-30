// privacy-justifications-ja.txt は正本を指すだけのファイル。古い説明文の写しが戻らないことを見る。
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const legacy = read('docs/releases/privacy-justifications-ja.txt');
const canonical = read('docs/releases/cws-submission-texts.md');
const manifest = JSON.parse(read('extension/manifest.json'));

function pasteText(heading) {
  const lines = canonical.split('\n');
  const start = lines.findIndex((l) => l.startsWith(heading));
  expect(start, heading).toBeGreaterThan(-1);
  const end = lines.findIndex((l, i) => i > start && /^#{2,3} /.test(l));
  return lines.slice(start + 1, end < 0 ? undefined : end)
    .filter((l) => l.startsWith('>')).map((l) => l.replace(/^> ?/, '')).join('\n').trim();
}

describe('privacy-justifications-ja.txt', () => {
  it('正本 cws-submission-texts.md への案内だけがあり、古い説明文の写しがない', () => {
    const lines = legacy.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('正本は cws-submission-texts.md です。');
    expect(lines[0]).toContain('このファイルからは貼らないでください。');
    expect(lines[1]).toContain('統一');
    expect(canonical.length).toBeGreaterThan(0);
  });

  it('案内先の正本に、今の権限とその理由がすべてそろっている', () => {
    for (const permission of manifest.permissions) {
      const heading = canonical.split('\n').find((l) => l.startsWith('### ') && l.includes('. ' + permission + ' が必要な理由'));
      expect(heading, permission).toBeTruthy();
      expect(pasteText(heading).length, permission).toBeGreaterThan(0);
    }
    const hosts = manifest.host_permissions.filter((h) => !h.includes(':3456'));
    expect(hosts.filter((h) => !pasteText('### 2-8z.').includes(h))).toEqual([]);
    const optional = pasteText('### 2-8y.');
    expect((manifest.optional_host_permissions || []).filter((h) => !optional.includes(h))).toEqual([]);
    expect(pasteText('### 2-8z.')).toContain('Instagram');
  });

  it('案内先の正本の音声認識とシェアの説明が今の動きと合う', () => {
    const single = pasteText('## 1. 単一用途の説明');
    expect(single).not.toContain('押している間');
    expect(single).toContain('開始から停止まで');
    expect(single).toContain('X に投稿する');
    expect(legacy).not.toContain('ボタンを押している間');
  });
});
