/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  insertTextIntoSlateEditable,
  slateEditableLooksAccepted,
  slatePlaceholderIsVisible,
} from './slateEditableInsert.js';

function mountEditor({ text = '' } = {}) {
  const el = document.createElement('div');
  el.setAttribute('contenteditable', 'true');
  if (text) el.appendChild(document.createTextNode(text));
  document.body.appendChild(el);
  return el;
}

function makePlaceholder(attrs = {}) {
  const ph = document.createElement('span');
  ph.setAttribute('data-slate-placeholder', 'true');
  ph.textContent = 'placeholder';
  for (const [name, value] of Object.entries(attrs)) {
    if (name === 'hidden') ph.setAttribute('hidden', '');
    else ph.setAttribute(name, value);
  }
  return ph;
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

describe('slatePlaceholderIsVisible edge cases', () => {
  it('el が null / undefined / 非要素なら false', () => {
    expect(slatePlaceholderIsVisible(null)).toBe(false);
    expect(slatePlaceholderIsVisible(undefined)).toBe(false);
    expect(slatePlaceholderIsVisible('hello')).toBe(false);
    expect(slatePlaceholderIsVisible(42)).toBe(false);
    expect(slatePlaceholderIsVisible({})).toBe(false);
    expect(slatePlaceholderIsVisible({ querySelectorAll: 'not-a-function' })).toBe(false);
  });

  it('プレースホルダが contenteditable の中ではなく親要素配下の兄弟なら true', () => {
    const wrapper = document.createElement('div');
    const el = document.createElement('div');
    el.setAttribute('contenteditable', 'true');
    wrapper.appendChild(el);
    wrapper.appendChild(makePlaceholder());
    document.body.appendChild(wrapper);

    expect(el.querySelector('[data-slate-placeholder]')).toBeNull();
    expect(slatePlaceholderIsVisible(el)).toBe(true);
  });

  it('プレースホルダに hidden 属性があると false', () => {
    const el = mountEditor();
    el.appendChild(makePlaceholder({ hidden: true }));
    expect(slatePlaceholderIsVisible(el)).toBe(false);
  });

  it('プレースホルダの style が display:none だと false', () => {
    const el = mountEditor();
    el.appendChild(makePlaceholder({ style: 'display:none' }));
    expect(slatePlaceholderIsVisible(el)).toBe(false);
  });

  it('プレースホルダの style が visibility:hidden だと false', () => {
    const el = mountEditor();
    el.appendChild(makePlaceholder({ style: 'visibility:hidden' }));
    expect(slatePlaceholderIsVisible(el)).toBe(false);
  });

  it('プレースホルダ要素が無ければ false', () => {
    const el = mountEditor({ text: 'hello' });
    expect(slatePlaceholderIsVisible(el)).toBe(false);
  });
});

describe('slateEditableLooksAccepted edge cases', () => {
  it('el が null なら false', () => {
    expect(slateEditableLooksAccepted(null, 'hello')).toBe(false);
    expect(slateEditableLooksAccepted(undefined, 'hello')).toBe(false);
  });

  it('見えているプレースホルダがあると、textContent に want が含まれていても false', () => {
    const el = mountEditor({ text: 'hello' });
    el.appendChild(makePlaceholder());
    expect(el.textContent).toContain('hello');
    expect(slatePlaceholderIsVisible(el)).toBe(true);
    expect(slateEditableLooksAccepted(el, 'hello')).toBe(false);
  });

  it('textContent が U+200B ゼロ幅スペースだけなら false', () => {
    const el = mountEditor();
    el.appendChild(document.createTextNode('\u200B\u200B\u200B'));
    expect(slateEditableLooksAccepted(el, 'hello')).toBe(false);
  });

  it('プレースホルダが無く raw が want と trim 後に一致すれば true', () => {
    const el = mountEditor({ text: '  hello  ' });
    expect(slateEditableLooksAccepted(el, 'hello')).toBe(true);
    expect(slateEditableLooksAccepted(el, '  hello  ')).toBe(true);
  });

  it('raw が want を含めば true (raw "hello world", want "hello")', () => {
    const el = mountEditor({ text: 'hello world' });
    expect(slateEditableLooksAccepted(el, 'hello')).toBe(true);
  });

  it('want が空 / 空白のみなら、raw があっても false', () => {
    const el = mountEditor({ text: 'hello' });
    expect(slateEditableLooksAccepted(el, '')).toBe(false);
    expect(slateEditableLooksAccepted(el, '   ')).toBe(false);
    expect(slateEditableLooksAccepted(el, null)).toBe(false);
    expect(slateEditableLooksAccepted(el, undefined)).toBe(false);
  });
});

describe('insertTextIntoSlateEditable edge cases', () => {
  it('el が null / undefined なら throw せず { ok: false, reason: "empty" }', () => {
    let resNull;
    let resUndefined;
    expect(() => {
      resNull = insertTextIntoSlateEditable(null, 'hello');
    }).not.toThrow();
    expect(() => {
      resUndefined = insertTextIntoSlateEditable(undefined, 'hello');
    }).not.toThrow();
    expect(resNull).toEqual({ ok: false, reason: 'empty' });
    expect(resUndefined).toEqual({ ok: false, reason: 'empty' });
  });

  it('text が null / undefined なら empty で、execCommand を呼ばない', () => {
    const el = mountEditor();
    const exec = stubExecCommand(() => true);
    expect(insertTextIntoSlateEditable(el, null)).toEqual({ ok: false, reason: 'empty' });
    expect(insertTextIntoSlateEditable(el, undefined)).toEqual({ ok: false, reason: 'empty' });
    expect(exec).not.toHaveBeenCalled();
  });

  it('text が空白のみなら early return せず、最終的に value-not-set になる', () => {
    const el = mountEditor();
    // execCommand は何もしない決定的なスタブにする
    stubExecCommand(() => true);
    expect(insertTextIntoSlateEditable(el, '   ')).toEqual({
      ok: false,
      reason: 'value-not-set',
    });
  });
});
