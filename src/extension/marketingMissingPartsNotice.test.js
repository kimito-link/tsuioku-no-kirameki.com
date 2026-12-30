import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// ギフト等の読み込みや章の生成が失敗・打ち切りになったら、欠けたまま成功として黙って出さない。
describe('マーケ分析レポートの欠けを完了の画面で知らせる', () => {
  const src = readFileSync(new URL('./marketing-export-entry.js', import.meta.url), 'utf8');

  it('読み込み・章の失敗を集め、完了の文に出す', () => {
    expect(src).toContain('const missingParts = [];');
    expect(src).toContain("missingParts.push('ギフト・広告・発言・影響力');");
    expect(src).toContain("missingParts.push('メディアキット');");
    expect(src).toContain("missingParts.push('コメント記録');");
    const done = src.indexOf('showDoneStage(\n');
    expect(done).toBeGreaterThan(0);
    expect(src.slice(done, done + 600)).toContain("missingParts.length ? `\\n一部（${missingParts.join('・')}）");
  });
});
