/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { VoicePlayer } from '../lib/voicePlayer.js';
import { KEY_MIC_LISTENING_UNTIL, KEY_SOUND_MUTED, KEY_VOICE_INPUT_OK } from '../lib/storageKeys.js';
import { ytMergedStorageKey } from '../lib/youtube/ytMergedIsolation.js';

/** 保存と知らせだけの chrome */
function fakeChrome() {
  /** @type {Record<string, any>} */
  const data = {};
  const listeners = [];
  return {
    data,
    storage: {
      onChanged: { addListener: (fn) => listeners.push(fn) },
      local: {
        get: async (keys) => Object.fromEntries([].concat(keys).filter((k) => k in data).map((k) => [k, data[k]])),
        set: async (bag) => {
          const changes = Object.fromEntries(Object.entries(bag).map(([k, v]) => [k, { oldValue: data[k], newValue: v }]));
          Object.assign(data, bag);
          for (const fn of listeners) fn(changes, 'local');
        }
      }
    }
  };
}

/** @type {any[]} */
let recs = [];
class FakeRecognition {
  constructor() { recs.push(this); this.starts = 0; }
  start() { this.starts += 1; this.onstart?.(); }
  abort() { this.aborted = true; }
  say(text, isFinal = true) {
    this.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: text }], { isFinal })] });
  }
}
const flush = () => new Promise((r) => { setTimeout(r, 0); });

beforeEach(() => {
  vi.resetModules();
  recs = [];
  document.head.replaceChildren();
  document.body.replaceChildren();
  vi.stubGlobal('chrome', fakeChrome());
  window.webkitSpeechRecognition = FakeRecognition;
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  delete window.webkitSpeechRecognition;
});

describe('ミュート', () => {
  it('押した瞬間に知らせが届き、別の画面のミュートにも追いつく', async () => {
    const { watchSoundHush, setSoundMuted } = await import('./soundHush.js');
    const seen = [];
    watchSoundHush((h) => seen.push(h.quiet));
    await flush();
    setSoundMuted(true);
    expect(seen.at(-1)).toBe(true);
    await flush();
    expect(chrome.data[KEY_SOUND_MUTED]).toBe(true);
    await chrome.storage.local.set({ [KEY_SOUND_MUTED]: false });
    expect(seen.at(-1)).toBe(false);
  });

  it('保存値を読み終える前に押したミュートを、あとから届いた古い値で戻さない', async () => {
    const { watchSoundHush, setSoundMuted } = await import('./soundHush.js');
    /** @type {(bag: object) => void} */
    let answer = () => {};
    chrome.storage.local.get = () => new Promise((r) => { answer = r; });
    const seen = [];
    watchSoundHush((h) => seen.push(h.muted));
    setSoundMuted(true);
    answer({ [KEY_SOUND_MUTED]: false });
    await flush();
    expect(seen.at(-1)).toBe(true);
  });

  it('聞き取りの印は、消す人がいなくなっても8秒で切れる', async () => {
    vi.useFakeTimers();
    const { watchSoundHush } = await import('./soundHush.js');
    const seen = [];
    watchSoundHush((h) => seen.push(h));
    await vi.advanceTimersByTimeAsync(0);
    await chrome.storage.local.set({ [KEY_MIC_LISTENING_UNTIL]: Date.now() + 8000 });
    expect(seen.at(-1)).toEqual({ muted: false, quiet: true });
    await vi.advanceTimersByTimeAsync(8100);
    expect(seen.at(-1)).toEqual({ muted: false, quiet: false });
  });

  it('ボタンは読み上げ ON かミュート中だけ見える', async () => {
    const { mountMuteButton } = await import('./muteButton.js');
    const voice = document.createElement('button');
    document.body.append(voice);
    const mute = mountMuteButton(voice);
    await flush();
    expect(voice.nextElementSibling).toBe(mute.button);
    expect(mute.button.hidden).toBe(true);
    mute.setReading(true);
    expect(mute.button.hidden).toBe(false);
    mute.button.click();
    expect(mute.button.textContent).toBe('ミュート中');
    mute.setReading(false);
    expect(mute.button.hidden).toBe(false);
    mute.button.click();
    expect(mute.button.hidden).toBe(true);
  });

  it('VoicePlayer: 今の声と待ちを止め、ミュート中に届いた分は読まずに吹き出しへ知らせる', () => {
    const player = new VoicePlayer({ onToggle() {}, onDiag() {}, onStatus() {}, isObsMode: () => false });
    const stopCurrent = vi.fn();
    const waiting = { kind: 'comment', text: 'まち', onDropped: vi.fn() };
    player.enabled = true;
    player.readingWanted = true;
    player.stopCurrent = stopCurrent;
    player.queue = [waiting];
    player.setHushed(true);
    expect(stopCurrent).toHaveBeenCalledOnce();
    expect(waiting.onDropped).toHaveBeenCalledOnce();
    const late = { kind: 'comment', text: 'あとから', onDropped: vi.fn() };
    player.enqueue([late]);
    expect(late.onDropped).toHaveBeenCalledOnce();
    expect(player.queue).toEqual([]);
    expect(player.readingWanted).toBe(true);
  });

  it('効果音も鳴らず、鳴っている音は止まる', async () => {
    const { setEffectSoundsHushed, playEffectSound: play } = await import('../lib/effectSoundPlayer.js');
    const audio = { play: vi.fn(async () => {}), pause: vi.fn(), volume: 1 };
    vi.stubGlobal('Audio', function Audio() { return audio; });
    const deps = { paths: { ding: 'a.mp3' }, getUrl: (p) => p, guardMs: 0 };
    expect(play('ding', { ...deps, nowMs: 1 })).toBe('played');
    setEffectSoundsHushed(true);
    expect(audio.pause).toHaveBeenCalled();
    expect(play('ding', { ...deps, nowMs: 9e9 })).toBe('guarded');
    expect(audio.play).toHaveBeenCalledOnce();
  });
});

describe('音声入力', () => {
  async function mount(value = '') {
    const { mountVoiceInput } = await import('./voiceInputButton.js');
    const { startVoiceInputSession } = await import('./voiceInputSession.js');
    document.body.innerHTML = '<form><div><input maxlength="10"></div></form>';
    const input = document.querySelector('input');
    input.value = value;
    const submit = vi.fn((e) => e.preventDefault());
    document.querySelector('form').addEventListener('submit', submit);
    const showError = vi.fn();
    mountVoiceInput({ field: input.parentElement, input, faceUrl: 'link.png', showError, start: startVoiceInputSession });
    return { input, submit, showError, button: document.querySelector('.nl-mic-btn'), intro: document.querySelector('.nl-mic-intro') };
  }

  it('最初は Google に送ることを見せ、始めるまでマイクを使わない', async () => {
    const { button, intro } = await mount();
    intro.showPopover = vi.fn();
    intro.hidePopover = vi.fn();
    button.click();
    await flush();
    expect(intro.showPopover).toHaveBeenCalledOnce();
    expect(intro.textContent).toContain('Google に送られます');
    expect(recs).toHaveLength(0);
    intro.querySelector('[value=ok]').click();
    await flush();
    expect(recs).toHaveLength(1);
    expect(chrome.data[KEY_VOICE_INPUT_OK]).toBe(true);
  });

  it('話した言葉が欄に入り、送信はしない。手で直したら聞き取りを止める', async () => {
    chrome.data[KEY_VOICE_INPUT_OK] = true;
    const { input, submit, button } = await mount('えっと');
    button.click();
    await flush();
    expect(chrome.data[KEY_MIC_LISTENING_UNTIL]).toBeGreaterThan(Date.now());
    recs[0].say('こんに', false);
    expect(input.value).toBe('えっとこんに');
    recs[0].say('こんにちは');
    expect(input.value).toBe('えっとこんにちは');
    recs[0].onend();
    expect(recs[0].starts).toBe(2);
    expect(submit).not.toHaveBeenCalled();
    input.value = 'なおした';
    input.dispatchEvent(new Event('input'));
    expect(recs[0].aborted).toBe(true);
    expect(chrome.data[KEY_MIC_LISTENING_UNTIL]).toBe(0);
    recs[0].say('まだ話す');
    expect(input.value).toBe('なおした');
  });

  it('文字数の上限で止まり、送ると止まる', async () => {
    chrome.data[KEY_VOICE_INPUT_OK] = true;
    const { input, button } = await mount();
    button.click();
    await flush();
    recs[0].say('あいうえおかきくけこさしすせそ');
    expect(input.value).toBe('あいうえおかきくけこ');
    expect(recs[0].aborted).toBe(true);
    input.value = '';
    button.click();
    await flush();
    input.form.dispatchEvent(new Event('submit', { cancelable: true }));
    expect(recs[1].aborted).toBe(true);
  });

  it('止められているページと、許可されなかったときは理由を出す', async () => {
    chrome.data[KEY_VOICE_INPUT_OK] = true;
    const { showError, button } = await mount();
    button.click();
    await flush();
    recs[0].onerror({ error: 'not-allowed' });
    expect(showError.mock.lastCall[0]).toContain('許可');
    document.featurePolicy = { allowsFeature: () => false };
    button.click();
    await flush();
    delete document.featurePolicy;
    expect(recs).toHaveLength(1);
    expect(showError.mock.lastCall[0]).toContain('マイクを使えません');
    expect(document.querySelector('.is-listening')).toBeNull();
  });

  it('素早く2回押しても、聞き取りは1本だけ', async () => {
    chrome.data[KEY_VOICE_INPUT_OK] = true;
    const { button } = await mount();
    button.click();
    button.click();
    await flush();
    expect(recs).toHaveLength(1);
  });

  it('拡張の入れ替え直後に押したら理由を出し、聞き取りが始まらなかったときは終わりにする', async () => {
    chrome.data[KEY_VOICE_INPUT_OK] = true;
    const { showError, button } = await mount();
    const { local } = chrome.storage;
    chrome.storage.local = undefined;
    button.click();
    await flush();
    expect(showError.mock.lastCall[0]).toContain('拡張が新しくなりました');
    chrome.storage.local = local;
    vi.spyOn(FakeRecognition.prototype, 'start').mockImplementation(() => { throw new Error('InvalidStateError'); });
    button.click();
    await flush();
    expect(showError.mock.lastCall[0]).toContain('もう一度押してください');
    expect(document.querySelector('.is-listening')).toBeNull();
    vi.restoreAllMocks();
  });

  it('15秒だまると自分で止まる', async () => {
    vi.useFakeTimers();
    const { startVoiceInputSession } = await import('./voiceInputSession.js');
    const onEnd = vi.fn();
    startVoiceInputSession({ onText() {}, onEnd });
    vi.advanceTimersByTime(14_000);
    recs[0].say('はい');
    vi.advanceTimersByTime(14_000);
    expect(onEnd).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1000);
    expect(onEnd).toHaveBeenCalledExactlyOnceWith('');
    expect(recs[0].aborted).toBe(true);
  });
});

describe('どの画面も同じ部品を通る', () => {
  const read = (/** @type {string} */ p) => readFileSync(p, 'utf8');
  it.each([
    'src/extension/venueBar.js',
    'src/extension/popup/wirePanelVoiceReadingButton.js',
    'src/extension/comeview-entry.js'
  ])('%s はミュートボタンを出し、読み上げを ON にするとミュートを解く', (file) => {
    expect(read(file)).toContain('mountMuteButton(');
    expect(read(file)).toContain('setSoundMuted(false)');
  });
  it.each(['src/extension/venueBar.js', 'src/extension/popup-entry.js'])('%s の発言欄にマイクが付く', (file) => {
    expect(read(file)).toContain('mountVoiceInput(');
  });
  it('声を文字にする所は1つだけで、聞き取ったあと自動で送らない', () => {
    expect(read('src/extension/popup-entry.js')).not.toMatch(/SpeechRecognition|voiceAutoSend/);
    expect(read('src/extension/voiceInputButton.js')).not.toMatch(/requestSubmit|submitComment/);
  });
  it('ミュートと聞き取りの印は、ニコ生版と他サービス版で同じ置き場', () => {
    for (const key of [KEY_SOUND_MUTED, KEY_MIC_LISTENING_UNTIL, KEY_VOICE_INPUT_OK]) expect(ytMergedStorageKey(key)).toBe(key);
  });
});
