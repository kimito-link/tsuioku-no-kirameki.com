// @vitest-environment happy-dom
// 横の欄の動画の会場は、記録の箱から戻した行を描く。絵文字の名前と絵の対応は、文字を描く前に渡す(2026-12-28 会社PC)
import { afterEach, expect, it } from 'vitest';
import { paintViewerBehaviorBoardEl } from './viewerBehaviorBoardPaint.js';

const g = /** @type {any} */ (globalThis);
afterEach(() => { delete g.__nlNoteVideoEmotes; document.body.innerHTML = ''; });

it('絵文字の対応は、本文を描く前に、その動画の鍵で渡す', () => {
  const emotes = [{ name: 'face-red-heart-shape', url: 'https://lh3.googleusercontent.com/x=w72' }];
  /** @type {any[]} */
  const calls = [];
  g.__nlNoteVideoEmotes = (/** @type {string} */ key, /** @type {any} */ list) => calls.push([key, list, document.documentElement.textContent?.includes('泣いた')]);
  paintViewerBehaviorBoardEl({ document, html: '<section><p>泣いた</p></section>', videoKey: 'kKl0E22tU78', mountParent: document.body, board: { contentKind: 'video', rows: [], emotes } });
  expect(document.documentElement.textContent).toContain('泣いた');
  expect(calls).toEqual([['kKl0E22tU78', emotes, false]]);
});
