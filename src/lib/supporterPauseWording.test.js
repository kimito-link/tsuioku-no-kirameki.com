import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (path) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8');

describe('サポーターの契約でできることの説明', () => {
  it('サーバーが一時停止を扱わない間は、画面と規約に一時停止ができると書かない', () => {
    const handled = read('src/server/billingApi.js').includes('pause_collection');
    for (const page of ['app/supporter.html', 'tsuioku-no-kirameki/terms.html']) {
      const text = read(page);
      expect(text, page).toContain('解約');
      if (!handled) expect(text, page).not.toContain('一時停止');
    }
  });
});
