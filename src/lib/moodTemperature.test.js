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

describe('視聴ページの欄と別窓は、同じコメント番号なら同じ直近になる', () => {
  const textOf = (no) => (no === 261 ? '序盤だよ' : no <= 300 ? 'つまらん' : 'ありがとう');
  const base = Array.from({ length: 500 }, (_, i) => {
    const no = i + 1;
    return { commentNo: String(no), text: textOf(no), userId: `u${i % 20}` };
  });
  const shuffle = (xs) => {
    const a = xs.slice();
    for (let i = a.length - 1; i > 0; i -= 1) {
      const j = (i * 7) % (i + 1);
      const t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  };

  it('受け取った時刻だけの行と再生位置だけの行で、同じ直近200行・同じ温度になる', () => {
    const wall = Date.parse('2026-06-01T00:00:00Z');
    const asAbsolute = shuffle(base.map((r, i) => ({ ...r, capturedAt: wall + (500 - i) * 1000 })));
    const asElapsed = shuffle(base.map((r, i) => ({ ...r, vpos: i * 100 })));
    const a = recentAtmosphereRows(asAbsolute, MOOD_WINDOW_TEXTS);
    const b = recentAtmosphereRows(asElapsed, MOOD_WINDOW_TEXTS);
    expect(a.map((r) => r.text)).toEqual(b.map((r) => r.text));
    expect(a).toHaveLength(MOOD_WINDOW_TEXTS);
    expect(a.every((r) => r.text === 'ありがとう')).toBe(true);
    expect(a.some((r) => r.text === '序盤だよ')).toBe(false);
    const tempA = computeAtmosphereBalance(a, { includeHint: false }).temp;
    const tempB = computeAtmosphereBalance(b, { includeHint: false }).temp;
    expect(tempA).toBe(tempB);
    expect(tempA).toBeGreaterThan(0);
  });

  it('番号が空の行と、他サービスの初めて見た順の番号は、時刻のまま', () => {
    const wall = Date.parse('2026-06-01T00:00:00Z');
    const old = Array.from({ length: 300 }, (_, i) => ({ text: 'つまらん', userId: 'u', commentNo: '', capturedAt: wall + i * 1000 }));
    const recent = Array.from({ length: 200 }, (_, i) => ({ text: 'ありがとう', userId: 'u', commentNo: '', capturedAt: wall + (300 + i) * 1000 }));
    const byTime = computeAtmosphereBalance(recentAtmosphereRows([...recent, ...old]));
    expect(byTime.temp).toBe(computeAtmosphereBalance(recentAtmosphereRows([...old, ...recent])).temp);
    expect(byTime.temp).toBeGreaterThan(0);
    const live = Array.from({ length: 200 }, (_, i) => ({
      text: 'ありがとう', userId: `u${i % 10}`, commentNo: String(i + 1),
      capturedAt: wall + 100_000_000 + i * 1000, ytPostedAt: wall + 100_000_000 + i * 1000,
    }));
    const seenLater = Array.from({ length: 200 }, (_, i) => ({
      text: 'つまらん', userId: `u${i % 10}`, commentNo: String(1000 + i),
      capturedAt: wall + i * 1000, ytPostedAt: wall + i * 1000,
    }));
    const yt = recentAtmosphereRows([...live, ...seenLater], MOOD_WINDOW_TEXTS);
    expect(yt.every((r) => r.text === 'ありがとう')).toBe(true);
  });
});

describe('横の欄と別の画面は、同じ関数の温度と針が一致する', () => {
  const wall = Date.parse('2026-06-01T00:00:00Z');
  const shuffle = (xs) => {
    const a = xs.slice();
    for (let i = a.length - 1; i > 0; i -= 1) {
      const j = (i * 7) % (i + 1);
      const t = a[i];
      a[i] = a[j];
      a[j] = t;
    }
    return a;
  };
  const textOf = (i) => (i < 300 ? 'つまらん' : 'ありがとう');
  const recentOnly = computeAtmosphereBalance(
    Array.from({ length: MOOD_WINDOW_TEXTS }, (_, i) => ({ text: 'ありがとう', userId: `u${i % 20}` })),
    { includeHint: false },
  );

  it('ニコ生のライブも動画も、受け取った時刻だけの欄と再生位置だけの窓が一致する', () => {
    for (const kind of ['live', 'video']) {
      const side = shuffle(Array.from({ length: 500 }, (_, i) => ({
        commentNo: String(i + 1),
        text: textOf(i),
        userId: `u${i % 20}`,
        // 序盤をあとから読み足すと、受け取った時刻は新しい側になる
        capturedAt: wall + (500 - i) * 1000,
      })));
      const other = shuffle(Array.from({ length: 500 }, (_, i) => ({
        commentNo: String(i + 1),
        text: textOf(i),
        userId: `u${i % 20}`,
        ...(kind === 'video' ? { offsetMs: i * 1000 } : { vpos: i * 100 }),
      })));
      const a = computeAtmosphereBalance(side, { includeHint: false });
      const b = computeAtmosphereBalance(other, { includeHint: false });
      expect(a.temp, kind).toBe(b.temp);
      expect(moodNeedlePct(a.temp), kind).toBe(moodNeedlePct(b.temp));
      expect(a.temp, kind).toBe(recentOnly.temp);
      expect(a.temp, kind).toBeGreaterThan(0);
    }
  });

  it.each([
    'youtube', 'twitch', 'kick', 'whowatch', 'showroom', 'mixch', 'tiktok', 'abema', 'twitcasting',
  ])('%s のライブと動画は、開いたときに残っていた序盤を直近に数えない', (platform) => {
    const now = wall + 3 * 3600_000;
    const base = Array.from({ length: 500 }, (_, i) => ({
      text: textOf(i),
      userId: `${platform}:${i % 20}`,
      posted: wall + i * 1000,
    }));
    const side = shuffle(base.map((r, i) => ({
      text: r.text,
      userId: r.userId,
      // 初めて見た順。序盤をあとから見ると番号が大きい
      commentNo: String(1000 + (499 - i)),
      capturedAt: now - i,
      ytPostedAt: r.posted,
      postedAtMs: r.posted,
    })));
    const liveOther = shuffle(base.map((r) => ({
      text: r.text,
      userId: r.userId,
      ytPostedAt: r.posted,
    })));
    const videoOther = shuffle(base.map((r, i) => ({
      text: r.text,
      userId: r.userId,
      offsetMs: i * 1000,
    })));
    const a = computeAtmosphereBalance(side, { includeHint: false });
    const b = computeAtmosphereBalance(liveOther, { includeHint: false });
    const c = computeAtmosphereBalance(videoOther, { includeHint: false });
    expect(a.temp).toBe(recentOnly.temp);
    expect(b.temp).toBe(a.temp);
    expect(c.temp).toBe(a.temp);
    expect(moodNeedlePct(a.temp)).toBe(moodNeedlePct(b.temp));
    expect(moodNeedlePct(a.temp)).toBe(moodNeedlePct(c.temp));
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
