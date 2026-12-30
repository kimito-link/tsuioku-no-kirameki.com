import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('サポーターの契約でできることの説明', () => {
  // 一時停止はサーバーが扱わない。扱うようにしたら、この検査ごと見直す。
  it.each(['app/supporter.html', 'tsuioku-no-kirameki/terms.html'])('%s に、使えない一時停止を書かない', (page) => {
    const text = read(page);
    expect(text).toContain('解約');
    expect(text).not.toContain('一時停止');
  });
});
