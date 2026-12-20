import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// NDGR の受信の畳み込みが 184・アカウント種別を落としていた不具合の配線テスト。
//   中身は src/lib/ndgrFlushRowAttrs.test.js で固定済み。ここでは flushNdgrChatRowsBatch が
//   行を自前で組み直さず foldNdgrFlushRows に任せ、その結果を保存に渡しているかを固定する。

const here = path.dirname(fileURLToPath(import.meta.url));
const content = fs.readFileSync(path.join(here, 'content-entry.js'), 'utf8');

function flushBlock() {
  const start = content.indexOf('async function flushNdgrChatRowsBatch(');
  expect(start).toBeGreaterThan(0);
  const end = content.indexOf('\n}\n', start);
  return content.slice(start, end);
}

describe('flushNdgrChatRowsBatch は通信の行を foldNdgrFlushRows で畳む', () => {
  it('foldNdgrFlushRows の結果を merged にする', () => {
    expect(flushBlock()).toMatch(/const merged = foldNdgrFlushRows\(batch\);/);
  });
  it('行を自前で組み直す（項目を選び直して落とす）コードが残っていない', () => {
    const block = flushBlock();
    expect(block).not.toMatch(/byKey\.set\(/);
    expect(block).not.toMatch(/ndgrFlushDedupKey\(/);
  });
  it('畳んだ行を時刻付けして保存する流れは変えない', () => {
    const block = flushBlock();
    expect(block).toMatch(/stampNdgrRowsCapturedAt\(merged,/);
    expect(block).toMatch(/await persistCommentRows\(stamped, \{ source: COMMENT_INGEST_SOURCE\.NDGR \}\);/);
  });
});
