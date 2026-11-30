/**
 * v0.1.2291: 横の欄の1行(videoFactsLineHtml)に、読めた公式の数を欠けずに出す。
 *   未取得(null / undefined)は 0 として出さない。0 は読めた数として出す。
 */
import { describe, expect, it } from 'vitest';
import { normalizeVideoFacts, videoFactsLineHtml } from './videoFacts.js';
import { OFFICIAL_METRIC_UNITS } from './videoOfficialMetrics.js';

/** @param {string} html */
const textOf = (html) => String(html).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

describe('normalizeVideoFacts: ads / items / teaBombs も落とさない', () => {
  it('別名(adCount / itemCount / extras)からも読む', () => {
    expect(normalizeVideoFacts({ ads: 12, items: 3, teaBombs: 1 })).toMatchObject({ ads: 12, items: 3, teaBombs: 1 });
    expect(normalizeVideoFacts({ adCount: '4', itemCount: '7', extras: { teaBombs: 8 } })).toMatchObject({
      ads: 4, items: 7, teaBombs: 8,
    });
    expect(normalizeVideoFacts({ extras: { ads: 0, items: 0, ochabaku: '0' } })).toMatchObject({
      ads: 0, items: 0, teaBombs: 0,
    });
  });

  it('未取得は null(0 にしない)', () => {
    expect(normalizeVideoFacts({})).toMatchObject({ ads: null, items: null, teaBombs: null });
    expect(normalizeVideoFacts({ ads: undefined, items: '', teaBombs: 'abc' })).toMatchObject({
      ads: null, items: null, teaBombs: null,
    });
  });
});

describe('videoFactsLineHtml: 全プラットフォームの公式項目', () => {
  it('読めた公式の数を、欠けずに1行に出す(YouTube / ニコ動 / ツイキャスを含む)', () => {
    // YouTube
    expect(textOf(videoFactsLineHtml(normalizeVideoFacts({ likes: 179000, hype: 3200, commentTotal: 2506 }))))
      .toBe('高評価 179,000 ・ ハイプポイント 3,200 ・ コメント 2,506 件');
    // ニコ動(いいね・マイリスト・ニコニ広告)
    expect(textOf(videoFactsLineHtml(normalizeVideoFacts({ likes: 46515, bookmarks: 183280, ads: 56, commentTotal: 5704936 }))))
      .toBe('高評価 46,515 ・ マイリスト 183,280 ・ ニコニ広告 56 ・ コメント 5,704,936 件');
    // ツイキャス(ギフト・アイテム・うちお茶爆)
    expect(textOf(videoFactsLineHtml(normalizeVideoFacts({ gifts: 2, items: 12, teaBombs: 3, shares: 5, supporters: 6 }))))
      .toBe('ギフト 2 ・ シェア 5 ・ サポーター 6 ・ アイテム 12 ・ うちお茶爆 3');
  });

  it('広告・アイテム・お茶爆を含む公式項目が、全部読めたら全部出る', () => {
    const text = textOf(videoFactsLineHtml(normalizeVideoFacts({
      likes: 10,
      hype: 20,
      bookmarks: 30,
      gifts: 4,
      ads: 56,
      shares: 7,
      supporters: 8,
      items: 9,
      teaBombs: 2,
      commentTotal: 100,
      publishDate: '2026-11-13T05:00:00+09:00',
      length: 754,
    })));
    expect(text).toBe(
      '高評価 10 ・ ハイプポイント 20 ・ マイリスト 30 ・ ギフト 4 ・ ニコニ広告 56 ・ シェア 7 ・ サポーター 8 ・ アイテム 9 ・ うちお茶爆 2 ・ コメント 100 件 ・ 投稿 2026/11/13 ・ 長さ 12:34',
    );
  });

  it('未取得(null / undefined)は出さず、0 と混ぜない', () => {
    expect(videoFactsLineHtml(normalizeVideoFacts({}))).toBe('');
    expect(textOf(videoFactsLineHtml(normalizeVideoFacts({ likes: 10, ads: null, items: undefined })))).toBe('高評価 10');
    expect(textOf(videoFactsLineHtml(normalizeVideoFacts({ commentTotal: 5 })))).not.toMatch(/ニコニ広告|アイテム|お茶爆|高評価|0/);
    const html = videoFactsLineHtml({ likes: null, ads: undefined, items: null, teaBombs: undefined, commentTotal: 1 });
    expect(textOf(html)).toBe('コメント 1 件');
    expect(html).not.toMatch(/ニコニ広告|アイテム|お茶爆|高評価/);
  });

  it('0 は読めた数として出す(未取得と混ぜない)', () => {
    expect(textOf(videoFactsLineHtml(normalizeVideoFacts({ ads: 0, items: 0, teaBombs: 0 }))))
      .toBe('ニコニ広告 0 ・ アイテム 0 ・ うちお茶爆 0');
  });

  it('お茶爆はアイテムの内訳: アイテムがあるとき「うちお茶爆」、無いとき「お茶爆」', () => {
    expect(textOf(videoFactsLineHtml(normalizeVideoFacts({ items: 12, teaBombs: 3 })))).toBe('アイテム 12 ・ うちお茶爆 3');
    expect(textOf(videoFactsLineHtml(normalizeVideoFacts({ teaBombs: 3 })))).toBe('お茶爆 3');
    expect(textOf(videoFactsLineHtml(normalizeVideoFacts({ items: 0, teaBombs: 0 })))).toBe('アイテム 0 ・ うちお茶爆 0');
  });

  it('ニコニ広告の単位は公式指標どおり件数(pt を付けない)', () => {
    expect(OFFICIAL_METRIC_UNITS.ads).toBe('');
    expect(textOf(videoFactsLineHtml(normalizeVideoFacts({ ads: 19400 })))).toBe('ニコニ広告 19,400');
    expect(videoFactsLineHtml(normalizeVideoFacts({ ads: 19400 }))).not.toMatch(/pt/);
  });

  it('値はエスケープして出す', () => {
    const html = videoFactsLineHtml({ publishedText: '<img src=x>', lengthText: '1<script>' });
    expect(html).toContain('&lt;img src=x&gt;');
    expect(html).toContain('1&lt;script&gt;');
    expect(html).not.toContain('<img');
    expect(html).not.toContain('<script>');
  });
});
