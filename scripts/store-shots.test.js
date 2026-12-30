import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
const source = fs.readFileSync(new URL('./store-shots.mjs', import.meta.url), 'utf8');

describe("ストア画像の撮影", () => {
  it('1枚目は公式の見本数をそろえ、保存したコメントを読み込んでから撮る', () => {
    const end = source.indexOf("await sideBySide(ctx, page, panel, '1-panel');");
    const first = source.slice(source.indexOf("if (only.includes('1'))"), end);
    expect(first).toContain('await panel.reload();');
    expect(first).toContain('viewers: 348, comments, adPoints');
    expect(first).toContain("document.getElementById('liveStatCommentsOfficial')");
  });
  it('レポートは撮影時だけ集計の説明を省く', () => {
    const report = source.slice(source.indexOf('async function shootReport'));
    expect(report).toContain('.mkt-header__source,.mkt-header__sub,.mkt-op-why{display:none!important}');
  });
});
