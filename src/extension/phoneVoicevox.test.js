import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createNativeSpeechVoice } from '../../app/live-view-native-voice.js';
import { VOICEVOX_VOICE_COUNT, voicevoxToneOf } from '../../app/live-view-voicevox.js';

const flush = async () => { for (let i = 0; i < 20; i += 1) await Promise.resolve(); };
const row = (no, userId = `a:u${no}`) => ({ no: String(no), text: `コメント${no}`, kind: 'chat', userId });

/** @param {{ load?: () => Promise<any>, synthMs?: number, prepare?: any }} [o] */
function fakeApp(o = {}) {
  let id = 0;
  const ends = [];
  const Voicevox = {
    load: vi.fn(o.load || (async () => ({ loadMs: 1 }))),
    prepare: vi.fn(o.prepare || (async () => ({ id: (id += 1), durationMs: 1000, synthMs: o.synthMs ?? 300 }))),
    play: vi.fn(() => new Promise((done) => ends.push(done))),
    stop: vi.fn(async () => { ends.splice(0).forEach((f) => f()); }),
    unload: vi.fn(async () => {})
  };
  const TextToSpeech = { getSupportedVoices: async () => ({ voices: [] }), speak: vi.fn(async () => {}), stop: async () => {} };
  const cap = { isNativePlatform: () => true, isPluginAvailable: () => true, Plugins: { TextToSpeech, Voicevox } };
  return { cap, Voicevox, TextToSpeech, end: async () => { ends.shift()?.(); await flush(); } };
}

async function start(f) {
  const v = createNativeSpeechVoice({ cap: f.cap, Audio: null });
  v.toggle();
  v.onRows([]);
  await flush();
  return v;
}

describe('アプリの中の VOICEVOX で読み上げる', () => {
  beforeEach(() => {
    const kept = new Map();
    vi.stubGlobal('localStorage', { getItem: (k) => kept.get(k) ?? null, setItem: (k, x) => kept.set(k, x) });
  });

  it('★鳴っている間に次の声を作り、鳴り終わったら続けて鳴らす。吹き出しには本当の長さを知らせる', async () => {
    const f = fakeApp();
    const v = await start(f);
    const played = [];
    v.onPlay((no, ms) => played.push([no, ms]));
    v.onRows([row(1), row(2), row(3)]);
    await flush();
    expect(played).toEqual([['1', 1000]]);
    expect(f.Voicevox.prepare).toHaveBeenCalledTimes(2);
    await f.end();
    expect(f.Voicevox.play.mock.calls.map(([x]) => x.id)).toEqual([1, 2]);
    expect(f.Voicevox.prepare).toHaveBeenCalledTimes(3);
    expect(f.TextToSpeech.speak).not.toHaveBeenCalled();
    expect(v.credit()).toContain('VOICEVOX:ずんだもん');
  });

  it('人ごとに声が違い、同じ人は同じ声。変えると違う声になる', async () => {
    const tones = Array.from({ length: VOICEVOX_VOICE_COUNT }, (_, i) => JSON.stringify(voicevoxToneOf(i)));
    expect(new Set(tones).size).toBe(21);
    expect(tones.join()).not.toMatch(/"styleId":10\b/); // 雨晴はうは使わない
    const f = fakeApp();
    const v = await start(f);
    v.tryVoice('a:x');
    v.tryVoice('a:x');
    v.changeVoice('a:x');
    await flush();
    const [a, b, c] = f.Voicevox.prepare.mock.calls.map(([x]) => JSON.stringify(x));
    expect(a).toBe(b);
    expect(c).not.toBe(a);
  });

  it('使えるか決まるまで読み始めない。使えない端末では端末の声で読む', async () => {
    let fail;
    const f = fakeApp({ load: () => new Promise((_, no) => { fail = no; }) });
    const v = await start(f);
    v.onRows([row(1)]);
    await flush();
    expect(f.TextToSpeech.speak).not.toHaveBeenCalled();
    fail(new Error('old'));
    await flush();
    expect(f.TextToSpeech.speak).toHaveBeenCalledTimes(1);
    expect(v.credit()).toBe('');
  });

  it('作るのに失敗したコメントは端末の声で読む', async () => {
    const f = fakeApp({ prepare: async () => { throw new Error('x'); } });
    const v = await start(f);
    v.onRows([row(1)]);
    await flush();
    expect(f.TextToSpeech.speak).toHaveBeenCalledTimes(1);
  });

  it('★声を作るのが追いつかない端末では、端末の声に切り替える', async () => {
    const f = fakeApp({ synthMs: 1500 });
    const v = await start(f);
    for (let i = 1; i <= 7; i += 1) {
      v.onRows([row(i)]);
      await flush();
      await f.end();
    }
    expect(f.Voicevox.prepare).toHaveBeenCalledTimes(5);
    expect(f.TextToSpeech.speak).toHaveBeenCalledTimes(2);
    expect(f.Voicevox.unload).toHaveBeenCalledTimes(1);
    expect(v.credit()).toContain('VOICEVOX:ずんだもん'); // ここまでに鳴らした声の分
  });

  it('読み上げを切ると、作りかけの声も鳴らない', async () => {
    let make;
    const f = fakeApp({ prepare: () => new Promise((ok) => { make = ok; }) });
    const v = await start(f);
    v.onRows([row(1)]);
    await flush();
    v.toggle();
    make({ id: 1, durationMs: 1000, synthMs: 1 });
    await flush();
    expect(f.Voicevox.play).not.toHaveBeenCalled();
    expect(f.TextToSpeech.speak).not.toHaveBeenCalled();
    expect(f.Voicevox.stop).toHaveBeenCalled();
  });

  it('★読み上げ中に「声を聞く」を押すと、聞かせ終わってから次のコメントを読む', async () => {
    const f = fakeApp();
    const v = await start(f);
    v.onRows([row(1), row(2)]);
    await flush();
    v.tryVoice('a:x');
    await flush();
    expect(f.Voicevox.stop).toHaveBeenCalledTimes(1); // 1件目はここで止まる
    expect(f.Voicevox.play).toHaveBeenCalledTimes(2);
    await f.end(); // 聞かせた声
    expect(f.Voicevox.play).toHaveBeenCalledTimes(3);
  });

  it('★切ってすぐ入れ直しても、切る前のコメントは読まず、新しいコメントは読む', async () => {
    const makes = [];
    const f = fakeApp({ prepare: () => new Promise((ok) => makes.push(ok)) });
    const v = await start(f);
    v.onRows([row(1)]);
    await flush();
    v.toggle();
    v.toggle();
    makes[0]({ id: 1, durationMs: 1000, synthMs: 1 });
    await flush();
    expect(f.Voicevox.play).not.toHaveBeenCalled();
    v.onRows([row(1), row(2)]);
    makes[1]({ id: 2, durationMs: 1000, synthMs: 1 });
    await flush();
    expect(f.Voicevox.play.mock.calls).toEqual([[{ id: 2 }]]);
    expect(f.TextToSpeech.speak).not.toHaveBeenCalled();
  });

  it('★読み上げを入れたまま開き直すと、画面に触らなくても読み始める', async () => {
    localStorage.setItem('nls_phone_voice_v1', 'on');
    const f = fakeApp();
    const v = createNativeSpeechVoice({ cap: f.cap, Audio: null });
    v.onRows([]);
    v.onRows([row(1)]);
    await flush();
    expect(f.Voicevox.play).toHaveBeenCalledTimes(1);
  });

  it('作り終えていた声は、端末の声に切り替わったあとでも VOICEVOX で鳴らす', async () => {
    const f = fakeApp({ synthMs: 1500 });
    const v = await start(f);
    for (let n = 1; n <= 7; n += 1) {
      v.onRows([row(n), row(n + 1)]);
      await flush();
      await f.end();
    }
    expect(f.Voicevox.prepare).toHaveBeenCalledTimes(5);
    expect(f.Voicevox.play).toHaveBeenCalledTimes(5);
    expect(f.TextToSpeech.speak.mock.calls.map(([x]) => x.text)).toEqual(['コメント6', 'コメント7', 'コメント8']);
  });

  it('読み上げを切ったままでも、VOICEVOX の声を選んで聞ける', async () => {
    const f = fakeApp();
    const v = createNativeSpeechVoice({ cap: f.cap, Audio: null });
    await v.changeVoice('a:x');
    await flush();
    expect(f.Voicevox.play).toHaveBeenCalledTimes(1);
    expect(f.TextToSpeech.speak).not.toHaveBeenCalled();
  });
});
