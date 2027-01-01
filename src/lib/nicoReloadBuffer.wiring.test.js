import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const content = readFileSync(new URL('../extension/content-entry.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');

// Issue 2529: 記録中に拡張が入れ替わると、届いた直後のコメントが欠けた。画面ごとの配線が外れたら赤にする。
describe('ニコ生の受信の入口が、入れ替えをまたぐ控えを使う', () => {
  it('受けた行を控え、ページを離れるときに退避し、読み込み直したら戻す', () => {
    expect(content).toContain('reloadBuffer.track(filtered)');
    expect(content).toMatch(/addEventListener\('pagehide', \(\) => \{\n\s+reloadBuffer\.save\(\);/);
    expect(content).toContain('flushNdgrChatRowsBatch(reloadBuffer.take())');
    expect(content).toContain('reloadBuffer.settle(batch, guarded)');
  });
});
