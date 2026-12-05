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


// --- scoreToHeatColor: stops(サーモグラフィーの順 青→水色→緑→黄→橙→赤) ---
it('score +1 maps to red #f2545b (赤の端・応援より熱い側も赤のまま)', () => {
  expect(scoreToHeatColor(1)).toEqual({ color: '#f2545b', light: true });
});
it('score -1 maps to blue #4c8dff (青の端・きついより冷たい側も青のまま)', () => {
  expect(scoreToHeatColor(-1)).toEqual({ color: '#4c8dff', light: true });
});
it('score 0 maps to green #4ade80 (ふつう)', () => {
  expect(scoreToHeatColor(0)).toEqual({ color: '#4ade80', light: true });
});
it('each kind base score lands exactly on its temperature stop', () => {
  // pos = (1-score)/2: cheer 0.09 赤 / wow 0.22 橙 / fun 0.33 黄 / plain 0.5 緑 / ask 0.73 水色 / harsh 0.94 青
  expect(scoreToHeatColor(0.82).color).toBe('#f2545b');
  expect(scoreToHeatColor(0.56).color).toBe('#fb923c');
  expect(scoreToHeatColor(0.34).color).toBe('#facc15');
  expect(scoreToHeatColor(0).color).toBe('#4ade80');
  expect(scoreToHeatColor(-0.46).color).toBe('#38cff0');
  expect(scoreToHeatColor(-0.88).color).toBe('#4c8dff');
});
it('score 0.64 (感動) sits between red and orange', () => {
  expect(scoreToHeatColor(0.64)).toEqual({ color: '#f87f46', light: true });
});
it('clamping: score >1 treated as +1', () => {
  expect(scoreToHeatColor(5).color).toBe('#f2545b');
});
it('clamping: score <-1 treated as -1', () => {
  expect(scoreToHeatColor(-5).color).toBe('#4c8dff');
});
it('NaN treated as 0', () => {
  expect(scoreToHeatColor(NaN)).toEqual({ color: '#4ade80', light: true });
});
it('Infinity / non-number treated as 0', () => {
  expect(scoreToHeatColor(Infinity).color).toBe('#4ade80');
  expect(scoreToHeatColor('1').color).toBe('#4ade80');
  expect(scoreToHeatColor(undefined).color).toBe('#4ade80');
});
it('interpolation midway between red and orange stops', () => {
  // score 0.69 -> pos 0.155, halfway between #f2545b (242,84,91) and #fb923c (251,146,60)
  // r 246.5->247, g 115, b 75.5->76
  const { color } = scoreToHeatColor(0.69);
  expect(color).toBe('#f7734c');
});
it('interpolation midway between green and light blue', () => {
  // score -0.23 -> pos 0.615, halfway between #4ade80 (74,222,128) and #38cff0 (56,207,240)
  // r 65, g 214.5->215, b 184
  expect(scoreToHeatColor(-0.23).color).toBe('#41d7b8');
});
it('temperature order runs blue -> light blue -> green -> yellow -> orange -> red as score rises', () => {
  const hue = (hex) => {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
    const max = Math.max(r, g, b); const min = Math.min(r, g, b); const d = max - min;
    if (d === 0) return 0;
    const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    const deg = (h * 60 + 360) % 360;
    return deg > 330 ? deg - 360 : deg; // 赤(357°など)は 0° の手前として数える
  };
  const hues = [-0.88, -0.46, 0, 0.34, 0.56, 0.82].map((s) => hue(scoreToHeatColor(s).color));
  for (let i = 1; i < hues.length; i++) expect(hues[i]).toBeLessThan(hues[i - 1]);
});
it('light picks the ink (#3a2a10 vs white) with the higher contrast, and every stop is visible on dark backgrounds', () => {
  const lum = (hex) => {
    const ch = (v) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
  };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
  for (let s = -1; s <= 1.0001; s += 0.05) {
    const { color, light } = scoreToHeatColor(s);
    const ink = ratio(color, '#3a2a10'); const white = ratio(color, '#ffffff');
    expect(light).toBe(ink >= white);
    expect(Math.max(ink, white)).toBeGreaterThanOrEqual(4);
    expect(ratio(color, '#0f172a')).toBeGreaterThanOrEqual(4.5);
    expect(ratio(color, '#1e293b')).toBeGreaterThanOrEqual(3);
  }
  expect(scoreToHeatColor(0.34).light).toBe(true);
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
    kind: 'plain', score: 0, color: '#4ade80', icon: '・', label: 'ふつう', light: true, legacySentiment: 'neutral',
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
it('plain color is green (temperature middle) with light true', () => {
  const r = classifyCommentEmotion('初見です');
  expect(r.color).toBe('#4ade80'); expect(r.light).toBe(true);
});
it('harsh color is the cold-end blue', () => {
  const r = classifyCommentEmotion('最悪ふざけるな😡');
  expect(r.color).toBe('#4c8dff');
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
    expect(html).toContain('前向き（赤）');
    expect(html).toContain('きつい（青）');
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

describe('seatEmotionKindFor(席の色の種類)', async () => {
  const { seatEmotionKindFor, classifyCommentEmotion } = await import('./commentEmotionHeatmap.js');
  it('最後の発言の種類。無ければ直近の発言の一番新しいもの', () => {
    expect(seatEmotionKindFor('最高！すごい！')).toBe(classifyCommentEmotion('最高！すごい！').kind);
    expect(seatEmotionKindFor('', ['こんばんは', 'かわいい'])).toBe(classifyCommentEmotion('かわいい').kind);
    expect(seatEmotionKindFor('こんにちは')).toBe('plain');
  });
  it('空・ギフトの決まり文には色を付けない(ふわっちのアイテム文も)', () => {
    expect(seatEmotionKindFor('')).toBe('');
    expect(seatEmotionKindFor(null, null)).toBe('');
    expect(seatEmotionKindFor('表彰状を3個プレゼントしました')).toBe('');
    expect(seatEmotionKindFor('ネオンふわっちくんをプレゼントしました (25点)')).toBe('');
    expect(seatEmotionKindFor('500 Bits')).toBe('');
    // 一言つきのアイテムは本人の言葉なので色を付ける
    expect(seatEmotionKindFor('暖かくして頑張ってねイェーイ (2,500点)')).not.toBe('');
  });
});
