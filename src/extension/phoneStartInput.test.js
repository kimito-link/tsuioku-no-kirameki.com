// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PHONE_START_LINK_KEY } from '../lib/phoneStartLink.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const html = readFileSync(path.join(root, 'app/phone.html'), 'utf8');
const body = html.slice(html.indexOf('<body'), html.indexOf('</body>'));

// スマホの開始画面(/phone): (1)日本語入力の変換を確定する Enter で「開けません」になっていた。
// (2)前回のリンクを 1.5 秒後に自動で開くため、入力欄に別のリンクを打っている途中・貼り付けの許可待ちの間に前のページへ飛んでいた。
describe('スマホの開始画面の入力欄', () => {
  const assign = vi.fn();
  beforeAll(async () => {
    vi.useFakeTimers();
    localStorage.setItem(PHONE_START_LINK_KEY, '/live-view?v=abcdefabcdefabcdef');
    document.body.innerHTML = body.replace(/^<body[^>]*>/, '');
    Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, search: '', assign } });
    await import('../../app/phone.js');
  });

  it('入力欄に触れたら前回のリンクを自動で開かない', () => {
    expect(document.getElementById('resumeCard').hidden).toBe(false);
    document.getElementById('linkInput').dispatchEvent(new Event('focus'));
    vi.advanceTimersByTime(3000);
    expect(assign).not.toHaveBeenCalled();
  });

  it('変換確定の Enter では開かず、ふつうの Enter で開こうとする', () => {
    const input = /** @type {HTMLInputElement} */ (document.getElementById('linkInput'));
    const msg = document.getElementById('linkMsg');
    input.value = 'らいぶ';
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', isComposing: true }));
    expect(msg.textContent).toBe('');
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(msg.textContent).toMatch(/このリンクは開けません/);
  });

  it('空のまま「開く」や、何もコピーしていない「貼り付け」では、リンクが悪いとは言わない', async () => {
    const input = /** @type {HTMLInputElement} */ (document.getElementById('linkInput'));
    const msg = document.getElementById('linkMsg');
    input.value = '  ';
    document.getElementById('openBtn').click();
    expect(msg.textContent).toMatch(/貼ってから「開く」/);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: () => Promise.resolve('') } });
    document.getElementById('pasteBtn').click();
    await vi.waitFor(() => expect(msg.textContent).toMatch(/コピーされたリンクがありません/));
    expect(msg.textContent).not.toMatch(/開けません/);
    expect(assign).not.toHaveBeenCalled();
  });
});
