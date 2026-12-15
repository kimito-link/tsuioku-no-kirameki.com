import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(here, 'live-view-entry.js'), 'utf8');

// 応援ライブビューの「URLをコピー」は writeText が断られると「手動で選択」と出すだけで、
// 予備のコピーも URL の選択もしていなかった。
describe('ライブビューの公開URLのコピー', () => {
  it('writeText だけに頼らず予備のコピーまで試す', () => {
    expect(src).not.toMatch(/await navigator\.clipboard\.writeText\(publicUrl\)/);
    expect(src).toMatch(/const r = await copyTextWithFallback\(publicUrl\);/);
  });
  it('写せなかったときは URL を選んでから知らせる', () => {
    expect(src).toMatch(/selectAllChildren\(urlBox\)/);
  });
});
