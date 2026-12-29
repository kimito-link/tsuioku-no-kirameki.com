// @vitest-environment happy-dom
// 2026-12-28: 声を作っている途中でミュートすると、解いても最大75秒 VOICEVOX に頼まず無音だった。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VoicePlayer } from './voicePlayer.js';
import { StreamedVoice } from './voiceStream.js';

const WAV = new Uint8Array(100).buffer;

describe('ミュートと作りかけの声', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  /** 声づくりに 500ms かかり、頼みを切ると null を返すエンジン。 */
  function setup(synth) {
    /** @type {{ at: number, text: string }[]} */
    const asked = [];
    /** @type {string[]} */
    const played = [];
    /** @type {AbortSignal[]} */
    const signals = [];
    const fetchSynthesizeVoice = vi.fn((text, _voice, opts) => {
      asked.push({ at: Date.now(), text });
      signals.push(opts.signal);
      return synth ? synth(opts) : new Promise((resolve) => {
        const timer = setTimeout(() => resolve(WAV), 500);
        opts.signal?.addEventListener('abort', () => { clearTimeout(timer); resolve(null); });
      });
    });
    class FakeAudio {
      constructor() { this.on = /** @type {Record<string, Function>} */ ({}); }
      addEventListener(name, fn) { this.on[name] = fn; }
      removeEventListener() {}
      pause() {}
      play() { played.push(asked.at(-1)?.text || ''); setTimeout(() => this.on.ended?.(), 100); return Promise.resolve(); }
    }
    const player = new VoicePlayer({
      onToggle() {}, onDiag() {}, onStatus() {}, isObsMode: () => false, fetchSynthesizeVoice,
      resolveVoice: () => ({ styleId: 3, pitchOffset: 0, speedOffset: 0 }),
      audioConstructor: FakeAudio, createObjectURL: () => 'x', revokeObjectURL() {}
    });
    player.enabled = true;
    player.readingWanted = true;
    player.styleIds = [3];
    const say = (text, hooks = {}) => player.enqueue([{ kind: 'comment', text, userId: `1${text.length}`, nickname: '', liveId: 'lv1', ...hooks }]);
    return { player, say, asked, played, signals };
  }

  it('再生終了の通知が届かない声は、時間切れで音も止める', async () => {
    const { player, say } = setup(() => Promise.resolve(WAV));
    const pause = vi.fn();
    player.audioConstructor = class extends EventTarget {
      play() { this.dispatchEvent(new Event('playing')); return Promise.resolve(); }
      pause() { pause(); }
    };
    say('再生の途中で止まった声');
    await vi.advanceTimersByTimeAsync(20001);
    expect(player.diag.playbackTimeoutTotal).toBe(1);
    expect(pause).toHaveBeenCalledOnce();
  });

  it('合唱の声も終了通知がなければ時間切れで止める', async () => {
    const { player } = setup();
    const pause = vi.fn();
    player.audioConstructor = class extends EventTarget {
      play() { return Promise.resolve(); }
      pause() { pause(); }
    };
    vi.spyOn(player._clipCache, 'get').mockReturnValue({ wav: WAV });
    player._playChorusOverlays({ body: '888', userKey: 'a', chorus: ['b'] }, 0, 1);
    await vi.advanceTimersByTimeAsync(500);
    expect(player._chorusAudios.size).toBe(1);
    await vi.advanceTimersByTimeAsync(10000);
    expect(pause).toHaveBeenCalledOnce();
  });

  it('作っている途中でミュートしても、解いたあとのコメントをすぐ頼む。途中の声は鳴らさない', async () => {
    const { player, say, asked, played, signals } = setup();
    const onDropped = vi.fn();
    say('まえのこえ', { onDropped });
    await vi.advanceTimersByTimeAsync(100);
    player.setHushed(true);
    await vi.advanceTimersByTimeAsync(3000);
    expect(signals[0].aborted).toBe(false);
    expect(onDropped).toHaveBeenCalled();
    expect(played).toEqual([]);
    player.setHushed(false);
    const t0 = Date.now();
    say('ミュートをといたあと');
    await vi.advanceTimersByTimeAsync(1500);
    expect(asked.at(-1)?.text).toContain('といた');
    expect((asked.at(-1)?.at || 0) - t0).toBeLessThan(500);
    expect(played).toHaveLength(1);
  });

  it('作り終わる前に解いたら、エンジンが空くのを待ってから頼む(重ねて頼まない)', async () => {
    const { player, say, asked, played } = setup();
    say('まえのこえ');
    await vi.advanceTimersByTimeAsync(100);
    player.setHushed(true);
    player.setHushed(false);
    say('ミュートをといたあと');
    await vi.advanceTimersByTimeAsync(200);
    expect(asked).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1500);
    expect(asked).toHaveLength(2);
    expect(played).toHaveLength(1);
  });

  it('少しずつ届く声の途中でミュートしても、最後まで受け取ってから次を頼む', async () => {
    const cancel = vi.fn();
    const stream = new StreamedVoice(16000);
    stream._cancel = cancel;
    let first = true;
    const { player, say, asked } = setup(() => {
      if (!first) return Promise.resolve(WAV);
      first = false;
      setTimeout(() => stream.finish(), 1000);
      return Promise.resolve(stream);
    });
    player.createStreamedAudio = () => /** @type {any} */ ({ addEventListener() {}, removeEventListener() {}, play: async () => {}, pause: () => stream.cancel() });
    say('まえのこえ');
    await vi.advanceTimersByTimeAsync(100);
    player.setHushed(true);
    await vi.advanceTimersByTimeAsync(2000);
    expect(cancel).not.toHaveBeenCalled();
    player.setHushed(false);
    say('ミュートをといたあと');
    await vi.advanceTimersByTimeAsync(1000);
    expect(asked.at(-1)?.text).toContain('といた');
  });

  /** つなぎ直しに要る返事だけを足す。 */
  function connectable(player) {
    player.probeVoicevoxAlive = async () => ({ ok: true, reason: '' });
    player.fetchVoiceStyleIds = async () => [3];
    player.lightSpeaker = null;
  }

  it.each([
    ['読み上げを OFF にしてすぐ ON に戻し', async (player) => {
      player.disable({ persist: false });
      await player.enable({ persist: false });
    }],
    ['別の配信へ移っ', async (player) => {
      player.setPageTarget('lv1');
      player.setPageTarget('lv2');
      player.setPageAllowed(true);
    }]
  ])('作っている途中で%sても、次のコメントをすぐ読み、途中の声は鳴らさない', async (_name, act) => {
    const { player, say, asked, played, signals } = setup();
    connectable(player);
    say('まえのこえ');
    await vi.advanceTimersByTimeAsync(100);
    const acting = act(player);
    await vi.advanceTimersByTimeAsync(10);
    await acting;
    expect(player.enabled).toBe(true);
    say('もどしたあとのこえ');
    await vi.advanceTimersByTimeAsync(2000);
    expect(signals[0].aborted).toBe(false);
    expect(asked).toHaveLength(2);
    expect(played).toHaveLength(1);
    expect(played[0]).toContain('もどした');
  });

  it('作っている途中で人ごとの声を替えても、次のコメントをすぐ頼み、替えた人の分は新しい声で作り直す', async () => {
    /** @type {Function} */
    let changed = () => {};
    const { player, say, asked, played, signals } = setup();
    player.storageOnChanged = /** @type {any} */ ({ addListener: (/** @type {Function} */ fn) => { changed = fn; } });
    player._watchVolumeSetting();
    say('まえのこえ', { userId: '7' });
    await vi.advanceTimersByTimeAsync(100);
    changed({ nls_voice_assignments_v1: { newValue: { 7: { styleId: 8 } } } }, 'local');
    say('かえたあとのこえ');
    await vi.advanceTimersByTimeAsync(3000);
    expect(signals[0].aborted).toBe(false);
    expect(asked).toHaveLength(3);
    expect(played).toHaveLength(2);
  });

  it('返事が来なくなったエンジンを立て直すときは、今までどおり依頼を切る', async () => {
    const { player, say, signals } = setup(() => new Promise(() => {}));
    say('まえのこえ');
    await vi.advanceTimersByTimeAsync(100);
    player.stop({ abortSynth: true });
    expect(signals[0].aborted).toBe(true);
  });
});
