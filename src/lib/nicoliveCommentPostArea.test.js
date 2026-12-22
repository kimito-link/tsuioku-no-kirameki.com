/** @vitest-environment happy-dom */
import { describe, it, expect } from 'vitest';
import { extractCommentsFromNode } from './nicoliveDom.js';

// 2026-12-22 に本物の視聴ページ(ch2646436・未ログイン)から写した並び。75 は残り文字数。
const post = (tail) => `
  <div class="___comment-post-panel___njbVW ga-ns-comment-post-panel">
    <form class="___comment-post-form___uLqj2 ga-ns-comment-post-form">
      <input class="___comment-text-box___yLwtB comment-text-box" placeholder="コメントする">
      <span>75</span> <button type="submit">コメント</button> ${tail}
    </form>
  </div>`;

function extract(html) {
  document.body.innerHTML = `<div class="___player-display___YJXpa">${html}</div>`;
  return extractCommentsFromNode(document.body.firstElementChild);
}

describe('コメントを書く欄をコメントとして読まない', () => {
  it('未ログインの案内文', () => {
    expect(extract(post('<div class="___disabled-message___BFpTe">コメントするには <a href="/login">ログイン</a> してください</div>'))).toEqual([]);
  });

  it('ログイン中(残り文字数とボタンだけ)', () => {
    expect(extract(post(''))).toEqual([]);
  });

  it('隣のコメントの行は今までどおり読む', () => {
    const rows = extract(`${post('')}<ul><li>76 こんばんは</li></ul>`);
    expect(rows.map((r) => [r.commentNo, r.text])).toEqual([['76', 'こんばんは']]);
  });
});
