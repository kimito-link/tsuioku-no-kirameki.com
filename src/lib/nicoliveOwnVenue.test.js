/** @vitest-environment happy-dom */
import { describe, it, expect, afterEach } from 'vitest';
import { closestHarvestableNicoCommentRow, extractCommentsFromNode, isHarvestableNicoCommentRow, parseCommentElement, parseNicoLiveTableRow } from './nicoliveDom.js';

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

  it('行を直接読む入口でも会場の中を除く', () => {
    document.body.innerHTML = venue + '<div class="table-row" id="official-arrival" data-comment-type="generalSystemMessage"><span class="comment-text">「猫」が好きな1人が来場しました</span></div>';
    const root = document.getElementById('nlsb-venue-root');
    root.insertAdjacentHTML('beforeend', '<div class="table-row" data-comment-type="generalSystemMessage"><span class="comment-text">「猫」が好きな1人が来場しました</span></div>');
    for (const row of root.querySelectorAll('.table-row')) {
      expect(isHarvestableNicoCommentRow(row)).toBe(false);
      expect(parseNicoLiveTableRow(row)).toBeNull();
      expect(parseNicoLiveTableRow(row.querySelector('.comment-text'))).toBeNull();
    }
    expect(parseNicoLiveTableRow(document.getElementById('official-arrival'))?.text).toBe('「猫」が好きな1人が来場しました');
  });

  it('文書から外れた要素と2つ目の会場を含む外側の文も読まない', () => {
    document.body.innerHTML = '';
    const detached = document.createElement('div');
    detached.innerHTML = '<div id="nlsb-venue-root">20000003 ほしぞら</div>';
    expect(parseCommentElement(detached)).toBeNull();
    expect(extractCommentsFromNode(detached)).toEqual([]);

    document.body.innerHTML = '<div id="nlsb-venue-root">1つ目</div><div id="wrapper"><div id="nlsb-venue-root">20000003 ほしぞら</div><ul><li>78 公式のコメント</li></ul></div>';
    expect(parseCommentElement(document.getElementById('wrapper'))).toBeNull();
    expect(extractCommentsFromNode(document.getElementById('wrapper')).map((r) => [r.commentNo, r.text])).toEqual([['78', '公式のコメント']]);
  });

  it('公式のコメントを読むたびに文書全体から会場を探さない', () => {
    document.body.innerHTML = venue + '<ul>' + [1, 2, 3, 4, 5].map((n) => `<li>${n} こんばんは</li>`).join('') + '</ul>';
    const items = [...document.querySelectorAll('body > ul > li')];
    const original = document.querySelectorAll;
    let scans = 0;
    document.querySelectorAll = function (selector) {
      if (String(selector).includes('nlsb-venue-root')) scans += 1;
      return original.call(this, selector);
    };
    try {
      expect(items.map((li) => parseCommentElement(li)?.commentNo)).toEqual(['1', '2', '3', '4', '5']);
      expect(scans).toBe(0);
    } finally {
      document.querySelectorAll = original;
    }
  });
});
