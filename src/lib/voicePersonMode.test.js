import { describe, it, expect } from 'vitest';
import {
  KEY_VOICE_PERSON_MODES,
  VOICE_PERSON_MODES_MAX,
  normalizeVoicePersonMode,
  setVoicePersonMode,
  voicePersonKeyForItem,
  voicePersonModeControlHtml,
  voicePersonModeForItem,
  voicePersonModeMap
} from './voicePersonMode.js';

const esc = (/** @type {string} */ s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');

describe('voicePersonMode(2026-12-05 聞き分け)', () => {
  it('保存キーは1本', () => {
    expect(KEY_VOICE_PERSON_MODES).toBe('nls_voice_person_modes_v1');
  });

  it('知らない値は「ふつう」', () => {
    expect(normalizeVoicePersonMode('mute')).toBe('mute');
    expect(normalizeVoicePersonMode('first')).toBe('first');
    expect(normalizeVoicePersonMode('x')).toBe('normal');
    expect(normalizeVoicePersonMode(undefined)).toBe('normal');
  });

  it('壊れた保存値は空(全員ふつう)', () => {
    expect(voicePersonModeMap(null).size).toBe(0);
    expect(voicePersonModeMap([1, 2]).size).toBe(0);
    expect(voicePersonModeMap('x').size).toBe(0);
    const m = voicePersonModeMap({ 'u:1': { mode: 'mute' }, 'u:2': { mode: 'first' }, 'u:3': { mode: 'zzz' }, '': { mode: 'mute' } });
    expect([...m.entries()]).toEqual([['u:1', 'mute'], ['u:2', 'first']]);
  });

  it('人の見分けは uid 優先・匿名等の汎用名はキーにしない(匿名の1人で全員を黙らせない)', () => {
    expect(voicePersonKeyForItem({ userId: '123', nickname: 'たろう' })).toBe('u:123');
    expect(voicePersonKeyForItem({ nickname: 'たろう' })).toBe('n:たろう');
    expect(voicePersonKeyForItem({ name: 'はなこ' })).toBe('n:はなこ');
    expect(voicePersonKeyForItem({ nickname: '匿名' })).toBe('');
    expect(voicePersonKeyForItem(null)).toBe('');
  });

  it('1件の人の聞き分けを引く', () => {
    const m = voicePersonModeMap({ 'u:1': { mode: 'mute' }, 'n:はなこ': { mode: 'first' } });
    expect(voicePersonModeForItem({ userId: '1', nickname: 'A' }, m)).toBe('mute');
    expect(voicePersonModeForItem({ nickname: 'はなこ' }, m)).toBe('first');
    expect(voicePersonModeForItem({ userId: '9' }, m)).toBe('normal');
    expect(voicePersonModeForItem({ userId: '1' }, null)).toBe('normal');
  });

  it('変えると新しい値を返し、ふつうに戻すと消す(元の値は変えない)', () => {
    const raw = { 'u:1': { mode: 'mute', name: 'A', at: 1 } };
    const a = setVoicePersonMode(raw, { userId: '2', name: 'B' }, 'first', 100);
    expect(a.changed).toBe(true);
    expect(a.key).toBe('u:2');
    expect(a.value).toEqual({ 'u:1': { mode: 'mute', name: 'A', at: 1 }, 'u:2': { mode: 'first', name: 'B', at: 100 } });
    expect(raw).toEqual({ 'u:1': { mode: 'mute', name: 'A', at: 1 } });
    const b = setVoicePersonMode(a.value, { userId: '1' }, 'normal');
    expect(b.value).toEqual({ 'u:2': { mode: 'first', name: 'B', at: 100 } });
    const c = setVoicePersonMode(b.value, { userId: '2', name: 'B' }, 'first', 200);
    expect(c.changed).toBe(false);
  });

  it('キーにできない人(匿名・空)は何もしない', () => {
    const r = setVoicePersonMode({}, { name: '匿名' }, 'mute');
    expect(r.key).toBe('');
    expect(r.changed).toBe(false);
    expect(r.value).toEqual({});
  });

  it('上限を超えたら古い順に忘れる(今変えた人は残す)', () => {
    /** @type {Record<string, any>} */
    const raw = {};
    for (let i = 0; i < VOICE_PERSON_MODES_MAX; i += 1) raw[`u:${i}`] = { mode: 'mute', name: '', at: i + 10 };
    const r = setVoicePersonMode(raw, { userId: 'new' }, 'first', 1);
    expect(Object.keys(r.value).length).toBe(VOICE_PERSON_MODES_MAX);
    expect(r.value['u:new']).toBeTruthy();
    expect(r.value['u:0']).toBeUndefined();
  });

  it('発言パネルの3つのボタン(今の値だけ押された形)', () => {
    const html = voicePersonModeControlHtml('mute', esc);
    expect(html).toContain('この人の読み上げ');
    expect(html).toMatch(/data-voice-person-mode="normal" aria-pressed="false">ふつう/);
    expect(html).toMatch(/is-on" data-voice-person-mode="mute" aria-pressed="true">読まない/);
    expect(html).toMatch(/data-voice-person-mode="first" aria-pressed="false">先に読む/);
  });
});
