import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * 配信ごとのコメンターのフォロー控え(commenterFollowLiveStorageKey)の書き手と読み手を照合する。
 *
 * なぜ要るか: feature-map の storage 断線検査は、読み手の htmlReportDocument.js が
 *   `chrome.storage.local` のあと改行して `.get([...])` と書くため読み手を拾えず、
 *   このキーを STORAGE_DISCONNECT_BASELINE に入れて黙らせている。
 *   黙らせたぶん、どちらかが消えたときに気づけるよう、ここで両方を断言する。
 */
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (rel) => readFileSync(path.join(repoRoot, rel), 'utf8').replace(/\r\n/g, '\n');

const contentSrc = read('src/extension/content-entry.js');
const reportSrc = read('src/extension/popup/report/htmlReportDocument.js');

describe('コメンターのフォロー控え(配信ごと)の書き手と読み手', () => {
  it('content-entry が書く', () => {
    expect(contentSrc).toMatch(
      /chrome\.storage\.local\.set\(\{\s*\[commenterFollowLiveStorageKey\(lid\)\]:\s*snapshot\s*\}\)/
    );
  });

  it('HTML レポートが読む', () => {
    expect(reportSrc).toMatch(
      /chrome\.storage\.local\s*\.get\(\[KEY_COMMENTER_FOLLOWING_LIST_CACHE,\s*commenterFollowLiveStorageKey\(lid\)\]\)/
    );
    expect(reportSrc).toMatch(/keys\.push\(commenterFollowLiveStorageKey\(lid\)\)/);
    expect(reportSrc).toMatch(/bag\?\.\[commenterFollowLiveStorageKey\(lid\)\]/);
  });
});
