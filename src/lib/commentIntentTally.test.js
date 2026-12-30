import { describe, expect, it } from 'vitest';
import {
  expandKeywordGroup,
  extractCtaKeywordsFromCaption,
  isLocationQuestionText,
  matchesKeywordGroup,
  tallyCommentIntents,
} from './commentIntentTally.js';
import { sectionVideoPageChapterHtml } from './platform/marketingVideoChapter.js';
import { videoCardExportSnapshot } from './videoWatch/videoCardMarketingSource.js';

describe('extractCtaKeywordsFromCaption', () => {
  it('英語・日本語の呼びかけから指定語を自動で拾い、同義語グループにまとめる', () => {
    const en = extractCtaKeywordsFromCaption('Best sukiyaki! Comment "Kyoto" for more info!');
    expect(en.map((g) => g.groupKey)).toEqual(['kyoto']);
    expect(en[0].aliases).toContain('京都');

    const bare = extractCtaKeywordsFromCaption('Comment SUSHI below to get the shop list');
    expect(bare.map((g) => g.groupKey)).toEqual(['sushi']);

    const ja = extractCtaKeywordsFromCaption('お店の詳細が知りたい方は「京都」とコメントしてね！キーワード「地図」もOK');
    expect(ja.map((g) => g.groupKey)).toEqual(['kyoto', 'map']);
  });

  it('呼びかけが無いキャプションでは空を返し、指定語を推測で作らない', () => {
    expect(extractCtaKeywordsFromCaption('先斗町のお寿司が最高でした！')).toEqual([]);
    expect(extractCtaKeywordsFromCaption('')).toEqual([]);
  });
});

describe('isLocationQuestionText と matchesKeywordGroup の区別', () => {
  it('「Kyoto」「京都」など指定語だけを書いたコメントは場所の質問にしない', () => {
    for (const text of ['Kyoto', 'KYOTO!!', 'Kyoto please', '京都', '京都 🙏', 'kyoto']) {
      expect(isLocationQuestionText(text)).toBe(false);
      expect(matchesKeywordGroup(text, expandKeywordGroup('Kyoto'))).toBe(true);
    }
  });

  it('場所・住所・店名を聞いているコメントをローカル規則で判定する', () => {
    const yes = [
      'where is cooking',
      'Where is this restaurant?',
      'What is the address please?',
      'Restaurant name?',
      'どこにあるお店ですか？',
      '場所を教えてください',
      'お店の名前はどこ？',
      '어디예요?',
    ];
    for (const text of yes) {
      expect(isLocationQuestionText(text)).toBe(true);
    }
    expect(isLocationQuestionText('美味しそう！どこまでも食べられそう')).toBe(false);
    expect(isLocationQuestionText('アクセスが良いし場所は京都です')).toBe(false);
    expect(matchesKeywordGroup('東京都の店', expandKeywordGroup('Kyoto'))).toBe(false);
    expect(matchesKeywordGroup('さようなら', expandKeywordGroup('Nara'))).toBe(false);
    expect(matchesKeywordGroup('行きますし', expandKeywordGroup('Sushi'))).toBe(false);
  });
});

describe('tallyCommentIntents（全サービス共通・ライブ/動画/録画）', () => {
  it('指定語の件数・重複なしの人数と、場所を聞いた人数を分けて数え、公式件数も並べる', () => {
    const comments = [
      { id: 'c1', userId: 'ig:u1', nickname: 'a', text: 'Kyoto' },
      { id: 'c2', userId: 'ig:u1', nickname: 'a', text: 'KYOTO!' },
      { id: 'c3', userId: 'ig:u2', nickname: 'b', text: '京都' },
      { id: 'c4', userId: 'ig:u3', nickname: 'c', text: 'Where is this place in Kyoto?' },
      { id: 'c5', userId: 'ig:u4', nickname: 'd', text: 'where is cooking' },
      { id: 'c6', userId: 'ig:u5', nickname: 'e', text: '美味しそう！' },
    ];
    const res = tallyCommentIntents(comments, {
      caption: 'Comment "Kyoto" for more info!',
      officialComments: 22,
    });
    expect(res.keywordSource).toBe('caption');
    expect(res.readComments).toBe(6);
    expect(res.uniquePeople).toBe(5);
    expect(res.officialComments).toBe(22);
    expect(res.coverageRatio).toBeCloseTo(6 / 22, 4);
    expect(res.keywordTallies).toHaveLength(1);
    expect(res.keywordTallies[0]).toMatchObject({
      groupKey: 'kyoto',
      count: 4,
      people: 3,
      onlyKeywordPeople: 2,
    });
    expect(res.locationAsk.count).toBe(2);
    expect(res.locationAsk.people).toBe(2);
  });

  it('公式コメント数が無いときは null のまま（数字を作らない）で、commentTopics.js の話題を再利用する', () => {
    const comments = [
      { id: '1', userId: 'u1', nickname: 'a', text: 'すき焼き美味しそう' },
      { id: '2', userId: 'u2', nickname: 'b', text: 'すき焼き食べたい' },
      { id: '3', userId: 'u3', nickname: 'c', text: '先斗町に行ってみたい' },
      { id: '4', userId: 'u4', nickname: 'd', text: '先斗町のすき焼き最高' },
      { id: '5', userId: 'u5', nickname: 'e', text: '場所を教えてください' },
    ];
    const res = tallyCommentIntents(comments, { officialComments: null });
    expect(res.officialComments).toBeNull();
    expect(res.coverageRatio).toBeNull();
    expect(res.keywordSource).toBe('none');
    expect(res.locationAsk.people).toBe(1);
    expect(Array.isArray(res.topics)).toBe(true);
  });
});

describe('マーケHTML 動画・投稿の章への組み込み', () => {
  it('Instagram の動画カードからキャプションが渡り、インスタグラマー表記と指定語・場所の質問が出る', () => {
    const wrap = {
      identityKey: 'igpost:DSampleAb1_',
      card: {
        platform: 'instagram',
        kind: 'video',
        pageKey: 'igpost:DSampleAb1_',
        title: 'Kyoto sukiyaki',
        ownerName: 'asukunavi.osaka_food',
        description: 'Amazing sukiyaki! Comment "Kyoto" for more info!',
        facts: { commentTotal: 22, likes: 1200 },
        videoRows: [
          { id: '1', userId: 'ig:a', name: 'a', text: 'Kyoto', capturedAt: 1000 },
          { id: '2', userId: 'ig:b', name: 'b', text: '京都', capturedAt: 2000 },
          { id: '3', userId: 'ig:c', name: 'c', text: 'Where is this shop?', capturedAt: 3000 },
        ],
      },
    };
    const snap = videoCardExportSnapshot(wrap);
    expect(snap?.videoHead?.description).toContain('Comment "Kyoto"');
    const html = sectionVideoPageChapterHtml({
      platformId: 'instagram',
      contentKind: 'video',
      facts: snap?.platformFacts,
      comments: wrap.card.videoRows,
      title: snap?.title,
      head: snap?.videoHead,
    });
    expect(html).toContain('<th>インスタグラマー</th>');
    expect(html).toContain('コメントの反応（指定語・場所の質問・話題）');
    expect(html).toContain('指定語「Kyoto / 京都」');
    expect(html).toContain('2 件・重複なし 2 人');
    expect(html).toContain('場所を聞いた人');
    expect(html).toContain('1 人（1 件）');
    expect(html).toContain('読めた 3 件 ／ 公式 22 件');
  });

  it('ライブでは章が空のまま（ライブのマーケHTMLを変えない）', () => {
    const html = sectionVideoPageChapterHtml({
      platformId: 'youtube',
      contentKind: 'live',
      comments: [{ id: '1', userId: 'u1', text: 'Kyoto' }],
      head: { description: 'Comment "Kyoto"' },
    });
    expect(html).toBe('');
  });
});
