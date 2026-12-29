// @vitest-environment happy-dom
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PHONE_START_LINK_KEY } from '../lib/phoneStartLink.js';

const html = readFileSync('app/phone.html', 'utf8');
const body = html.slice(html.indexOf('<body'), html.indexOf('</body>')).replace(/^<body[^>]*>/, '');
const saved = '/live-view?v=abcdefabcdefabcdef';

// 前回のリンクを 1.5 秒後に自動で開くタイマーが残り、ほかの行き先を選んでも前回の配信へ飛んでいた。
describe('スマホの開始画面: 行き先を選んだら、前回のリンクを自動で開かない', () => {
  const assign = vi.fn();
  let n = 0;
  beforeEach(async () => {
    vi.useFakeTimers();
    assign.mockClear();
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    localStorage.setItem(PHONE_START_LINK_KEY, saved);
    document.body.innerHTML = body;
    Object.defineProperty(window, 'location', { configurable: true, value: { ...window.location, search: '', assign } });
    n += 1;
    await import(/* @vite-ignore */ `../../app/phone.js?${n}`);
  }, 30_000);
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('何もしなければ前回のリンクを開く', () => {
    vi.advanceTimersByTime(3000);
    expect(assign.mock.calls).toEqual([[saved]]);
  });

  for (const id of ['demoBtn', 'rankingBtn']) {
    it(`#${id}`, () => {
      document.getElementById(id).click();
      vi.advanceTimersByTime(3000);
      expect(assign).toHaveBeenCalledTimes(1);
      expect(assign).not.toHaveBeenCalledWith(saved);
    });
  }

  it('放送中の一覧から選ぶ', () => {
    const item = document.createElement('span');
    document.getElementById('liveList').append(item);
    item.click();
    vi.advanceTimersByTime(3000);
    expect(assign).not.toHaveBeenCalled();
  });
});
