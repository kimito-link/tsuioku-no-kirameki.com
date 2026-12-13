// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeAll, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const html = readFileSync(path.join(root, 'app/supporter.html'), 'utf8');
const body = html.slice(html.indexOf('<body'), html.indexOf('</body>'));

// 支払い直後のサポーターのページ: 「コードをコピー」が写せなかったときも何も言わず、
// 写せたときは「コピーしました」のまま戻らなかった。確認中・エラーの文言もコードとしてコピーしていた。
describe('サポーターのコードのコピー', () => {
  let resolveClaim = (_v) => {};
  beforeAll(async () => {
    vi.useFakeTimers();
    document.body.innerHTML = body.replace(/^<body[^>]*>/, '').replace(/<script[\s\S]*?<\/script>/g, '');
    history.replaceState({}, '', '/app/supporter.html?session_id=cs_test_1');
    globalThis.fetch = vi.fn(() => new Promise((r) => { resolveClaim = r; }));
    await import('../../app/supporter.js');
  });
  afterEach(() => { vi.advanceTimersByTime(3000); });

  it('確認中の文言はコピーしない', () => {
    const write = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: write } });
    document.getElementById('copyBtn').click();
    expect(write).not.toHaveBeenCalled();
    expect(document.getElementById('copyBtn').textContent).toBe('まだコードがありません');
  });

  it('クリップボードが使えないときは別の方法で写し、結果を出してボタンを元に戻す', async () => {
    resolveClaim({ status: 200, json: () => Promise.resolve({ code: 'KIRA-1234' }) });
    await vi.waitFor(() => expect(document.getElementById('code').textContent).toBe('KIRA-1234'));
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('denied')) } });
    const exec = vi.fn(() => true);
    document.execCommand = exec;
    document.getElementById('copyBtn').click();
    await vi.waitFor(() => expect(document.getElementById('copyBtn').textContent).toBe('コピーしました'));
    expect(exec).toHaveBeenCalledWith('copy');
    vi.advanceTimersByTime(3000);
    expect(document.getElementById('copyBtn').textContent).toBe('コードをコピー');
  });

  it('どちらでも写せないときは「コピーできませんでした」と出す', async () => {
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: undefined });
    document.execCommand = vi.fn(() => false);
    document.getElementById('copyBtn').click();
    expect(document.getElementById('copyBtn').textContent).toContain('コピーできませんでした');
  });
});
