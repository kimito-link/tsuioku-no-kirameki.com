/** @vitest-environment happy-dom */
import { describe, expect, it } from 'vitest';
import { KEY_MOOD_SHOW_NEGATIVE_COMMENTS as KEY } from '../lib/moodPrefs.js';
import { KEY_RECORDING_CONSENT } from '../lib/storageKeys.js';
import { createWatchOverButton, mountWatchOverChoice } from './watchOverUi.js';

/** @param {Record<string, unknown>} bag */
function fakeStorage(bag) {
  /** @type {Function[]} */
  const fns = [];
  return {
    bag,
    local: {
      get: async () => ({ ...bag }),
      set: async (/** @type {Record<string, unknown>} */ next) => {
        Object.assign(bag, next);
        for (const fn of fns) fn(Object.fromEntries(Object.entries(next).map(([k, newValue]) => [k, { newValue }])), 'local');
      }
    },
    onChanged: { addListener: (/** @type {Function} */ fn) => fns.push(fn) }
  };
}
const settle = () => new Promise((r) => { setTimeout(r, 0); });
async function mount(/** @type {ReturnType<typeof fakeStorage>} */ storage) {
  const box = document.createElement('section');
  document.body.append(box);
  mountWatchOverChoice(box, storage);
  await settle();
  return box;
}
const press = (/** @type {HTMLElement} */ box, /** @type {string} */ label) => [...box.querySelectorAll('button')].find((b) => b.textContent === label)?.click();

describe('使い始めに、見守り機能を ON にするか選ぶ', () => {
  it.each([['ONにする', false], ['OFFのまま', true]])('まだ選んでいない人に出て、「%s」を押すと会場と横の欄の両方から消え、次からは出ない', async (label, saved) => {
    const storage = fakeStorage({});
    const venue = await mount(storage);
    const panel = await mount(storage);
    expect([venue.hidden, panel.hidden]).toEqual([false, false]);
    press(venue, label);
    await settle();
    expect(storage.bag[KEY]).toBe(saved);
    expect([venue.hidden, panel.hidden]).toEqual([true, true]);
    expect((await mount(storage)).hidden).toBe(true);
  });

  it('出ただけでは設定を書かない(ふだんの「両方見える」は変わらない)', async () => {
    const storage = fakeStorage({});
    await mount(storage);
    expect(storage.bag).toEqual({});
  });

  it('記録の同意がまだの人には出さず、同意したら出す', async () => {
    const storage = fakeStorage({ [KEY_RECORDING_CONSENT]: 'pending' });
    const box = await mount(storage);
    expect(box.hidden).toBe(true);
    await storage.local.set({ [KEY_RECORDING_CONSENT]: 'agreed' });
    await settle();
    expect(box.hidden).toBe(false);
  });

  it('OBS に映す会場では聞かない', async () => {
    window.name = 'OBS';
    const box = await mount(fakeStorage({}));
    window.name = '';
    expect(box.hidden).toBe(true);
    expect(box.childElementCount).toBe(0);
  });

  it('会場の切り替えは、保存した値を読むまで ON とも OFF とも言わず、読めなければ OFF にする', async () => {
    const on = createWatchOverButton(document, fakeStorage({ [KEY]: false }));
    expect([on.textContent, on.disabled]).toEqual(['見守り機能', true]);
    await settle();
    expect([on.textContent, on.disabled]).toEqual(['見守り機能: ON', false]);
    const broken = fakeStorage({});
    broken.local.get = async () => { throw new Error('storage'); };
    const off = createWatchOverButton(document, broken);
    await settle();
    expect([off.textContent, off.disabled]).toEqual(['見守り機能: OFF', false]);
  });

  // 受け止めないと、vitest が未処理のエラーとして赤にする
  it('拡張の更新後に残った古いページでは、保存できなくてもエラーを出さず、選んだことにもしない', async () => {
    const storage = fakeStorage({});
    storage.local.set = async () => { throw new Error('Extension context invalidated.'); };
    const box = await mount(storage);
    press(box, 'ONにする');
    const toggle = createWatchOverButton(document, storage);
    toggle.click();
    await settle();
    expect(box.hidden).toBe(false);
    expect(toggle.textContent).toBe('見守り機能: OFF');
  });
});
