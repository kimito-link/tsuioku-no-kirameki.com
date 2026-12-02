import { describe, it, expect } from 'vitest';
import {
  EMOTION_KINDS,
  scoreToHeatColor,
  classifyCommentEmotion,
  summarizeVenueMood,
  isHeatColor,
  emotionHeatmapLegendInnerHtml,
} from './commentEmotionHeatmap.js';

describe('commentEmotionHeatmap (v0.1.2278・通信なしの温度と種類)', () => {


// --- scoreToHeatColor: stops ---
it('score +1 maps to #e53935, light false', () => {
  expect(scoreToHeatColor(1)).toEqual({ color: '#e53935', light: false });
});
it('score -1 maps to #1a237e, light false', () => {
  expect(scoreToHeatColor(-1)).toEqual({ color: '#1a237e', light: false });
});
it('score 0 maps to #f3efe6, light true', () => {
  expect(scoreToHeatColor(0)).toEqual({ color: '#f3efe6', light: true });
});
it('score 0.64 maps to pos 0.18 orange stop', () => {
  // pos = (1-0.64)/2 = 0.18
  expect(scoreToHeatColor(0.64)).toEqual({ color: '#fb8c00', light: false });
});
it('score 0.32 maps to pos 0.34 yellow stop, light true', () => {
  expect(scoreToHeatColor(0.32)).toEqual({ color: '#fdd835', light: true });
});
it('score -0.44 maps to pos 0.72 purple stop', () => {
  expect(scoreToHeatColor(-0.44)).toEqual({ color: '#9c6bb5', light: false });
});
it('clamping: score >1 treated as +1', () => {
  expect(scoreToHeatColor(5).color).toBe('#e53935');
});
it('clamping: score <-1 treated as -1', () => {
  expect(scoreToHeatColor(-5).color).toBe('#1a237e');
});
it('NaN treated as 0', () => {
  expect(scoreToHeatColor(NaN)).toEqual({ color: '#f3efe6', light: true });
});
it('Infinity / non-number treated as 0', () => {
  expect(scoreToHeatColor(Infinity).color).toBe('#f3efe6');
  expect(scoreToHeatColor('1').color).toBe('#f3efe6');
  expect(scoreToHeatColor(undefined).color).toBe('#f3efe6');
});
it('interpolation midway between +1 and 0.64 stops', () => {
  // score 0.82 -> pos 0.09, halfway between #e53935 and #fb8c00
  // r: (229+251)/2=240, g:(57+140)/2=98.5->99, b:(53+0)/2=26.5->26 (float lerp)
  const { color } = scoreToHeatColor(0.82);
  expect(color).toBe('#f0631a');
});
it('interpolation midway between neutral and purple', () => {
  // score -0.22 -> pos 0.61, halfway between #f3efe6 (243,239,230) and #9c6bb5 (156,107,181)
  // r 199.5->200, g 173, b 205.5->206
  expect(scoreToHeatColor(-0.22).color).toBe('#c8adce');
});
it('light is true for yellow, false for deep blue', () => {
  expect(scoreToHeatColor(0.32).light).toBe(true);
  expect(scoreToHeatColor(-1).light).toBe(false);
});

// --- EMOTION_KINDS ---
it('EMOTION_KINDS frozen and exact order', () => {
  expect([...EMOTION_KINDS]).toEqual(['cheer', 'moved', 'wow', 'fun', 'plain', 'sad', 'ask', 'harsh']);
  expect(Object.isFrozen(EMOTION_KINDS)).toBe(true);
});

// --- classify: required examples ---
it('cheer strong: 200万再生ありがとう🔥🔥', () => {
  const r = classifyCommentEmotion('200万再生ありがとう🔥🔥');
  expect(r.kind).toBe('cheer');
  expect(r.score >= 0.90).toBe(true);
  expect(r.icon).toBe('♡');
  expect(r.label).toBe('応援');
  expect(r.legacySentiment).toBe('positive');
});
it('cheer single cue: 好きだわ ~0.82', () => {
  const r = classifyCommentEmotion('ヒカキンがHIKAKINになる瞬間好きだわ');
  expect(r.kind).toBe('cheer');
  expect(r.score).toBe(0.82);
});
it('moved: 優しさが伝わってくる', () => {
  const r = classifyCommentEmotion('言葉乱暴なのに、優しさが伝わってくる動画だった。');
  expect(r.kind).toBe('moved');
  expect(r.label).toBe('感動');
  expect(r.score).toBe(0.64);
});
it('wow: えっ、すごくない？ 神回すぎる', () => {
  const r = classifyCommentEmotion('えっ、すごくない？ 神回すぎる');
  expect(r.kind).toBe('wow');
  expect(r.icon).toBe('✦');
  expect(r.label).toBe('驚き');
});
it('fun: 最高♪', () => {
  const r = classifyCommentEmotion('最高♪');
  expect(r.kind).toBe('fun');
  expect(r.label).toBe('楽しい');
});
it('sad: mirror comment with 😢 is sad, not harsh/plain', () => {
  const r = classifyCommentEmotion('カメラの裏に鏡があるんだよね😢');
  expect(r.kind).toBe('sad');
  expect(r.label).toBe('少し気になる');
  expect(r.score).toBe(-0.32);
});
it('ask: 聞き取りにくいの？', () => {
  const r = classifyCommentEmotion('音が小さくて聞き取りにくいの？');
  expect(r.kind).toBe('ask');
  expect(r.label).toBe('疑問');
  expect(r.score).toBe(-0.46);
});
it('harsh: 最悪ふざけるな😡 score <= -0.90', () => {
  const r = classifyCommentEmotion('最悪ふざけるな😡');
  expect(r.kind).toBe('harsh');
  expect(r.score <= -0.90).toBe(true);
  expect(r.label).toBe('きつい');
});
it('plain: empty string', () => {
  expect(classifyCommentEmotion('')).toEqual({
    kind: 'plain', score: 0, color: '#f3efe6', icon: '・', label: 'ふつう', light: true, legacySentiment: 'neutral',
  });
});
it('plain: 初見です', () => {
  const r = classifyCommentEmotion('初見です');
  expect(r.kind).toBe('plain'); expect(r.score).toBe(0);
});
it('plain: timestamp only', () => {
  const r = classifyCommentEmotion('1:05 のところ');
  expect(r.kind).toBe('plain'); expect(r.score).toBe(0);
});
it('plain: 悪くない does not trigger harsh', () => {
  const r = classifyCommentEmotion('悪くない');
  expect(r.kind).toBe('plain'); expect(r.score).toBe(0);
});
it('plain variants: わるくない / ひどくない', () => {
  expect(classifyCommentEmotion('わるくない').kind).toBe('plain');
  expect(classifyCommentEmotion('ひどくない').kind).toBe('plain');
});
it('fun despite 音が小さい: 音が小さいけど内容は最高', () => {
  const r = classifyCommentEmotion('音が小さいけど内容は最高');
  expect(r.kind).toBe('fun');
});
it('conflict ask+fun -> plain: 聞き取りにくいけど最高', () => {
  const r = classifyCommentEmotion('聞き取りにくいけど最高');
  expect(r.kind).toBe('plain'); expect(r.score).toBe(0);
});

// --- classify: other kinds / rules ---
it('moved via 感動', () => {
  expect(classifyCommentEmotion('感動しました').kind).toBe('moved');
});
it('wow via びっくり', () => {
  expect(classifyCommentEmotion('びっくりした').kind).toBe('wow');
});
it('sad via 残念', () => {
  expect(classifyCommentEmotion('残念です').kind).toBe('sad');
  expect(classifyCommentEmotion('えー微妙').kind).toBe('sad');
});
it('ask via なぜ', () => {
  expect(classifyCommentEmotion('なぜこうなるの').kind).toBe('ask');
});
it('harsh with only ask -> harsh: は？最悪', () => {
  expect(classifyCommentEmotion('は？最悪').kind).toBe('harsh');
});
it('conflict warm+harsh -> plain', () => {
  const r = classifyCommentEmotion('最高だけど最悪');
  expect(r.kind).toBe('plain'); expect(r.score).toBe(0);
});
it('conflict warm+sad -> plain', () => {
  const r = classifyCommentEmotion('最高だけど悲しい');
  expect(r.kind).toBe('plain');
});
it('conflict warm+ask (substantive) -> plain', () => {
  const r = classifyCommentEmotion('最高だけどなぜ？');
  expect(r.kind).toBe('plain');
});
it('ask+sad (no warm/harsh) -> ask', () => {
  expect(classifyCommentEmotion('悲しいけどなぜ？').kind).toBe('ask');
});
it('cheer preference when ありがと present among warm', () => {
  // cheer (ありがと) + fun (最高) -> cheer preferred
  expect(classifyCommentEmotion('ありがとう、最高').kind).toBe('cheer');
});
it('never throws on null/undefined/number/object', () => {
  expect(classifyCommentEmotion(null).kind).toBe('plain');
  expect(classifyCommentEmotion(undefined).kind).toBe('plain');
  expect(classifyCommentEmotion(123).kind).toBe('plain');
  expect(classifyCommentEmotion({}).kind).toBe('plain');
});
it('intensity: more warm cues give higher score', () => {
  const single = classifyCommentEmotion('好き');
  const multi = classifyCommentEmotion('ありがとう🔥🎉');
  expect(single.score).toBe(0.82);
  expect(multi.score > single.score).toBe(true);
  expect(multi.score <= 1).toBe(true);
});
it('intensity: more harsh cues give lower score', () => {
  const single = classifyCommentEmotion('最悪');
  const multi = classifyCommentEmotion('最悪ふざけるな😡');
  expect(single.score).toBe(-0.88);
  expect(multi.score < single.score).toBe(true);
});
it('plain color is pale neutral with light true', () => {
  const r = classifyCommentEmotion('初見です');
  expect(r.color).toBe('#f3efe6'); expect(r.light).toBe(true);
});
it('harsh color is deep blue-ish', () => {
  const r = classifyCommentEmotion('最悪ふざけるな😡');
  expect(r.color).toBe('#1a237e');
});

// --- summarizeVenueMood ---
const byKind = (kind) => classifyCommentEmotion(
  { cheer: 'ありがとう', moved: '感動', wow: 'すごい', fun: '最高', plain: '初見です', sad: '悲しい', ask: 'なぜ？', harsh: '最悪' }[kind],
);

it('summarize: empty / null -> まだコメントなし', () => {
  const r = summarizeVenueMood([]);
  expect(r.total).toBe(0); expect(r.averageScore).toBe(0); expect(r.summaryLabel).toBe('まだコメントなし');
  expect(summarizeVenueMood(null).summaryLabel).toBe('まだコメントなし');
  expect(summarizeVenueMood(undefined).total).toBe(0);
});
it('summarize: counts, warm/cool/harsh and average', () => {
  const items = [byKind('cheer'), byKind('fun'), byKind('sad'), byKind('plain')];
  const r = summarizeVenueMood(items);
  expect(r.total).toBe(4);
  expect(r.counts).toEqual({ cheer: 1, moved: 0, wow: 0, fun: 1, plain: 1, sad: 1, ask: 0, harsh: 0 });
  expect(r.warmCount).toBe(2); expect(r.coolCount).toBe(1); expect(r.harshCount).toBe(0);
  // (0.82 + 0.34 + -0.32 + 0)/4 = 0.21
  expect(r.averageScore).toBe(0.21);
  expect(r.summaryLabel).toBe('前向きが多め');
});
it('summarize: harsh >=25% -> 気になる声が多め', () => {
  const r = summarizeVenueMood([byKind('harsh'), byKind('plain'), byKind('plain'), byKind('plain')]);
  expect(r.summaryLabel).toBe('気になる声が多め');
});
it('summarize: harsh >0 but <25% (and 4+件) does not say きつい声あり', () => {
  const items = [byKind('harsh'), ...Array.from({ length: 5 }, () => byKind('plain'))];
  const r = summarizeVenueMood(items);
  expect(r.harshCount).toBe(1);
  expect(r.summaryLabel).toBe('落ち着いている');
});
it('summarize: warm >=50% -> 前向きが多め', () => {
  const r = summarizeVenueMood([byKind('cheer'), byKind('fun'), byKind('plain'), byKind('sad')]);
  expect(r.summaryLabel).toBe('前向きが多め');
});
it('summarize: cool >=40% (no harsh, warm <50%) -> 質問が多め', () => {
  const r = summarizeVenueMood([byKind('ask'), byKind('sad'), byKind('plain'), byKind('plain'), byKind('plain')]);
  expect(r.summaryLabel).toBe('質問が多め');
});
it('summarize: otherwise -> 落ち着いている', () => {
  const r = summarizeVenueMood([byKind('plain'), byKind('plain'), byKind('plain'), byKind('sad')]);
  expect(r.summaryLabel).toBe('落ち着いている');
});
it('summarize: never throws on junk input', () => {
  expect(summarizeVenueMood('nope').total).toBe(0);
  expect(summarizeVenueMood([null, undefined, {}, { kind: 'nope' }]).total).toBe(0);
});

  it('isHeatColor accepts only 6-digit hex', () => {
    expect(isHeatColor('#e53935')).toBe(true);
    expect(isHeatColor('#F3EFE6')).toBe(true);
    expect(isHeatColor('red')).toBe(false);
    expect(isHeatColor('#fff')).toBe(false);
    expect(isHeatColor('')).toBe(false);
  });
  it('legend inner HTML is a single scale with 5 anchors and no user text hole', () => {
    const html = emotionHeatmapLegendInnerHtml();
    expect(html).toContain('気持ちの色');
    expect(html).toContain('前向き（暖色）');
    expect(html).toContain('きつい（深い青）');
    expect(html).toContain('応援');
    expect(html).toContain('楽しい');
    expect(html).toContain('ふつう');
    expect(html).toContain('疑問');
    expect(html).toContain('きつい');
    expect(html).toContain('linear-gradient');
  });

  it('キャッシュ付き分類・追記集計の結果が最初から全件数え直した結果と完全に一致する', () => {
    const texts = ['ありがとう🔥🔥', '初見です', '最高♪', 'なぜ？', '悲しい😢', '最悪😡', '初見です', 'ありがとう🔥🔥'];
    const arr = texts.slice(0, 4).map((t) => classifyCommentEmotion(t));
    summarizeVenueMood(arr);
    for (const t of texts.slice(4)) arr.push(classifyCommentEmotion(t));
    const incremental = summarizeVenueMood(arr);
    const fresh = summarizeVenueMood(arr.map((x) => ({ ...x })));
    expect(incremental).toEqual(fresh);
  });
});
