// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createVenueEntryBoot } from './venueEntryBoot.js';

afterEach(() => {
  document.documentElement.className = '';
  document.documentElement.querySelectorAll('#nlsb-venue-root, #nlsb-early-entry').forEach((el) => el.remove());
  vi.unstubAllGlobals();
});

/** @param {{ mountedFirst: boolean, opened: boolean }} o */
async function openPage({ mountedFirst, opened }) {
  /** @type {(bag: object) => void} */
  let settingRead = () => {};
  vi.stubGlobal('chrome', { storage: { local: { get: () => new Promise((ok) => { settingRead = ok; }), set: async () => {} } } });
  const askEngine = vi.fn();
  let left = opened;
  createVenueEntryBoot({
    wanted: () => true, settingKey: 'k', askEngine,
    list: { here: () => false, open: () => false, takeOpened: () => { const v = left; left = false; return v; }, empty: '' },
  });
  const click = vi.fn(() => document.documentElement.classList.add('nlsb-venue-open'));
  if (mountedFirst) {
    const root = document.createElement('div');
    root.id = 'nlsb-venue-root';
    root.innerHTML = '<button class="nlsb-toggle">🏟 会場モード</button>';
    root.querySelector('button')?.addEventListener('click', click);
    document.documentElement.append(root);
  }
  settingRead({});
  await new Promise((ok) => { setTimeout(ok, 0); });
  return { click, askEngine };
}

describe('一覧で「会場モード」を押して開いたページ', () => {
  it('会場の本体が、設定を読むより先に載っていても開く', async () => {
    expect((await openPage({ mountedFirst: true, opened: true })).click).toHaveBeenCalledTimes(1);
  });

  it('会場の本体がまだなら、先に出したボタンを押した形で待つ', async () => {
    expect((await openPage({ mountedFirst: false, opened: true })).askEngine).toHaveBeenCalledTimes(1);
  });

  it('押していなければ、勝手に開かない', async () => {
    expect((await openPage({ mountedFirst: true, opened: false })).click).not.toHaveBeenCalled();
  });
});
