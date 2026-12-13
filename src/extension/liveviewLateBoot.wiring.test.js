import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const src = readFileSync(path.join(root, 'app/live-view.js'), 'utf8');

// 応援ライブビュー(スマホ): 開いたときにまだデータが無い・電波が無いと最初の起動が失敗する。
// その後の取り直しで鏡が届いても画面を起動しておらず、放送を見ていない鏡だと読み込みの幕のまま止まっていた。
describe('ライブビューは最初の取得が失敗しても、あとで届いたら画面を起動する', () => {
  it('取り直し(refresh)は、まだ起動していなければ起動の道へ回す', () => {
    const body = src.slice(src.indexOf('async function refresh(token) {'));
    const head = body.slice(0, body.indexOf('const jsonBlob = await fetchSnapshot(token);'));
    expect(head).toContain('if (!_bootStarted) return bootWithSnapshot(token);');
  });

  it('起動の道は、起動済みの印を await より前に立てる(取り直しと重なっても二重に起動しない)', () => {
    const body = src.slice(src.indexOf('async function bootWithSnapshot(token) {'));
    const block = body.slice(0, body.indexOf("await import('../src/extension/popup-entry.js');"));
    expect(block).toMatch(/if \(!_bootStarted\) \{\s*_bootStarted = true;/);
  });
});
