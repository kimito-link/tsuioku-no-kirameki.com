/** @vitest-environment happy-dom */
import { describe, it, expect, afterEach } from 'vitest';
import { closestHarvestableNicoCommentRow, extractCommentsFromNode, parseCommentElement } from './nicoliveDom.js';

const venue =
  '<div id="nlsb-venue-root"><ul><li><a href="https://www.nicovideo.jp/user/20000002">' +
  '<span>3800</span> <span>20000002 もちもち</span></a></li></ul>' +
  '<div class="table-row"><span class="comment-number">90</span><span class="comment-text">会場の表示</span></div></div>';

describe('ニコ生の会場の表示をコメントとして読まない', () => {
  afterEach(() => { document.documentElement.className = ''; });

  it('会場の席やその中の要素をコメントにしない', () => {
    document.documentElement.className = 'nlsb-venue-open';
    document.body.innerHTML = venue + '<ul id="official"><li>76 こんばんは</li></ul>';
    const root = document.getElementById('nlsb-venue-root');
    for (const el of [root, ...root.querySelectorAll('*')]) {
      expect(extractCommentsFromNode(el)).toEqual([]);
    }
    expect(extractCommentsFromNode(document.body).map((r) => [r.commentNo, r.text])).toEqual([['76', 'こんばんは']]);
    expect(closestHarvestableNicoCommentRow(document.querySelector('#nlsb-venue-root .comment-text'))).toBeNull();
  });

  it('会場を含む外側の文もコメントにしない', () => {
    document.body.innerHTML = '<div id="wrapper"><div id="nlsb-venue-root">20000003 ほしぞら</div></div>';
    expect(parseCommentElement(document.getElementById('wrapper'))).toBeNull();
    expect(extractCommentsFromNode(document.getElementById('wrapper'))).toEqual([]);
  });

  it('会場を開いていても公式のコメントは読む', () => {
    document.documentElement.className = 'nlsb-venue-open';
    document.body.innerHTML = venue + '<div class="table-row"><span class="comment-number">77</span><span class="comment-text">公式のコメント</span></div>';
    expect(extractCommentsFromNode(document.body).map((r) => [r.commentNo, r.text])).toEqual([['77', '公式のコメント']]);
  });
});
