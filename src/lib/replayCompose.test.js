// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { applyTimeshiftComposeMark, TIMESHIFT_COMPOSE_ATTR } from './replayCompose.js';
import { deriveCommentPostUiState } from './commentPostUi.js';
import { resolveCommentPostStatus } from './commentPostStatusPresentation.js';

describe('タイムシフトの発言欄', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute(TIMESHIFT_COMPOSE_ATTR);
    document.head.innerHTML = '';
    document.body.innerHTML = '<dialog id="composeQuickSheet"></dialog>';
  });

  it('印を付けたときだけ隠し、開いていた下の欄を閉じる', () => {
    const sheet = /** @type {HTMLDialogElement} */ (document.getElementById('composeQuickSheet'));
    sheet.setAttribute('open', '');
    const close = vi.spyOn(sheet, 'close');
    applyTimeshiftComposeMark(document, true);
    applyTimeshiftComposeMark(document, true);
    expect(close).toHaveBeenCalledTimes(1);
    expect(document.head.querySelectorAll('style')).toHaveLength(1);
    expect(document.head.textContent).not.toContain('#postStatus');
    applyTimeshiftComposeMark(document, false);
    expect(document.documentElement.hasAttribute(TIMESHIFT_COMPOSE_ATTR)).toBe(false);
  });

  it.each(['popup.html', 'yt-sidepanel.html'])('%s で理由の文とレポートの待ち表示を巻き込まない', (file) => {
    applyTimeshiftComposeMark(document, true);
    const hidden = /:is\((.+)\)\{/.exec(document.head.textContent || '')?.[1] || '';
    const page = new DOMParser().parseFromString(readFileSync(`extension/${file}`, 'utf8'), 'text/html');
    expect(page.querySelector('#postCommentBtn')?.closest(hidden)).toBeTruthy();
    for (const id of ['#postStatus', '#nlExportWaitPanel']) {
      expect(page.querySelector(id)).toBeTruthy();
      expect(page.querySelector(id)?.closest(hidden)).toBeNull();
    }
  });

  it('本文があっても送信できず、古い通知より理由を優先する', () => {
    const base = deriveCommentPostUiState({ hasWatchUrl: true, hasLiveId: true, hasText: true, isTimeshift: true });
    expect(base).toMatchObject({ mode: 'timeshift', buttonDisabled: true, statusMessage: 'タイムシフトではコメントを送れません。' });
    expect(resolveCommentPostStatus(base, { message: '送信しました', kind: 'success' }).message).toBe('タイムシフトではコメントを送れません。');
    expect(deriveCommentPostUiState({ hasWatchUrl: true, hasLiveId: true, hasText: true }).buttonDisabled).toBe(false);
  });
});
