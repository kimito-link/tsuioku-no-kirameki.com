import { describe, expect, it } from 'vitest';
import {
  MARKETING_DYNAMIC_ADVICE_TOTAL_RULES,
  pickAdvicesFor,
  pickAdvicesFromRules
} from './marketingDynamicAdvice.js';

/** ルールが参照する欄を、合成の数だけで埋める。 */
function metrics(patch = {}) {
  const silence = patch.silenceQualityCounts || {};
  return {
    peak: null,
    laughter: null,
    silenceCount: 0,
    newVsRepeat: null,
    sentimentTotals: null,
    reach: null,
    growth: null,
    firstSecondTotal: 0,
    survivalEndPct: null,
    talentPeakCount: 0,
    echoBurstCount: 0,
    recentCmpCount: 0,
    uniqueWordsCount: 0,
    waveformSimilarCount: 0,
    keyboardCounts: null,
    ...patch,
    r: {
      commentsPerMinute: 0,
      totalComments: 0,
      uniqueUsers: 0,
      medianCommentsPerUser: 0,
      durationMinutes: 60,
      ...(patch.r || {})
    },
    silenceQualityCounts: { engaged: 0, departed: 0, neutral: 0, unknown: 0, ...silence }
  };
}

/** @param {string} section @param {ReturnType<typeof metrics>} m @param {string} character */
function opening(section, m, character) {
  const hit = pickAdvicesFor(section, m).find((row) => row.character === character);
  return hit ? hit.lines[0] : '';
}

describe('pickAdvicesFromRules', () => {
  it('配列でないルールは空', () => {
    expect(pickAdvicesFromRules(null, {})).toEqual([]);
    expect(pickAdvicesFromRules(undefined, {})).toEqual([]);
    expect(pickAdvicesFromRules('syn', {})).toEqual([]);
  });

  it('壊れた要素・例外・不合格は飛ばし、同点は先のルールを残す', () => {
    const first = ['syn-first'];
    const rules = [
      null,
      { character: 'konta', priority: 5, lines: ['syn-skip'] },
      { character: 'konta', priority: 5, test: () => true, lines: first },
      { character: 'konta', priority: 5, test: () => true, lines: ['syn-tie'] },
      { character: 'link', priority: 1, test: () => { throw new Error('syn-boom'); }, lines: ['syn-throw'] },
      { character: 'tanu', priority: 9, test: () => false, lines: ['syn-no'] },
      { character: 'tanu', priority: 2, test: () => true, lines: ['syn-tanu'] },
      { character: 'other', priority: 99, test: () => true, lines: ['syn-other'] }
    ];
    const out = pickAdvicesFromRules(rules, {});
    expect(out.map((row) => row.character)).toEqual(['konta', 'tanu']);
    expect(out[0].lines).toEqual(['syn-first']);
    expect(out[1].lines).toEqual(['syn-tanu']);
  });

  it('あとから来た高い優先度が勝ち、返す文面は元の配列の写し', () => {
    const lines = ['syn-low'];
    const out = pickAdvicesFromRules([
      { character: 'link', priority: 1, test: () => true, lines },
      { character: 'tanu', priority: 1, test: () => true, lines: ['syn-tanu'] },
      { character: 'link', priority: 4, test: () => true, lines: ['syn-high'] },
      { character: 'konta', test: () => true, lines: ['syn-konta'] }
    ], { r: null });
    expect(out.map((row) => row.character)).toEqual(['link', 'konta', 'tanu']);
    expect(out[0].lines).toEqual(['syn-high']);
    out[0].lines.push('syn-mut');
    expect(lines).toEqual(['syn-low']);
  });

  it('判定が入力を読めなくても投げない', () => {
    const out = pickAdvicesFromRules([
      { character: 'link', priority: 1, test: (m) => m.r.commentsPerMinute > 0, lines: ['syn'] }
    ], null);
    expect(out).toEqual([]);
  });
});

describe('pickAdvicesFor', () => {
  it('未知の章と、指標が欠けた呼び出しは空', () => {
    expect(pickAdvicesFor('syn-missing', metrics())).toEqual([]);
    expect(pickAdvicesFor('kpi', {})).toEqual([]);
    expect(MARKETING_DYNAMIC_ADVICE_TOTAL_RULES).toBe(66);
  });

  it('kpi は密度・人数・中央値の高い方を1人につき1件', () => {
    const hot = metrics({
      r: { commentsPerMinute: 60, totalComments: 100, uniqueUsers: 120, medianCommentsPerUser: 4 }
    });
    expect(opening('kpi', hot, 'link')).toContain('すごい盛り上がり');
    expect(opening('kpi', hot, 'konta')).toContain('いっぱいの人');
    expect(opening('kpi', hot, 'tanu')).toContain('バランスが取れた');

    const quiet = metrics({
      r: { commentsPerMinute: 1, totalComments: 2, uniqueUsers: 8, medianCommentsPerUser: 1 }
    });
    expect(opening('kpi', quiet, 'link')).toContain('静かめ');
    expect(opening('kpi', quiet, 'konta')).toContain('少人数');
    expect(opening('kpi', quiet, 'tanu')).toContain('一見');

    const modest = metrics({ r: { commentsPerMinute: 8, totalComments: 10, uniqueUsers: 0, medianCommentsPerUser: 0 } });
    expect(pickAdvicesFor('kpi', modest).map((row) => row.character)).toEqual(['link']);
    expect(opening('kpi', modest, 'link')).toContain('程よくコメント');
  });

  it('同接は保持率・山の位置・半減の有無で分かれる', () => {
    const held = metrics({
      r: { durationMinutes: 40 },
      peak: { endRetentionRatio: 0.9, peakMinute: 5, peakValue: 10, halfDecayMinute: null }
    });
    expect(opening('concurrent', held, 'link')).toContain('80%');
    expect(opening('concurrent', held, 'konta')).toContain('掴みは強い');
    expect(opening('concurrent', held, 'tanu')).toContain('ずっと盛り上がって');

    const drop = metrics({
      r: { durationMinutes: 40 },
      peak: { endRetentionRatio: 0.2, peakMinute: 10, peakValue: 8, halfDecayMinute: 14 }
    });
    expect(opening('concurrent', drop, 'link')).toContain('50% を切って');
    expect(opening('concurrent', drop, 'konta')).toContain('王道の山型');
    expect(opening('concurrent', drop, 'tanu')).toContain('急降下');

    const late = metrics({
      r: { durationMinutes: 40 },
      peak: { endRetentionRatio: 0.6, peakMinute: 35, peakValue: 8, halfDecayMinute: 50 }
    });
    expect(opening('concurrent', late, 'link')).toContain('50%＋');
    expect(opening('concurrent', late, 'konta')).toContain('後半勝負');

    expect(opening('concurrent', metrics(), 'tanu')).toContain('同接サンプル');
    expect(pickAdvicesFor('concurrent', metrics()).map((row) => row.character)).toEqual(['tanu']);
  });

  it('笑い密度は比率とピークのバケット', () => {
    const funny = metrics({
      r: { totalComments: 20 },
      laughter: { overallRatio: 0.4, peakBucket: 2, peakValue: 6 }
    });
    expect(opening('laughter', funny, 'konta')).toContain('30%');
    expect(opening('laughter', funny, 'link')).toContain('瞬発力');
    expect(opening('laughter', funny, 'tanu')).toContain('30 秒');

    const plain = metrics({
      r: { totalComments: 4 },
      laughter: { overallRatio: 0.01, peakBucket: null, peakValue: 0 },
      sentimentTotals: { positive: 2, negative: 0, surprise: 0, confusion: 0 }
    });
    expect(opening('laughter', plain, 'konta')).toContain('5% 未満');
    expect(opening('laughter', plain, 'link')).toContain('共感');
    expect(pickAdvicesFor('laughter', plain).some((row) => row.character === 'tanu')).toBe(false);
  });

  it('新規と常連は比率とサンプル数', () => {
    const rush = metrics({
      newVsRepeat: { newRatio: 0.8, repeatRatio: 0.1, heavyRatio: 0.4, totalCurrent: 40 }
    });
    expect(opening('newVsRepeat', rush, 'link')).toContain('70%');
    expect(opening('newVsRepeat', rush, 'konta')).toContain('ヘビー常連');
    expect(opening('newVsRepeat', rush, 'tanu')).toContain('突き合わせ');

    const regulars = metrics({
      newVsRepeat: { newRatio: 0.2, repeatRatio: 0.8, heavyRatio: 0, totalCurrent: 4 }
    });
    expect(opening('newVsRepeat', regulars, 'link')).toContain('常連層');
    expect(opening('newVsRepeat', regulars, 'tanu')).toContain('サンプル数');
    expect(pickAdvicesFor('newVsRepeat', regulars).some((row) => row.character === 'konta')).toBe(false);
  });

  it('沈黙は質の件数と、沈黙そのものの個数', () => {
    const watch = metrics({ silenceCount: 0, silenceQualityCounts: { engaged: 3, departed: 9, neutral: 0, unknown: 0 } });
    expect(opening('silence', watch, 'link')).toContain('ガン見');
    expect(opening('silence', watch, 'konta')).toContain('一度もない');
    expect(pickAdvicesFor('silence', watch).some((row) => row.character === 'tanu')).toBe(false);

    const gaps = metrics({ silenceCount: 10, silenceQualityCounts: { engaged: 0, departed: 3, neutral: 0, unknown: 0 } });
    expect(opening('silence', gaps, 'link')).toContain('離脱');
    expect(opening('silence', gaps, 'konta')).toContain('10 個以上');
    expect(opening('silence', gaps, 'tanu')).toContain('質');
  });

  it('感情はポジ・驚き・ネガ・困惑の大小', () => {
    const warm = metrics({
      sentimentTotals: { positive: 30, negative: 2, surprise: 12, confusion: 6 }
    });
    expect(opening('sentiment', warm, 'konta')).toContain('ポジティブ');
    expect(opening('sentiment', warm, 'link')).toContain('困惑');
    expect(opening('sentiment', warm, 'tanu')).toContain('起伏');

    const sharp = metrics({
      sentimentTotals: { positive: 1, negative: 8, surprise: 0, confusion: 0 }
    });
    expect(pickAdvicesFor('sentiment', sharp).map((row) => row.character)).toEqual(['konta']);
    expect(opening('sentiment', sharp, 'konta')).toContain('ネガ');
  });

  it('リーチ係数はサイレント層の厚み', () => {
    const wide = metrics({ reach: { coefficient: 12 } });
    expect(opening('reach', wide, 'konta')).toContain('10+');
    expect(opening('reach', wide, 'link')).toContain('ROM');

    const mid = metrics({ reach: { coefficient: 4 } });
    expect(pickAdvicesFor('reach', mid).map((row) => row.character)).toEqual(['konta']);
    expect(opening('reach', mid, 'konta')).toContain('3〜10');

    const tight = metrics({ reach: { coefficient: 1.5 } });
    expect(opening('reach', tight, 'konta')).toContain('1〜3');
  });

  it('成長は標準偏差・増減率・過去平均の有無', () => {
    const boom = metrics({ growth: { zScore: 2, deltaPct: 0.5, average: 10 } });
    expect(opening('growth', boom, 'link')).toContain('絶好調');
    expect(pickAdvicesFor('growth', boom)).toHaveLength(1);

    const flat = metrics({ growth: { zScore: 0, deltaPct: 0, average: 10 } });
    expect(opening('growth', flat, 'link')).toContain('±10%');

    const down = metrics({ growth: { zScore: 0, deltaPct: -0.3, average: 10 } });
    expect(opening('growth', down, 'link')).toContain('-20%');

    const none = metrics({ growth: { zScore: null, deltaPct: null, average: null } });
    expect(pickAdvicesFor('growth', none).map((row) => row.character)).toEqual(['tanu']);
    expect(opening('growth', none, 'tanu')).toContain('サンプル');
  });

  it('初コメントの続き・生存・キーボード型', () => {
    expect(opening('firstSecond', metrics({ firstSecondTotal: 12 }), 'konta')).toContain('10 人以上');
    expect(opening('firstSecond', metrics({ firstSecondTotal: 3 }), 'konta')).toContain('1 コメント');
    expect(pickAdvicesFor('firstSecond', metrics({ firstSecondTotal: 0 }))).toEqual([]);
    expect(pickAdvicesFor('firstSecond', metrics({ firstSecondTotal: 5 }))).toEqual([]);

    expect(opening('survival', metrics({ survivalEndPct: 60 }), 'link')).toContain('半分以上');
    expect(opening('survival', metrics({ survivalEndPct: 10 }), 'link')).toContain('25%');
    expect(pickAdvicesFor('survival', metrics({ survivalEndPct: 49 }))).toEqual([]);
    expect(pickAdvicesFor('survival', metrics({ survivalEndPct: null }))).toEqual([]);

    const emoji = metrics({ keyboardCounts: { emoji: 3, short: 1, long: 0, quiet: 0, balanced: 0 } });
    expect(opening('keyboard', emoji, 'tanu')).toContain('絵文字派');
    const short = metrics({ keyboardCounts: { emoji: 0, short: 4, long: 1, quiet: 0, balanced: 1 } });
    expect(opening('keyboard', short, 'tanu')).toContain('短文派');
    const longQuiet = metrics({ keyboardCounts: { emoji: 0, short: 0, long: 3, quiet: 6, balanced: 0 } });
    expect(opening('keyboard', longQuiet, 'tanu')).toContain('ロング派');
  });

  it('伝染・直近比較・波形・人気語・話芸ピークは閾値の内側だけ', () => {
    expect(opening('echo', metrics({ echoBurstCount: 5 }), 'konta')).toContain('5 件以上');
    expect(opening('echo', metrics({ echoBurstCount: 2 }), 'konta')).toContain('1〜2');
    expect(pickAdvicesFor('echo', metrics({ echoBurstCount: 0 }))).toEqual([]);

    expect(opening('recentCmp', metrics({ recentCmpCount: 5 }), 'link')).toContain('直近 5');
    expect(pickAdvicesFor('recentCmp', metrics({ recentCmpCount: 4 }))).toEqual([]);

    expect(opening('waveform', metrics({ waveformSimilarCount: 3 }), 'tanu')).toContain('形が似ている');
    expect(pickAdvicesFor('waveform', metrics({ waveformSimilarCount: 2 }))).toEqual([]);

    expect(opening('uniqueWords', metrics({ uniqueWordsCount: 5 }), 'konta')).toContain('5 つ以上');
    expect(pickAdvicesFor('uniqueWords', metrics({ uniqueWordsCount: 4 }))).toEqual([]);

    expect(opening('talentPeak', metrics({ talentPeakCount: 5 }), 'link')).toContain('5 回以上');
    expect(opening('talentPeak', metrics({ talentPeakCount: 1 }), 'link')).toContain('1〜2');
    expect(pickAdvicesFor('talentPeak', metrics({ talentPeakCount: 0 }))).toEqual([]);
  });
});
