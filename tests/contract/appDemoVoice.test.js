// スマホ版デモの読み上げが無音だった件(2026-12-05): デモはこの端末のブラウザの声で新しいコメントを読む。
import { describe, it, expect, beforeEach } from 'vitest';
import { createDemoDeviceVoice } from '../../app/live-view-demo-voice.js';
import { phoneVoiceLabel } from '../../app/live-view-voice.js';

class FakeUtterance {
  constructor(text) { this.text = text; }
}
function fakeSynth() {
  const spoken = [];
  return {
    spoken,
    speak(u) { spoken.push(u); setTimeout(() => u.onend && u.onend(), 0); },
    cancel() {}
  };
}
class FakeAudio { constructor() { this.loop = false; } play() { return Promise.resolve(); } pause() {} }
const row = (no, text, userId = 'u' + no) => ({ no: String(no), text, userId, kind: 'comment', at: Date.now() });

describe('デモの読み上げ(この端末の声)', () => {
  beforeEach(() => { globalThis.localStorage?.clear?.(); });

  it('ブラウザに声が無ければ null(今までの作りに任せる)', () => {
    expect(createDemoDeviceVoice({ synth: null, Utterance: FakeUtterance })).toBeNull();
  });

  it('ON の後に来た新しいコメントだけを読む', async () => {
    const synth = fakeSynth();
    const v = createDemoDeviceVoice({ synth, Utterance: FakeUtterance });
    expect(v).not.toBeNull();
    expect(v.kind).toBe('device');
    if (v.isOn()) v.toggle();
    v.toggle(); // ON
    v.onRows([row(1, 'こんばんは')]); // 最初の1回は覚えるだけ
    expect(synth.spoken.length).toBe(0);
    v.onRows([row(1, 'こんばんは'), row(2, 'かわいい')]);
    expect(synth.spoken.map((u) => u.text)).toEqual(['かわいい']);
    expect(synth.spoken[0].lang).toBe('ja-JP');
    await new Promise((r) => setTimeout(r, 5));
    v.onRows([row(1, 'こんばんは'), row(2, 'かわいい'), row(3, 'すごい')]);
    expect(synth.spoken.map((u) => u.text)).toEqual(['かわいい', 'すごい']);
  });

  it('ボタンの文字は「PC の VOICEVOX」ではなくこの端末の声と言う', () => {
    const v = createDemoDeviceVoice({ synth: fakeSynth(), Utterance: FakeUtterance });
    if (v.isOn()) v.toggle();
    expect(phoneVoiceLabel(v).aria).toContain('この端末の声');
    v.toggle();
    expect(phoneVoiceLabel(v).text).toBe('🗣 読み上げ中');
  });
});
