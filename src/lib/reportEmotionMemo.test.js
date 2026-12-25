import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

// 気持ちの分類を本当に計算した回数を数える(分類1回につき、手で決めた色の上書きを1回だけ引く)。
const overrideCalls = vi.hoisted(() => ({ n: 0 }));
vi.mock('./emotionColorOverride.js', async (importOriginal) => {
  const orig = /** @type {typeof import('./emotionColorOverride.js')} */ (await importOriginal());
  return {
    ...orig,
    /** @param {unknown} text */
    activeEmotionKindOverride: (text) => {
      overrideCalls.n += 1;
      return orig.activeEmotionKindOverride(text);
    },
  };
});

const { classifyCommentEmotion, openReportEmotionMemo } = await import('./commentEmotionHeatmap.js');
const { buildMarketingDashboardHtml, buildMarketingDashboardHtmlAsync } = await import('./marketingChartsHtml.js');
const { aggregateMarketingReport } = await import('./marketingAggregate.js');

const T0 = Date.UTC(2025, 11, 1, 1, 0, 0);
// いつもの控え(4,000件で空にする)より多い種類の本文にする。控えが空になっても、レポートの間は分類し直さないことを見る。
const DISTINCT = 6000;
const WORDS = ['かわいい', 'すごい', 'ありがとう', 'なんで?', 'つらい', 'www', '楽しい', 'がんばれ'];

/** @param {number} i */
function textOf(i) {
  return `${WORDS[i % WORDS.length]} ${i}`;
}

function comments() {
  const out = [];
  for (let i = 0; i < DISTINCT * 2; i += 1) {
    const u = i % 211;
    out.push({
      id: `c${i}`, liveId: 'lv123', commentNo: String(i + 1),
      text: textOf(i % DISTINCT),
      userId: u % 5 === 0 ? `a:x${u}` : String(1000 + u), nickname: u % 5 === 0 ? '' : `応援${u}`,
      capturedAt: T0 + i * 1500, vpos: i * 150,
    });
  }
  return out;
}

beforeEach(() => {
  overrideCalls.n = 0;
});

afterEach(() => {
  vi.useRealTimers();
});

describe('分析レポートの間だけの「本文 → 気持ち」の控え', () => {
  it('開いている間は、同じ本文を何章で引いても1回しか分類しない', () => {
    const close = openReportEmotionMemo();
    try {
      for (let round = 0; round < 3; round += 1) {
        for (let i = 0; i < DISTINCT; i += 1) classifyCommentEmotion(`控えの確認 ${textOf(i)}`);
      }
    } finally {
      close();
    }
    expect(overrideCalls.n).toBe(DISTINCT);
  });

  it('閉じたら捨てる(常に開いている画面の記憶を増やさない)', () => {
    const close = openReportEmotionMemo();
    for (let i = 0; i < DISTINCT; i += 1) classifyCommentEmotion(`捨てる確認 ${textOf(i)}`);
    close();
    close(); // 2回閉じても数を減らしすぎない
    overrideCalls.n = 0;
    for (let i = 0; i < DISTINCT; i += 1) classifyCommentEmotion(`捨てる確認 ${textOf(i)}`);
    // いつもの控えは 4,000 件までなので、残りは分類し直す
    expect(overrideCalls.n).toBeGreaterThanOrEqual(DISTINCT - 4000);
  });

  it('答えは控えが無いときと同じ', () => {
    const plain = Array.from({ length: 50 }, (_, i) => classifyCommentEmotion(`同じ答え ${textOf(i)}`));
    const close = openReportEmotionMemo();
    try {
      const memo = Array.from({ length: 50 }, (_, i) => classifyCommentEmotion(`同じ答え ${textOf(i)}`));
      expect(memo).toEqual(plain);
    } finally {
      close();
    }
  });

  it('レポート1回で分類する回数は、本文の種類の数を超えない(同期版・章ごとに手を返す版)', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(T0 + 30 * 3_600_000));
    const cs = comments();
    const opts = { commentsForAnalytics: cs, broadcasterUserId: '1002' };
    // 4,000件の控えに前の試験の本文が残っていても、この試験の本文とは重ならない
    overrideCalls.n = 0;
    const sync = buildMarketingDashboardHtml(aggregateMarketingReport(cs, 'lv123'), opts);
    const syncCalls = overrideCalls.n;
    expect(syncCalls).toBeGreaterThan(0);
    expect(syncCalls).toBeLessThanOrEqual(DISTINCT);

    overrideCalls.n = 0;
    const asyncHtml = await buildMarketingDashboardHtmlAsync(aggregateMarketingReport(cs, 'lv123'), opts, async () => {});
    expect(overrideCalls.n).toBeLessThanOrEqual(DISTINCT);
    expect(asyncHtml).toBe(sync);

    // 作り終えたら控えは閉じている: 同じ本文を引き直すと、4,000件の控えから外れた分は分類し直す
    overrideCalls.n = 0;
    for (let i = 0; i < DISTINCT; i += 1) classifyCommentEmotion(textOf(i));
    expect(overrideCalls.n).toBeGreaterThan(0);
  }, 60_000);
});
