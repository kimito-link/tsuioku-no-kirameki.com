/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { POP_TOP_SHOW_PX, POP_HELPERS_CSS, wirePopHelpers, closePop } from './wirePopHelpers.js';

afterEach(() => {
  document.body.replaceChildren();
  document.getElementById('nl-pop-helpers-style')?.remove();
  vi.restoreAllMocks();
});

describe('横の欄の補助ボタン', () => {
  it('大きさは中身にだけ zoom を掛け、スクロールする .nl-main には掛けない', () => {
    expect(POP_HELPERS_CSS).toMatch(/#nlPopupPrimary \{\s*zoom:/);
    expect(POP_HELPERS_CSS).not.toMatch(/\.nl-main\s*\{[^}]*zoom/);
  });
  it('「会場だけにする」は補助ボタンの前に1つだけ置き、大きさ切替が動く', () => {
    const main = document.createElement('div');
    main.className = 'nl-main';
    const tb = document.createElement('div');
    tb.className = 'nl-compose-quick-toolbar';
    main.appendChild(tb);
    document.body.appendChild(main);

    wirePopHelpers();
    const row = document.getElementById('nlPopHelpers');
    expect(row).toBeTruthy();
    expect(row?.getAttribute('role')).toBe('group');
    const btns = [...(row?.querySelectorAll('button') || [])];
    expect(btns.map((b) => b.textContent)).toEqual([
      '大きさ 普通',
      '閉じる',
    ]);
    const venueOnly = document.getElementById('nlPopVenueOnlyBtn');
    expect(venueOnly?.textContent).toContain('会場だけにする');
    expect(venueOnly?.nextElementSibling).toBe(row);
    expect(btns.every((b) => !b.hasAttribute('role'))).toBe(true);

    /** @type {HTMLButtonElement} */ (document.getElementById('nlPopScaleBtn')).click();
    expect(document.getElementById('nlPopScaleBtn')?.textContent).toBe('大きさ 大');
    expect(document.documentElement.style.getPropertyValue('--nl-pop-user-zoom')).toBe('1.2');
  });
  it('会場が無いページで「会場だけにする」を押すと、理由をボタンの中に出してから元へ戻る', async () => {
    vi.useFakeTimers();
    document.body.innerHTML = '<div class="nl-main"><div class="nl-compose-quick-toolbar"></div></div>';
    wirePopHelpers();
    const btn = /** @type {HTMLButtonElement} */ (document.getElementById('nlPopVenueOnlyBtn'));
    btn.click();
    await vi.advanceTimersByTimeAsync(1000);
    expect(btn.textContent).toContain('このページには会場がありません');
    await vi.advanceTimersByTimeAsync(5000);
    expect(btn.textContent).toContain('会場だけにする');
    vi.useRealTimers();
  });
  it('「TOPへ」は流れる列の外にあり、下へ進んだときだけ出て、押すと一番上へ戻る', () => {
    const main = document.createElement('div');
    main.className = 'nl-main';
    const tb = document.createElement('div');
    tb.className = 'nl-compose-quick-toolbar';
    main.appendChild(tb);
    document.body.appendChild(main);
    wirePopHelpers();
    const top = /** @type {HTMLButtonElement} */ (document.getElementById('nlPopTopBtn'));
    expect(main.contains(top)).toBe(false);
    expect(top.hidden).toBe(true);

    const scrollTo = (/** @type {number} */ y) => {
      main.scrollTop = y;
      main.dispatchEvent(new Event('scroll'));
    };
    scrollTo(POP_TOP_SHOW_PX + 1);
    expect(top.hidden).toBe(false);
    top.click();
    expect(main.scrollTop).toBe(0);
    main.dispatchEvent(new Event('scroll'));
    expect(top.hidden).toBe(true);
  });
  it('サイドパネルで sidePanel.close が無いときは top の window.close() で閉じる', async () => {
    const closeSpy = vi.fn();
    const fakeDoc = /** @type {any} */ ({
      defaultView: {
        location: { search: '?dock=sidepanel', pathname: '/popup.html' },
        parent: { location: { pathname: '/sidepanel.html' } },
        top: { close: closeSpy },
        close: vi.fn(),
      },
    });
    const ok = await closePop(fakeDoc);
    expect(ok).toBe(true);
    expect(closeSpy).toHaveBeenCalledTimes(1);
  });
});
