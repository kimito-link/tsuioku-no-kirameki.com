import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { marketingExportErrorText } from './marketingExportErrorText.js';

describe('marketingExportErrorText: 分析レポートの失敗を、次にすることが先に分かる文で出す', () => {
  it('予期しない失敗は「もう一度実行」を案内し、英語の理由は後ろの括弧に回す', () => {
    const r = marketingExportErrorText('Cannot read properties of undefined');
    expect(r.retry).toBe(true);
    expect(r.text.startsWith('分析の途中で止まりました。')).toBe(true);
    expect(r.text).toContain('「もう一度実行」を押すとやり直せます。');
    expect(r.text).toContain('（くわしい理由: Cannot read properties of undefined）');
    expect(r.text.startsWith('エラー:')).toBe(false);
  });
  it('時間切れは「タイムアウト」と言わず、時間がかかりすぎたと言ってやり直しを案内する', () => {
    const r = marketingExportErrorText('marketing_storage_timeout');
    expect(r.retry).toBe(true);
    expect(r.text).toContain('時間がかかりすぎて止まりました');
    expect(r.text).not.toContain('タイムアウト');
  });
  it('拡張が更新されたときは、やり直しボタンを出さずにタブを開き直すよう言う', () => {
    const r = marketingExportErrorText('Extension context invalidated.');
    expect(r.retry).toBe(false);
    expect(r.text).toContain('拡張のポップアップから開き直してください');
  });
  it('分析レポートのタブがこの一文を使う', () => {
    const src = readFileSync(new URL('../extension/marketing-export-entry.js', import.meta.url), 'utf8');
    expect(src).toContain('const shown = marketingExportErrorText(msg);');
    expect(src).toContain('showErrorStage(shown.text, shown.retry);');
    expect(src).not.toContain('showErrorStage(`エラー: ${msg}`, true);');
  });
});
