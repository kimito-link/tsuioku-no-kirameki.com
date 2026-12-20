// @vitest-environment happy-dom
import { describe, expect, it } from 'vitest';
import { wireComposeQuickSheet } from './composeQuickSheet.js';

function setup() {
  document.body.innerHTML = `
    <section class="nl-comment-compose--primary">
      <div class="nl-comment-compose__field"><textarea id="commentInput"></textarea></div>
      <div id="commentKindnessPopover" hidden></div>
      <div class="nl-compose-send-row"><button id="postCommentBtn">送信</button></div>
      <p id="exportToolbarHint"></p>
    </section>
    <button id="composeQuickOpenBtn"></button>
    <dialog id="composeQuickSheet">
      <button id="composeQuickCloseBtn"></button>
      <div id="composeQuickBody"></div>
    </dialog>`;
  const sheet = /** @type {HTMLDialogElement} */ (document.getElementById('composeQuickSheet'));
  // jsdom の dialog は show/close を持たないので最小限だけ足す
  sheet.show = function () { this.setAttribute('open', ''); };
  sheet.close = function () { this.removeAttribute('open'); this.dispatchEvent(new Event('close')); };
  Object.defineProperty(sheet, 'open', { get() { return this.hasAttribute('open'); } });
  wireComposeQuickSheet(document);
  return sheet;
}

describe('composeQuickSheet', () => {
  it('鉛筆で送信欄の中身を下の欄へ移し、本文にカーソルを置く', () => {
    const sheet = setup();
    document.getElementById('composeQuickOpenBtn').click();
    expect(sheet.open).toBe(true);
    expect(document.querySelector('#composeQuickBody #commentInput')).not.toBeNull();
    expect(document.querySelector('#composeQuickBody #postCommentBtn')).not.toBeNull();
    expect(document.activeElement?.id).toBe('commentInput');
    expect(document.getElementById('composeQuickOpenBtn').hidden).toBe(true);
  });

  it('Esc で閉じると元の場所・元の順に戻る', () => {
    const sheet = setup();
    document.getElementById('composeQuickOpenBtn').click();
    document.getElementById('commentInput').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(sheet.open).toBe(false);
    const order = [...document.querySelector('section').children].map((e) => e.id || e.className);
    expect(order).toEqual(['nl-comment-compose__field', 'commentKindnessPopover', 'nl-compose-send-row', 'exportToolbarHint']);
    expect(document.getElementById('composeQuickOpenBtn').hidden).toBe(false);
  });

  it('日本語の変換中の Esc では閉じない', () => {
    const sheet = setup();
    document.getElementById('composeQuickOpenBtn').click();
    document.getElementById('commentInput').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', isComposing: true, bubbles: true }));
    expect(sheet.open).toBe(true);
  });
});
