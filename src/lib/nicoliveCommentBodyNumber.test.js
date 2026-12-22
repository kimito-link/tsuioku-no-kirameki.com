/** @vitest-environment happy-dom */
import { describe, it, expect } from 'vitest';
import { extractCommentsFromNode } from './nicoliveDom.js';

const row = (text) =>
  `<div class="table-row" data-comment-type="normal" role="row"><span><div class="content-area"><span class="comment-text">${text}</span></div></span></div>`;

function extract(rows) {
  document.body.innerHTML = `<div class="ga-ns-comment-panel"><div class="comment-data-grid" role="grid">${rows}</div></div>`;
  return extractCommentsFromNode(document.body.firstElementChild).map((r) => [r.commentNo, r.text]);
}

// 2026-12-22 の国会中継で、番号の欄が無い一覧から「88888888 番」のコメントが2件保存されていた。
describe('本文の頭の数字を、コメントの番号と読まない', () => {
  it('何行分もの文をつないで1件にしない', () => {
    expect(extract(['88888888', '廃案', '888888888888888', 'どんどんやってくれ'].map(row).join(' '))).toEqual([]);
  });

  it('「8888 わこつ」1行だけのときも、8888 を番号にしない', () => {
    expect(extract(row('8888 わこつ'))).toEqual([]);
  });

  it('番号の欄がある行は、本文が数字で始まっても今までどおり読む', () => {
    const numbered = row('8888 わこつ').replace('<span><div', '<span class="comment-number">12</span><span><div');
    expect(extract(numbered)).toEqual([['12', '8888 わこつ']]);
  });
});
