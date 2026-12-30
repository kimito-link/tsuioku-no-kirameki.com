import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { marketingExportTabTitle } from './marketingExportTabState.js';

const here = dirname(fileURLToPath(import.meta.url));
const entry = readFileSync(join(here, '../extension/marketing-export-entry.js'), 'utf8');
const html = readFileSync(join(here, '../../extension/marketing-export.html'), 'utf8');

/** 関数の中身(次の function まで)を取り出す */
const body = (name) => {
  const i = entry.indexOf(`function ${name}(`);
  expect(i).toBeGreaterThan(-1);
  const j = entry.indexOf('\nfunction ', i + 10);
  return entry.slice(i, j < 0 ? undefined : j);
};

describe('マーケ分析タブの題名(タブに出る名前)', () => {
  it('待っているときの題名は、ページの <title> と同じ', () => {
    expect(html).toContain(`<title>${marketingExportTabTitle('wait')}</title>`);
  });

  it('終わった・失敗した・サポーター向けで、それぞれ「準備中」以外の題名になる', () => {
    for (const st of /** @type {const} */ (['done', 'error', 'lock'])) {
      expect(marketingExportTabTitle(st)).not.toContain('準備中');
      expect(marketingExportTabTitle(st)).toContain('追憶のきらめき');
    }
    expect(new Set(['wait', 'done', 'error', 'lock'].map((s) => marketingExportTabTitle(/** @type {any} */ (s)))).size).toBe(4);
  });

  it('画面を切り替えるたびに、タブの題名も変える', () => {
    expect(body('showDoneStage')).toMatch(/document\.title = marketingExportTabTitle\('done'\)/);
    expect(body('showErrorStage')).toMatch(/document\.title = marketingExportTabTitle\('error'\)/);
    expect(body('showLockStage')).toMatch(/document\.title = marketingExportTabTitle\('lock'\)/);
  });
});

describe('マーケ分析タブの「もう一度実行」', () => {
  it('やり直すときは、待っている間のキャラの台詞をもう一度動かし、題名も戻す', () => {
    expect(body('showErrorStage')).toMatch(/btn\.onclick = \(\) => rebuildReport\(/);
    const retry = body('rebuildReport');
    expect(retry).toMatch(/startWaitCharCycle\(\)/);
    expect(retry).toMatch(/document\.title = marketingExportTabTitle\('wait'\)/);
  });

  it('サポーターのコードを入れて始めるときも、題名を戻す', () => {
    expect(body('showLockStage')).toMatch(/document\.title = marketingExportTabTitle\('wait'\)/);
  });
});
