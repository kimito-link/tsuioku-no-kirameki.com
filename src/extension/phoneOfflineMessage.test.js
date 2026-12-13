// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const flush = () => new Promise((r) => setTimeout(r, 0));

// スマホで電波が無いまま開くと「通信エラー: Failed to fetch」と英語がそのまま出て、何をすればいいか分からなかった。
describe('スマホで最初の取得が通信で失敗したとき、日本語で待てば戻ると伝える', () => {
  it('状態速報(app/index.html)は英語を出さず、取り直す旨を出す', async () => {
    history.replaceState({}, '', '/?v=tok');
    document.body.innerHTML =
      '<span id="metaLastUpdate">最終更新 —</span><pre id="overviewBody">読み込み中...</pre><div id="livesBody">読み込み中...</div>';
    globalThis.fetch = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
    await import('../../app/app.js');
    await flush();
    const text = document.getElementById('overviewBody').textContent;
    expect(text).toMatch(/通信できませんでした/);
    expect(text).toMatch(/自動で取り直します/);
    expect(text).not.toMatch(/Failed to fetch/);
  });

  it('応援ライブビュー(app/live-view.js)も同じ文言で、エラーの英語を出さない', () => {
    const src = readFileSync(path.join(root, 'app/live-view.js'), 'utf8');
    expect(src).toContain("showError('通信できませんでした。電波のよい所で少し待つと、自動で取り直します。')");
    expect(src).not.toContain("showError('通信エラー: '");
  });
});
