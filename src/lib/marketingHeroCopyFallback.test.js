// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { buildMarketingDashboardHtml } from './marketingChartsHtml.js';
import { aggregateMarketingReport } from './marketingAggregate.js';

function report() {
  const base = Date.now() - 3_600_000;
  const comments = [];
  for (let i = 0; i < 30; i++) {
    comments.push({ id: `c${i}`, liveId: 'lv1', commentNo: String(i + 1), text: `hello ${i}`, userId: `u${i % 5}`, nickname: '', avatarUrl: '', capturedAt: base + i * 60_000, vpos: i * 100, is184: false, selfPosted: false });
  }
  return aggregateMarketingReport(comments, 'lv1');
}

/** 一言まとめのコピーボタンの script を取り出して、今の document で動かす */
function runHeroCopyScript() {
  const html = buildMarketingDashboardHtml(report(), {});
  const i = html.indexOf("getElementById('mkt-hero-copy-btn')");
  expect(i).toBeGreaterThan(0);
  const start = html.lastIndexOf('<script>', i) + '<script>'.length;
  const end = html.indexOf('</script>', i);
  document.body.innerHTML = '<button id="mkt-hero-copy-btn">📋 一言まとめをコピー</button>';
  new Function(html.slice(start, end))();
  return /** @type {HTMLButtonElement} */ (document.getElementById('mkt-hero-copy-btn'));
}

// 分析レポートの「📋 一言まとめをコピー」は writeText が失敗すると何も起きず(予備のコピーもせず表示も変わらず)、
// 押しても反応が無いように見えていた。
describe('分析レポートの一言まとめのコピーは writeText が失敗しても予備のコピーに進む', () => {
  it('writeText が Promise で失敗したら execCommand で写し、「コピーしました」と出す', async () => {
    const calls = [];
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } });
    document.execCommand = (cmd) => { calls.push(cmd); return true; };
    const btn = runHeroCopyScript();
    btn.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(calls).toEqual(['copy']);
    expect(btn.textContent).toBe('✅ コピーしました');
  });

  it('どちらも失敗したら「コピーできませんでした」と出す', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } });
    document.execCommand = () => false;
    const btn = runHeroCopyScript();
    btn.click();
    await new Promise((r) => setTimeout(r, 0));
    expect(btn.textContent).toBe('コピーできませんでした');
  });
});
