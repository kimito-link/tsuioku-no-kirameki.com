import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const src = readFileSync(path.join(here, 'status-entry.js'), 'utf8');

// 日本語入力では、変換を確定する Enter でも keydown が来る。
// 評判チェックの欄で確定の Enter をチェック開始と取り違えると、変換途中の名前で検索してしまう。
describe('評判チェックの入力欄: 変換確定の Enter ではチェックを始めない', () => {
  it('keydown の Enter 処理が isComposing / keyCode 229 を見ている', () => {
    const at = src.indexOf("getElementById('reputationQuery');\n  if (input)");
    expect(at).toBeGreaterThan(-1);
    const block = src.slice(at, at + 600);
    expect(block).toContain("e.key === 'Enter'");
    expect(block).toMatch(/isComposing/);
    expect(block).toMatch(/229/);
  });
});
