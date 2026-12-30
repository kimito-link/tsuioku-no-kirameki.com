// @vitest-environment happy-dom
// Issue #2377: 声の切り替え直後に、前のコメントが残っていると次の1件が読まれないことがある。
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VoicePlayer } from './voicePlayer.js';
import { resolveVoiceForUser } from './voiceAssignment.js';
import { createVoiceWarmup, withVoiceWarmup } from './voiceWarmup.js';
import { createVenueBubbleVoiceSyncState, startVenueSpeechBubbleVoice } from './venueBubbleVoiceSync.js';

describe('Issue #2377 声を変えた直後の読み上げ', () => {
  /** @type {any} */
  let player;
  beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(100000); });
  afterEach(() => { player?.stop(); vi.useRealTimers(); });

  /** @param {{synthMs?: number, playMs?: number}} [options] */
  function setup({ synthMs = 500, playMs = 100 } = {}) {
    const control = { slow14: false, playMs };
    /** @type {{text:string, speaker:number, at:number}[]} */
    const asked = [];
    /** @type {AbortSignal[]} */
    const signals = [];
    let ended = 0;
    /** @type {Function} */
    let changed = () => {};
    const warmup = createVoiceWarmup({
      initSpeaker: async () => true,
      warmQuery: async () => true
    });
    warmup.markWarm(3);
    const synth = withVoiceWarmup(warmup, (text, voice, opts) => {
      asked.push({ text, speaker: voice.styleId, at: Date.now() - 100000 });
      signals.push(opts.signal);
      return new Promise((resolve) => {
        let duration = synthMs;
        if (control.slow14 && voice.styleId === 14) {
          duration = 4000;
          control.slow14 = false;
        }
        const timer = setTimeout(() => resolve(new Uint8Array(100).buffer), duration);
        opts.signal?.addEventListener('abort', () => { clearTimeout(timer); resolve(null); });
      });
    });
    class FakeAudio extends EventTarget {
      play() {
        setTimeout(() => {
          this.dispatchEvent(new Event('playing'));
          setTimeout(() => { ended += 1; this.dispatchEvent(new Event('ended')); }, control.playMs);
        }, 20);
        return Promise.resolve();
      }
      pause() {}
    }
    player = new VoicePlayer({
      onToggle() {}, onDiag() {}, onStatus() {}, isObsMode: () => false,
      fetchSynthesizeVoice: synth,
      resolveVoice: resolveVoiceForUser,
      audioConstructor: FakeAudio,
      createObjectURL: () => 'x', revokeObjectURL() {},
      storageOnChanged: { addListener: (/** @type {Function} */ fn) => { changed = fn; } }
    });
    player.enabled = true;
    player.readingWanted = true;
    player.styleIds = [3, 8, 14];
    player._pipeline.limit = 1;
    player._watchVolumeSetting();
    const assign = (/** @type {number} */ styleId) => changed({
      nls_voice_assignments_v1: { newValue: { '10000001': { styleId, pitchOffset: 0, speedOffset: 0 } } }
    }, 'local');
    const readName = (/** @type {boolean} */ on) => changed({ nls_voice_read_name_enabled_v1: { newValue: on } }, 'local');
    assign(3);
    player.noteSpeakersInLive('lv888888888', ['10000001']);
    const state = createVenueBubbleVoiceSyncState();
    let n = 0;
    const say = (/** @type {string} */ text) => startVenueSpeechBubbleVoice(state, {
      key: 'c' + (++n), userId: '10000001', name: 'たろう', text
    }, {
      voicePlayer: player, primeBurst: false, arrivedAt: Date.now(),
      isOpen: () => true, showBubble: () => ({}),
      onSpeaking() {}, onDone() {}, onResolved() {},
      itemFields: { liveId: 'lv888888888' }
    });
    const waitAsked = async (/** @type {string} */ text, timeout = 10000) => {
      for (let t = 0; t < timeout; t += 20) {
        const found = asked.find(q => q.text.includes(text));
        if (found) return found;
        await vi.advanceTimersByTimeAsync(20);
      }
      return null;
    };
    const waitEnded = async (/** @type {number} */ count) => {
      for (let t = 0; t < 10000 && ended < count; t += 20) await vi.advanceTimersByTimeAsync(20);
      expect(ended).toBeGreaterThanOrEqual(count);
      await vi.advanceTimersByTimeAsync(0);
    };
    return { asked, signals, assign, readName, say, waitAsked, waitEnded, state, control };
  }

  /**
   * @param {'busy'|'slow'} mode
   * @param {boolean} waitForPlayback
   */
  async function sequence(mode, waitForPlayback) {
    const h = setup({ synthMs: 100, playMs: 50 });
    /** @type {[string, () => void][]} */
    const steps = [
      ['基準', () => {}],
      ['名前オン直後', () => h.readName(true)],
      ['名前オフ直後', () => h.readName(false)],
      ['声八直後', () => {
        if (mode === 'busy') h.control.playMs = 1000;
        h.assign(8);
      }],
      ['声十四直後', () => {
        if (mode === 'slow') h.control.slow14 = true;
        h.assign(14);
      }]
    ];
    let count = 0;
    let missing = '';
    for (const [text, act] of steps) {
      if (count > 0 && waitForPlayback) await h.waitEnded(count);
      act();
      h.say(text);
      count += 1;
      if (!await h.waitAsked(text)) { missing = text; break; }
    }
    return { h, missing };
  }

  it.each(/** @type {const} */ (['busy', 'slow']))('前のコメントが残ったまま次々届くと、%s の条件で声14の1件が読まれない', async (mode) => {
    const { h, missing } = await sequence(mode, false);
    expect(missing).toBe('声十四直後');
    expect(h.signals.every(s => !s.aborted)).toBe(true);
    expect(player._pipeline.blockedUntil).toBe(0);
    if (mode === 'busy') expect(player.diag.busySkipTotal).toBe(1);
    else expect(h.state.diag.timedOutDropped).toBe(1);
  });

  it.each(/** @type {const} */ (['busy', 'slow']))('前のコメントを読み終えてから切り替えると、%s の条件でも0ms後の1件を声14で読む', async (mode) => {
    const { h, missing } = await sequence(mode, true);
    expect(missing).toBe('');
    expect(h.asked.map(q => [q.text, q.speaker])).toEqual([
      ['基準', 3],
      ['たろう、名前オン直後', 3],
      ['名前オフ直後', 3],
      ['声八直後', 8],
      ['声十四直後', 14]
    ]);
    await h.waitEnded(5);
    expect(h.state.diag.shownWithVoice).toBe(5);
  });

  it('前の1件を作っている途中で8→14に切り替えても、前の依頼を切らず、終わってから声14で読む', async () => {
    const h = setup({ synthMs: 500, playMs: 100 });
    h.assign(8);
    h.say('前のコメント');
    expect(await h.waitAsked('前のコメント')).toMatchObject({ speaker: 8 });
    h.assign(14);
    h.say('切り替え直後のコメント');
    expect(h.signals[0].aborted).toBe(false);
    expect(h.asked).toHaveLength(1);
    expect(await h.waitAsked('切り替え直後のコメント')).toMatchObject({ speaker: 14 });
    expect(h.asked.find(q => q.text === '切り替え直後のコメント')?.at).toBeGreaterThanOrEqual(500);
    expect(h.signals.every(s => !s.aborted)).toBe(true);
    expect(player._pipeline.blockedUntil).toBe(0);
  });

  it('エンジンの完了が分からない中断のあとは、今までどおり新しい合成を止める', async () => {
    const h = setup({ synthMs: 500, playMs: 100 });
    h.assign(8);
    h.say('前のコメント');
    expect(await h.waitAsked('前のコメント')).toMatchObject({ speaker: 8 });
    player.stop({ abortSynth: true });
    const blocked = player._pipeline.blockedUntil;
    expect(blocked).toBe(Date.now() + 75000);
    h.assign(14);
    h.say('中断のあとのコメント');
    await vi.advanceTimersByTimeAsync(10000);
    expect(h.asked.some(q => q.text === '中断のあとのコメント')).toBe(false);
    expect(player._pipeline.blockedUntil).toBeGreaterThan(Date.now());
  });
});
