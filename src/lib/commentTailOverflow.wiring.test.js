import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * テールが溢れたときに古い未畳み込みの行を【黙って】捨てない配線(commentTailBuffer.js の TAIL_HARD_MAX_ROWS)。
 *   以前は TAIL_MAX_ROWS(2000)で切り、console.debug だけで古い行を失っていた(畳み込みが失敗し続けたとき)。
 */
const read = (rel) => readFileSync(path.join(process.cwd(), rel), 'utf8').replace(/\r\n/g, '\n');
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');

function body(src, name) {
  const start = src.indexOf(`async function ${name}(`);
  expect(start).toBeGreaterThan(-1);
  const next = src.indexOf('\nasync function ', start + 10);
  return src.slice(start, next > 0 ? next : undefined);
}

describe('★テールの溢れは数えて画面に出す(黙って捨てない)', () => {
  const src = strip(read('src/extension/content-entry.js'));
  const fn = body(src, 'bufferRowsToTail');

  it('bufferRowsToTail は落とした件数を tailOverflowDroppedCount で数える', () => {
    expect(fn).toContain('tailOverflowDroppedCount(');
    expect(fn).not.toMatch(/=== TAIL_MAX_ROWS/);
  });

  it('落としたときは保存失敗の帯(reportSilentErrorToStorage)へ出す', () => {
    expect(fn).toMatch(/reportSilentErrorToStorage\(\s*'tailOverflow'/);
    expect(fn).toContain('tailOverflowErrorMessage(');
  });
});
