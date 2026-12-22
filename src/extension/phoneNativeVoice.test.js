import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createNativeSpeechVoice, japaneseVoiceIndexes, nativeVoiceToneFor, silentWavDataUrl, speechTextForComment } from '../../app/live-view-native-voice.js';
import { phoneVoiceLabel } from '../../app/live-view-voice.js';

const liveView = readFileSync(new URL('../../app/live-view.js', import.meta.url), 'utf8');
const mobilePkg = JSON.parse(readFileSync(new URL('../../mobile/package.json', import.meta.url), 'utf8'));

const row = (no, text, extra = {}) => ({ no: String(no), text, name: 'そら', userId: 'a:x', ...extra });
const flush = () => new Promise((r) => setTimeout(r, 0));

function fakeCap({ plugin = true, voices = [] } = {}) {
  /** @type {Array<() => void>} */
  const pending = [];
  const TextToSpeech = {
    speak: vi.fn(() => new Promise((res) => { pending.push(res); })),
    stop: vi.fn(async () => {}),
    getSupportedVoices: vi.fn(async () => ({ voices }))
  };
  const cap = {
    isNativePlatform: () => true,
    isPluginAvailable: (n) => plugin && n === 'TextToSpeech',
    Plugins: plugin ? { TextToSpeech } : {}
  };
  return { cap, TextToSpeech, finishOne: () => { const f = pending.shift(); if (f) f(); } };
}

class FakeAudio {
  constructor(src) { this.src = src; this.loop = false; this.paused = true; FakeAudio.last = this; }
  play() { this.paused = false; return Promise.resolve(); }
  pause() { this.paused = true; }
}

beforeEach(() => {
  const kept = new Map();
  vi.stubGlobal('localStorage', { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, v); } });
});

describe('iPhone 内蔵の声の読み上げ(live-view-native-voice.js)', () => {
  it('★アプリの外・プラグインの無い古いアプリでは null(呼び出し側は PC の声を使う)', () => {
    expect(createNativeSpeechVoice({ cap: null })).toBeNull();
    expect(createNativeSpeechVoice({ cap: { isNativePlatform: () => false } })).toBeNull();
    expect(createNativeSpeechVoice({ cap: fakeCap({ plugin: false }).cap })).toBeNull();
  });

  it('★最初の1回は覚えるだけ。次から新しいコメントだけを順に読む(前の声が終わってから次)', async () => {
    const f = fakeCap();
    const v = createNativeSpeechVoice({ cap: f.cap, Audio: FakeAudio });
    expect(v.toggle()).toBe(true);
    expect(v.onRows([row(1, 'こんばんは')])).toBe(0);
    expect(f.TextToSpeech.speak).not.toHaveBeenCalled();
    expect(v.onRows([row(1, 'こんばんは'), row(2, 'わこつ'), row(3, '888')])).toBe(2);
    expect(f.TextToSpeech.speak).toHaveBeenCalledTimes(1);
    expect(f.TextToSpeech.speak.mock.calls[0][0]).toMatchObject({ text: 'わこつ', lang: 'ja-JP', queueStrategy: 1 });
    f.finishOne();
    await flush();
    expect(f.TextToSpeech.speak).toHaveBeenCalledTimes(2);
    expect(f.TextToSpeech.speak.mock.calls[1][0].text).toBe('パチパチ'); // 2026-10-28: 拍手の 8 は「パチパチ」(PC と同じ整え方)
  });

  const IOS = [
    { lang: 'en-US', name: 'Samantha', voiceURI: 'com.apple.voice.compact.en-US.Samantha', localService: true },
    { lang: 'ja-JP', name: 'Kyoko', voiceURI: 'com.apple.voice.compact.ja-JP.Kyoko', localService: true },
    { lang: 'ja-JP', name: 'Kyoko（拡張）', voiceURI: 'com.apple.voice.enhanced.ja-JP.Kyoko', localService: true },
    { lang: 'ja-JP', name: 'Otoya', voiceURI: 'com.apple.voice.compact.ja-JP.Otoya', localService: true }
  ];
  const ANDROID = [
    { lang: 'ja-JP', name: '日本語 日本', voiceURI: 'ja-JP-language', localService: true },
    { lang: 'ja-JP', name: '日本語 日本', voiceURI: 'ja-jp-x-jab-local', localService: true },
    { lang: 'ja-JP', name: '日本語 日本', voiceURI: 'ja-jp-x-jab-network', localService: false },
    { lang: 'ja-JP', name: '日本語 日本', voiceURI: 'ja-jp-x-jac-local', localService: true }
  ];

  it('端末の日本語の声だけを選ぶ(同じ声の重なり・通信の要る声・ほかの言葉は外す)', () => {
    expect(japaneseVoiceIndexes(IOS)).toEqual([2, 3]);
    expect(japaneseVoiceIndexes(ANDROID)).toEqual([1, 3]);
    expect(japaneseVoiceIndexes(undefined)).toEqual([]);
  });

  it('★人ごとに声が違う(同じ人はいつも同じ)。声が1種類の端末でも高さで8通り。名前の無いコメントはふだんの声', () => {
    const ids = Array.from({ length: 200 }, (_, i) => `a:user${i}`);
    const kinds = (voices) => new Set(ids.map((id) => JSON.stringify(nativeVoiceToneFor(id, voices)))).size;
    expect(kinds([])).toBe(8);
    expect(kinds([1, 3])).toBe(16);
    expect(kinds([1, 3, 5, 7])).toBe(32);
    expect(nativeVoiceToneFor('a:user3', [1, 3])).toEqual(nativeVoiceToneFor('a:user3', [1, 3]));
    expect(nativeVoiceToneFor('')).toEqual({ pitch: 1.0, rate: 1.1 });
  });

  it('★読むときに、その人の声の番号を端末へ渡す', async () => {
    const f = fakeCap({ voices: ANDROID });
    const v = createNativeSpeechVoice({ cap: f.cap, Audio: FakeAudio });
    v.toggle();
    await flush();
    v.onRows([]);
    v.onRows([row(1, 'わこつ', { userId: 'a:user7' })]);
    expect(f.TextToSpeech.speak.mock.calls[0][0]).toMatchObject(nativeVoiceToneFor('a:user7', [1, 3]));
    expect([1, 3]).toContain(f.TextToSpeech.speak.mock.calls[0][0].voice);
  });

  it('その人の声を変えられて、次に開いても覚えている。読まない人にもできる', async () => {
    const f = fakeCap({ voices: ANDROID });
    const v = createNativeSpeechVoice({ cap: f.cap, Audio: FakeAudio });
    v.toggle();
    await flush();
    v.changeVoice('a:user7');
    const chosen = f.TextToSpeech.speak.mock.calls[0][0];
    expect(chosen).not.toMatchObject(nativeVoiceToneFor('a:user7', [1, 3]));
    const g = fakeCap({ voices: ANDROID });
    const again = createNativeSpeechVoice({ cap: g.cap, Audio: FakeAudio });
    again.wake();
    await flush();
    again.onRows([]);
    again.onRows([row(1, 'わこつ', { userId: 'a:user7' })]);
    expect(g.TextToSpeech.speak.mock.calls[0][0]).toMatchObject({ pitch: chosen.pitch, rate: chosen.rate, voice: chosen.voice });
    again.setMuted('a:user7', true);
    expect(again.isMuted('a:user7')).toBe(true);
    expect(again.onRows([row(2, 'また来た', { userId: 'a:user7' })])).toBe(0);
  });

  it('会場を開いたら読み上げを始める。前に自分で切った人は切れたまま', () => {
    const v = createNativeSpeechVoice({ cap: fakeCap().cap, Audio: FakeAudio });
    v.onByDefault();
    expect(v.isOn()).toBe(true);
    v.toggle();
    v.onByDefault();
    expect(v.isOn()).toBe(false);
  });

  it('★ギフト・本文の無い行は読まない。OFF の間は読まない(見たことだけ覚える)', () => {
    const f = fakeCap();
    const v = createNativeSpeechVoice({ cap: f.cap, Audio: FakeAudio });
    v.onRows([row(1, 'a')]);
    expect(v.onRows([row(1, 'a'), row(2, 'b')])).toBe(0);
    v.toggle();
    expect(v.onRows([row(2, 'b'), row(3, '花火', { kind: 'gift' }), row(4, '  ')])).toBe(0);
    expect(f.TextToSpeech.speak).not.toHaveBeenCalled();
  });

  it('★ON にしたら無音をくり返し鳴らす(画面を閉じても止められない)。OFF で止めて声も切る', async () => {
    const f = fakeCap();
    const v = createNativeSpeechVoice({ cap: f.cap, Audio: FakeAudio });
    v.toggle();
    await flush();
    expect(FakeAudio.last.loop).toBe(true);
    expect(FakeAudio.last.paused).toBe(false);
    expect(FakeAudio.last.src.startsWith('data:audio/wav;base64,')).toBe(true);
    expect(v.isReady()).toBe(true);
    v.toggle();
    expect(FakeAudio.last.paused).toBe(true);
    expect(f.TextToSpeech.stop).toHaveBeenCalledTimes(1);
    expect(v.isReady()).toBe(false);
  });

  it('声が鳴り始めたら番号と長さの目安を知らせる(会場の吹き出しを声に合わせる)', () => {
    const f = fakeCap();
    const v = createNativeSpeechVoice({ cap: f.cap, Audio: FakeAudio });
    const seen = [];
    v.onPlay((no, ms) => seen.push([no, ms]));
    v.toggle();
    v.onRows([]);
    v.onRows([row(5, 'こんにちは')]);
    expect(seen).toEqual([['5', 800]]);
    expect(v.pcState()).toBe('ok');
  });

  it('読む文字: URL は「リンク」・末尾の w は「わら」・長文は切る', () => {
    expect(speechTextForComment('見て https://example.com/x')).toBe('見て リンク');
    expect(speechTextForComment('それなwww')).toBe('それなわらわら');
    expect(speechTextForComment('草w')).toBe('草わら');
    const kana = (n) => Array.from({ length: n }, (_, i) => 'あいうえおかきくけこ'[i % 10]).join('');
    expect(speechTextForComment(kana(80))).toBe(`${kana(60)} 以下略`);
    expect(speechTextForComment('おめでとう88888')).toBe('おめでとうパチパチ');
    expect(speechTextForComment('   ')).toBe('');
  });

  it('無音の WAV は正しい形(RIFF/WAVE・8bit の無音)', () => {
    const b64 = silentWavDataUrl(0.01).split(',')[1];
    const bin = Buffer.from(b64, 'base64');
    expect(bin.subarray(0, 4).toString()).toBe('RIFF');
    expect(bin.subarray(8, 12).toString()).toBe('WAVE');
    expect(bin.readUInt32LE(40)).toBe(80);
    expect(bin[44]).toBe(128);
  });

  it('ボタンの文字: アプリの中は PC の VOICEVOX の案内を出さない', () => {
    const v = createNativeSpeechVoice({ cap: fakeCap().cap, Audio: FakeAudio });
    expect(phoneVoiceLabel(v).aria).toContain('この端末の声');
    expect(phoneVoiceLabel(v).aria).not.toContain('VOICEVOX');
  });

  it('配線: アプリの中は iPhone の声を先に選び、鏡の行を渡す。プラグインは mobile の依存に入っている', () => {
    // iPhone の声が最初。デモ(/live-view?v=demo)だけはその次にこの端末のブラウザの声(live-view-demo-voice.js)。
    expect(liveView).toContain('_voice = createNativeSpeechVoice()\n    || (_demo ? createDemoDeviceVoice() : null)\n    || createPhoneVoice(');
    expect(liveView).toContain("if (_voice && 'onRows' in _voice) _voice.onRows(restoreCommentTimelineRows(jsonBlob.commentTimelineMirror || null));");
    expect(mobilePkg.dependencies['@capacitor-community/text-to-speech']).toBeTruthy();
  });
});
