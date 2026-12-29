import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (rel) => readFileSync(path.join(process.cwd(), rel), 'utf8').replace(/\r\n/g, '\n');

describe('取り置きの書き込みは SW の1本に寄る', () => {
  const content = read('src/extension/content-entry.js');
  const sw = read('src/extension/backfill-sw-entry.js');

  it('視聴ページは取り置きを自分で書かず、SW へ渡す', () => {
    const start = content.indexOf('async function parkPersistRowsForLive(');
    const fn = content.slice(start, content.indexOf('\nasync function ', start + 10));
    expect(fn).toContain("type: 'nls_backfill_sw_park_rows'");
    expect(fn).toContain('swBackfillStagedKey(lid)');
    expect(fn).toContain('retainPersistRowsUntilWritten(rows)');
    expect(fn).not.toContain('parkRowsForCapturedLive(');
  });

  it('SW の遡りと視聴ページの取り置きは同じ待ち行列で書く', () => {
    expect(sw).toContain('const enqueueStagedWrite = createLiveWriteChain()');
    expect(sw).toContain('return enqueueStagedWrite(lid, () => writeStagedRowsNow(lid, stagedRows, stopReason))');
    expect(sw).toContain("msg.type === 'nls_backfill_sw_park_rows'");
    expect(sw).toContain('parkRowsForCapturedLive(');
    expect(sw).toContain('commitFoldedStagedRows(');
  });
});
