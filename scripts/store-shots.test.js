import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
const source = fs.readFileSync(new URL('./store-shots.mjs', import.meta.url), 'utf8');

describe("ストア画像の撮影", () => {
  it('1枚目は公式の見本数をそろえ、保存したコメントを読み込んでから撮る', () => {
    const end = source.indexOf("await sideBySide(ctx, page, panel, '1-panel');");
    const first = source.slice(source.indexOf("if (only.includes('1'))"), end);
    expect(first).not.toContain('panel.reload()');
    expect(first).toContain('await talk(page, rows.length, 20);');
    expect(first).toContain('viewers: 348, comments, adPoints');
    expect(first).toContain("document.getElementById('liveStatComments')");
    expect(first).toContain("document.getElementById('liveStatCommentsOfficial')");
  });
  it('コメントとギフトはページからの通常の取り込みで渡し、保存先へ直接書かない', () => {
    expect(source).toContain("type: 'NLS_INTERCEPT_CHAT_ROWS'");
    expect(source).toContain("type: 'NLS_INTERCEPT_GIFT_USERS'");
    expect(source).toContain('await sendComments(page, rows);');
    expect(source).toContain('await waitForSaved();');
    expect(source).not.toMatch(/nls_comments_/);
    expect(source).not.toMatch(/nls_gift_events_/);
    expect(source).not.toContain('panelSummaryStorageKey');
  });
  it('レポートは撮影時だけ集計の説明を省く', () => {
    const report = source.slice(source.indexOf('async function shootReport'));
    expect(report).toContain('.mkt-header__source,.mkt-header__sub,.mkt-op-why{display:none!important}');
  });
});
