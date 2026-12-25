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

  it('Slate の空プレースホルダがあっても余計な delete を打たず、1回で入れる', async () => {
    const el = mountEditable();
    const ph = document.createElement('span');
    ph.setAttribute('data-slate-placeholder', 'true');
    ph.textContent = 'メッセージを送信';
    el.appendChild(ph);
    const cmds = [];
    document.execCommand = vi.fn((cmd, _ui, value) => {
      cmds.push(cmd);
      if (cmd === 'insertText') {
        ph.remove();
        el.appendChild(document.createTextNode(String(value)));
      }
      return true;
    });
    const res = await insertTextIntoChatEditableAsync(el, 'わこつ', { sleep: nap });
    expect(res).toEqual({ ok: true, via: 'execCommand' });
    expect(cmds).toEqual(['insertText']);
    expect(el.textContent).toBe('わこつ');
  });

  it('未フォーカスの Lexical 欄は focus 後に1拍おいてから insertText を打つ', async () => {
    const other = document.createElement('input');
    document.body.appendChild(other);
    other.focus();
    const el = mountEditable();
    el.innerHTML = '<p><br></p>';
    /** @type {string[]} */
    const order = [];
    el.addEventListener('focus', () => order.push('focus'));
    document.execCommand = vi.fn((cmd, _ui, value) => {
      order.push(`cmd:${cmd}`);
      if (cmd === 'insertText') el.textContent = String(value);
      return true;
    });
    const sleep = async () => { order.push('tick'); };
    const res = await insertTextIntoChatEditableAsync(el, 'テスト', { sleep });
    expect(res).toEqual({ ok: true, via: 'execCommand' });
    expect(order.indexOf('focus')).toBeGreaterThanOrEqual(0);
    expect(order.indexOf('tick')).toBeGreaterThan(order.indexOf('focus'));
    expect(order.indexOf('cmd:insertText')).toBeGreaterThan(order.indexOf('tick'));
  });

  it('非同期で消える欄でも、消え切るのを待ってから paste するので二重に入らない', async () => {
    const el = mountEditable();
    /** @type {Array<() => void>} */
    const delayed = [];
    document.execCommand = vi.fn((cmd, _ui, value) => {
      if (cmd === 'insertText') el.textContent = String(value) + String(value);
      if (cmd === 'delete') delayed.push(() => { el.textContent = ''; });
      return true;
    });
    el.addEventListener('paste', (ev) => {
      const add = /** @type {ClipboardEvent} */ (ev).clipboardData?.getData('text/plain') || '';
      el.textContent = (el.textContent || '') + add;
    });
    let step = 0;
    const sleep = async () => {
      step += 1;
      if (step >= 2 && delayed.length) delayed.shift()();
    };
    const res = await insertTextIntoChatEditableAsync(el, 'abc', { sleep, waitMs: 60, stepMs: 30 });
    expect(res).toEqual({ ok: true, via: 'paste' });
    expect(el.textContent).toBe('abc');
  });

  it('入力途中で欄が DOM から外れたら即座に input-hidden で止める', async () => {
    const el = mountEditable();
    document.execCommand = vi.fn(() => {
      el.remove();
      return true;
    });
    const res = await insertTextIntoChatEditableAsync(el, 'abc', { sleep: nap, waitMs: 600, stepMs: 30 });
    expect(res).toEqual({ ok: false, reason: 'input-hidden' });
  });

  it('textarea は InputEvent(insertText) も飛ばす(SHOWROOM・ニコ生と共通)', async () => {
    const ta = document.createElement('textarea');
    document.body.appendChild(ta);
    /** @type {Event[]} */
    const events = [];
    ta.addEventListener('input', (e) => events.push(e));
    const res = await insertTextIntoChatEditableAsync(ta, 'こんにちは', { sleep: nap });
    expect(res).toEqual({ ok: true, via: 'value' });
    expect(events.some((e) => /** @type {any} */ (e).inputType === 'insertText' && /** @type {any} */ (e).data === 'こんにちは')).toBe(true);
  });
});

describe('Slate の欄(Twitch)', () => {
  /** @param {string} [shown] 初めから画面にだけ見えている文字 */
  function mountSlate(shown = '') {
    const el = mountEditable();
    el.setAttribute('data-slate-editor', 'true');
    el.textContent = shown;
    const state = { value: '' };
    el.addEventListener('beforeinput', (ev) => {
      const e = /** @type {InputEvent} */ (ev);
      state.value = e.inputType === 'insertText' ? String(e.data) : '';
      el.textContent = state.value;
    });
    document.execCommand = vi.fn((cmd, _ui, value) => {
      if (cmd === 'insertText') el.textContent = String(value);
      return true;
    });
    return { el, state };
  }

  it('execCommand を使わず beforeinput で入れ、中の値まで入れる', async () => {
    const { el, state } = mountSlate();
    expect(await insertTextIntoChatEditableAsync(el, 'こんばんわ', { sleep: nap })).toEqual({ ok: true, via: 'beforeinput' });
    expect(state.value).toBe('こんばんわ');
    expect(document.execCommand).not.toHaveBeenCalled();
  });

  it('触れたとたんにサイトが欄を閉じたら(ルールの同意待ち)、何も書かずに失敗を返す', async () => {
    const { el, state } = mountSlate();
    el.addEventListener('focus', () => el.setAttribute('contenteditable', 'false'));
    expect(await insertTextIntoChatEditableAsync(el, 'こんばんわ', { sleep: nap })).toEqual({ ok: false, reason: 'value-not-set' });
    expect(state.value).toBe('');
    expect(el.textContent).toBe('');
  });

  it('同じ文が画面にだけ残っていても、成功と決めずに入れ直す', async () => {
    const { el, state } = mountSlate('お');
    expect(await insertTextIntoChatEditableAsync(el, 'お', { sleep: nap })).toMatchObject({ ok: true });
    expect(state.value).toBe('お');
  });

  it('値へ写るのを待つあいだに欄が作り直されたら、成功にせず input-hidden を返す', async () => {
    const { el } = mountSlate();
    let shown = 0;
    const sleep = async () => {
      if (el.textContent === 'お' && ++shown === 3) el.remove();
    };
    expect(await insertTextIntoChatEditableAsync(el, 'お', { sleep })).toEqual({ ok: false, reason: 'input-hidden' });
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
