import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(here, 'popup-entry.js'), 'utf8');

// 日本語入力では、変換を取り消す Esc でも keydown が来る(会場の Esc は v0.1.1657 で除外済み)。
// ポップアップの Esc も同じく除かないと、コメントを打ちながら変換を取り消しただけで
// 盛り上げワード一覧が閉じて入力欄からフォーカスが外れたり、ピン留めが外れたりする。
describe('ポップアップの Esc: 変換取消の Esc では閉じない', () => {
  // needle の直前にある Escape 判定の行を返す(同じ文の別の場所と取り違えない)
  const escLineBefore = (needle) => {
    const at = src.indexOf(needle);
    expect(at).toBeGreaterThan(-1);
    const head = src.slice(Math.max(0, at - 400), at);
    const lines = head.split(/\r?\n/).filter((l) => l.includes("'Escape'"));
    expect(lines.length).toBeGreaterThan(0);
    return lines[lines.length - 1];
  };
  it('盛り上げワード一覧を閉じる Esc が isComposing / keyCode 229 を見ている', () => {
    const block = escLineBefore("if (cheerPaletteEl.hidden) return;\n      e.stopPropagation();");
    expect(block).toMatch(/e\.isComposing/);
    expect(block).toMatch(/e\.keyCode === 229/);
  });
  it('ピン留めしたコメントを外す Esc が isComposing / keyCode 229 を見ている', () => {
    const block = escLineBefore('if (!STORY_GROWTH_STATE.pinnedCommentId) return;\n    ev.preventDefault();');
    expect(block).toMatch(/ev\.isComposing/);
    expect(block).toMatch(/ev\.keyCode === 229/);
  });
});
