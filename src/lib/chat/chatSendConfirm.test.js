/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { chatSendWasPressed, confirmChatSent, createSendOnce, normalizeChatInputText } from './chatSendConfirm.js';

/** サービスごとの欄の形: Twitch・Kick・YouTube は contenteditable、ほかは textarea か input */
const kinds = [
  ['contenteditable', () => Object.assign(document.createElement('div'), { contentEditable: 'true' }), (el, t) => { el.textContent = t; }],
  ['textarea', () => document.createElement('textarea'), (el, t) => { el.value = t; }],
  ['input', () => document.createElement('input'), (el, t) => { el.value = t; }],
];

describe.each(kinds)('confirmChatSent(%s)', (_name, create, write) => {
  let box;
  const findBox = () => document.body.querySelector('[contenteditable], textarea, input');
  const put = (text) => {
    const el = create();
    el.setAttribute('contenteditable', 'true');
    write(el, text);
    document.body.replaceChildren(el);
    return el;
  };
  const confirm = () => confirmChatSent({ text: 'こんにちは', written: box, findBox });

  beforeEach(() => {
    vi.useFakeTimers();
    box = put('こんにちは');
  });
  afterEach(() => {
    vi.useRealTimers();
    document.body.replaceChildren();
  });

  it('すぐ消えれば待たずに送れた', async () => {
    write(box, '');
    await expect(confirm()).resolves.toEqual({ ok: true, reason: '', boxGone: false });
  });

  it('1.2秒かかって消えても送れた(400ms で「残っています」と言わない)', async () => {
    const p = confirm();
    setTimeout(() => write(box, ''), 1200);
    await vi.advanceTimersByTimeAsync(1500);
    await expect(p).resolves.toMatchObject({ ok: true });
  });

  it('古い欄に文が残ったまま新しい空の欄に差し替わっても送れた', async () => {
    const p = confirm();
    setTimeout(() => put(''), 200);
    await vi.advanceTimersByTimeAsync(300);
    await expect(p).resolves.toMatchObject({ ok: true, boxGone: false });
  });

  it('作り直しの途中で欄が無いあいだは決めず、文が残った欄が出たら「残っている」', async () => {
    const p = confirm();
    setTimeout(() => document.body.replaceChildren(), 100);
    setTimeout(() => put('こんにちは'), 1000);
    await vi.advanceTimersByTimeAsync(4100);
    await expect(p).resolves.toEqual({ ok: false, reason: 'still-in-box', boxGone: false });
  });

  it('欄ごと消えて戻らなければ「残っている」とは言わない', async () => {
    const p = confirm();
    document.body.replaceChildren();
    await vi.advanceTimersByTimeAsync(4100);
    await expect(p).resolves.toEqual({ ok: true, reason: '', boxGone: true });
  });

  it('ルールの同意の窓が出たまま残っていれば、最後まで待たずにその理由を返す', async () => {
    const p = confirmChatSent({ text: 'こんにちは', written: box, findBox, rulesOpen: () => true });
    await vi.advanceTimersByTimeAsync(750);
    await expect(p).resolves.toEqual({ ok: false, reason: 'chat-rules', boxGone: false, pressed: true });
    expect(chatSendWasPressed(await p)).toBe(true);
  });

  it('欄が作り直しの途中で無いあいだは、同意の窓があっても理由を決めない', async () => {
    const p = confirmChatSent({ text: 'こんにちは', written: box, findBox, rulesOpen: () => true });
    setTimeout(() => document.body.replaceChildren(), 300);
    setTimeout(() => put(''), 1000);
    await vi.advanceTimersByTimeAsync(1500);
    await expect(p).resolves.toMatchObject({ ok: true });
  });

  it('同意の窓があっても、文が欄から消えれば送れた', async () => {
    const p = confirmChatSent({ text: 'こんにちは', written: box, findBox, rulesOpen: () => true });
    setTimeout(() => write(box, ''), 250);
    await vi.advanceTimersByTimeAsync(400);
    await expect(p).resolves.toMatchObject({ ok: true });
  });

  it('ずっと残っていれば「残っている」', async () => {
    const p = confirm();
    await vi.advanceTimersByTimeAsync(4100);
    await expect(p).resolves.toMatchObject({ ok: false, reason: 'still-in-box' });
  });
});

it('normalizeChatInputText はゼロ幅の文字と前後の空白を除く', () => {
  const el = document.createElement('div');
  el.textContent = ' hi\u200B ';
  expect(normalizeChatInputText(el)).toBe('hi');
  expect(normalizeChatInputText(null)).toBe('');
});

it('押したあとの結果なら別のタブで送り直さない。押す前の失敗なら次のタブを試す', () => {
  expect(chatSendWasPressed({ ok: true })).toBe(true);
  expect(chatSendWasPressed({ ok: false, reason: 'still-in-box' })).toBe(true);
  expect(chatSendWasPressed({ ok: false, reason: 'no-input' })).toBe(false);
  expect(chatSendWasPressed({ ok: false, reason: 'chat-rules' }), '同意の窓で、押す前に止まった').toBe(false);
  expect(chatSendWasPressed(undefined)).toBe(false);
});

describe('createSendOnce', () => {
  it('送っている最中の同じ文は1回だけ押し、同じ結果を返す。終われば同じ文をまた送れる', async () => {
    const once = createSendOnce();
    let finish = () => {};
    const send = vi.fn(() => new Promise((r) => { finish = () => r({ ok: true }); }));
    const a = once('草', send);
    const b = once('草', send);
    expect(send).toHaveBeenCalledTimes(1);
    finish();
    await expect(Promise.all([a, b])).resolves.toEqual([{ ok: true }, { ok: true }]);
    void once('草', send);
    expect(send).toHaveBeenCalledTimes(2);
  });

  it('失敗で終わっても次は送れる', async () => {
    const once = createSendOnce();
    await expect(once('草', () => Promise.reject(new Error('x')))).rejects.toThrow('x');
    await expect(once('草', async () => 'ok')).resolves.toBe('ok');
  });
});
