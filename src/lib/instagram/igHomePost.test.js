// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { igPostLinkInView, isIgHomeUrl } from './igHomePost.js';

/** @param {string} html @param {number} top @param {number} bottom */
function article(html, top, bottom) {
  const el = document.createElement('article');
  el.innerHTML = html;
  el.getBoundingClientRect = () => /** @type {DOMRect} */ ({ top, bottom });
  document.body.append(el);
}

describe('Instagram のホームで見えている投稿', () => {
  it('ホームだけを一覧とみなす', () => {
    expect(isIgHomeUrl('https://www.instagram.com/?variant=following')).toBe(true);
    for (const url of ['https://www.instagram.com/reels/', 'https://www.instagram.com/p/DSampleAb1_/', 'https://example.com/', '']) expect(isIgHomeUrl(url), url).toBe(false);
  });

  it('いちばん大きく見えている投稿を選び、投稿のリンクが無い広告は飛ばす', () => {
    document.body.innerHTML = '';
    expect(igPostLinkInView(document)).toBeNull();
    const h = window.innerHeight;
    article('<a href="https://www.instagram.com/a/p/DSampleAb1_/">1日前</a>', -500, 100);
    article('<a href="https://example.com/ad">詳しくはこちら</a>', 100, h - 150);
    article('<a href="https://www.instagram.com/b/">b</a><a href="https://www.instagram.com/b/p/DSampleAb2_/">2日前</a>', h - 150, h + 600);
    expect(igPostLinkInView(document)?.href).toContain('DSampleAb2_');
  });
});
