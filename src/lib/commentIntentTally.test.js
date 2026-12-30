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
  it('大文字の告知やお礼の文から指定語を作らない', () => {
    for (const caption of ['HUGE PRICE DROP TODAY!\nCheck our store', 'FEEL FREE TO DROP BY!',
      'PLEASE REPLY BACK!', '前回、京都とコメント、ありがとうございます！']) {
      expect(extractCtaKeywordsFromCaption(caption), caption).toEqual([]);
    }
    expect(extractCtaKeywordsFromCaption('COMMENT KYOTO!').map((g) => g.groupKey)).toEqual(['kyoto']);
    expect(extractCtaKeywordsFromCaption('京都とコメントしてね、待ってます').map((g) => g.groupKey)).toEqual(['kyoto']);
  });

  it('対象者を示す「方は」「人は」の後ろだけを辞書と照合する', () => {
    expect(extractCtaKeywordsFromCaption('欲しい方は京都とコメントしてね').map((g) => g.groupKey)).toEqual(['kyoto']);
    expect(extractCtaKeywordsFromCaption('行きたい人は地図ってコメント！').map((g) => g.groupKey)).toEqual(['map']);
    expect(extractCtaKeywordsFromCaption('欲しい方は東京都とコメントしてね')).toEqual([]);
  });

  it('文末やコメント欄への呼びかけでは、辞書の語と大文字の指定語を拾う', () => {
    for (const caption of ['Comment KYOTO 👇', 'Comment KYOTO!', 'Type KYOTO in the comments',
      'Comment Kyoto', '京都とコメントしてね', '京都とコメントしてください！']) {
      expect(extractCtaKeywordsFromCaption(caption).map((g) => g.groupKey), caption).toEqual(['kyoto']);
    }
    expect(extractCtaKeywordsFromCaption('Reply GUIDE!')[0].groupKey).toBe('guide');
    expect(extractCtaKeywordsFromCaption('Comment "Blue sky"')[0].groupKey).toBe('blue sky');
  });

  it('一般の依頼や感想から指定語を作らない', () => {
    for (const caption of ['Comment below!', 'Reply soon!', 'Drop it!', 'Type here', 'Comment section',
      'Comment SECTION!', 'Drop IT!', 'Reply SOON!', 'なんとなくコメントした', '突然とコメントしてね',
      '京都とコメントした', '東京都とコメントしてね', 'Comment Kyoto is a phrase.', 'Type KYOTO.com']) {
      expect(extractCtaKeywordsFromCaption(caption), caption).toEqual([]);
    }
  });

  it('ハッシュタグや絵文字の付いた指定語を同義語にまとめ、元の表記でも一致する', () => {
    for (const keyword of ['#Kyoto', 'Kyoto🍁', '＃京都🍁', 'Kyoto👇🏽', 'Kyoto🇯🇵']) {
      const groups = extractCtaKeywordsFromCaption(`Comment "${keyword}" for the guide`);
      expect(groups.map((g) => g.groupKey)).toEqual(['kyoto']);
      for (const text of ['Kyoto', '京都', '#Kyoto', 'Kyoto🍁', keyword]) {
        expect(matchesKeywordGroup(text, groups[0]), text).toBe(true);
      }
    }
    for (const keyword of ['#BlueSky', 'BlueSky🍁', '🍁', 'C#']) {
      expect(matchesKeywordGroup(keyword, expandKeywordGroup(keyword)), keyword).toBe(true);
    }
  });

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
  it('同じ文の複数の where 節を個別に判定する', () => {
    expect(isLocationQuestionText('Where is this shop and where are you from?')).toBe(true);
    expect(isLocationQuestionText('Where are you from, and where is this shop?')).toBe(true);
    expect(isLocationQuestionText('Where are you from and where is your hat from?')).toBe(false);
  });

  it('地域の間接疑問を含む説明と、場所を尋ねる文を区別する', () => {
    for (const text of ['何県にあるかは秘密です。', '何市にあるか知っています。', 'どの辺にあるかは内緒です']) {
      expect(isLocationQuestionText(text), text).toBe(false);
    }
    for (const text of ['何県にある？', '何市にある', '何県にあるか教えてください', 'どの辺にあるお店ですか？',
      '何県にあるの？', '何市にあるか分かりますか？']) {
      expect(isLocationQuestionText(text), text).toBe(true);
    }
  });

  it('中国語のメールアドレスの質問は店舗の住所と区別する', () => {
    for (const text of ['可以告诉我你的邮箱地址吗？', '請問電子郵件地址是什麼？', '邮箱地址？']) {
      expect(isLocationQuestionText(text), text).toBe(false);
    }
    for (const text of ['可以告诉我这家店的地址吗？', '店铺地址？', '邮箱地址？这家店的地址呢？']) {
      expect(isLocationQuestionText(text), text).toBe(true);
    }
  });

  it('業種や屋号に続く店を拾い、動作や役職だけなら数えない', () => {
    const shop = expandKeywordGroup('shop');
    for (const text of ['喫茶店', '書店', '雑貨店', '本店', '購入店を教えてください', '輸入店', 'この店休み？', '新店舗', '飲食店', '星雲文具店', '閉店した書店']) {
      expect(matchesKeywordGroup(text, shop), text).toBe(true);
    }
    for (const text of ['閉店', '開店', '来店', '休店中', '廃店', '出店', '開店準備', '入店待ち', '退店', '店員', '店長', '副店長', '書店員', 'お店番']) {
      expect(matchesKeywordGroup(text, shop), text).toBe(false);
    }
  });

  it('店・情報・詳細が別の熟語に含まれているだけなら数えない', () => {
    const shop = expandKeywordGroup('shop');
    for (const text of ['店員さんが優しかった', '今日は閉店してました', '開店日', 'ご来店ありがとう']) {
      expect(matchesKeywordGroup(text, shop), text).toBe(false);
    }
    for (const text of ['店', '店はどこ？', 'この店', 'お店の名前を教えて', '店名は？', '閉店した店', '店舗はどこ？', '抹茶専門店']) {
      expect(matchesKeywordGroup(text, shop), text).toBe(true);
    }
    const info = expandKeywordGroup('info');
    for (const text of ['情報処理', '個人情報', '詳細設計']) {
      expect(matchesKeywordGroup(text, info), text).toBe(false);
    }
    for (const text of ['詳細を教えて', 'お店の情報が欲しい']) {
      expect(matchesKeywordGroup(text, info), text).toBe(true);
    }
  });

  it('出身や入手先を聞く文だけを除き、距離や別の文での場所の質問は残す', () => {
    for (const text of ['Where are you from?', 'Where are you from originally?', 'Where is your dress from?', "Where's that jacket from?"]) {
      expect(isLocationQuestionText(text), text).toBe(false);
    }
    for (const text of ['Where is this place?', 'Where is this place located from the station?',
      'Where are you from? Where is this place?', 'Where is the shop? Where are you from?']) {
      expect(isLocationQuestionText(text), text).toBe(true);
    }
  });

  it('地域や中国語の住所を聞く言い方を拾い、平叙文と区別する', () => {
    for (const text of ['どこらへんですか？', 'どの辺？', '何県ですか', '何市にありますか？',
      '请问这家店在哪里？', '这家店在哪裡？', '这家店在哪里', '地址是什么？', '请问地址？', '这是什么店？']) {
      expect(isLocationQuestionText(text), text).toBe(true);
    }
    for (const text of ['何県も巡りました', '何市町村も参加した', 'どの辺でもいい', '这个地址很详细',
      '地址已经写好了', '我知道这家店在哪里。', '不知道是什么店。']) {
      expect(isLocationQuestionText(text), text).toBe(false);
    }
  });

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
  it('別コメントで場所を聞いた人も「語のみ」から除外する', () => {
    const result = tallyCommentIntents([
      { userId: 'u1', text: 'Kyoto' },
      { userId: 'u1', text: 'Where is this place?' },
    ], { caption: 'Comment "Kyoto" for the guide' });
    expect(result.keywordTallies[0]).toMatchObject({ people: 1, onlyKeywordPeople: 0 });
    expect(result.locationAsk.people).toBe(1);
  });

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
