// 自作の評価セット。実在のコメントは使わない。数字が下がったら、辞書に足した語を疑う。
import { describe, expect, it } from 'vitest';
import { classifyCommentEmotion } from './commentEmotionHeatmap.js';
import { ITEMS } from '../../eval/comment-emotion/set.mjs';
import { ITEMS as HOLDOUT } from '../../eval/comment-emotion/holdout.mjs';
import { ITEMS as NEUTRAL } from '../../eval/comment-emotion/neutral.mjs';
import { ABUSE, EVERYDAY } from '../../eval/comment-emotion/everyday.mjs';
import { OWN_WORDS } from './emotionLexicon.js';

/** @param {string} kind */
function threeOf(kind) {
  if (kind === 'cheer' || kind === 'moved' || kind === 'wow' || kind === 'fun') return 'positive';
  if (kind === 'sad' || kind === 'harsh') return 'negative';
  return 'neutral';
}

/** @param {{ gold: string, text: string }[]} items */
function score(items) {
  let correct = 0;
  let wrongColor = 0;
  for (const item of items) {
    const got = threeOf(classifyCommentEmotion(item.text).kind);
    if (got === item.gold) correct += 1;
    else if (got !== 'neutral') wrongColor += 1;
  }
  return { correct, wrongColor };
}

describe('自作300件の感情（回帰）', () => {
  it('正解率は84%以上、悪口の拾いは75%以上', () => {
    let correct = 0;
    let negative = 0;
    let negativeHit = 0;
    for (let i = 0; i < ITEMS.length; i += 1) {
      const item = ITEMS[i];
      const got = threeOf(classifyCommentEmotion(item.text).kind);
      if (got === item.gold) correct += 1;
      if (item.gold === 'negative') {
        negative += 1;
        if (got === 'negative') negativeHit += 1;
      }
    }
    expect(ITEMS.length).toBe(300);
    expect(negative).toBe(100);
    expect(correct / ITEMS.length).toBeGreaterThanOrEqual(0.84);
    expect(negativeHit / negative).toBeGreaterThanOrEqual(0.75);
  });
});

// 辞書の層(emotionLexicon.js)に語を足すときの門。2026-12-09 の値を下回る・付け間違いが増えると赤。
describe('辞書に足した語で付け間違いが増えない', () => {
  it('自作300件: 正解284件以上・色の付け間違い1件以下', () => {
    const r = score(ITEMS);
    expect(r.correct).toBeGreaterThanOrEqual(284);
    expect(r.wrongColor).toBeLessThanOrEqual(1);
  });
  it('検証用165件: 正解152件以上・色の付け間違い2件以下', () => {
    expect(HOLDOUT.length).toBe(165);
    const r = score(HOLDOUT);
    expect(r.correct).toBeGreaterThanOrEqual(152);
    expect(r.wrongColor).toBeLessThanOrEqual(2);
  });
  it('中立57文: 赤か青になるのは5件以下', () => {
    expect(NEUTRAL.length).toBe(57);
    expect(score(NEUTRAL).wrongColor).toBeLessThanOrEqual(5);
  });
  it('決めごと: かわいい・888は赤、下手・馬鹿は青、疑問は青にしない', () => {
    for (const t of ['かわいい', '888', '８８８']) expect(threeOf(classifyCommentEmotion(t).kind)).toBe('positive');
    for (const t of ['下手', '馬鹿', 'ばか', 'へたくそ']) expect(threeOf(classifyCommentEmotion(t).kind)).toBe('negative');
    for (const t of ['これ何？', 'なんで負けたの？', '詐欺メールに気をつけてね', 'うさぎ飼ってる', 'さすがに眠い']) {
      expect(threeOf(classifyCommentEmotion(t).kind)).not.toBe('negative');
    }
  });
  it('暴言は、ほめや驚きの語が混ざっても青。文の終わりの「〜は？」と天気の寒さは青にしない(2026-12-24)', () => {
    for (const t of ['死ね', 'マジで死ねよ', 'すごい消えろ', 'は？']) expect(classifyCommentEmotion(t).kind, t).toBe('harsh');
    for (const t of ['次の配信は？', '今日は寒いね', '死ねるほど好き', '最低限の装備で行く']) expect(threeOf(classifyCommentEmotion(t).kind), t).not.toBe('negative');
  });
  it('ふだんの文は1つも青にせず、悪口は全部青にする', () => {
    const blue = (/** @type {string} */ t) => threeOf(classifyCommentEmotion(t).kind) === 'negative';
    expect(EVERYDAY.filter(blue)).toEqual([]);
    expect(ABUSE.filter((t) => !blue(t))).toEqual([]);
  });
  it('自前の語は、どれも評価セットのどこかの文に当たる(試す文なしで語を足さない)', () => {
    const texts = [...[...ITEMS, ...HOLDOUT].map((i) => i.text), ...ABUSE].map((t) => t.normalize('NFKC'));
    const unused = OWN_WORDS.filter((w) => !texts.some((t) => new RegExp(w.re.source, w.re.flags.replace('g', '')).test(t)));
    expect(unused.map((w) => String(w.re))).toEqual([]);
  });
});
