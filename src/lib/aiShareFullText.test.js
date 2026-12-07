import { describe, it, expect } from 'vitest';
import {
  formatLanePulseLine,
  formatRefreshPerfLine,
  formatRenderSectionMsLine,
  formatTabsQuerySlowLine
} from './aiShareFullText.js';

describe('formatTabsQuerySlowLine（v0.1.1314: 「lives が遅い」の内訳を名指しする）', () => {
  it('★遅延を観測していなければ1行も出さない(普段の速報を汚さない)', () => {
    expect(formatTabsQuerySlowLine({ count: 0, worstMs: 0, lastMs: 0, lastTabCount: -1 })).toBe('');
    expect(formatTabsQuerySlowLine(null)).toBe('');
    expect(formatTabsQuerySlowLine(undefined)).toBe('');
    expect(formatTabsQuerySlowLine({})).toBe('');
  });

  it('★遅延を観測したら回数・最悪値・原因のありかを出す', () => {
    const line = formatTabsQuerySlowLine({
      count: 3,
      worstMs: 5493,
      lastMs: 1200,
      lastTabCount: 2
    });
    expect(line).toContain('3回');
    expect(line).toContain('最悪 5493ms');
    expect(line).toContain('直近 1200ms');
    expect(line).toContain('watchタブ数 2');
    // ★症状でなく「原因のありか」を名指しする(storage ではない=拡張の中を直しても無駄)。
    expect(line).toContain('ブラウザ側の応答待ち');
  });

  it('タブ数が取れていないときはタブ数を出さない', () => {
    const line = formatTabsQuerySlowLine({ count: 1, worstMs: 2000, lastMs: 2000, lastTabCount: -1 });
    expect(line).toContain('1回');
    expect(line).not.toContain('watchタブ数');
  });

  it('壊れた入力でも throw しない', () => {
    expect(() => formatTabsQuerySlowLine({ count: 'x', worstMs: null })).not.toThrow();
    expect(() => formatTabsQuerySlowLine(123)).not.toThrow();
  });
});

describe('formatRefreshPerfLine（v0.1.1005: 更新所要の計器を本文に出す）', () => {
  it('totalMs と重いステップ top3 を降順で出す', () => {
    const line = formatRefreshPerfLine({
      totalMs: 4,
      stepMs: [
        ['lives', 1],
        ['summaries×1', 1],
        ['fastDiagLite', 2],
        ['render', 0]
      ]
    });
    expect(line).toContain('更新所要(計器): 4ms');
    // 降順: fastDiagLite(2) → lives(1) → summaries(1)。0ms の render は除外。
    expect(line).toContain('重い順: fastDiagLite 2ms / lives 1ms / summaries×1 1ms');
    expect(line).not.toContain('render');
  });

  it('stepMs が空でも totalMs があれば出す', () => {
    expect(formatRefreshPerfLine({ totalMs: 12, stepMs: [] })).toBe(
      '更新所要(計器): 12ms — 小さいほど更新は軽い(体感が重いなら初期ロード/スクロール側)'
    );
  });

  it('totalMs が無ければ空文字(後方互換=計器が無い旧経路では出さない)', () => {
    expect(formatRefreshPerfLine(null)).toBe('');
    expect(formatRefreshPerfLine(undefined)).toBe('');
    expect(formatRefreshPerfLine({})).toBe('');
    expect(formatRefreshPerfLine({ stepMs: [['lives', 1]] })).toBe('');
  });

  it('全ステップ0msなら重い順は出さず totalMs だけ', () => {
    const line = formatRefreshPerfLine({ totalMs: 0, stepMs: [['lives', 0]] });
    expect(line).toContain('更新所要(計器): 0ms');
    expect(line).not.toContain('重い順');
  });
});

describe('formatRenderSectionMsLine（2026-07-14: renderAll内訳の計器を本文に出す・診断ページ軽量化の実測材料）', () => {
  it('上位5件を降順で1行に出す', () => {
    const line = formatRenderSectionMsLine([
      ['マインドマップ', 40],
      ['配信カード', 10],
      ['AI共有テキスト', 25],
      ['健全度パネル', 5],
      ['対処候補', 3],
      ['popup埋め込み', 1]
    ]);
    expect(line).toBe(
      'renderAll内訳(重い順・上位5): マインドマップ 40ms / AI共有テキスト 25ms / 配信カード 10ms / 健全度パネル 5ms / 対処候補 3ms'
    );
  });

  it('0ms のセクションは除外する', () => {
    const line = formatRenderSectionMsLine([
      ['マインドマップ', 12],
      ['概要併記', 0]
    ]);
    expect(line).toBe('renderAll内訳(重い順・上位5): マインドマップ 12ms');
  });

  it('材料が無ければ空文字', () => {
    expect(formatRenderSectionMsLine(null)).toBe('');
    expect(formatRenderSectionMsLine(undefined)).toBe('');
    expect(formatRenderSectionMsLine([])).toBe('');
    expect(formatRenderSectionMsLine([['a', 0]])).toBe('');
  });
});

describe('formatLanePulseLine(札の自己検査を状態速報に出す)', () => {
  it('観測が無ければ行を出さない(未測定を緑に見せない)', () => {
    expect(formatLanePulseLine(null)).toBe('');
    expect(formatLanePulseLine({ observes: 0, staleNow: 0, staleMax: 0 })).toBe('');
  });

  it('観測があれば、いまの人数とこれまでの最大を出す', () => {
    expect(formatLanePulseLine({ observes: 12, staleNow: 0, staleMax: 0 })).toBe('札の検査: 発言していない人に札 0人(これまでの最大 0人)');
    expect(formatLanePulseLine({ observes: 3, staleNow: 40, staleMax: 40 })).toBe('札の検査: 発言していない人に札 40人(これまでの最大 40人)');
  });

  it('観測回数が増えても文は変わらない(送り直しを増やさない)', () => {
    expect(formatLanePulseLine({ observes: 5, staleNow: 0, staleMax: 2 })).toBe(formatLanePulseLine({ observes: 900, staleNow: 0, staleMax: 2 }));
  });
});
