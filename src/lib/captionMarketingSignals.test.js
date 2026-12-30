import { describe, expect, it } from 'vitest';
import {
  analyzeCaptionSignals,
  detectCaptionLanguages,
  detectPrDisclosures,
  extractHashtagsAndMentions,
} from './captionMarketingSignals.js';
import { sectionVideoPageChapterHtml, videoOfficialMetricRows } from './platform/marketingVideoChapter.js';
import { videoCardExportSnapshot } from './videoWatch/videoCardMarketingSource.js';

describe('detectPrDisclosures', () => {
  it.each([
    'PR/お仕事のご依頼はDMへ', 'PR｜ご相談はメールでお願いします', 'PR：案件のお問い合わせはこちら',
    'PR / お仕事はDMへ', 'PR/広報のご相談はDMへ', 'PR：お仕事のご相談はDMへ',
    'ランチ提供：11:00〜14:00', 'お料理の提供：約15分', 'ランチのご提供：11:00〜14:00',
    '情報の提供を受けました', '写真をご提供いただきました', '商品の提供を受けていません',
    '商品提供を受けていません', '商品の提供を受けていない投稿です', 'No paid promotion.',
    'This is not a paid partnership.', 'Not sponsored by anyone.',
    '情報をご提供いただきありがとうございます', '情報をご提供いただきました', '資料をご提供いただきました',
    '商品提供を受けておりません', 'ご提供いただいていません', 'This isn’t a paid promotion.',
  ])('問い合わせ・否定・情報の提供は候補にしない（%s）', (text) => {
    expect(detectPrDisclosures(text)).toEqual({ hasCandidate: false, matches: [] });
  });

  it.each([
    '商品提供を受けてません', '商品提供を受けたことはありません', '商品の提供を受けたことがない',
    '商品をご提供いただいたことはありません', 'ご提供いただいてません', '商品提供を受けたわけではない',
  ])('受け取りを否定する語尾まで見て候補から除く（%s）', (text) => {
    expect(detectPrDisclosures(text)).toEqual({ hasCandidate: false, matches: [] });
    expect(detectPrDisclosures(text + 'が、別の商品提供を受けました').matches).toEqual(['提供表記']);
  });

  it('除外した箇所と別の提供表記やPR見出しは残す', () => {
    expect(detectPrDisclosures('PR/お仕事のご依頼はDMへ\nPR/新商品を紹介します').matches).toEqual(['PR']);
    expect(detectPrDisclosures('No paid promotion. Includes paid promotion.').matches).toEqual(['Paid promotion']);
    expect(detectPrDisclosures('商品提供を受けていません。別の商品をご提供いただきました').matches).toEqual(['提供表記']);
    expect(detectPrDisclosures('商品提供を受けています').matches).toEqual(['提供表記']);
  });

  it('単独行や区切り付きのPR、商品提供、英語の有料プロモーションを拾う', () => {
    for (const text of ['PR\n新作を試しました', '紹介します\n ＰＲ：新作', '商品提供：サンプル商事様',
      '提供：サンプル社', 'サンプル商事様からご提供いただきました', '商品の提供を受けました', 'Includes paid promotion']) {
      expect(detectPrDisclosures(text).hasCandidate, text).toBe(true);
    }
    for (const text of ['PRのご相談はDMへ', 'PR agency', 'PRを勉強中', '提供する予定です',
      '情報提供：募集しています', 'unpaid promotion', 'ご提供いただけますか？', 'ご提供いただきたいです']) {
      expect(detectPrDisclosures(text).hasCandidate, text).toBe(false);
    }
  });

  it('#PR / #ad / #提供 / タイアップ表記などの候補を見つける', () => {
    expect(detectPrDisclosures('京都の美味しいお店！ #PR #京都グルメ')).toEqual({
      hasCandidate: true,
      matches: ['#PR'],
    });
    expect(detectPrDisclosures('Paid partnership with @shop_a #ad #提供')).toEqual({
      hasCandidate: true,
      matches: ['#ad', '#提供', 'Paid partnership'],
    });
    expect(detectPrDisclosures('京都グルメ #旅行#PR✨')).toEqual({ hasCandidate: true, matches: ['#PR'] });
    expect(detectPrDisclosures('【タイアップ】先斗町のお店を紹介します')).toEqual({
      hasCandidate: true,
      matches: ['【タイアップ】'],
    });
  });

  it('#product や #adventure や問い合わせ案内を誤検出しない', () => {
    expect(detectPrDisclosures('Great #product and #adventure! PRのご相談はDMへ')).toEqual({
      hasCandidate: false,
      matches: [],
    });
  });
});

describe('detectCaptionLanguages', () => {
  it('本文を判別できない場合と、タグしかない場合を区別する', () => {
    expect(detectCaptionLanguages('Gracias por visitar nuestra tienda en Kioto #京都').primary.code).toBe('unknown');
    expect(detectCaptionLanguages('Merci pour votre visite ! #おすすめ').primary.code).toBe('unknown');
    expect(detectCaptionLanguages('✨ #おすすめ').primary.code).toBe('ja');
  });

  it.each(['Thank you for visiting our shop. Gracias por venir!', 'Merci pour votre visite !\nDelicious sushi!'])(
    '他言語と併記した英語を残す（%s）', (text) => {
      expect(detectCaptionLanguages(text).summaryText).toBe('英語');
    });

  it('対応外の言語を示す語の組み合わせがあれば英語と断定しない', () => {
    for (const text of ['Gracias por visitar nuestra tienda en Kioto', 'Merci pour votre visite à Kyoto']) {
      expect(detectCaptionLanguages(text).primary.code, text).toBe('unknown');
    }
    for (const text of ['Kyoto sushi', 'Delicious sushi!', 'A tour of the restaurant menu',
      'Fresh pour-over coffee at Cafe Merci in Kyoto', 'Pour the sauce over the crepes',
      'Enjoy the chef special at our cafe', 'Visit our boutique restaurant in Kyoto']) {
      expect(detectCaptionLanguages(text).primary.code, text).toBe('en');
    }
    expect(detectCaptionLanguages('京都のお店です。Delicious sushi!').languages.map((l) => l.code))
      .toEqual(expect.arrayContaining(['ja', 'en']));
  });

  it('英語・日本語・韓国語・多言語をローカル判定し、空文字は「確認できず」にする', () => {
    expect(detectCaptionLanguages('Best sukiyaki spot in Kyoto! Comment Kyoto for more info.').summaryText).toBe('英語');
    expect(detectCaptionLanguages('京都の先斗町でお寿司を食べてきました。最高でした！').summaryText).toBe('日本語');
    expect(detectCaptionLanguages('교토 맛집 스시 정말 맛있었어요!').summaryText).toBe('韓国語');
    const multi = detectCaptionLanguages('京都の美味しいお店です！ Delicious Kyoto sushi spot! 교토 스시 맛집 추천!');
    expect(multi.languages.map((l) => l.code)).toEqual(expect.arrayContaining(['ja', 'en', 'ko']));
    expect(detectCaptionLanguages('【#PR】今日は京都に来ました！ Enjoy!').languages.map((l) => l.code)).toContain('ja');
    expect(detectCaptionLanguages('').summaryText).toBe('確認できず');
  });
});

describe('extractHashtagsAndMentions', () => {
  it('笑いを表す www とドメインのある URL を区別する', () => {
    const caption = '面白かったwww...#PR';
    expect(extractHashtagsAndMentions(caption).hashtags).toEqual(['#PR']);
    expect(detectPrDisclosures(caption).matches).toEqual(['#PR']);
    expect(extractHashtagsAndMentions('詳細はwww.example.com/#PR').hashtags).toEqual([]);
  });

  it('英数字のタグに続くタグを抽出し、本文の言語判定からも外す', () => {
    const caption = 'おすすめです #Kyoto#PR#京都#kyoto';
    expect(extractHashtagsAndMentions(caption).hashtags).toEqual(['#Kyoto', '#PR', '#京都']);
    expect(detectPrDisclosures(caption).matches).toEqual(['#PR']);
    expect(detectCaptionLanguages(caption).summaryText).toBe('日本語');
    expect(extractHashtagsAndMentions('C#ad C#PR').hashtags).toEqual([]);
  });

  it('日本語パス以降もURLとして言語判定から除く', () => {
    expect(detectCaptionLanguages('おすすめです https://example.com/京都/restaurant/menu').summaryText).toBe('日本語');
  });

  it.each(['https://example.com/京都#pr', 'www.example.com/京都/@sample#PR', 'https://example.com/京都/タイアップ投稿',
    'https://example.com/京都/商品提供#pr', 'https://example.com/京都#商品提供を受けました'])(
    'URL中のタグ・メンション・PR表記は拾わない（%s）', (text) => {
      expect(detectPrDisclosures(text).hasCandidate).toBe(false);
      expect(extractHashtagsAndMentions(text)).toEqual({ hashtags: [], mentions: [] });
    });

  it.each([
    '商品提供を受けたわけではなく、自腹です', '商品提供を受けたことはなく、自腹レビューです',
    '商品提供を受けてなくて、自分で買いました', '商品提供を受けたわけでもありません',
    '商品提供を受けてもいません', '商品提供を受けておらず、自腹レビューです',
    '商品提供を受けたのではなく、自腹です',
    'https://example.com/特集商品をご提供いただいています/index.html',
    'https://example.com/特集商品提供：サンプル/index.html',
    'https://example.com/特集商品提供を受けました?utm_source=ig',
    'https://example.com/guide?q=abc商品提供を受けました&page=2',
    'https://example.com/guide情報をご提供いただきました',
    'https://example.com/guide写真をご提供いただきました',
  ])('否定の語尾・URLの続き・情報の提供をPR候補にしない（%s）', (text) => {
    expect(detectPrDisclosures(text)).toEqual({ hasCandidate: false, matches: [] });
  });

  it.each([
    'https://example.com/商品提供を受けました/index.html',
    'https://example.com/商品提供を受けました',
    'https://example.com/特集商品提供を受けました/index.html',
    'https://example.com/guide?q=特集商品提供を受けました',
    'https://example.com/guide#特集商品提供を受けました',
  ])('URLのパス・クエリ・断片に含まれる提供表記を本文に戻さない（%s）', (url) => {
    expect(detectPrDisclosures(url)).toEqual({ hasCandidate: false, matches: [] });
  });

  it('日本語のURLに続く本文のPR表記を残す', () => {
    const url = 'https://example.com/京都/guide';
    expect(detectPrDisclosures(url + '【PR】新作').matches).toEqual(['【PR】']);
    expect(detectPrDisclosures(url + '商品提供：サンプル社').matches).toEqual(['提供表記']);
    expect(detectPrDisclosures(url + '商品提供 ：サンプル社').matches).toEqual(['提供表記']);
    expect(detectPrDisclosures(url + '商品提供を受けました').matches).toEqual(['提供表記']);
    expect(detectPrDisclosures('https://www.youtube.com/watch?v=abc商品提供を受けました').matches).toEqual(['提供表記']);
    expect(detectPrDisclosures('https://example.com/guide#top商品提供：サンプル社').matches).toEqual(['提供表記']);
    expect(detectPrDisclosures(url + '商品提供を受けました#PR').matches).toEqual(['#PR','提供表記']);
  });

  it('日本語に続くメンションは言語判定から外し、メールはメンションにしない', () => {
    const caption = '詳細は@brand_official_storeへ';
    expect(extractHashtagsAndMentions(caption).mentions).toEqual(['@brand_official_store']);
    expect(detectCaptionLanguages(caption).summaryText).toBe('日本語');
    expect(detectCaptionLanguages('@brand_official_store').primary.code).toBe('unknown');
    expect(extractHashtagsAndMentions('連絡はdemo+shop@example.com または demo_test@example.org').mentions)
      .toEqual([]);
  });

  it('URLの断片と英数字直後の # は除き、日本語直後のタグやURLに続く提供表記は残す', () => {
    expect(detectPrDisclosures('詳細はこちら https://example.com/guide#pr'))
      .toEqual({ hasCandidate: false, matches: [] });
    expect(extractHashtagsAndMentions('C#ad の話')).toEqual({ hashtags: [], mentions: [] });
    expect(extractHashtagsAndMentions('https://example.com/@test/#pr 旅行#京都 #旅行#PR'))
      .toEqual({ hashtags: ['#京都', '#旅行', '#PR'], mentions: [] });
    expect(detectPrDisclosures('https://example.com/guide【PR】新作です').matches).toEqual(['【PR】']);
    expect(detectPrDisclosures('https://example.com/guide商品提供：サンプル社').hasCandidate).toBe(true);
    expect(detectPrDisclosures('https://example.com/guide。旅行#PR').matches).toEqual(['#PR']);
  });

  it('ハッシュタグと @メンションを取り出し、メールアドレスはメンションにしない', () => {
    const got = extractHashtagsAndMentions('Visit @kyoto.sushi & @shop_b! Mail: info@example.com #KyotoFood #京都グルメ #kyotofood');
    expect(got.hashtags).toEqual(['#KyotoFood', '#京都グルメ']);
    expect(got.mentions).toEqual(['@kyoto.sushi', '@shop_b']);
  });
});

describe('videoCardMarketingSource → videoOfficialMetrics → marketingVideoChapter の通し経路', () => {
  it('Instagram カードのキャプション・投稿日・再投稿数がマーケHTML に出る', () => {
    const wrap = {
      identityKey: 'igpost:DSamplePr2_',
      card: {
        platform: 'instagram',
        kind: 'video',
        pageKey: 'igpost:DSamplePr2_',
        title: 'Kyoto Sushi Spot',
        ownerName: 'kyoto__diaries',
        description: 'Hidden sushi bar in Pontocho @sushimon_kyoto #PR #kyotofood #京都グルメ',
        facts: {
          commentTotal: 18,
          likes: 540,
          shares: 120,
          reposts: 45,
          publishedText: '2026/12/20',
        },
        videoRows: [
          { id: '1', userId: 'ig:u1', name: 'u1', text: 'Looks amazing!', capturedAt: 1000 },
        ],
      },
    };
    const snap = videoCardExportSnapshot(wrap);
    expect(snap?.platformFacts?.reposts).toBe(45);
    expect(snap?.platformFacts?.publishedText).toBe('2026/12/20');
    const metricRows = videoOfficialMetricRows('instagram', snap?.platformFacts);
    expect(metricRows.find((r) => r.key === 'reposts')).toMatchObject({ label: '再投稿', value: 45, text: '45 回' });

    const html = sectionVideoPageChapterHtml({
      platformId: 'instagram',
      contentKind: 'video',
      facts: snap?.platformFacts,
      comments: wrap.card.videoRows,
      title: snap?.title,
      head: snap?.videoHead,
    });
    expect(html).toContain('<th>インスタグラマー</th>');
    expect(html).toContain('<th>投稿日</th><td>2026/12/20</td>');
    expect(html).toContain('<th>再投稿</th><td>45 回</td>');
    expect(html).toContain('キャプション・概要の分析（PR表記・言語・ハッシュタグ）');
    expect(html).toContain('候補あり（#PR）');
    expect(html).toContain('<th>本文の言語</th><td>英語</td>');
    expect(html).toContain('3 件（#PR #kyotofood #京都グルメ）');
    expect(html).toContain('1 件（@sushimon_kyoto）');
  });

  it('analyzeCaptionSignals は ISO publishDate からも投稿日を作り、ライブの章は空のまま', () => {
    const sig = analyzeCaptionSignals({ description: 'テスト #提供', publishDate: '2026-12-15T10:00:00+09:00', reposts: 7 });
    expect(sig.publishedText).toBe('2026/12/15');
    expect(sig.reposts).toBe(7);
    expect(sig.pr.hasCandidate).toBe(true);
    expect(analyzeCaptionSignals({ title: '【PR】京都のお店', description: '本文だけ' }).pr.hasCandidate).toBe(true);
    expect(sectionVideoPageChapterHtml({ platformId: 'instagram', contentKind: 'live', head: { description: '#PR' } })).toBe('');
  });
});
