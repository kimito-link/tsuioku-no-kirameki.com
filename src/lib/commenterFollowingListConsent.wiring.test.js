import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * フォロー一覧を読むのは、ニコ生のライブで同意がある書き出しのときだけ。
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');

describe('フォロー一覧は同意があるニコ生の書き出しだけ', () => {
  const entry = read('src/extension/marketing-export-entry.js');
  const consent = read('src/extension/followTasteConsent.js');
  const report = read('src/extension/popup/report/htmlReportDocument.js');
  const keys = read('src/lib/storageKeys.js');

  it('伏せないニコ生のライブで、同意があるときだけ読む指定を渡す', () => {
    expect(entry).toContain('const followTasteEligible = !maskShareLabels && isBroadcastId(lid) && !isYtPseudoLvShape(lid) && (report.allNumericCommenters?.length ?? 0) >= 2');
    expect(entry).toContain('const fetchFollowingList = followTasteEligible && (await hasFollowTasteConsent())');
  });

  it('一覧を読む所は、読む指定の中の1か所だけ', () => {
    expect(report.match(/await readFollowingLists\(/g)).toHaveLength(1);
    expect(report).toMatch(/if \(opts\?\.fetchFollowingList\) \{\n\s+if \(await readFollowingLists\(/);
  });

  it('やめると、同意と読んだ一覧の両方を消す', () => {
    expect(consent).toContain('remove([KEY_COMMENTER_FOLLOWING_LIST_CONSENT, KEY_COMMENTER_FOLLOWING_LIST_CACHE])');
  });

  it('同意のキーはキャッシュ消去で消さない', () => {
    const start = keys.indexOf('export const EXTENSION_SOFT_CACHE_STORAGE_KEYS');
    const list = keys.slice(start, keys.indexOf(']);', start));
    expect(list).toContain('KEY_COMMENTER_FOLLOWING_LIST_CACHE');
    expect(list).not.toContain('KEY_COMMENTER_FOLLOWING_LIST_CONSENT');
  });
});
