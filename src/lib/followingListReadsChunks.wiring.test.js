import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * ★v0.1.1699: フォロー先一覧の取得が「本体キー nls_comments_<lv> の直読み」をやめ、チャンクを読むことの配線固定。
 *
 * 経緯(2026-10-20 設計 docs/handoff/storage-writeback-reduction-DESIGN-2026-10-20.md B-2):
 *   v0.1.509 以降に始まった配信では、本体キーは記録経路が一度も書かない。中身は popup/content の
 *   書き戻しが作った【複製】にすぎず、この複製を止める(V2・V3)と、本体キーを直読みする
 *   maybeFetchCommenterFollowingListBatchOnce だけが「コメント0件」になって黙って死ぬ。
 *   → 先に表示経路と同じ readChunkedComments(チャンク優先・無ければ main)へ移す。
 *   隣の maybeFetchCommenterFollowBatchOnce / maybeResolveNamedUserProfilesOnce は v0.1.807 で移行済み。
 */
const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const src = readFileSync(path.join(repoRoot, 'src/extension/content-entry.js'), 'utf8').replace(/\r\n/g, '\n');

describe('配信中のフォロー先一覧の自動取得は無い', () => {
  it('maybeFetchCommenterFollowingListBatchOnce を呼ばない(同意の前に読みに行かない)', () => {
    expect(src).not.toContain('maybeFetchCommenterFollowingListBatchOnce');
    expect(src).not.toContain('NICO_USER_FOLLOWING_FETCH_MESSAGE_TYPE');
  });

  it('content-entry.js 全体で bag[commentsKey] を値として読む箇所が無い(別の直読みを増やさない)', () => {
    expect(src.includes('bag[commentsKey]')).toBe(false);
  });
});
