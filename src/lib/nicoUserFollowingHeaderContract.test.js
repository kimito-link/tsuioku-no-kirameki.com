import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * フォロー一覧 API は X-Frontend-Id が無いと HTTP 400 になる（会社PCで実測）。
 * プロフィール取得と同じヘッダーを、フォロー一覧の取得にも付ける。
 */
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const sw = readFileSync(path.join(root, 'extension/background.js'), 'utf8').replace(/\r\n/g, '\n');
const i = sw.indexOf('function _normalizeFollowingListAggregate');
const fetchAt = sw.indexOf('async function fetchNicoUserFollowingListJson');
const block = sw.slice(i, sw.indexOf('chrome.runtime.onMessage.addListener', fetchAt));

describe('公式フォロー一覧の取得(SW)', () => {
  it('X-Frontend-Id と X-Frontend-Version を付ける', () => {
    expect(i).toBeGreaterThan(0);
    expect(block).toContain("'X-Frontend-Id': '6'");
    expect(block).toContain("'X-Frontend-Version': '0'");
  });

  it('ログイン情報を付けない(公開の一覧だけを読む)', () => {
    expect(block).toContain("credentials: 'omit'");
    expect(block).not.toContain("credentials: 'include'");
  });

  it('人数と続きは data.summary を見る', () => {
    expect(block).toContain('summary.followees');
    expect(block).toContain('summary.hasNext');
  });
});
