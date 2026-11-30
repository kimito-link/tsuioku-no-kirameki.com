/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  insertTextIntoSlateEditable,
  slateEditableLooksAccepted,
  slatePlaceholderIsVisible,
} from './slateEditableInsert.js';

function mountEditor({ placeholder = true, text = '' } = {}) {
  const el = document.createElement('div');
  el.setAttribute('contenteditable', 'true');
  if (text) el.appendChild(document.createTextNode(text));
  if (placeholder) {
    const ph = document.createElement('span');
    ph.setAttribute('data-slate-placeholder', 'true');
    ph.textContent = 'メッセージを送信';
    el.appendChild(ph);
  }
  document.body.appendChild(el);
  return el;
}

function removePlaceholder(el) {
  for (const n of [...el.querySelectorAll('[data-slate-placeholder]')]) n.remove();
}

/** @param {(cmd: string, ui?: boolean, value?: string) => boolean} impl */
function stubExecCommand(impl) {
  const fn = vi.fn(impl);
  document.execCommand = fn;
  return fn;
}


afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('slateEditableInsert', () => {
  it('execCommand がプレースホルダを消して文字を入れたら、paste に進まず成功する', () => {
    const el = mountEditor();
    stubExecCommand((cmd, _ui, value) => {
      if (cmd === 'insertText') {
        removePlaceholder(el);
        el.appendChild(document.createTextNode(String(value || '')));
      }
      if (cmd === 'delete' || cmd === 'selectAll') return true;
      return true;
    });
    const paste = vi.fn();
    el.addEventListener('paste', paste);

    const res = insertTextIntoSlateEditable(el, 'メモは大事だよ');
    expect(res).toEqual({ ok: true, via: 'execCommand' });
    expect(paste).not.toHaveBeenCalled();
    expect(slatePlaceholderIsVisible(el)).toBe(false);
    expect(slateEditableLooksAccepted(el, 'メモは大事だよ')).toBe(true);
  });

  it('DOM に文字が入ってもプレースホルダが残るときは paste にフォールバックする', () => {
    const el = mountEditor();
    stubExecCommand((cmd, _ui, value) => {
      if (cmd === 'insertText') {
        // 見た目だけ入る(プレースホルダは残す)=実機の失敗モード
        el.insertBefore(document.createTextNode(String(value || '')), el.firstChild);
      }
      return true;
    });
    el.addEventListener('paste', (ev) => {
      const text = ev.clipboardData && ev.clipboardData.getData('text/plain');
      if (!text) return;
      removePlaceholder(el);
      el.textContent = '';
      el.appendChild(document.createTextNode(text));
    });

    const res = insertTextIntoSlateEditable(el, 'メモは大事だよ');
    expect(res).toEqual({ ok: true, via: 'paste' });
    expect(slatePlaceholderIsVisible(el)).toBe(false);
    expect(slateEditableLooksAccepted(el, 'メモは大事だよ')).toBe(true);
  });

  it('どちらでもプレースホルダが残るときは送信せず value-not-set を返す', () => {
    const el = mountEditor();
    stubExecCommand((cmd, _ui, value) => {
      if (cmd === 'insertText') {
        el.insertBefore(document.createTextNode(String(value || '')), el.firstChild);
      }
      return true;
    });
    const before = el.innerHTML;
    const res = insertTextIntoSlateEditable(el, 'メモは大事だよ');
    expect(res).toEqual({ ok: false, reason: 'value-not-set' });
    expect(slatePlaceholderIsVisible(el)).toBe(true);
    expect(slateEditableLooksAccepted(el, 'メモは大事だよ')).toBe(false);
    expect(el.innerHTML).toContain('data-slate-placeholder');
    // ヘルパーは textContent を直接代入しない(プレースホルダ要素が残っている)
    expect(el.querySelector('[data-slate-placeholder]')).toBeTruthy();
    expect(before.includes('data-slate-placeholder')).toBe(true);
  });

  it('空文字は empty で、入力欄を触らない', () => {
    const el = mountEditor();
    const exec = stubExecCommand(() => true);
    expect(insertTextIntoSlateEditable(el, '')).toEqual({ ok: false, reason: 'empty' });
    expect(exec).not.toHaveBeenCalled();
    expect(slatePlaceholderIsVisible(el)).toBe(true);
  });
});
