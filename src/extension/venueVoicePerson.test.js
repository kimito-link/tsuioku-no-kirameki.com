// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
import { venueVoicePersonHtml, wireVenueVoicePerson } from './venueVoicePerson.js';

vi.mock('../lib/voicevoxClient.js', () => ({ listVoicevoxStyles: async () => [] }));

const esc = (/** @type {string} */ s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('会場の発言パネル「この人の読み上げ」(2026-12-05 聞き分け)', () => {
  it('今の値を出し、押したら保存して表示と読み上げの表をすぐ変える', async () => {
    const panel = document.createElement('div');
    document.body.appendChild(panel);
    const player = { personModes: new Map([['u:1', 'mute']]) };
    /** @type {Record<string, unknown>} */
    let saved = {};
    const storageSet = vi.fn(async (/** @type {Record<string, unknown>} */ items) => { saved = { ...saved, ...items }; });
    const w = wireVenueVoicePerson({ panel, getPlayer: () => player, storageGet: async () => saved, storageSet, escapeHtml: esc });
    w.setWho('1', 'たろう');
    panel.innerHTML = w.html();
    expect(panel.querySelector('.is-on')?.textContent).toBe('読まない');

    /** @type {HTMLElement} */ (panel.querySelector('[data-voice-person-mode="first"]')).click();
    await flush(); await flush();
    expect(storageSet).toHaveBeenCalledTimes(1);
    expect(saved.nls_voice_person_modes_v1).toEqual({ 'u:1': { mode: 'first', name: 'たろう', at: expect.any(Number) } });
    expect(player.personModes.get('u:1')).toBe('first');
    expect(panel.querySelector('.is-on')?.textContent).toBe('先に読む');

    // 同じ値をもう一度押しても書かない
    /** @type {HTMLElement} */ (panel.querySelector('[data-voice-person-mode="first"]')).click();
    await flush(); await flush();
    expect(storageSet).toHaveBeenCalledTimes(1);

    // ふつうに戻すと消える
    /** @type {HTMLElement} */ (panel.querySelector('[data-voice-person-mode="normal"]')).click();
    await flush(); await flush();
    expect(saved.nls_voice_person_modes_v1).toEqual({});
    expect(player.personModes.size).toBe(0);
  });

  it('読み上げの用意前(VoicePlayer がまだ無い)でも「ふつう」で出る', () => {
    const panel = document.createElement('div');
    const w = wireVenueVoicePerson({ panel, getPlayer: () => { throw new Error('TDZ'); }, storageGet: async () => ({}), storageSet: async () => {}, escapeHtml: esc });
    w.setWho('2', 'B');
    panel.innerHTML = w.html();
    expect(panel.querySelector('.is-on')?.textContent).toBe('ふつう');
  });
});

describe('保存できなかったとき、他の人の設定を消さない', () => {
  const KEY = 'nls_voice_person_modes_v1';
  const two = { 'u:1': { mode: 'mute', name: 'たろう', at: 1 }, 'u:2': { mode: 'first', name: 'はなこ', at: 2 } };

  it.each(['読み取り', '書き込み'])('%sに失敗したら保存済みの2人を残し、押した人を保存済みに見せない', async (step) => {
    const store = { [KEY]: structuredClone(two) };
    let fail = true;
    vi.stubGlobal('chrome', { runtime: { id: 'x' }, storage: { local: {
      get: async () => { if (fail && step === '読み取り') throw Error('storage'); return structuredClone(store); },
      set: async (/** @type {any} */ items) => { if (fail && step === '書き込み') throw Error('storage'); Object.assign(store, items); }
    } } });
    const panel = document.createElement('div');
    document.body.appendChild(panel);
    const player = { personModes: new Map() };
    panel.innerHTML = venueVoicePersonHtml(panel, '3', 'じろう', () => player);
    const press = async () => {
      /** @type {HTMLElement} */ (panel.querySelector('[data-voice-person-mode="mute"]')).click();
      await flush(); await flush();
    };
    await press();
    expect(store[KEY]).toEqual(two);
    expect(player.personModes.size).toBe(0);
    expect(panel.querySelector('.is-on')?.textContent).toBe('ふつう');
    expect(panel.textContent).toContain('保存できませんでした');

    fail = false;
    await press();
    expect(Object.keys(store[KEY])).toEqual(expect.arrayContaining(['u:1', 'u:2', 'u:3']));
    expect(panel.querySelector('.is-on')?.textContent).toBe('読まない');
    expect(panel.textContent).not.toContain('保存できませんでした');
    vi.unstubAllGlobals();
  });
});
