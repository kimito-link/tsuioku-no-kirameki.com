import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '../..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

// 2026-12-22 りんく「サムネがないのは？」: /live/total/ でアイコン未設定の人(CDN 404)が空の丸だった。
describe('本番サイトのランキングは、読めないアイコンを空の丸にしない', () => {
  for (const file of ['src/extension/live-total-entry.js', 'src/extension/live-ranking-entry.js']) {
    it(`${file} は失敗したアイコンを avatarFallbackFaceForUrl のゆっくり顔にする`, () => {
      const src = read(file);
      expect(src).toMatch(/avatarFallbackFaceForUrl\([^)]*src\)\s*\|\|\s*noAvatarFace\(\)/);
      expect(src).not.toMatch(/addEventListener\('error'[\s\S]{0,200}className = 'ava'/);
    });
  }
});
