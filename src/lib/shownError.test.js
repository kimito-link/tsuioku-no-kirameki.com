import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { ShownError, shownErrorMessage } from './shownError.js';

// 応援ランキング(/live): 電波が無いと「Failed to fetch」(Safari は「Load failed」)と英語がそのまま出ていた。
describe('画面に出すエラーの文言', () => {
  it('こちらで書いた文言はそのまま、通信の失敗などは日本語の案内に置きかえる', () => {
    expect(shownErrorMessage(new ShownError('まだ集計されていません。'), '読み込めませんでした。')).toBe('まだ集計されていません。');
    expect(shownErrorMessage(new TypeError('Failed to fetch'), '読み込めませんでした。')).toBe('読み込めませんでした。');
    expect(shownErrorMessage(new TypeError('Load failed'), '読み込めませんでした。')).toBe('読み込めませんでした。');
    expect(shownErrorMessage('x', '読み込めませんでした。')).toBe('読み込めませんでした。');
  });

  it('★配線: 応援ランキングは英語のエラーを画面に出さない', () => {
    const entry = readFileSync(new URL('../extension/live-ranking-entry.js', import.meta.url), 'utf8');
    expect(entry).not.toMatch(/String\(e && e\.message \? e\.message : e\)/);
    expect(entry).toContain('.catch((e) => showState(shownErrorMessage(e, OFFLINE_MSG)))');
    expect(entry).not.toMatch(/throw new Error\(/);
  });
});
