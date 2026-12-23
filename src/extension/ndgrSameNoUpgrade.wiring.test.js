import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

/**
 * 同じ番号の「画面の行 → 通信の行」(ndgrSameNoUpgrade.js)が content-entry.js に繋がっているかを固定する。
 * 判定は lib の純関数(ndgrSameNoUpgrade.js・commentTailBuffer.js・commentRecord.js)にある。
 */
const here = dirname(fileURLToPath(import.meta.url));
const source = readFileSync(join(here, 'content-entry.js'), 'utf8').replace(/\r\n/g, '\n');

function block(startMarker, len = 4000) {
  const i = source.indexOf(startMarker);
  expect(i).toBeGreaterThan(-1);
  return source.slice(i, i + len);
}

describe('同じ番号の通信の行の配線', () => {
  it('テールへ足すときは、テール内の同じ番号の画面の行をその場で通信の版にする', () => {
    const b = block('async function bufferRowsToTail(');
    expect(b).toMatch(/tailRowsBuffer = appendToTailWithNdgrUpgrades\(tailRowsBuffer, fresh\)/);
    expect(b).toMatch(/recentCommentRing = mergeFreshIntoRecentRing\(recentCommentRing, fresh, SUMMARY_RECENT_ROWS_MAX\)/);
    expect(b).toMatch(/observedRecordedCommentCount = tailMainCount \+ countTailRecordRows\(tailRowsBuffer\)/);
  });

  it('畳み込みの後は settleFoldedTail で外す(await 中の直しを落とさない)', () => {
    expect(block('async function compactTailIntoMain(')).toMatch(/tailRowsBuffer = settleFoldedTail\(tailRowsBuffer, foldRows\)/);
  });

  it('件数は印付きの通信の行を数えない', () => {
    expect(source).toMatch(/countRecordRows\(incrementalAdded\)/);
    expect(source).toMatch(/tailLength: countTailRecordRows\(tailRowsBuffer\)/);
    expect(source).not.toMatch(/observedRecordedCommentCount = tailMainCount \+ tailRowsBuffer\.length/);
  });
});
