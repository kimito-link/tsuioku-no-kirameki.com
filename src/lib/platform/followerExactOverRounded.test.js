/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from 'vitest';
import { followerSampleFromDom } from './followerCountSample.js';

/**
 * 同じノードに概数(aria-label・title の「1.2万」)と一の位までの数(本文の「1万2345」「12,345」)があるとき。
 * 2つが同じ人数を指していれば(正確な数を丸めると概数になる)、桁の多い正確な数を覚える。
 * 食い違うとき(別の数のツールチップ・桁を落とした「139」など)は今までどおり概数を残す。
 */

afterEach(() => {
  document.body.innerHTML = '';
  document.documentElement.removeAttribute('data-nl-yt-subscribers');
});

/** @param {string} html */
function youtube(html) {
  document.body.innerHTML = html;
  return followerSampleFromDom(document, 'youtube');
}

describe('概数と正確な数が同じ人数を指すときは正確な数', () => {
  it('aria「1.2万」+ 本文「1万2345」→ 12345 正確', () => {
    const s = youtube('<span id="owner-sub-count" aria-label="チャンネル登録者数 1.2万人">チャンネル登録者数 1万2345人</span>');
    expect(s).toMatchObject({ count: 12345, rounded: false, source: 'page-count' });
    expect(s).not.toHaveProperty('raw');
  });

  it('aria「1.2万」+ 本文「12,345」→ 12345 正確', () => {
    const s = youtube('<span id="owner-sub-count" aria-label="チャンネル登録者数 1.2万人">12,345人</span>');
    expect(s).toMatchObject({ count: 12345, rounded: false, source: 'page-count' });
    expect(s).not.toHaveProperty('raw');
  });

  it('title「1.2万」+ 本文「12,345」も同じ', () => {
    expect(youtube('<span id="owner-sub-count" title="1.2万人">12,345人</span>')).toMatchObject({ count: 12345, rounded: false });
  });

  it('切り捨て(12,999 → 1.2万)と四捨五入(11,950 → 1.2万)のどちらの丸めでも同じ人数とみなす', () => {
    expect(youtube('<span id="owner-sub-count" aria-label="1.2万人">12,999人</span>')).toMatchObject({ count: 12999, rounded: false });
    expect(youtube('<span id="owner-sub-count" aria-label="1.2万人">11,950人</span>')).toMatchObject({ count: 11950, rounded: false });
  });

  it('正確な数が title、概数が本文にあっても正確な数(Twitch)', () => {
    document.body.innerHTML = '<span data-a-target="followers-count" title="12345">1.2万 フォロワー</span>';
    expect(followerSampleFromDom(document, 'twitch')).toMatchObject({ count: 12345, rounded: false, noun: 'フォロワー' });
  });

  it('K の概数「12K」+「12,345」→ 12345 正確', () => {
    document.body.innerHTML = '<span data-a-target="followers-count" aria-label="12K followers">12,345 followers</span>';
    expect(followerSampleFromDom(document, 'twitch')).toMatchObject({ count: 12345, rounded: false });
  });

  it('「1億2000万」+「120,004,567」→ 正確', () => {
    expect(youtube('<span id="owner-sub-count" aria-label="1億2000万人">120,004,567人</span>')).toMatchObject({ count: 120004567, rounded: false });
  });

  it('#owner-sub-count が無い視聴ページ(配信者欄と data 属性)でも正確な数', () => {
    document.documentElement.setAttribute('data-nl-yt-subscribers', 'チャンネル登録者数 1.2万人');
    const s = youtube('<div id="owner"><span aria-label="チャンネル登録者数 1.2万人">チャンネル登録者数 12,345人</span></div>');
    expect(s).toMatchObject({ count: 12345, rounded: false, noun: 'チャンネル登録者' });
  });
});

describe('概数だけ・食い違うときは今までどおり', () => {
  it('概数しか無いときは概数のまま(raw も残す)', () => {
    expect(youtube('<span id="owner-sub-count" aria-label="チャンネル登録者数 1.2万人">1.2万人</span>')).toMatchObject({
      count: 12000,
      rounded: true,
      source: 'rounded',
      raw: '1.2万',
    });
  });

  it('別の数(1.2万 と 23,456)なら概数を残す', () => {
    expect(youtube('<span id="owner-sub-count" aria-label="チャンネル登録者数 1.2万人">23,456人</span>')).toMatchObject({
      count: 12000,
      rounded: true,
      raw: '1.2万',
    });
  });

  it('丸めると一つ下の概数になる数(11,499 → 1.1万)も別の数とみなす', () => {
    expect(youtube('<span id="owner-sub-count" aria-label="1.2万人">11,499人</span>')).toMatchObject({ count: 12000, rounded: true });
  });

  it('桁を落とした「139」と「13.9万」は概数を残す', () => {
    expect(youtube('<span id="owner-sub-count" aria-label="チャンネル登録者数 13.9万人">チャンネル登録者数 139</span>')).toMatchObject({
      count: 139000,
      rounded: true,
      raw: '13.9万',
    });
  });

  it('「12K」と「12」は概数を残す', () => {
    document.body.innerHTML = '<span data-a-target="followers-count" aria-label="12K followers">12 followers</span>';
    expect(followerSampleFromDom(document, 'twitch')).toMatchObject({ count: 12000, rounded: true, raw: '12K' });
  });

  it('正確な数だけのときは今までどおり正確な数', () => {
    expect(youtube('<span id="owner-sub-count">1,234人</span>')).toMatchObject({ count: 1234, rounded: false });
  });
});
