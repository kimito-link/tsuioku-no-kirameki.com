/**
 * 開き直したときの写し(chrome.storage.session)が当たったときの配線の固定(2026-12-13)。
 * 判定は commentDb.test.js。ここは popup-entry が写しをそのまま描かず、続きを足す関数を通すかを固定する。
 *
 * 直す不具合: 写しは「今の件数の8割以上」で使われる。写しを取ったあとに増えたコメント(最大2割)が、
 *   次の読み直し(横の欄を開いたままなら最大30秒後)まで流れ・人の一覧に出なかった。
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const src = readFileSync(join(here, '..', 'extension', 'popup-entry.js'), 'utf8').split('\r\n').join('\n');

describe('session の写しが当たったら、写しより新しい行を足して描く(配線)', () => {
  it('写しの結果は rowsFromSessionCommentCacheHit を通る(写しをそのまま描かない)', () => {
    expect(src).toContain('sessionCachePromise.then((sessArr) => rowsFromSessionCommentCacheHit({');
    expect(src).not.toContain('sessArr.length > 0 ? sessArr : readHeavyFromStoreGuarded()');
  });

  it('import している', () => {
    expect(src).toMatch(/rowsFromSessionCommentCacheHit\n\} from '\.\.\/lib\/commentDb\.js';/);
  });
});
