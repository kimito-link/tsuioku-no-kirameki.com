// marketingReportReadability.test.js — マーケHTML(暖色)の文字が読める濃さか(v0.1.2315)。
//   2026-12-01 りんくさん「視認性がわるいですレポート」: 「登録・応援してくれた人の流れ」「スーパーチャットとメンバーの時刻」の
//   本文が、暗い地のときの薄い灰色(#cbd5e1)のまま暖色の地に乗ってほとんど読めなかった。KPI の大きい数字に（時刻）（概数）が詰まっていた。
//   決まり: 暖色の地(#fffdf9 / #fff7ec / #fff4e4)の上の文字は、本文 4.5:1 以上(WCAG AA)。KPI の大きい数字は数字だけ。
import { describe, expect, it } from 'vitest';
import { OPERATOR_REPORT_CSS } from './marketingOperatorReportHtml.js';
import { splitKpiText, orderKpiCards, isEmptyKpiValue, kpiCardHtml } from './kpiValueSplit.js';
import { followerKpiTexts } from './platform/followerCountSample.js';

/** @param {string} hex */
function luminance(hex) {
  const h = hex.replace('#', '');
  const full = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16) / 255);
  const f = (/** @type {number} */ v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}
/** @param {string} a @param {string} b */
function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

const WARM_BACKGROUNDS = ['#fffdf9', '#fff7ec', '#fff4e4'];

/** 暖色の地に直接乗る(自分で地を持たない)規則の文字色 */
function warmTextRules() {
  /** @type {{ selector: string, color: string }[]} */
  const out = [];
  for (const m of OPERATOR_REPORT_CSS.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const selector = m[1].trim();
    const body = m[2];
    const color = body.match(/(?:^|;)\s*color:\s*(#[0-9a-fA-F]{3,6})/);
    if (!color) continue;
    if (/background(?:-color)?:/.test(body)) continue; // 自分の地を持つチップ・ボタンは下で個別に見る
    if (/:hover|is-on|thumb-grid__label|\.mkt-sg /.test(selector)) continue; // 暗い地の中の規則・押した時だけの色
    out.push({ selector, color: color[1] });
  }
  return out;
}

describe('マーケHTML(暖色)の文字の濃さ', () => {
  it('暖色の地に乗る文字色はすべて 4.5:1 以上', () => {
    const rules = warmTextRules();
    expect(rules.length).toBeGreaterThan(20);
    const weak = [];
    for (const r of rules) {
      for (const bg of WARM_BACKGROUNDS) {
        const c = contrast(r.color, bg);
        if (c < 4.5) weak.push(`${r.selector} ${r.color} on ${bg} = ${c.toFixed(2)}`);
      }
    }
    expect(weak).toEqual([]);
  });

  it('自分の地を持つチップ・ボタンも 4.5:1 以上', () => {
    const weak = [];
    for (const m of OPERATOR_REPORT_CSS.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
      const body = m[2];
      const color = body.match(/(?:^|;)\s*color:\s*(#[0-9a-fA-F]{3,6})/);
      const bg = body.match(/background(?:-color)?:\s*(#[0-9a-fA-F]{3,6})(?:;|$)/);
      if (!color || !bg) continue;
      const c = contrast(color[1], bg[1]);
      if (c < 4.5) weak.push(`${m[1].trim()} ${color[1]} on ${bg[1]} = ${c.toFixed(2)}`);
    }
    expect(weak).toEqual([]);
  });

  it('りんくさんの画面で読めなかった本文(応援の流れ・山の時刻のリスト)に、暖色の濃い文字色がある', () => {
    expect(OPERATOR_REPORT_CSS).toMatch(/\.mkt-shell--warm \.mkt-mini-stats li[^{]*\{color:#4a3b34\}/);
    expect(OPERATOR_REPORT_CSS).not.toMatch(/color:#9c8678/);
  });
});

describe('KPI の大きい数字は数字だけ', () => {
  it('末尾の（時刻）（概数）を下の小さい行へ分ける', () => {
    expect(splitKpiText('220万人（10:41）（概数）')).toEqual({ value: '220万人', sub: '10:41・概数' });
    expect(splitKpiText('—（概数）')).toEqual({ value: '—', sub: '概数' });
    expect(splitKpiText('約¥2,493')).toEqual({ value: '約¥2,493', sub: '' });
    expect(splitKpiText('推定（途中）値')).toEqual({ value: '推定（途中）値', sub: '' });
    // ギフトの内訳のような一覧は、かっこも中身なので分けない
    expect(splitKpiText('バラ ×30（30 コイン）')).toEqual({ value: 'バラ ×30（30 コイン）', sub: '' });
    expect(splitKpiText('ハート ×5（50pt）、バラ ×3（3pt）').sub).toBe('');
  });

  it('値の無いカードは後ろへ。ほかの順番は変えない', () => {
    const cards = [{ value: '—' }, { value: '12人' }, { value: '未取得' }, { value: '420' }];
    expect(orderKpiCards(cards).map((c) => c.value)).toEqual(['12人', '420', '—', '未取得']);
    expect(isEmptyKpiValue('確認できず')).toBe(true);
    expect(isEmptyKpiValue('0')).toBe(false);
  });

  it('カードの HTML は 数字 → 見出し → 但し書き の順', () => {
    const html = kpiCardHtml({ value: '220万人', label: 'チャンネル登録者数', sub: '10:41 時点・概数', icon: '👤' }, (s) => s);
    expect(html).toBe('<div class="mkt-kpi"><span class="mkt-kpi__icon">👤</span><span class="mkt-kpi__val">220万人</span><span class="mkt-kpi__label">チャンネル登録者数</span><span class="mkt-kpi__sub">10:41 時点・概数</span></div>');
    expect(kpiCardHtml({ value: '—', label: 'x' }, (s) => s)).toContain('mkt-kpi--empty');
  });

  it('YouTube の概数の登録者数: 数字は「220万人」だけ、時刻と概数は但し書き', () => {
    const T = Date.parse('2026-11-30T01:00:00.000Z');
    const texts = followerKpiTexts({
      start: { count: 2200000, at: T, text: '220万人' },
      end: { count: 2200000, at: T + 41 * 60000, text: '220万人' },
      delta: null, rounded: true, source: 'rounded', noun: 'チャンネル登録者', windows: [],
    });
    expect(texts.countValue).toBe('220万人');
    expect(texts.countNote).toMatch(/^\d{1,2}:\d{2} 時点・概数$/);
    expect(texts.gainedValue).toBe('—');
    expect(texts.gainedNote).toBe('概数のため増減は出していません');
  });
});
