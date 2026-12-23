import { describe, expect, it } from 'vitest';
import { shortenLongCommentForVoice, compressVoicePhrases } from './voiceLongCommentShorten.js';
import { buildVoiceReadingText } from './voicevoxClient.js';
import { setVoiceSymbolSkip } from './voiceReadingNormalize.js';

const len = (s) => Array.from(s).length;
// 2026-11-06 りんくのスクショ(YouTube の長い質問コメント)
const Q = 'スタータアップは1つの事業にコミットしなきゃ成功するわけないみたいな話がありますが、AI活用すれば複数事業を展開することができる時代になっているのではないかと思います。けんすうさんはどう思いますか！';

describe('長いコメントを要点を残して短くする', () => {
  it('上限以内ならそのまま', () => {
    expect(shortenLongCommentForVoice('こんばんは', 60)).toBe('こんばんは');
  });
  it('★質問の結びと直前の言い分を残し、前置きを省く(60字)', () => {
    const out = shortenLongCommentForVoice(Q, 60);
    expect(out).toBe('AI活用すれば複数事業を展開できる時代になっていると思います、けんすうさんはどう思いますか！');
    expect(len(out)).toBeLessThanOrEqual(60);
  });
  it('混雑時の30字でも質問は残る', () => {
    const out = shortenLongCommentForVoice(Q, 30);
    expect(out.endsWith('けんすうさんはどう思いますか！')).toBe(true);
    expect(len(out)).toBeLessThanOrEqual(30);
  });
  it('質問でなければ先頭から区切りのよいところまで', () => {
    const t = '今日の配信めちゃくちゃ楽しかったです、特に後半のゲームのところが最高で、ずっと笑ってました。また来週も楽しみにしています。';
    const out = shortenLongCommentForVoice(t, 40);
    expect(out).toBe('今日の配信めちゃくちゃ楽しかったです、特に後半のゲームのところが最高で');
  });
  it('区切りが無ければこれまでどおり上限で切る', () => {
    const t = 'あ'.repeat(80);
    expect(shortenLongCommentForVoice(t, 60)).toBe('あ'.repeat(60));
  });
  it('言い回しを詰めるだけで収まるならそれで終わる', () => {
    expect(compressVoicePhrases('できるのではないかと思います')).toBe('できると思います');
  });
  it('どんな上限でも超えない', () => {
    for (const n of [5, 10, 20, 30, 40, 50, 60]) {
      expect(len(shortenLongCommentForVoice(Q, n))).toBeLessThanOrEqual(n);
    }
  });
  // 2026-12-23: 数字の間のカンマで区切っていたので、短くすると違う数を読んでいた。
  it('★質問の前の言い分を残すとき、「10,000円」を「10、000円」に変えない', () => {
    const t = '前置きが長くなりましたが、さっき10,000円のスパチャが来ました。次の配信はいつですか？';
    expect(shortenLongCommentForVoice(t, 36)).toBe('さっき10,000円のスパチャが来ました、次の配信はいつですか？');
  });
  it('★区切りで止めるとき、「12,345人」の途中の「12」で終わらない', () => {
    expect(shortenLongCommentForVoice('おつかれさま、同接12,345人でした、また明日', 12)).toBe('おつかれさま');
  });
  it('数字の後ろの読点(「500、」)はこれまでどおり区切り', () => {
    expect(shortenLongCommentForVoice('きのうは500、きょうは800、あしたも来るよ', 16)).toBe('きのうは500、きょうは800');
  });
  it('★コメントの行から読む文でも金額がそのまま残る(名前つき)', () => {
    const row = { name: 'たろう', text: '前置きが長くなりましたが、さっき10,000円のスパチャが来ました。次の配信はいつですか？' };
    expect(buildVoiceReadingText(row, { maxChars: 40 })).toBe('たろう、さっき10,000円のスパチャが来ました、次の配信はいつですか？');
  });
  it('★buildVoiceReadingText に配線されている', () => {
    expect(buildVoiceReadingText({ text: Q }, { maxChars: 60 }).endsWith('どう思いますか！')).toBe(true);
  });
});

// 2026-12-23: 区切りの無い長いコメントは上限の文字でそのまま切っていたので、数・英字の語の途中で終わり、違う数を読んでいた。
//   上限は会場の 60 字と混雑時の 30/40/50 字(voiceReadQueue.js)。句読点を打たずに続けて書くコメントはよくある。
describe('区切りの無いコメントを上限で切るとき、数や語の途中で終わらない', () => {
  it('★60字: 「12,345人」が「12」で終わらない', () => {
    const t = 'きょうの配信も本当におつかれさまでしたずっと見てたんですけど後半の盛り上がりがすごくて同接がついに過去最高を更新して12,345人まで行ってたのでびっくりしましたおめでとうございます';
    expect(shortenLongCommentForVoice(t, 60)).toBe('きょうの配信も本当におつかれさまでしたずっと見てたんですけど後半の盛り上がりがすごくて同接がついに過去最高を更新して');
  });
  it('★30字: 「10万円」が「10」で終わらない', () => {
    const t = 'さっきのガチャでもう天井まで絶対に回すつもりで全部で合計10万円ぶん回したのに最高レアが一枚も出なくて泣きそうだった';
    expect(shortenLongCommentForVoice(t, 30)).toBe('さっきのガチャでもう天井まで絶対に回すつもりで全部で合計');
  });
  it('★50字: 「1億2000万円」が「1億2」で終わらない', () => {
    const t = '今月の投げ銭ランキングを見たら一位の人はずっと前から応援してる古参の人でなんと今月だけで合計で1億2000万円も使っていてさすがにびっくりした';
    expect(shortenLongCommentForVoice(t, 50)).toBe('今月の投げ銭ランキングを見たら一位の人はずっと前から応援してる古参の人でなんと今月だけで合計で');
  });
  it('★40字: 「3.5倍」が「3」で終わらない', () => {
    const t = '新しいマイクにしてから声がすごく聞きやすくなって前と比べてみても音質がだいたい3.5倍くらい良くなった気がするのでこのまま続けてほしい';
    expect(shortenLongCommentForVoice(t, 40)).toBe('新しいマイクにしてから声がすごく聞きやすくなって前と比べてみても音質がだいたい');
  });
  it('★30字: 英字の語「VOICEVOX」が「VOICEV」で終わらない', () => {
    const t = '最近はずっと配信を見ながらコメントしてるんですがVOICEVOXの声で読み上げてもらえるのが楽しくて毎日来てます';
    expect(shortenLongCommentForVoice(t, 30)).toBe('最近はずっと配信を見ながらコメントしてるんですが');
  });
  it('★URL を置き換えた「URL省略」が「URL省」で終わらない', () => {
    const t = '配信のアーカイブはここに置いてありますURL省略からいつでも見られるのでぜひ見てください';
    expect(shortenLongCommentForVoice(t, 21)).toBe('配信のアーカイブはここに置いてあります');
  });
  it('★混雑時のどの上限でも、残った数はもとの数のどれか', () => {
    const t = '読み上げ確認桁数きのうの来場者は全部まとめて合計で12,345人で今日は23,456人に明日は34,567人で次は45,678人までいけたらいいなと思ってます';
    const whole = ['12,345', '23,456', '34,567', '45,678'];
    for (const n of [30, 40, 50, 60]) {
      const out = shortenLongCommentForVoice(t, n);
      expect(len(out)).toBeLessThanOrEqual(n);
      for (const num of out.match(/[0-9][0-9,]*/g) || []) expect(whole).toContain(num);
    }
  });
  it('数の直後で上限になるときは数を残す(「10万」まで読んで「円」から切る)', () => {
    const t = 'さっきのガチャでもう天井まで絶対に回すつもりで全部で合計10万円ぶん回したのに最高レアが一枚も出なくて泣きそうだった';
    expect(shortenLongCommentForVoice(t, 31)).toBe('さっきのガチャでもう天井まで絶対に回すつもりで全部で合計10万');
  });
  it('本文の頭から上限を超える1つの数だけなら、これまでどおり上限で切る(何も読まないよりよい)', () => {
    expect(shortenLongCommentForVoice('1'.repeat(80), 60)).toBe('1'.repeat(60));
  });
  it('★絵文字を残す設定でも、サロゲートペア・国旗・つなぎ文字の組を途中で切らない', () => {
    const base = '日本代表のみなさん本当におめでとうございます最高の試合でした';
    expect(len(base)).toBe(30);
    const flag = shortenLongCommentForVoice(`${base}🇯🇵🇯🇵`, 31);
    expect(flag).toBe(base);
    const family = shortenLongCommentForVoice(`${base}👨‍👩‍👧家族で見てました`, 32);
    expect(family).toBe(base);
    for (const n of [31, 32, 33, 34]) {
      const out = shortenLongCommentForVoice(`${base}😂😂😂😂😂`, n);
      expect(out).not.toMatch(/[\uD800-\uDBFF]$/);
      expect(len(out)).toBeLessThanOrEqual(n);
    }
  });
  it('★コメントの行から読む文(buildVoiceReadingText)でも数の途中で終わらない', () => {
    const row = { name: 'たろう', text: 'きょうの配信も本当におつかれさまでしたずっと見てたんですけど後半の盛り上がりがすごくて同接がついに過去最高を更新して12,345人まで行ってたのでびっくりしましたおめでとうございます' };
    expect(buildVoiceReadingText(row, { maxChars: 60 })).toBe('たろう、きょうの配信も本当におつかれさまでしたずっと見てたんですけど後半の盛り上がりがすごくて同接がついに過去最高を更新して');
  });
  it('★記号を読む設定の行でも国旗を半分にしない(buildVoiceReadingText)', () => {
    setVoiceSymbolSkip(false);
    try {
      const out = buildVoiceReadingText({ text: '日本代表のみなさん本当におめでとうございます最高の試合でした🇯🇵🇯🇵' }, { maxChars: 31 });
      expect(out).toBe('日本代表のみなさん本当におめでとうございます最高の試合でした');
    } finally {
      setVoiceSymbolSkip(true);
    }
  });
});
