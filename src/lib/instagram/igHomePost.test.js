// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { igPostLinkInView, isIgListUrl } from './igHomePost.js';

/** @param {string} html @param {number} top @param {number} bottom */
function article(html, top, bottom) {
  const el = document.createElement('article');
  el.innerHTML = html;
  el.getBoundingClientRect = () => /** @type {DOMRect} */ ({ top, bottom });
  document.body.append(el);
}

describe('Instagram の一覧で見えている投稿', () => {
  it('ホーム・発見・プロフィールを一覧とみなす。リールやDMは一覧ではない', () => {
    for (const path of ['?variant=following', 'explore/', 'sample.name/', 'sample.name/reels/', 'sample.name']) expect(isIgListUrl(`https://www.instagram.com/${path}`), path).toBe(true);
    for (const url of ['https://www.instagram.com/direct/inbox/', 'https://www.instagram.com/accounts/login/', 'https://www.instagram.com/stories/a/1/', 'https://www.instagram.com/reels/', 'https://www.instagram.com/p/DSampleAb1_/', 'https://example.com/', '']) expect(isIgListUrl(url), url).toBe(false);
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

  it('プロフィールでは、見えている写真のいちばん上の左を選ぶ', () => {
    document.body.innerHTML = '';
    const tile = (code, top) => {
      const a = document.createElement('a');
      a.href = `https://www.instagram.com/sample.name/p/${code}/`;
      a.getBoundingClientRect = () => /** @type {DOMRect} */ ({ top, width: 300, height: 300 });
      document.body.append(a);
    };
    tile('DSampleAb1_', -280);
    tile('DSampleAb2_', 40);
    tile('DSampleAb3_', 40);
    expect(igPostLinkInView(document)?.href).toContain('DSampleAb2_');
  });
});
