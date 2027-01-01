import { describe, expect, it } from 'vitest';
import {
  normalizeVideoFacts,
  videoFactsLineHtml,
  videoLengthSeconds,
  videoMetricCount,
  videoPublishedText,
} from './videoFacts.js';

describe('videoMetricCount', () => {
  it('数と数字の文字列を読む(前後の空白・先行ゼロ・符号+も)', () => {
    expect(videoMetricCount(42)).toBe(42);
    expect(videoMetricCount('42')).toBe(42);
    expect(videoMetricCount(' 42 ')).toBe(42);
    expect(videoMetricCount('007')).toBe(7);
    expect(videoMetricCount('+7')).toBe(7);
    expect(videoMetricCount(1000000)).toBe(1000000);
  });

  it('0 は読めた数として 0(小数で 1 未満も切り捨てて 0)', () => {
    expect(videoMetricCount(0)).toBe(0);
    expect(videoMetricCount('0')).toBe(0);
    expect(videoMetricCount(0.9)).toBe(0);
    expect(videoMetricCount('0.9')).toBe(0);
    expect(videoMetricCount('.5')).toBe(0);
  });

  it('小数は切り捨てる(四捨五入しない)', () => {
    expect(videoMetricCount(42.9)).toBe(42);
    expect(videoMetricCount('42.9')).toBe(42);
    expect(videoMetricCount(42.1)).toBe(42);
  });

  it('負は null(0 にしない)', () => {
    expect(videoMetricCount(-1)).toBeNull();
    expect(videoMetricCount('-1')).toBeNull();
    expect(videoMetricCount(-0.5)).toBeNull();
  });

  it('空・空白・null・undefined・真偽値は null', () => {
    expect(videoMetricCount('')).toBeNull();
    expect(videoMetricCount('   ')).toBeNull();
    expect(videoMetricCount(null)).toBeNull();
    expect(videoMetricCount(undefined)).toBeNull();
    expect(videoMetricCount(true)).toBeNull();
    expect(videoMetricCount(false)).toBeNull();
    expect(videoMetricCount({})).toBeNull();
    expect(videoMetricCount([])).toBeNull();
    expect(videoMetricCount([42])).toBeNull();
  });

  it('読めない文字列・NaN・Infinity は null', () => {
    expect(videoMetricCount('1,000')).toBeNull();
    expect(videoMetricCount('abc')).toBeNull();
    expect(videoMetricCount('12a')).toBeNull();
    expect(videoMetricCount('１２')).toBeNull();
    expect(videoMetricCount(NaN)).toBeNull();
    expect(videoMetricCount(Infinity)).toBeNull();
    expect(videoMetricCount('Infinity')).toBeNull();
  });

  it('Number で読める書き方はそのまま読む(指数・16進)', () => {
    expect(videoMetricCount('1e3')).toBe(1000);
    expect(videoMetricCount('0x10')).toBe(16);
  });
});

describe('videoLengthSeconds', () => {
  it('秒数(数・数字の文字列)を読む', () => {
    expect(videoLengthSeconds(90)).toBe(90);
    expect(videoLengthSeconds('90')).toBe(90);
    expect(videoLengthSeconds(' 90 ')).toBe(90);
    expect(videoLengthSeconds('090')).toBe(90);
    expect(videoLengthSeconds(1)).toBe(1);
  });

  it('秒数の小数は切り捨て、1 秒未満は null', () => {
    expect(videoLengthSeconds(90.9)).toBe(90);
    expect(videoLengthSeconds(1.9)).toBe(1);
    expect(videoLengthSeconds(0.9)).toBeNull();
    // 文字列の小数は数字だけの形ではないので読めない
    expect(videoLengthSeconds('90.5')).toBeNull();
  });

  it('0・負・空・読めないものは null', () => {
    expect(videoLengthSeconds(0)).toBeNull();
    expect(videoLengthSeconds('0')).toBeNull();
    expect(videoLengthSeconds(-90)).toBeNull();
    expect(videoLengthSeconds('-90')).toBeNull();
    expect(videoLengthSeconds('')).toBeNull();
    expect(videoLengthSeconds('   ')).toBeNull();
    expect(videoLengthSeconds(null)).toBeNull();
    expect(videoLengthSeconds(undefined)).toBeNull();
    expect(videoLengthSeconds(true)).toBeNull();
    expect(videoLengthSeconds(NaN)).toBeNull();
    expect(videoLengthSeconds(Infinity)).toBeNull();
    expect(videoLengthSeconds('abc')).toBeNull();
  });

  it('ISO 8601 の長さを読む', () => {
    expect(videoLengthSeconds('PT1H2M3S')).toBe(3723);
    expect(videoLengthSeconds('PT1H')).toBe(3600);
    expect(videoLengthSeconds('PT1M30S')).toBe(90);
    expect(videoLengthSeconds('PT45S')).toBe(45);
    expect(videoLengthSeconds('P1DT2H')).toBe(93600);
    expect(videoLengthSeconds('P2D')).toBe(172800);
    expect(videoLengthSeconds('P1D')).toBe(86400);
    expect(videoLengthSeconds('P1DT2H3M4S')).toBe(93784);
    expect(videoLengthSeconds('PT100H')).toBe(360000);
    expect(videoLengthSeconds(' PT1H ')).toBe(3600);
  });

  it('小文字でも読む', () => {
    expect(videoLengthSeconds('pt1h2m3s')).toBe(3723);
    expect(videoLengthSeconds('p1dt2h')).toBe(93600);
    expect(videoLengthSeconds('p2d')).toBe(172800);
  });

  it('小数の秒は切り捨て、合計 0 なら null', () => {
    expect(videoLengthSeconds('PT1.5S')).toBe(1);
    expect(videoLengthSeconds('PT59.9S')).toBe(59);
    expect(videoLengthSeconds('PT0.9S')).toBeNull();
    expect(videoLengthSeconds('PT0S')).toBeNull();
    expect(videoLengthSeconds('PT0H0M0S')).toBeNull();
    expect(videoLengthSeconds('P0D')).toBeNull();
  });

  it('中身の無い P / PT は null', () => {
    expect(videoLengthSeconds('P')).toBeNull();
    expect(videoLengthSeconds('PT')).toBeNull();
    expect(videoLengthSeconds('p')).toBeNull();
    expect(videoLengthSeconds('pt')).toBeNull();
  });

  it('コロンの形・順序違い・週や年の形は null', () => {
    expect(videoLengthSeconds('1:02:03')).toBeNull();
    expect(videoLengthSeconds('12:34')).toBeNull();
    expect(videoLengthSeconds('PT3S2M')).toBeNull();
    expect(videoLengthSeconds('PT1H1H')).toBeNull();
    expect(videoLengthSeconds('P1W')).toBeNull();
    expect(videoLengthSeconds('P1Y')).toBeNull();
    expect(videoLengthSeconds('PT1.5M')).toBeNull();
    expect(videoLengthSeconds('PT 1H')).toBeNull();
  });

  it('T が無くても時・分・秒として読む(いまの実装の読み方)', () => {
    expect(videoLengthSeconds('P1H')).toBe(3600);
    expect(videoLengthSeconds('P1DT')).toBe(86400);
  });
});

describe('videoPublishedText', () => {
  it('YYYY-MM-DD を YYYY/MM/DD にする', () => {
    expect(videoPublishedText('2026-11-13')).toBe('2026/11/13');
    expect(videoPublishedText(' 2026-11-13 ')).toBe('2026/11/13');
    expect(videoPublishedText('1999-01-01')).toBe('1999/01/01');
  });

  it('ISO の日時は日付の部分だけを使う', () => {
    expect(videoPublishedText('2026-11-13T12:34:56Z')).toBe('2026/11/13');
    expect(videoPublishedText('2026-11-13T12:34:56.789Z')).toBe('2026/11/13');
  });

  it('時差があっても文字の日付のまま(時差で日をずらさない)', () => {
    expect(videoPublishedText('2026-11-13T23:59:59+09:00')).toBe('2026/11/13');
    expect(videoPublishedText('2026-11-13T00:00:00-05:00')).toBe('2026/11/13');
  });

  it('UTC(Z)の日時は日本時間の日付にする。日本の朝9時より前でも1日前にならない', () => {
    expect(videoPublishedText('2026-11-12T14:59:59.000Z')).toBe('2026/11/12');
    expect(videoPublishedText('2026-11-12T15:00:00.000Z')).toBe('2026/11/13');
    expect(videoPublishedText('2026-11-12T23:59:59Z')).toBe('2026/11/13');
    expect(videoPublishedText('2026-12-31T15:00:00Z')).toBe('2027/01/01');
  });

  it('別の形は空文字', () => {
    expect(videoPublishedText('2026/11/13')).toBe('');
    expect(videoPublishedText('2026-1-3')).toBe('');
    expect(videoPublishedText('26-11-13')).toBe('');
    expect(videoPublishedText('20261113')).toBe('');
    expect(videoPublishedText('')).toBe('');
    expect(videoPublishedText('   ')).toBe('');
    expect(videoPublishedText(null)).toBe('');
    expect(videoPublishedText(undefined)).toBe('');
    expect(videoPublishedText(20261113)).toBe('');
    expect(videoPublishedText(true)).toBe('');
  });

  it('先頭の形だけを見る(後ろに何が付いていても、日付として在り得なくても)', () => {
    expect(videoPublishedText('2026-11-13abc')).toBe('2026/11/13');
    expect(videoPublishedText('2026-13-40')).toBe('2026/13/40');
    expect(videoPublishedText('0000-00-00')).toBe('0000/00/00');
  });
});

describe('normalizeVideoFacts: 長さ・投稿日・hypeRank の境界', () => {
  it('何も無ければ全部 null と空文字', () => {
    const empty = {
      likes: null,
      hype: null,
      hypeRank: null,
      bookmarks: null,
      gifts: null,
      reposts: null, fbComments: null, shares: null,
      supporters: null,
      ads: null,
      items: null,
      teaBombs: null,
      mp: null,
      followers: null,
      commentTotal: null,
      publishedText: '',
      lengthText: '',
    };
    expect(normalizeVideoFacts({})).toEqual(empty);
    expect(normalizeVideoFacts(null)).toEqual(empty);
    expect(normalizeVideoFacts(undefined)).toEqual(empty);
    expect(normalizeVideoFacts('テスト')).toEqual(empty);
    expect(normalizeVideoFacts(42)).toEqual(empty);
  });

  it('長さが 1 時間未満なら M:SS、1 時間以上なら H:MM:SS', () => {
    expect(normalizeVideoFacts({ length: 1 }).lengthText).toBe('0:01');
    expect(normalizeVideoFacts({ length: 59 }).lengthText).toBe('0:59');
    expect(normalizeVideoFacts({ length: 60 }).lengthText).toBe('1:00');
    expect(normalizeVideoFacts({ length: 754 }).lengthText).toBe('12:34');
    expect(normalizeVideoFacts({ length: 3599 }).lengthText).toBe('59:59');
    expect(normalizeVideoFacts({ length: 3600 }).lengthText).toBe('1:00:00');
    expect(normalizeVideoFacts({ length: 3723 }).lengthText).toBe('1:02:03');
    expect(normalizeVideoFacts({ length: 'PT1H2M3S' }).lengthText).toBe('1:02:03');
    expect(normalizeVideoFacts({ length: 86400 }).lengthText).toBe('24:00:00');
    expect(normalizeVideoFacts({ length: 'P2D' }).lengthText).toBe('48:00:00');
  });

  it('読めない長さ・0 の長さは空文字', () => {
    expect(normalizeVideoFacts({ length: 0 }).lengthText).toBe('');
    expect(normalizeVideoFacts({ length: 'PT0S' }).lengthText).toBe('');
    expect(normalizeVideoFacts({ length: '1:02:03' }).lengthText).toBe('');
    expect(normalizeVideoFacts({ length: null }).lengthText).toBe('');
  });

  it('投稿日は publishDate から作り、読めなければ空文字', () => {
    expect(normalizeVideoFacts({ publishDate: '2026-11-13' }).publishedText).toBe('2026/11/13');
    expect(normalizeVideoFacts({ publishDate: '2026-11-13T23:59:59+09:00' }).publishedText).toBe('2026/11/13');
    expect(normalizeVideoFacts({ publishDate: '2026/11/13' }).publishedText).toBe('');
    expect(normalizeVideoFacts({ publishDate: null }).publishedText).toBe('');
  });

  it('hypeRank は 1 以上だけ(0・1 未満・読めないものは null)', () => {
    expect(normalizeVideoFacts({ hypeRank: 1 }).hypeRank).toBe(1);
    expect(normalizeVideoFacts({ hypeRank: '2' }).hypeRank).toBe(2);
    expect(normalizeVideoFacts({ hypeRank: 1.9 }).hypeRank).toBe(1);
    expect(normalizeVideoFacts({ hypeRank: 0 }).hypeRank).toBeNull();
    expect(normalizeVideoFacts({ hypeRank: 0.9 }).hypeRank).toBeNull();
    expect(normalizeVideoFacts({ hypeRank: -1 }).hypeRank).toBeNull();
    expect(normalizeVideoFacts({ hypeRank: '' }).hypeRank).toBeNull();
    expect(normalizeVideoFacts({ hypeRank: null }).hypeRank).toBeNull();
  });

  it('0 の指標は 0 のまま残す(null にしない)', () => {
    expect(normalizeVideoFacts({ likes: 0, commentTotal: '0', ads: 0 })).toMatchObject({
      likes: 0,
      commentTotal: 0,
      ads: 0,
    });
  });

  it('別名は null / undefined のときだけ代わりに読む(0 や空文字では代わりに読まない)', () => {
    expect(normalizeVideoFacts({ bookmarkCount: 5 }).bookmarks).toBe(5);
    expect(normalizeVideoFacts({ bookmarks: null, mylist: 6 }).bookmarks).toBe(6);
    expect(normalizeVideoFacts({ bookmarks: 0, bookmarkCount: 5 }).bookmarks).toBe(0);
    expect(normalizeVideoFacts({ bookmarks: '', bookmarkCount: 5 }).bookmarks).toBeNull();
    expect(normalizeVideoFacts({ extras: { teaBombs: 3 } }).teaBombs).toBe(3);
    expect(normalizeVideoFacts({ extras: { ochabaku: 4 } }).teaBombs).toBe(4);
    expect(normalizeVideoFacts({ extras: 'テスト', shares: 7 }).shares).toBe(7);
    expect(normalizeVideoFacts({ extras: null }).shares).toBeNull();
  });
});

describe('videoFactsLineHtml', () => {
  it('全部無ければ空文字', () => {
    expect(videoFactsLineHtml(null)).toBe('');
    expect(videoFactsLineHtml(undefined)).toBe('');
    expect(videoFactsLineHtml({})).toBe('');
    expect(videoFactsLineHtml(normalizeVideoFacts({}))).toBe('');
    expect(
      videoFactsLineHtml({ likes: null, commentTotal: undefined, publishedText: '', lengthText: '' }),
    ).toBe('');
  });

  it('読めていない項目は出さず、読めた項目だけを並べる', () => {
    expect(videoFactsLineHtml({ commentTotal: 2506, publishedText: '2026/11/13', lengthText: '12:34' })).toBe(
      '<p class="nlsb-video-watch-card__facts">コメント 2,506 件 ・ 投稿 2026/11/13 ・ 長さ 12:34</p>',
    );
    expect(videoFactsLineHtml({ likes: 10, commentTotal: null, lengthText: '0:59' })).toBe(
      '<p class="nlsb-video-watch-card__facts">高評価 10 ・ 長さ 0:59</p>',
    );
  });

  it('0 は読めた数として出す', () => {
    expect(videoFactsLineHtml({ likes: 0, commentTotal: 0 })).toBe(
      '<p class="nlsb-video-watch-card__facts">高評価 0 ・ コメント 0 件</p>',
    );
  });

  it('数は 3 桁ごとに区切る', () => {
    expect(videoFactsLineHtml({ likes: 1000000 })).toBe(
      '<p class="nlsb-video-watch-card__facts">高評価 1,000,000</p>',
    );
  });

  it('お茶爆はアイテムがあれば「うちお茶爆」、無ければ「お茶爆」', () => {
    expect(videoFactsLineHtml({ teaBombs: 3 })).toBe(
      '<p class="nlsb-video-watch-card__facts">お茶爆 3</p>',
    );
    expect(videoFactsLineHtml({ items: 10, teaBombs: 3 })).toBe(
      '<p class="nlsb-video-watch-card__facts">アイテム 10 ・ うちお茶爆 3</p>',
    );
    // アイテムが 0 でも読めているので「うち」
    expect(videoFactsLineHtml({ items: 0, teaBombs: 3 })).toBe(
      '<p class="nlsb-video-watch-card__facts">アイテム 0 ・ うちお茶爆 3</p>',
    );
  });

  it('並びは高評価から長さまでの決まった順', () => {
    expect(
      videoFactsLineHtml({
        lengthText: '1:02:03',
        publishedText: '2026/11/13',
        commentTotal: 8,
        teaBombs: 7,
        items: 6,
        supporters: 5,
        shares: 4,
        ads: 3,
        gifts: 2,
        bookmarks: 1,
        hype: 9,
        likes: 10,
      }),
    ).toBe(
      '<p class="nlsb-video-watch-card__facts">高評価 10 ・ ハイプポイント 9 ・ マイリスト 1 ・ ギフト 2 ・ ニコニ広告 3 ・ シェア 4 ・ サポーター 5 ・ アイテム 6 ・ うちお茶爆 7 ・ コメント 8 件 ・ 投稿 2026/11/13 ・ 長さ 1:02:03</p>',
    );
  });

  it('hypeRank・mp・followers はこの 1 行には出さない', () => {
    expect(videoFactsLineHtml({ hypeRank: 1, mp: 100, followers: 200 })).toBe('');
  });

  it('投稿・長さの文字は HTML として逃がす(& < > だけ)', () => {
    expect(videoFactsLineHtml({ publishedText: '<テスト>&' })).toBe(
      '<p class="nlsb-video-watch-card__facts">投稿 &lt;テスト&gt;&amp;</p>',
    );
    expect(videoFactsLineHtml({ lengthText: '"12:34"' })).toBe(
      '<p class="nlsb-video-watch-card__facts">長さ "12:34"</p>',
    );
  });
});
