import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

/**
 * 配線テスト: SW backfill の取り置き畳み込みが「読んだ分だけ消す」純関数に繋がっているか。
 * 手順そのものは src/lib/swBackfillStagingFold.test.js で検査済み。ここで見るのは
 *   - content-entry.js の畳み込みが foldSwBackfillStagingOnce を使い、キーを丸ごと消していないこと
 *   - 関門で落とした事実(persistCommentRows の戻り値)を渡していること
 *   - 新しい取り置き(storage.onChanged)で kick OFF の1回 latch を解くこと
 */
const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(here, 'content-entry.js'), 'utf8');

function functionBody(name) {
  const start = source.indexOf(`async function ${name}(`);
  expect(start).toBeGreaterThan(-1);
  const end = source.indexOf('\n}\n', start);
  return source.slice(start, end);
}

describe('SW backfill 取り置き畳み込みの配線', () => {
  it('foldSwBackfillStagingOnce を import して使う', () => {
    expect(source).toMatch(
      /import\s*\{[^}]*foldSwBackfillStagingOnce[^}]*\}\s*from\s*'\.\.\/lib\/swBackfillStagingFold\.js'/
    );
    expect(functionBody('maybeFoldSwBackfillStaging')).toContain('foldSwBackfillStagingOnce(');
  });

  it('★flush の後にキーを無条件で消さない(消すのは純関数の判断だけ)', () => {
    const body = functionBody('maybeFoldSwBackfillStaging');
    expect(body).not.toMatch(/await\s+chrome\.storage\.local\.remove\(\s*key\s*\)/);
    expect(body).toMatch(/persistRows:\s*\(rows\)\s*=>\s*persistCommentRows\(/);
  });

  it('persistCommentRows は関門落ちを false で返す', () => {
    const start = source.indexOf('function persistCommentRows(');
    const body = source.slice(start, source.indexOf('\n}\n', start));
    expect(body).toMatch(/if \(!gate\.pass\) \{[\s\S]*?return !filtered\.length;/);
    expect(body).toMatch(/return true;\s*$/);
  });

  it('★今の配信の取り置きが書かれたら latch を解く', () => {
    expect(source).toMatch(
      /changes\[swStagedKey\][\s\S]{0,200}isSwBackfillStagedForLive\(changes\[swStagedKey\]\.newValue[\s\S]{0,80}_swStagingFoldedForLiveId = ''/
    );
  });
});
