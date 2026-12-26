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
  const html = read('extension/marketing-export.html');
  const report = read('src/extension/popup/report/htmlReportDocument.js');
  const keys = read('src/lib/storageKeys.js');

  it('完了画面に説明と、調べる・やめるがある', () => {
    expect(html).toContain('id="mktFollowTaste"');
    expect(html).toContain('>調べる<');
    expect(html).toContain('>やめる<');
    expect(html).toContain('一人ずつの一覧は出さず');
  });

  it('調べるは同意を保存して作り直し、やめるはキーを消す', () => {
    expect(entry).toContain("KEY_COMMENTER_FOLLOWING_LIST_CONSENT]: '1'");
    expect(entry).toContain('chrome.storage.local.remove(KEY_COMMENTER_FOLLOWING_LIST_CONSENT)');
    expect(entry).toContain('offerFollowTaste: isBroadcastId(lid) && !isYtPseudoLvShape(lid)');
    expect(entry).toContain('fetchFollowingList');
  });

  it('同意が無いときはフォロー一覧を取りに行かない', () => {
    expect(report).toContain('skipNetworkFetch: !fetchFollowingList');
    expect(report).toContain('consentFetch: fetchFollowingList');
    expect(report).toContain('const maxPeople = consentFetch ? 30 : COMMENTER_FOLLOWING_LIST_MAX_PER_LIVE');
    expect(report).toContain('const deadlineMs = consentFetch ? 20_000 : 0');
  });

  it('同意のキーはキャッシュ消去で消さない', () => {
    const start = keys.indexOf('export const EXTENSION_SOFT_CACHE_STORAGE_KEYS');
    const list = keys.slice(start, keys.indexOf(']);', start));
    expect(list).toContain('KEY_COMMENTER_FOLLOWING_LIST_CACHE');
    expect(list).not.toContain('KEY_COMMENTER_FOLLOWING_LIST_CONSENT');
  });
});
