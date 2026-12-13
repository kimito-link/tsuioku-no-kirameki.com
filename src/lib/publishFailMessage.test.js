import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { publishFailMessage } from './publishFailMessage.js';

describe('publishFailMessage: WEB公開の失敗を、次にすることが分かる日本語で出す', () => {
  it('通信そのものが失敗したら、ネットを確かめてもう一度押すよう言う（英語を出さない）', () => {
    const m = publishFailMessage(null);
    expect(m).toContain('ネットにつながっているか');
    expect(m).toContain('「🌐 このURLをWEBでも公開する」');
    expect(m).not.toMatch(/Failed|fetch|Error|通信エラー/);
  });
  it('401 は診断ページを開き直すよう言う', () => {
    expect(publishFailMessage(401)).toContain('状態速報ページ(診断)を一度開き直して');
  });
  it('429 は数分待つよう言う', () => {
    expect(publishFailMessage(429)).toContain('数分待って');
  });
  it('ほかの番号は番号を残しつつ、少し待ってもう一度押すよう言う', () => {
    const m = publishFailMessage(500);
    expect(m).toContain('（500）');
    expect(m).toContain('少し待ってから');
    expect(m).not.toContain('HTTP');
  });
  it('拡張の公開ボタンがこの一文を使い、英語の err.message を画面に出さない', () => {
    const src = readFileSync(new URL('../extension/live-view-entry.js', import.meta.url), 'utf8');
    expect(src).toContain('showError(publishFailMessage(res.status))');
    expect(src).toContain('showError(publishFailMessage(null))');
    expect(src).not.toMatch(/showError\('通信エラー: '/);
    expect(src).not.toMatch(/showError\(`送信失敗 \(HTTP/);
  });
});
