import { describe, expect, it } from 'vitest';
import { commentTopicsInnerHtml, extractCommentTopics, peekPrecomputedTopics, serializeCommentTopics } from './commentTopics.js';
import { computeAtmosphereBalance, formatAtmosphereVoiceLine } from './atmosphereBalance.js';

/** @param {string} text @param {string} userId */
const c = (text, userId) => ({ text, userId, name: userId });

/** 2026-12-20 りんくの画面: 同じ一文の弾幕が何人も、その合間に本当の話題(本店・ポップコーン) */
function busyNico() {
  const rows = [];
  for (let i = 0; i < 12; i += 1) rows.push(c('みりちゃんはジャングルされても', `u${i}`));
  for (let i = 0; i < 6; i += 1) rows.push(c('オーイエス', `v${i}`));
  rows.push(c('本店は年末年始開いてるんだ', 'a1'));
  rows.push(c('本店の味が好き', 'a2'));
  rows.push(c('本店いくの？', 'a3'));
  rows.push(c('マントスポップコーンでもいいぞ', 'b1'));
  rows.push(c('ポップコーン食べたい', 'b2'));
  rows.push(c('ポップコーンは塩派', 'b3'));
  return rows;
}

describe('話題と弾幕を分ける(正本 commentTopics.js)', () => {
  it('同じ一文を3人以上が送ったものは弾幕に入り、話題には上がらない', () => {
    const r = extractCommentTopics(busyNico());
    expect(r.danmaku.map((d) => d.text)).toEqual(['みりちゃんはジャングルされても', 'オーイエス']);
    expect(r.danmaku[0].people).toBe(12);
    const words = r.topics.map((t) => t.word);
    expect(words).toContain('本店');
    expect(words).toContain('ポップコーン');
    expect(words.some((w) => w.includes('ジャングル') || w.includes('オーイエス'))).toBe(false);
  });

  it('1人が何度送っても1人と数え、弾幕にも話題にもならない', () => {
    const rows = [];
    for (let i = 0; i < 30; i += 1) rows.push(c('連投テストです', 'same'));
    rows.push(c('本店いく', 'a1'), c('本店の味', 'a2'), c('ポップコーン', 'b1'), c('ポップコーン塩', 'b2'));
    const r = extractCommentTopics(rows);
    expect(r.danmaku).toEqual([]);
    expect(r.topics.find((t) => t.word.includes('連投'))).toBeUndefined();
  });

  it('笑い・拍手だけの一文(www・888・草)は弾幕に入れない', () => {
    const rows = [];
    for (let i = 0; i < 8; i += 1) rows.push(c('wwww', `w${i}`), c('8888', `e${i}`), c('草', `k${i}`));
    expect(extractCommentTopics(rows).danmaku).toEqual([]);
  });

  it('人数の多い言葉が、長い言葉や言い回しより上に来る', () => {
    const rows = [
      c('ラーメン', 'a1'), c('ラーメンうまそう', 'a2'), c('ラーメン食べたい', 'a3'), c('ラーメン', 'a4'),
      c('とても長い言い回しです', 'b1'), c('とても長い言い回しです', 'b2'),
      c('ギョーザ', 'c1'), c('ギョーザも', 'c2'), c('ギョーザだ', 'c3'),
    ];
    expect(extractCommentTopics(rows).topics[0].word).toBe('ラーメン');
  });

  it('記録の写しを通っても弾幕が残る(横の欄→会場)', () => {
    const r = extractCommentTopics(busyNico());
    const back = peekPrecomputedTopics({ atmosphere: { v: 1, topics: serializeCommentTopics(r) } });
    expect(back?.danmaku).toEqual(r.danmaku);
  });

  it('会場の1行に話題と弾幕が1回ずつ入る(同じ話題を2回出さない)', () => {
    const rows = busyNico();
    const r = extractCommentTopics(rows);
    const line = formatAtmosphereVoiceLine(computeAtmosphereBalance(rows), r);
    expect(line).toContain('弾幕「みりちゃんはジャングルされても」12人');
    expect(line.split('本店').length - 1).toBe(1);
  });

  it('POP の箱に弾幕の行が出る', () => {
    const html = commentTopicsInnerHtml(extractCommentTopics(busyNico()), { theme: 'dark' });
    expect(html).toContain('nlsb-topics__danmaku');
    expect(html).toContain('「オーイエス」6人');
  });
});

describe('答えの集計(正本 commentTopics.js)', () => {
  /** 配信者が「1と2どっち?」と聞いたあと */
  function poll() {
    const rows = [c('今日もきたよ', 'x1'), c('こんばんは', 'x2'), c('本店いく', 'a1'), c('本店の味', 'a2')];
    for (let i = 0; i < 7; i += 1) rows.push(c(i % 2 ? '１' : '1番', `p${i}`));
    for (let i = 0; i < 4; i += 1) rows.push(c(i ? '2' : '②', `q${i}`));
    return rows;
  }

  it('「1」「１」「1番」「①」を同じ答えとして、1人1票で数える', () => {
    const r = extractCommentTopics(poll());
    expect(r.answers).toEqual([{ label: '1', people: 7 }, { label: '2', people: 4 }]);
  });

  it('答えを変えた人はあとの答えで数え、連投しても1票', () => {
    const rows = poll();
    rows.push(c('2', 'p0'), c('2', 'p0'), c('2', 'p0'));
    const r = extractCommentTopics(rows);
    expect(r.answers).toEqual([{ label: '1', people: 6 }, { label: '2', people: 5 }]);
  });

  it('答えが少ない・選択肢が1つだけのときは出さない', () => {
    const few = [c('1', 'a'), c('2', 'b'), c('1', 'c'), c('本店', 'd'), c('本店だ', 'e')];
    expect(extractCommentTopics(few).answers).toEqual([]);
    const one = [];
    for (let i = 0; i < 8; i += 1) one.push(c('A', `u${i}`));
    expect(extractCommentTopics(one).answers).toEqual([]);
  });

  it('答えだけの一文は弾幕にも話題にも入らない', () => {
    const r = extractCommentTopics(poll());
    expect(r.danmaku).toEqual([]);
    expect(r.topics.some((t) => /^[12]/.test(t.word))).toBe(false);
  });

  it('文の中の数字は答えにしない', () => {
    const rows = [];
    for (let i = 0; i < 6; i += 1) rows.push(c(`${(i % 2) + 1}回目の配信おめでとう`, `u${i}`));
    expect(extractCommentTopics(rows).answers).toEqual([]);
  });

  it('POP の箱と会場の1行に集計が出る。レポートには出さない', () => {
    const r = extractCommentTopics(poll());
    expect(commentTopicsInnerHtml(r)).toContain('1番 7人／2番 4人');
    expect(commentTopicsInnerHtml(r, { answers: false })).not.toContain('答えの集計');
    const line = formatAtmosphereVoiceLine(computeAtmosphereBalance(poll()), r);
    expect(line.startsWith('答え 1番 7人／2番 4人・')).toBe(true);
  });

  it('記録の写しを通っても集計が残る(横の欄→会場)', () => {
    const r = extractCommentTopics(poll());
    const back = peekPrecomputedTopics({ atmosphere: { v: 1, topics: serializeCommentTopics(r) } });
    expect(back?.answers).toEqual(r.answers);
  });
});

describe('直近の質問(正本 commentTopics.js)', () => {
  function asking() {
    return [
      c('こんばんは', 'x1'), c('今日もきたよ', 'x2'), c('本店いく', 'a1'), c('本店の味', 'a2'),
      c('本店って何時まで開いてますか？', 'q1'), c('wwww', 'x3'), c('本店は年末も開いてる?', 'q2'),
      c('次の配信いつ？', 'q3'), c('かわいい', 'x4'),
    ];
  }

  it('同じ話題の語を含む質問はまとめて人数を数え、新しい一文を出す', () => {
    const r = extractCommentTopics(asking());
    expect(r.questions).toEqual([
      { text: '本店は年末も開いてる?', people: 2 },
      { text: '次の配信いつ？', people: 1 },
    ]);
  });

  it('質問でない文・答えだけの文は入らない', () => {
    const rows = [c('すごい', 'a'), c('1', 'b'), c('本店いく', 'c'), c('本店の味', 'd')];
    expect(extractCommentTopics(rows).questions).toEqual([]);
  });

  it('長い質問は切って出す', () => {
    const long = `${'あ'.repeat(60)}ですか？`;
    const r = extractCommentTopics([c(long, 'a'), c('本店', 'b'), c('本店だ', 'c'), c('ねむい', 'd')]);
    expect(r.questions[0].text.length).toBe(40);
    expect(r.questions[0].text.endsWith('…')).toBe(true);
  });

  it('POP の箱と会場の1行に出す。レポートには出さない。写しを通っても残る', () => {
    const r = extractCommentTopics(asking());
    expect(commentTopicsInnerHtml(r)).toContain('「本店は年末も開いてる?」2人');
    expect(commentTopicsInnerHtml(r, { questions: false })).not.toContain('nlsb-topics__questions');
    expect(formatAtmosphereVoiceLine(computeAtmosphereBalance(asking()), r)).toContain('質問「本店は年末も開いてる?」2人・');
    const back = peekPrecomputedTopics({ atmosphere: { v: 1, topics: serializeCommentTopics(r) } });
    expect(back?.questions).toEqual(r.questions);
  });
});

it('空気と広がりが同じ言葉(質問が多め)なら1回だけ書く', () => {
  const rows = [c('なに？', 'a'), c('どこ？', 'b'), c('いつ？', 'c'), c('だれ？', 'd'), c('ほんと？', 'e')];
  const line = formatAtmosphereVoiceLine(computeAtmosphereBalance(rows), extractCommentTopics(rows));
  expect(line.split('質問が多め').length - 1).toBeLessThanOrEqual(1);
});

it('絵の代わりの印だけの行は、何人いても弾幕・話題にしない', () => {
  for (const text of ['[GIF]', '[スタンプ][スタンプ]']) {
    const r = extractCommentTopics(Array.from({ length: 6 }, (_, i) => ({ text, userId: `u${i}`, name: `n${i}` })));
    expect(r.danmaku).toEqual([]);
    // ほかの話題が並ぶときも、印は話題に入らない
    const others = ['夕焼けがきれい', '夕焼けの海だ', '夕焼け最高です', '花火も見たい', '花火の音がする', '花火は夏だね'];
    const mixed = extractCommentTopics([...others, ...Array(6).fill(text)].map((t, i) => ({ text: t, userId: `u${i}`, name: `n${i}` })));
    expect(mixed.topics.length).toBeGreaterThan(0);
    expect(JSON.stringify(mixed.topics)).not.toMatch(/gif|スタンプ/i);
  }
});
