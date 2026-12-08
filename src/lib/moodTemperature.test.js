/** @vitest-environment happy-dom */
// 場全体の赤(ポジティブ)・青(ネガティブ)。2026-12-08 りんく「ポジティブなら全体が赤く、ネガティブなら全体が青く」。
import { describe, expect, it } from 'vitest';
import { moodTemperature, moodTemperatureLabel, scoreToHeatColor } from './commentEmotionHeatmap.js';
import { computeAtmosphereBalance, MOOD_WINDOW_TEXTS, recentAtmosphereRows } from './atmosphereBalance.js';
import { applyMoodTint, moodNeedlePct, MOOD_TINT_MIN, paintAtmosphereHost } from './atmosphereBalanceRender.js';

const rows = (texts, n = 60) => Array.from({ length: n }, (_, i) => ({ text: texts[i % texts.length], userId: `u${i % 20}`, name: `人${i % 20}` }));

describe('場の温度(moodTemperature)', () => {
  it('応援が多いと赤側、きつい・辛口が多いと青側、ふつうだけなら 0', () => {
    expect(moodTemperature({ cheer: 20, plain: 50 }).temp).toBeGreaterThan(0.6);
    expect(moodTemperature({ harsh: 10, sad: 10, plain: 50 }).temp).toBeLessThan(-0.45);
    expect(moodTemperature({ plain: 80, ask: 20 })).toEqual({ temp: 0, opinionated: 0 });
  });
  it('ふつう・質問は分母に入れない(中立の声が多くても赤青は薄まらない)', () => {
    expect(moodTemperature({ cheer: 10, plain: 500, ask: 100 }).temp).toBe(moodTemperature({ cheer: 10 }).temp);
  });
  it('数件では端まで振れない(ならし)', () => {
    expect(moodTemperature({ harsh: 1 }).temp).toBeGreaterThan(-0.3);
  });
  it('軽い辛口をネガティブに数えない指定では sad を外す', () => {
    expect(moodTemperature({ sad: 10 }, { lightNegative: false }).temp).toBe(0);
  });
  it('言葉は赤=ポジティブ・青=ネガティブ', () => {
    expect(moodTemperatureLabel(0.6)).toBe('ポジティブ');
    expect(moodTemperatureLabel(0.2)).toBe('ややポジティブ');
    expect(moodTemperatureLabel(0)).toBe('どちらでもない');
    expect(moodTemperatureLabel(-0.2)).toBe('ややネガティブ');
    expect(moodTemperatureLabel(-0.6)).toBe('ネガティブ');
  });
  it('実際のコメントの並びでも赤・青に振れる(辞書の穴埋め込み)', () => {
    expect(computeAtmosphereBalance(rows(['かわいい', '888', 'こんばんは', 'うまい', '初見です'])).temp).toBeGreaterThan(0.4);
    expect(computeAtmosphereBalance(rows(['つまらん', '下手', 'こんばんは', '飽きた', 'きもい'])).temp).toBeLessThan(-0.3);
  });
  it('きっしょなどの俗語が続くと、場の空気はどちらでもないからネガティブ側に寄る', () => {
    const slang = ['きっしょ', 'きしょ', 'キッショ', 'きんも', 'きえろ', 'しね', '氏ね', 'カス', 'つまんね', '寒い'];
    const greet = ['こんばんは', '初見です', 'おつかれ'];
    const texts = [];
    for (let i = 0; i < 24; i += 1) texts.push(i % 3 === 2 ? greet[i % greet.length] : slang[i % slang.length]);
    const bal = computeAtmosphereBalance(texts.map((text, i) => ({ text, userId: `u${i % 8}`, name: `人${i % 8}` })));
    expect(bal.temp).toBeLessThan(-0.15);
    expect(['ややネガティブ', 'ネガティブ']).toContain(bal.tempLabel);
    const pos = computeAtmosphereBalance(rows(['ありがとう', 'かわいい', '最高', 'すごい', '初見です']));
    expect(pos.temp).toBeGreaterThan(0.15);
    expect(['ややポジティブ', 'ポジティブ']).toContain(pos.tempLabel);
  });
});

describe('温度計の針と画面のふち', () => {
  it('針は左=青(-1)0% ・真ん中 50% ・右=赤(+1)100%', () => {
    expect(moodNeedlePct(-1)).toBe(0);
    expect(moodNeedlePct(0)).toBe(50);
    expect(moodNeedlePct(1)).toBe(100);
    expect(moodNeedlePct(NaN)).toBe(50);
  });
  it('少しの傾きでも針が真ん中から離れる(実配信の -0.17 で左に 2 割以上)', () => {
    expect(moodNeedlePct(-0.17)).toBeLessThan(30);
    expect(moodNeedlePct(0.17)).toBeGreaterThan(70);
  });
  it('追憶の画面では温度に合わせてふちを赤・青に、弱いときは外す', () => {
    const root = document.documentElement;
    applyMoodTint(document, 0.6);
    expect(root.getAttribute('data-nl-mood')).toBe('pos');
    expect(root.style.getPropertyValue('--nl-mood-edge')).toContain(scoreToHeatColor(1).color);
    applyMoodTint(document, -0.17);
    expect(root.style.getPropertyValue('--nl-mood-edge')).toContain(scoreToHeatColor(-1).color); // 弱くても青そのもの(灰青にしない)
    applyMoodTint(document, -0.6);
    expect(root.getAttribute('data-nl-mood')).toBe('neg');
    applyMoodTint(document, MOOD_TINT_MIN / 2);
    expect(root.hasAttribute('data-nl-mood')).toBe(false);
    expect(root.style.getPropertyValue('--nl-mood-edge')).toBe('');
  });
  it('配信サイトのページ(会場が入るページ)には付けない', () => {
    const fake = { location: { protocol: 'https:', hostname: 'live.nicovideo.jp' }, documentElement: document.createElement('html') };
    applyMoodTint(/** @type {any} */ (fake), 0.9);
    expect(fake.documentElement.hasAttribute('data-nl-mood')).toBe(false);
  });
  it('帯を描くとふちも付く', () => {
    const host = document.createElement('div');
    document.body.appendChild(host);
    paintAtmosphereHost(host, rows(['ありがとう', '好き', 'かわいい']));
    expect(document.documentElement.getAttribute('data-nl-mood')).toBe('pos');
  });
});

describe('温度は直近の件数で決める(画面ごとの記録の長さに左右されない)', () => {
  it(`古いコメントが多くても、直近 ${MOOD_WINDOW_TEXTS} 件が前向きならポジティブ`, () => {
    const old = rows(['つまらん'], 300);
    const recent = rows(['ありがとう'], MOOD_WINDOW_TEXTS);
    const longer = computeAtmosphereBalance([...old, ...recent]);
    const shorter = computeAtmosphereBalance([...old.slice(0, 50), ...recent]);
    expect(longer.temp).toBeGreaterThan(0);
    expect(longer.temp).toBe(shorter.temp);
  });
});

describe('直近は「書かれた順」で選ぶ(配列の並びに左右されない)', () => {
  it('過去ログの取り込みで古いコメントが配列の後ろに足されても、同じ直近を数える', () => {
    const at = (text, vpos) => ({ text, userId: `u${vpos % 30}`, vpos });
    const old = Array.from({ length: 300 }, (_, i) => at('つまらん', i * 100));
    const recent = Array.from({ length: 200 }, (_, i) => at('ありがとう', 30000 + i * 100));
    const live = computeAtmosphereBalance(recentAtmosphereRows([...old, ...recent]));
    const backfilledLater = computeAtmosphereBalance(recentAtmosphereRows([...recent, ...old]));
    expect(backfilledLater.temp).toBe(live.temp);
    expect(live.temp).toBeGreaterThan(0);
  });
});

describe('来場のお知らせは場の空気に入れない(2026-12-08 ニコ生実測)', () => {
  it('「「○○」が好きな1人が来場しました」が何行あっても温度は人のコメントだけで決まる', async () => {
    const { computeAtmosphereBalance, recentAtmosphereRows } = await import('./atmosphereBalance.js');
    const words = Array.from({ length: 30 }, (_, i) => ({ commentNo: String(i + 1), text: i % 3 === 0 ? 'なんで?' : 'こんばんは', userId: `u${i}`, vpos: i * 100 }));
    const notices = Array.from({ length: 170 }, () => ({ text: '「バーチャルYouTuber」が好きな1人が来場しました', vpos: 3000 }));
    const plain = computeAtmosphereBalance(recentAtmosphereRows(words), { includeHint: false });
    const mixed = computeAtmosphereBalance(recentAtmosphereRows([...words, ...notices]), { includeHint: false });
    expect(mixed.temp).toBe(plain.temp);
    expect(mixed.total).toBe(plain.total);
  });
});

describe('来場のお知らせが直近に多くても、人のコメントで枠を埋める', () => {
  it('新しい側にお知らせが500行あっても、その前の人のコメントから温度を出す', async () => {
    const { computeAtmosphereBalance, recentAtmosphereRows } = await import('./atmosphereBalance.js');
    const words = Array.from({ length: 300 }, (_, i) => ({ commentNo: String(i + 1), text: i % 2 ? 'ありがとう' : 'こんばんは', userId: `u${i}`, vpos: i * 100 }));
    const notices = Array.from({ length: 500 }, (_, i) => ({ text: '「雑談」が好きな1人が来場しました', vpos: 40000 + i }));
    const onlyWords = computeAtmosphereBalance(recentAtmosphereRows(words), { includeHint: false });
    const withNotices = computeAtmosphereBalance(recentAtmosphereRows([...words, ...notices]), { includeHint: false });
    expect(withNotices.total).toBe(300);
    expect(withNotices.temp).toBe(onlyWords.temp);
    expect(withNotices.temp).toBeGreaterThan(0);
  });
});
