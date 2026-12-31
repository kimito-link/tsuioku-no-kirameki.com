import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

/**
 * 横の欄は、保存済みのコメント(本体キー nls_comments_<lv>)を書かない。
 *
 * 記録するのは content 側だけ。横の欄は読んでから名前や顔を補うまでに時間がかかり、その間に足された行を
 * 知らないので、書き戻すと新しい行が消える(2026-12-31 に 9 行の記録が 8 行に戻された)。
 * 補った名前や顔は、表示のたびに付け直す。
 */
const src = readFileSync(new URL('../extension/popup-entry.js', import.meta.url), 'utf8');

/** コメントの配列を本体キーへ入れる形。変数名が違っても、キーの変数か作る関数で拾う */
const COMMENT_WRITE_RE = /\[(?:key|commentsKey|commentsStorageKey\([^)]*\))\]\s*(?::|=(?!=))/;

describe('横の欄は保存済みのコメントを書き戻さない', () => {
  it('書き込みの形を拾える', () => {
    for (const line of ['storageSetSafe({ [key]: arr })', 'save[commentsKey] = prof.arr;', 'saveIc[key] = arr;', '{ [commentsStorageKey(lv)]: rows }']) {
      expect(line).toMatch(COMMENT_WRITE_RE);
    }
    expect('data[key] === undefined').not.toMatch(COMMENT_WRITE_RE);
  });

  // updates[key] = r.cleaned は、昔の記録の掃除(導入ごとに1回だけ)
  it('掃除のほかに、本体キーへの書き込みが無い', () => {
    const hits = src.split(/\r?\n/).flatMap((line, i) => (COMMENT_WRITE_RE.test(line) && !/^\s*(?:\/\/|\*)|updates\[key\] = r\.cleaned;/.test(line) ? [`${i + 1}: ${line.trim()}`] : []));
    expect(hits).toEqual([]);
  });

  it('自己投稿照合は画面に印を付けるだけで、本体キーも控えも書かない(#1354)', () => {
    expect(src).not.toContain('refresh_self_posted_storage_set_timeout');
    const at = src.indexOf('const reconciledOwnPosted = reconcileStoredOwnPostedEntries(arr, lv);');
    expect(at).toBeGreaterThan(-1);
    const block = src.slice(at, src.indexOf("type: 'NLS_THUMB_STATS'", at));
    expect(block).not.toMatch(/storageSetSafe|sendSelfPostedOps/);
  });
});
