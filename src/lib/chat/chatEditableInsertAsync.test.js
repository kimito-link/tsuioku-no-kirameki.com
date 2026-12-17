/** @vitest-environment happy-dom */
// 2026-12-17 りんく実機(Kick): 会場から送ると、ときどき「公式の入力欄に文字を入れられませんでした」。
//   Kick の欄(Lexical)は execCommand の直後はまだ空で、次のタスクで文字が反映される。それを待ってから判断する。
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  chatEditableHasExactText,
  findUsableChatInput,
  insertTextIntoChatEditableAsync,
  waitForUsableChatInput,
} from './slateEditableInsert.js';

const nap = () => Promise.resolve();

function mountEditable() {
  const el = document.createElement('div');
  el.setAttribute('contenteditable', 'true');
  document.body.appendChild(el);
  return el;
}

afterEach(() => {
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('insertTextIntoChatEditableAsync', () => {
  it('Lexical のように文字が1拍遅れて入る欄でも、待ってから成功にする(paste を重ねない)', async () => {
    const el = mountEditable();
    /** @type {Array<() => void>} */
    const pending = [];
    document.execCommand = vi.fn((cmd, _ui, value) => {
      if (cmd === 'insertText') pending.push(() => { el.textContent = String(value); });
      return true;
    });
    const paste = vi.fn();
    el.addEventListener('paste', paste);
    let ticks = 0;
    const sleep = async () => {
      ticks += 1;
      while (pending.length) pending.shift()();
    };
    const res = await insertTextIntoChatEditableAsync(el, 'こんにちは', { sleep });
    expect(res).toEqual({ ok: true, via: 'execCommand' });
    expect(el.textContent).toBe('こんにちは');
    expect(paste).not.toHaveBeenCalled();
    expect(ticks).toBeGreaterThan(0);
  });

  it('文が重なって入ったら成功にせず、消してから次の入れ方で1回分だけ入れる', async () => {
    const el = mountEditable();
    document.execCommand = vi.fn((cmd, _ui, value) => {
      if (cmd === 'insertText') el.textContent = String(value) + String(value);
      if (cmd === 'delete') el.textContent = '';
      return true;
    });
    el.addEventListener('paste', (ev) => {
      el.textContent = /** @type {ClipboardEvent} */ (ev).clipboardData?.getData('text/plain') || '';
    });
    const res = await insertTextIntoChatEditableAsync(el, 'abc', { sleep: nap, waitMs: 60, stepMs: 30 });
    expect(res).toEqual({ ok: true, via: 'paste' });
    expect(el.textContent).toBe('abc');
  });

  it('どの入れ方でも入らなければ value-not-set を返し、欄に半端な文を残さない', async () => {
    const el = mountEditable();
    document.execCommand = vi.fn((cmd) => {
      if (cmd === 'insertText') el.textContent = 'ab';
      if (cmd === 'delete') el.textContent = '';
      return true;
    });
    const res = await insertTextIntoChatEditableAsync(el, 'abc', { sleep: nap, waitMs: 60, stepMs: 30 });
    expect(res).toEqual({ ok: false, reason: 'value-not-set' });
    expect(el.textContent).toBe('');
  });

  it('textarea は value を入れて確かめる(React の値の口を通す)', async () => {
    const ta = document.createElement('textarea');
    document.body.appendChild(ta);
    const input = vi.fn();
    ta.addEventListener('input', input);
    const res = await insertTextIntoChatEditableAsync(ta, 'やあ', { sleep: nap });
    expect(res).toEqual({ ok: true, via: 'value' });
    expect(ta.value).toBe('やあ');
    expect(input).toHaveBeenCalled();
  });

  it('隠れた欄には入れず input-hidden を返す(allowHidden なら入れてみる)', async () => {
    const ta = document.createElement('textarea');
    ta.style.display = 'none';
    document.body.appendChild(ta);
    expect(await insertTextIntoChatEditableAsync(ta, 'x', { sleep: nap })).toEqual({ ok: false, reason: 'input-hidden' });
    expect(await insertTextIntoChatEditableAsync(ta, 'x', { sleep: nap, allowHidden: true })).toEqual({ ok: true, via: 'value' });
  });

  it('空の文・欄なしは empty', async () => {
    expect(await insertTextIntoChatEditableAsync(null, 'x')).toEqual({ ok: false, reason: 'empty' });
    expect(await insertTextIntoChatEditableAsync(mountEditable(), '  ')).toEqual({ ok: false, reason: 'empty' });
  });
});

describe('chatEditableHasExactText', () => {
  it('含むだけ(重なり)では同じとしない', () => {
    const el = mountEditable();
    el.textContent = 'abcabc';
    expect(chatEditableHasExactText(el, 'abc')).toBe(false);
    el.textContent = ' abc\u200B ';
    expect(chatEditableHasExactText(el, 'abc')).toBe(true);
  });
});

describe('findUsableChatInput / waitForUsableChatInput', () => {
  it('隠れた予備の欄より、見えている欄を選ぶ。追憶の会場の欄は選ばない', () => {
    const venue = document.createElement('div');
    venue.id = 'nlsb-venue-root';
    venue.innerHTML = '<div class="chat" contenteditable="true"></div>';
    const hidden = document.createElement('div');
    hidden.className = 'chat';
    hidden.setAttribute('contenteditable', 'true');
    hidden.style.display = 'none';
    const shown = document.createElement('div');
    shown.className = 'chat';
    shown.setAttribute('contenteditable', 'true');
    document.body.append(venue, hidden, shown);
    expect(findUsableChatInput(document, '.chat')).toBe(shown);
  });

  it('欄が作り直されて後から出てきても、待って拾う', async () => {
    let calls = 0;
    const el = mountEditable();
    const res = await waitForUsableChatInput(() => (++calls >= 3 ? el : null), { sleep: nap, intervalMs: 10, timeoutMs: 1000 });
    expect(res).toEqual({ input: el, usable: true });
    expect(calls).toBe(3);
  });
});
