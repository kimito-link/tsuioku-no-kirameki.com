import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = join(__dirname, '../..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

// 2026-12-22 りんく「サムネがないのは？」「設定してない人はニコニコでも灰色…本家によせて」:
// /live/total/ と /live/ でアイコン未設定の人(CDN 404・公式の blank.jpg)が空の丸だった。
describe('本番サイトのランキングは、アイコン未設定の人に本家の未設定アイコンを出す', () => {
  for (const file of ['src/extension/live-total-entry.js', 'src/extension/live-ranking-entry.js']) {
    it(`${file}`, () => {
      const src = read(file);
      expect(src).toMatch(/NICONICO_OFFICIAL_DEFAULT_USERICON_HTTPS as NICO_BLANK_ICON/);
      expect(src).toMatch(/\.src = NICO_BLANK_ICON/);
      expect(src).not.toContain(`'<span class="ava"></span>'`);
      expect(src).not.toMatch(/addEventListener\('error'[\s\S]{0,200}className = 'ava'/);
    });
  }
});
