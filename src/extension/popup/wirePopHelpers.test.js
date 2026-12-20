/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { popStepPx, POP_HELPERS_CSS, wirePopHelpers, closePop, scrollPopTop } from './wirePopHelpers.js';

afterEach(() => {
  document.body.replaceChildren();
  document.getElementById('nl-pop-helpers-style')?.remove();
  vi.restoreAllMocks();
});

describe('横の欄の補助ボタン', () => {
  it('ゆっくり上へ/下への1回分は見えている高さの半分(最小 40px)', () => {
    expect(popStepPx(/** @type {any} */ ({ clientHeight: 700 }))).toBe(350);
    expect(popStepPx(/** @type {any} */ ({ clientHeight: 20 }))).toBe(40);
  });
  it('大きさは中身にだけ zoom を掛け、スクロールする .nl-main には掛けない', () => {
    expect(POP_HELPERS_CSS).toMatch(/#nlPopupPrimary \{\s*zoom:/);
    expect(POP_HELPERS_CSS).not.toMatch(/\.nl-main\s*\{[^}]*zoom/);
  });
  it('6つの補助ボタンを .nl-compose-quick-toolbar へ1行のグループで配置し、大きさ切替・TOPへが動く', () => {
    const main = document.createElement('div');
    main.className = 'nl-main';
    main.scrollTop = 240;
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
      'ゆっくり上へ',
      'ゆっくり下へ',
      'TOPへ',
      '大きさ 普通',
      '閉じる',
      '会場モードのみにする',
    ]);
    expect(btns.every((b) => !b.hasAttribute('role'))).toBe(true);

    /** @type {HTMLButtonElement} */ (document.getElementById('nlPopScaleBtn')).click();
    expect(document.getElementById('nlPopScaleBtn')?.textContent).toBe('大きさ 大');
    expect(document.documentElement.style.getPropertyValue('--nl-pop-user-zoom')).toBe('1.2');

    scrollPopTop(document);
    expect(main.scrollTop).toBe(0);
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
