import { describe, expect, it } from 'vitest';
import { POP_HELPERS_CSS as css } from './wirePopHelpers.js';

describe("横の欄の下のボタン", () => {
  it('どのスクロール位置でも、ボタンの上で内容の表示を終える', () => {
    const base = css.split('  body:has(> :where(#micQuickOpenBtn, #composeQuickOpenBtn, .nl-pop-top):not([hidden])) > .nl-main {')[1] || '';
    expect(base.split('}')[0]).toContain('margin-bottom: calc(var(--lv-dock-h, 0px) + 72px);');
    const top = css.split('  body:has(> .nl-pop-top:not([hidden])):has(> .nl-compose-fab) > .nl-main {')[1] || '';
    expect(top.split('}')[0]).toContain('margin-bottom: calc(var(--lv-dock-h, 0px) + 120px);');
  });
});
