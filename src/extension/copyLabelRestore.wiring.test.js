import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (f) => readFileSync(path.join(here, f), 'utf8');

// 「📋 URLをコピー」を 1.8 秒以内に2回押すと、2回目は「✓ コピーしました」を戻り先として覚えるため、
// あとから動くタイマーがその文言に戻し、ボタンがずっと「✓ コピーしました」のままになっていた。
describe('URLコピーのボタンは連打しても元の文言に戻る', () => {
  for (const f of ['live-view-entry.js', 'status-entry.js']) {
    it(`${f}: 戻り先を押した時点の表示から取らない`, () => {
      const src = read(f);
      expect(src).not.toMatch(/const prev = copyBtn\.textContent;/);
      expect(src).toMatch(/const prev = '📋 URLをコピー';/);
      expect(src).toMatch(/setTimeout\(\(\) => \{ copyBtn\.textContent = prev; \}, 1800\);/);
    });
  }
});
