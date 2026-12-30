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

describe('拡張が入れ替わる前から開いていたページで、別のページへ移ったとき', () => {
  /** @param {{ alive: boolean, wanted?: boolean }} o */
  const move = ({ alive, wanted = true }) => {
    const reload = vi.fn();
    vi.stubGlobal('location', { href: 'https://www.instagram.com/p/a/', reload });
    vi.stubGlobal('chrome', { runtime: { id: alive ? 'x' : undefined }, storage: { local: { get: async () => ({}), set: async () => {} } } });
    const onPageMove = createVenueEntryBoot({ wanted: () => wanted, settingKey: 'k', askEngine: vi.fn() });
    expect(reload).not.toHaveBeenCalled();
    onPageMove();
    return reload;
  };

  it('一度だけ読み込み直す', () => {
    expect(move({ alive: false })).toHaveBeenCalledTimes(1);
  });

  it('拡張が動いていれば読み込み直さない', () => {
    expect(move({ alive: true })).not.toHaveBeenCalled();
  });

  it('会場を出さないページでは読み込み直さない', () => {
    expect(move({ alive: false, wanted: false })).not.toHaveBeenCalled();
  });

  it('文字を打っている途中なら読み込み直さない', () => {
    const box = document.createElement('textarea');
    box.value = '打ちかけ';
    document.body.append(box);
    box.focus();
    expect(move({ alive: false })).not.toHaveBeenCalled();
    box.remove();
  });
});
