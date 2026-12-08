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


// --- scoreToHeatColor: 2026-12-08 赤(ポジティブ)—灰(どちらでもない)—青(ネガティブ)の3色 ---
it('score +1 maps to red #f2545b (赤の端・応援より熱い側も赤のまま)', () => {
  expect(scoreToHeatColor(1)).toEqual({ color: '#f2545b', light: true });
});
it('score -1 maps to blue #4c8dff (青の端・きついより冷たい側も青のまま)', () => {
  expect(scoreToHeatColor(-1)).toEqual({ color: '#4c8dff', light: true });
});
it('score 0 maps to gray #a3acb8 (どちらでもない)', () => {
  expect(scoreToHeatColor(0)).toEqual({ color: '#a3acb8', light: true });
});
it('応援はちょうど赤・きついはちょうど青・ふつうは灰(虹の橙・黄・緑・水色は使わない)', () => {
  expect(scoreToHeatColor(0.82).color).toBe('#f2545b');
  expect(scoreToHeatColor(0).color).toBe('#a3acb8');
  expect(scoreToHeatColor(-0.88).color).toBe('#4c8dff');
  for (const old of ['#fb923c', '#facc15', '#4ade80', '#38cff0']) {
    for (let x = -1; x <= 1.0001; x += 0.05) expect(scoreToHeatColor(x).color).not.toBe(old);
  }
});
it('clamping: score >1 treated as +1', () => {
  expect(scoreToHeatColor(5).color).toBe('#f2545b');
});
it('clamping: score <-1 treated as -1', () => {
  expect(scoreToHeatColor(-5).color).toBe('#4c8dff');
});
it('NaN treated as 0', () => {
  expect(scoreToHeatColor(NaN)).toEqual({ color: '#a3acb8', light: true });
});
it('Infinity / non-number treated as 0', () => {
  expect(scoreToHeatColor(Infinity).color).toBe('#a3acb8');
  expect(scoreToHeatColor('1').color).toBe('#a3acb8');
  expect(scoreToHeatColor(undefined).color).toBe('#a3acb8');
});
it('プラスは赤み(R が B より大きい)・マイナスは青み(B が R より大きい)で、0 から離れるほど濃い', () => {
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const sat = (hex) => { const v = rgb(hex); return Math.max(...v) - Math.min(...v); };
  for (const x of [0.1, 0.34, 0.56, 0.82]) {
    const [r, , b] = rgb(scoreToHeatColor(x).color);
    expect(r).toBeGreaterThan(b);
    const [r2, , b2] = rgb(scoreToHeatColor(-x).color);
    expect(b2).toBeGreaterThan(r2);
  }
  expect(sat(scoreToHeatColor(0.82).color)).toBeGreaterThan(sat(scoreToHeatColor(0.34).color));
  expect(sat(scoreToHeatColor(-0.88).color)).toBeGreaterThan(sat(scoreToHeatColor(-0.32).color));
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
it('ask: 質問はマイナスに数えない(2026-12-08)', () => {
  const r = classifyCommentEmotion('これ何のゲーム？');
  expect(r.kind).toBe('ask');
  expect(r.label).toBe('疑問');
  expect(r.score).toBe(0);
  expect(r.legacySentiment).toBe('neutral');
});
it('困りごと(聞き取りにくい)は軽いネガティブ', () => {
  expect(classifyCommentEmotion('音が小さくて聞き取りにくいの？').kind).toBe('ask');
  expect(classifyCommentEmotion('音が小さくて聞き取りにくい').kind).toBe('sad');
});
it('配信で多いほめ言葉・軽い辛口を拾う(2026-12-08)', () => {
  for (const t of ['かわいい', '可愛すぎ', '888888', 'ナイス！', 'うまい', 'かっこいい']) expect(classifyCommentEmotion(t).legacySentiment).toBe('positive');
  for (const t of ['つまらん', '下手くそ', '帰れw', '飽きた', '馬鹿だなー']) expect(classifyCommentEmotion(t).kind).toBe('sad');
  for (const t of ['下手したら朝まで', '馬鹿売れ', 'アホ毛かわいい']) expect(classifyCommentEmotion(t).kind).not.toBe('sad');
});
it('harsh: 最悪ふざけるな😡 score <= -0.90', () => {
  const r = classifyCommentEmotion('最悪ふざけるな😡');
  expect(r.kind).toBe('harsh');
  expect(r.score <= -0.90).toBe(true);
  expect(r.label).toBe('きつい');
});
it('plain: empty string', () => {
  expect(classifyCommentEmotion('')).toEqual({
    kind: 'plain', score: 0, color: '#a3acb8', icon: '・', label: 'ふつう', light: true, legacySentiment: 'neutral',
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
it('warm+ask: 質問は中立なので気持ちの側が残る', () => {
  const r = classifyCommentEmotion('最高だけどなぜ？');
  expect(r.kind).toBe('fun');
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
it('plain color is gray (temperature middle) with light true', () => {
  const r = classifyCommentEmotion('初見です');
  expect(r.color).toBe('#a3acb8'); expect(r.light).toBe(true);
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
    expect(html).toContain('ポジティブ（赤）');
    expect(html).toContain('ネガティブ（青）');
    expect(html).toContain('応援');
    expect(html).toContain('楽しい');
    expect(html).toContain('ふつう');
    expect(html).toContain('少し気になる');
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

describe('俗語の悪口は表記を寄せて負にする(場の空気と吹き出しの正本)', () => {
  const gray = '#a3acb8';
  const harshWords = [
    'きっしょ', 'きしょ', 'きしよ', 'キッショ', 'ｷｯｼｮ', 'きっしょー', 'きっしょ〜',
    'きも', 'きもい', 'キモイ', 'きもっ', 'きんも', 'キンモイ',
    'うざ', 'ウザい', 'きえろ', 'キエロ', 'きえーろ', '消えろ',
    'しね', 'しねよ', '氏ね', '死ね', 'ゴミ', 'ごみ', 'カス', 'このカス',
    '気持ち悪い', 'きもちわるい',
  ];
  const mildWords = ['つまんね', 'つまんない', 'つまんな', '寒い', 'さむい', 'サムイ', 'さみぃ', 'さむっ'];
  const safeWords = [
    'きもち', 'きもちいい', '気持ち', '気持ちいい', '気持ち悪くない', 'きもちわるくない',
    'しねえ', 'しねーよ', 'しねぇ', '死ねない', 'きしょう', '起床はきしょう',
    'さむらい', 'かすかな光', 'かすみ', 'かすてら', 'きもの',
  ];

  it('攻撃や嫌悪はきつい。灰色の中立にしない', () => {
    for (const t of harshWords) {
      const r = classifyCommentEmotion(t);
      expect(r.kind, t).toBe('harsh');
      expect(r.legacySentiment, t).toBe('negative');
      expect(r.color, t).toBe('#4c8dff');
      expect(r.color, t).not.toBe(gray);
    }
  });

  it('つまんね・寒いは軽いネガティブ。灰色にはしない', () => {
    for (const t of mildWords) {
      const r = classifyCommentEmotion(t);
      expect(r.kind, t).toBe('sad');
      expect(r.legacySentiment, t).toBe('negative');
      expect(r.color, t).not.toBe(gray);
    }
  });

  it('きもち・気持ちいい・しねえ・気象のきしょうは負にしない', () => {
    for (const t of safeWords) {
      const r = classifyCommentEmotion(t);
      expect(r.legacySentiment, t).not.toBe('negative');
      expect(r.kind, t).not.toBe('harsh');
      expect(r.kind, t).not.toBe('sad');
    }
  });

  it('ほめ言葉は今までどおり前向き', () => {
    expect(classifyCommentEmotion('ありがとう').kind).toBe('cheer');
    expect(classifyCommentEmotion('かわいい').legacySentiment).toBe('positive');
    expect(classifyCommentEmotion('カワイイ').legacySentiment).toBe('positive');
    expect(classifyCommentEmotion('ナイス！').legacySentiment).toBe('positive');
    expect(classifyCommentEmotion('かっこいい').legacySentiment).toBe('positive');
    expect(classifyCommentEmotion('最高').kind).toBe('fun');
    expect(classifyCommentEmotion('すごい').kind).toBe('wow');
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
