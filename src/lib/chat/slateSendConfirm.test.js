/** @vitest-environment happy-dom */
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { waitUntilEditorReflectsSubmit } from '../commentSubmitConfirm.js';
import { normalizeChatInputText, readSlateCommentConfirmText } from './slateSendConfirm.js';

describe('normalizeChatInputText', () => {
  it('textarea は value、contenteditable は textContent。ゼロ幅は除く', () => {
    const area = document.createElement('textarea');
    area.value = '  hello\u200B  ';
    expect(normalizeChatInputText(area)).toBe('hello');
    const ed = document.createElement('div');
    ed.setAttribute('contenteditable', 'true');
    ed.textContent = '  hi\u200B  ';
    expect(normalizeChatInputText(ed)).toBe('hi');
    expect(normalizeChatInputText(null)).toBe('');
  });
});

describe('readSlateCommentConfirmText', () => {
  it('今の欄があればそちらを読む', () => {
    const written = document.createElement('div');
    written.textContent = 'hello';
    const live = document.createElement('div');
    live.textContent = '';
    expect(readSlateCommentConfirmText(written, live)).toBe('');
  });

  it('書き込んだ欄が外れて、今の欄が無ければ空（画面上は残っていない）', () => {
    const written = document.createElement('div');
    written.textContent = 'hello';
    document.body.append(written);
    written.remove();
    expect(written.isConnected).toBe(false);
    expect(readSlateCommentConfirmText(written, null)).toBe('');
  });

  it('つながっている欄だけならその文字', () => {
    const written = document.createElement('div');
    written.textContent = 'hello';
    document.body.append(written);
    expect(readSlateCommentConfirmText(written, null)).toBe('hello');
    written.remove();
  });
});

describe('waitUntilEditorReflectsSubmit + 差し替わった欄', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('外れた欄に文字が残っていても、今の欄が空なら成功', async () => {
    const written = document.createElement('div');
    written.textContent = 'hello';
    written.remove();
    const live = document.createElement('div');
    live.textContent = '';
    const p = waitUntilEditorReflectsSubmit({
      expectedNormalized: 'hello',
      readNormalized: () => readSlateCommentConfirmText(written, live),
    });
    await expect(p).resolves.toBe(true);
  });

  it('今の欄に同じ文が残ったままだと失敗', async () => {
    const written = document.createElement('div');
    written.textContent = 'hello';
    const p = waitUntilEditorReflectsSubmit({
      expectedNormalized: 'hello',
      readNormalized: () => readSlateCommentConfirmText(written, written),
      probeEndpointsMs: [40, 80],
      sleep: (ms) => vi.advanceTimersByTimeAsync(ms),
    });
    await vi.advanceTimersByTimeAsync(200);
    await expect(p).resolves.toBe(false);
  });
});
