import { describe, it, expect } from 'vitest';
import { compressVoicePhrases, shortenLongCommentForVoice } from './voiceLongCommentShorten.js';

describe('compressVoicePhrases', () => {
  it('null / undefined / 引数なしは空文字になる', () => {
    expect(compressVoicePhrases(null)).toBe('');
    expect(compressVoicePhrases(undefined)).toBe('');
    expect(compressVoicePhrases()).toBe('');
  });

  it('空文字と falsy な値は空文字になる', () => {
    expect(compressVoicePhrases('')).toBe('');
    expect(compressVoicePhrases(0)).toBe('');
    expect(compressVoicePhrases(false)).toBe('');
  });

  it('数値やオブジェクトは String 化される', () => {
    expect(compressVoicePhrases(12345)).toBe('12345');
    expect(compressVoicePhrases({})).toBe('[object Object]');
  });

  it('対象の言い回しが無い文はそのまま返る', () => {
    expect(compressVoicePhrases('今日は良い天気ですね')).toBe('今日は良い天気ですね');
    expect(compressVoicePhrases('あ、い。う')).toBe('あ、い。う');
    expect(compressVoicePhrases('、。、。')).toBe('、。、。');
  });

  it('「のではないかと思います」は「と思います」になる', () => {
    expect(compressVoicePhrases('これは良いのではないかと思います')).toBe('これは良いと思います');
  });

  it('「ではないかと思います」は「と思います」になる', () => {
    expect(compressVoicePhrases('これは良いではないかと思います')).toBe('これは良いと思います');
  });

  it('「のではないかと思う」は「と思う」になる', () => {
    expect(compressVoicePhrases('そうなのではないかと思う')).toBe('そうなと思う');
  });

  it('「ではないかと思う」は「と思う」になる', () => {
    expect(compressVoicePhrases('そうではないかと思う')).toBe('そうと思う');
  });

  it('「することができ」は「でき」になる（後ろの「る」などが残る）', () => {
    expect(compressVoicePhrases('確認することができました')).toBe('確認できました');
    expect(compressVoicePhrases('することができる')).toBe('できる');
    expect(compressVoicePhrases('することができない')).toBe('できない');
  });

  it('「することが出来」は「出来」になる', () => {
    expect(compressVoicePhrases('確認することが出来ました')).toBe('確認出来ました');
    expect(compressVoicePhrases('することが出来る')).toBe('出来る');
  });

  it('言い換えは文中のすべての出現に当たる', () => {
    expect(compressVoicePhrases('のではないかと思います。ではないかと思います')).toBe('と思います。と思います');
    expect(compressVoicePhrases('することができて、することができた')).toBe('できて、できた');
  });

  it('連続した「、」と「。」はそれぞれ1つに詰まる', () => {
    expect(compressVoicePhrases('あ、、、い。。。う、、')).toBe('あ、い。う、');
    expect(compressVoicePhrases('、、。')).toBe('、。');
    expect(compressVoicePhrases('これは良いのではないかと思います、、すごい。。')).toBe('これは良いと思います、すごい。');
  });

  it('空白・改行・前後の文字は詰めずに残る', () => {
    expect(compressVoicePhrases('  あ  ')).toBe('  あ  ');
    expect(compressVoicePhrases('あ\nい')).toBe('あ\nい');
  });

  it('全角文字と絵文字はそのまま残り、言い換えだけが当たる', () => {
    expect(compressVoicePhrases('ＡＢＣのではないかと思います')).toBe('ＡＢＣと思います');
    expect(compressVoicePhrases('😀のではないかと思います🎉')).toBe('😀と思います🎉');
  });

  it('巨大な入力でも言い換えがすべてに当たる', () => {
    expect(compressVoicePhrases('のではないかと思います'.repeat(1000))).toBe('と思います'.repeat(1000));
    expect(compressVoicePhrases('あ、、'.repeat(5000))).toBe('あ、'.repeat(5000));
  });
});

describe('shortenLongCommentForVoice', () => {
  it('null / undefined / 空文字 / 空白だけは空文字になる', () => {
    expect(shortenLongCommentForVoice(null, 10)).toBe('');
    expect(shortenLongCommentForVoice(undefined, 10)).toBe('');
    expect(shortenLongCommentForVoice('', 10)).toBe('');
    expect(shortenLongCommentForVoice('   ', 10)).toBe('');
    expect(shortenLongCommentForVoice(false, 10)).toBe('');
  });

  it('前後の空白・タブ・改行は削られる', () => {
    expect(shortenLongCommentForVoice('  短い  ', 10)).toBe('短い');
    expect(shortenLongCommentForVoice('\t\n 短い \n', 10)).toBe('短い');
  });

  it('上限以内なら言い換えをせずそのまま返る', () => {
    expect(shortenLongCommentForVoice('これは良いのではないかと思います', 60)).toBe('これは良いのではないかと思います');
    expect(shortenLongCommentForVoice('あいうえお', 5)).toBe('あいうえお');
    expect(shortenLongCommentForVoice('😀😀', 2)).toBe('😀😀');
  });

  it('言い換えで上限以内になれば言い換えた文が返る', () => {
    expect(shortenLongCommentForVoice('これは良いのではないかと思います', 12)).toBe('これは良いと思います');
    expect(shortenLongCommentForVoice('ああああ、、、、いいいい', 10)).toBe('ああああ、いいいい');
  });

  it('上限ちょうどを超える文は区切りが無ければ上限で切れる', () => {
    expect(shortenLongCommentForVoice('あいうえおか', 5)).toBe('あいうえお');
    expect(shortenLongCommentForVoice('あ'.repeat(40), 10)).toBe('あ'.repeat(10));
  });

  it('質問で終わる文は質問と直前の言い分が残る', () => {
    expect(
      shortenLongCommentForVoice('今日は天気がいいですね、散歩に行きたいです、公園も混んでいるかもしれません。あなたはどう思いますか？', 30)
    ).toBe('公園も混んでいるかもしれません、あなたはどう思いますか？');
  });

  it('質問の直前は後ろから入る分だけ「、」でつながる', () => {
    expect(shortenLongCommentForVoice('導入です、補足です、結論です。どうですか？', 20)).toBe('補足です、結論です、どうですか？');
    expect(shortenLongCommentForVoice('これは説明の文です、補足です。どうですか?', 12)).toBe('補足です、どうですか?');
    expect(shortenLongCommentForVoice('前置きです、説明です。これはどうでしょうか', 16)).toBe('説明です、これはどうでしょうか');
  });

  it('直前の言い分が1つも入らなければ質問だけが返る', () => {
    expect(shortenLongCommentForVoice('あいうえおかきくけこさしすせそたちつてと。どうですか？', 10)).toBe('どうですか？');
    expect(shortenLongCommentForVoice('前置きの文章です、これは長めの説明です。次はどうですか', 12)).toBe('次はどうですか');
    expect(shortenLongCommentForVoice('前置きの文です\n次の文です。どうですか？', 12)).toBe('どうですか？');
  });

  it('質問の結びの形（か / ますか / かも / かな / かね / ませんか / ？！）でも質問として扱われる', () => {
    expect(shortenLongCommentForVoice('これは説明の文です、補足の文です。それでいいか', 12)).toBe('それでいいか');
    expect(shortenLongCommentForVoice('前置きの長い文章です、説明の文章です。行きますか', 12)).toBe('行きますか');
    expect(shortenLongCommentForVoice('前置きの長い文章です、説明の文章です。そうかも', 10)).toBe('そうかも');
    expect(shortenLongCommentForVoice('前置きの長い文章です、説明の文章です。そうかな', 10)).toBe('そうかな');
    expect(shortenLongCommentForVoice('前置きの長い文章です、説明の文章です。そうかね', 10)).toBe('そうかね');
    expect(shortenLongCommentForVoice('前置きの長い文です、説明の文です。行きませんか', 12)).toBe('行きませんか');
    expect(shortenLongCommentForVoice('説明の文章です、補足の文章です。どうですか？！', 12)).toBe('どうですか？！');
  });

  it('質問が上限の7割ちょうどなら質問として扱われ、超えると通常の切り方になる', () => {
    expect(shortenLongCommentForVoice('長い前置きの説明です、説明です。あなたはどう思いますか？', 18)).toBe('説明です、あなたはどう思いますか？');
    expect(shortenLongCommentForVoice('長い前置きの説明です、説明です。あなたはどう思いますか？', 17)).toBe('長い前置きの説明です、説明です');
  });

  it('質問が長すぎる文は先頭の区切りまでが返る', () => {
    expect(shortenLongCommentForVoice('短い文です。あなたはこの件についてどう思いますか？', 10)).toBe('短い文です');
  });

  it('文が1つだけの質問は質問扱いにならず上限で切れる', () => {
    expect(shortenLongCommentForVoice('あなたはどう思いますか？あなたはどう思いますか？', 10)).toBe('あなたはどう思います');
  });

  it('質問でなければ先頭から読点区切りで入るところまで返り、末尾の読点は落ちる', () => {
    expect(
      shortenLongCommentForVoice('あいうえおかきくけこ、さしすせそたちつてと、なにぬねのはひふへほ、まみむめもやゆよ', 25)
    ).toBe('あいうえおかきくけこ、さしすせそたちつてと');
    expect(shortenLongCommentForVoice('あいうえお、かきくけこ、さしすせそたちつてと', 12)).toBe('あいうえお、かきくけこ');
    expect(shortenLongCommentForVoice('あいう、'.repeat(5000), 11)).toBe('あいう、あいう');
  });

  it('区切りで切って上限の半分ちょうどなら区切り側、半分未満なら上限で切る', () => {
    expect(shortenLongCommentForVoice('あいうえお、かきくけこさしすせそ', 10)).toBe('あいうえお');
    expect(shortenLongCommentForVoice('あいうえお、かきくけこ、さしすせそ', 11)).toBe('あいうえお、かきくけこ');
  });

  it('上限が不正な値なら60として扱われる', () => {
    const invalidLimits = [0, -1, -100, 0.5, 0.999, NaN, Infinity, -Infinity, 'abc', '10abc', '', '  ', null, undefined];
    for (const limit of invalidLimits) {
      expect(shortenLongCommentForVoice('あ'.repeat(70), limit)).toBe('あ'.repeat(60));
    }
    expect(shortenLongCommentForVoice('あ'.repeat(70))).toBe('あ'.repeat(60));
    expect(shortenLongCommentForVoice('  短い  ', 0)).toBe('短い');
  });

  it('上限は数値文字列と小数と真偽値でも解釈される', () => {
    expect(shortenLongCommentForVoice('あ'.repeat(20), '7')).toBe('あ'.repeat(7));
    expect(shortenLongCommentForVoice('あ'.repeat(20), 5.9)).toBe('あ'.repeat(5));
    expect(shortenLongCommentForVoice('あいう', true)).toBe('あ');
    expect(shortenLongCommentForVoice('あいう', 1)).toBe('あ');
  });

  it('長さは Array.from で数えるので絵文字1つは1文字になる', () => {
    expect(shortenLongCommentForVoice('😀'.repeat(5), 3)).toBe('😀😀😀');
    expect(shortenLongCommentForVoice('あ😀い😀う😀え😀お', 4)).toBe('あ😀い😀');
    expect(shortenLongCommentForVoice('𠮷野家の話です、𠮷野家の話です', 5)).toBe('𠮷野家の話');
  });

  it('異体字セレクタはコードポイント単位で数えられる', () => {
    expect(shortenLongCommentForVoice('✈️'.repeat(5), 2)).toBe('✈️');
  });

  it('全角文字も1文字として数えられる', () => {
    expect(shortenLongCommentForVoice('ＡＢＣＤＥ', 3)).toBe('ＡＢＣ');
  });

  it('文中の空白は詰めずに残り、切る位置の計算にも入る', () => {
    expect(shortenLongCommentForVoice('あ い う え お か き く け こ', 5)).toBe('あ い う');
  });

  it('数値の本文は String 化されてから切れる', () => {
    expect(shortenLongCommentForVoice(123456789, 4)).toBe('1234');
  });

  it('巨大な入力でも上限ちょうどで切れる', () => {
    expect(shortenLongCommentForVoice('あ'.repeat(10000), 60)).toBe('あ'.repeat(60));
    expect(shortenLongCommentForVoice('あ'.repeat(10000), 1)).toBe('あ');
  });

  it('どの結果も上限の文字数以内になる', () => {
    const cases = [
      ['今日は天気がいいですね、散歩に行きたいです、公園も混んでいるかもしれません。あなたはどう思いますか？', 30, 30],
      ['あいうえおかきくけこ、さしすせそたちつてと、なにぬねのはひふへほ、まみむめもやゆよ', 25, 25],
      ['あ'.repeat(40), 10, 10],
      ['これは良いのではないかと思います、、すごい。。もっと長い文章が続きます、まだまだ続きます', 15, 15],
      ['😀🎉😀🎉😀🎉😀🎉', 3, 3],
      ['ＡＢＣＤＥＦＧＨＩＪ', 4, 4],
      ['導入です、補足です、結論です。どうですか？', 20, 20],
      ['前置きの長い文章です、説明の文章です。そうかも', 10, 10],
      ['あ'.repeat(100), 0, 60],
      ['あ'.repeat(100), 'abc', 60],
      ['短い文です。あなたはこの件についてどう思いますか？', 10, 10],
      ['あいうえお、かきくけこ、さしすせそ', 11, 11]
    ];
    for (const [text, limit, max] of cases) {
      const out = shortenLongCommentForVoice(text, limit);
      expect(Array.from(out).length).toBeLessThanOrEqual(max);
    }
  });
});