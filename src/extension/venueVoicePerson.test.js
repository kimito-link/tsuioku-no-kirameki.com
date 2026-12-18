// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
import { wireVenueVoicePerson } from './venueVoicePerson.js';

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
