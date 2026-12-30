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
