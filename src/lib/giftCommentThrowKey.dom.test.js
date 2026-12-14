/** @vitest-environment happy-dom */
import { describe, it, expect } from 'vitest';
import { claimGiftCommentThrowKeys, countGiftNoticeRowsTogether, giftNoticeRowFacts } from './giftCommentThrowKey.js';

/**
 * #1341: 実配信のコメント欄と同じ形の行(番号セル .comment-number は空文字)で数える。
 *   content-entry の harvestGiftCommentsFromCommentTableDom と同じ順(行を集める → 並びを数える → 記録)。
 */
const U = '【ギフト貢献1位】名無しさんがギフト「お祭り団扇ガチャ子（20pt）」を贈りました';
const C2 = '【ギフト貢献2位】名無しさんがギフト「お祭り提灯ガチャ子（10pt）」を贈りました';
const C3 = '【ギフト貢献3位】名無しさんがギフト「お祭り提灯ガチャ子（10pt）」を贈りました';
const NORMAL = '888888';

/** @param {string[]} giftTexts */
function renderGrid(giftTexts) {
  document.body.innerHTML = '';
  const grid = document.createElement('div');
  grid.setAttribute('role', 'grid');
  let no = 100;
  for (const t of giftTexts) {
    // 通常コメント(番号あり)とギフト通知(番号セルが空)を交互に置く
    grid.insertAdjacentHTML(
      'beforeend',
      `<div class="table-row" role="row" data-comment-type="normal"><span class="comment-number">${no++}</span><span class="comment-text">${NORMAL}</span></div>` +
        `<div class="table-row" role="row" data-comment-type="gift"><span class="comment-number"></span><span class="comment-text">${t}</span></div>`
    );
  }
  document.body.appendChild(grid);
}

/** @param {Map<any, any>} seen */
function scanDom(seen) {
  const found = [...document.querySelectorAll('[data-comment-type="gift"]')].map((row) => giftNoticeRowFacts(row));
  const together = countGiftNoticeRowsTogether(found);
  return found.flatMap((f) => claimGiftCommentThrowKeys(seen, f.text, f.commentNo, together.get(f.text) || 1));
}

describe('番号セルが空のギフト通知の行(実配信と同じ形)', () => {
  it('行から本文・空の番号・コメント欄を読む', () => {
    renderGrid([U]);
    const row = document.querySelector('[data-comment-type="gift"]');
    const facts = giftNoticeRowFacts(row);
    expect(facts).toMatchObject({ text: U, commentNo: '' });
    expect(facts.group).toBe(document.querySelector('[role="grid"]'));
  });

  it('★同じ本文の2行は2回・もう一度走査しても2回のまま', () => {
    renderGrid([U, U]);
    const seen = new Map();
    expect(scanDom(seen)).toHaveLength(2);
    expect(scanDom(seen)).toEqual([]);
  });

  it('★貢献2位×2・貢献3位×2 の4行は4回', () => {
    renderGrid([C2, C3, C2, C3]);
    expect(scanDom(new Map())).toHaveLength(4);
  });

  it('★描き直し(要素が全部作り直される)で増えない', () => {
    const seen = new Map();
    renderGrid([U, U]);
    scanDom(seen);
    renderGrid([U, U]);
    expect(scanDom(seen)).toEqual([]);
    // 古い行が仮想スクロールで消え、1行だけ残っても増えない
    renderGrid([U]);
    expect(scanDom(seen)).toEqual([]);
  });

  it('1行だけなら1回', () => {
    renderGrid([U]);
    expect(scanDom(new Map())).toEqual([U]);
  });
});
