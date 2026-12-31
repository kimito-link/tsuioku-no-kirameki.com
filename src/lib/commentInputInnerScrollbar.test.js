import { describe, expect, it } from 'vitest';
import { COMMENT_COMPOSE_LAYOUT_CSS } from './commentComposeLayout.js';

/*
 * 2026-12-30「POP の内側にスクロールバーが出てしまう」
 * 残り文字用の padding-bottom: 24px を足したあと、横の欄の入力欄は上限 約52px に抑えられ、
 * 空でも1行が収まらず縦バー(上下の矢印つき)が出ていた(scrollHeight 53 > clientHeight 50)。
 * 1行 + 上下の余白 + 枠ぶんの高さを最低限確保していることを固定する。
 */
describe('コメント入力欄の内側に縦バーを出さない', () => {
  const css = COMMENT_COMPOSE_LAYOUT_CSS;
  const start = css.indexOf('.nl-comment-compose__field #commentInput');
  const body = css.slice(start, css.indexOf('}', start)).replace(/\/\*[\s\S]*?\*\//g, ' ');

  it('入力欄の規則がある', () => {
    expect(start).toBeGreaterThan(-1);
  });

  it('残り文字のための下の余白は残す', () => {
    expect(body).toMatch(/padding-bottom:\s*24px/);
  });

  it('1行と上下の余白と枠が入る高さを最低限にする', () => {
    const m = /min-height:\s*calc\(1lh\s*\+\s*(\d+)px\)/.exec(body);
    expect(m).toBeTruthy();
    // 上 10px + 下 24px + 枠 1px×2 = 36px
    expect(Number(m[1])).toBeGreaterThanOrEqual(36);
  });
});
