import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// タイムシフトの NDGR コメントが「見た時刻」で保存される不具合の配線テスト。
//   純関数は src/lib/ndgrChatCapturedAt.test.js で固定済み。ここでは flushNdgrChatRowsBatch が
//   本当にその結果を保存に渡しているかをソース文字列で固定する。

const here = path.dirname(fileURLToPath(import.meta.url));
const content = fs.readFileSync(path.join(here, 'content-entry.js'), 'utf8');

function flushBlock() {
  const start = content.indexOf('async function flushNdgrChatRowsBatch(');
  expect(start).toBeGreaterThan(0);
  const end = content.indexOf('\n}\n', start);
  return content.slice(start, end);
}

describe('flushNdgrChatRowsBatch は NDGR 行に書かれた時刻を入れてから保存する', () => {
  it('stampNdgrRowsCapturedAt を backfill と同じ vpos の基準（currentVposBaseMs）で呼ぶ', () => {
    const block = flushBlock();
    expect(block).toMatch(/stampNdgrRowsCapturedAt\(merged, \{[^}]*programStartMs: currentVposBaseMs\(\)/);
  });
  it('番組が終わっているか（埋め込みデータ / 画面）を渡す', () => {
    const block = flushBlock();
    expect(block).toMatch(/programEnded: isProgramEndedForNdgrVpos\(\)/);
  });
  it('時刻を入れた行を persistCommentRows に渡す', () => {
    const block = flushBlock();
    expect(block).toMatch(/await persistCommentRows\(stamped, \{ source: COMMENT_INGEST_SOURCE\.NDGR \}\);/);
  });
});
