import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPhoneVoice } from '../../app/live-view-voice.js';

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('スマホの読み上げを切ったら、いま鳴っている声も止まる', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('読んでいる途中で切る', async () => {
    vi.stubGlobal('localStorage', { getItem: () => 'on', setItem: () => {} });
    const stop = vi.fn();
    class Ctx extends EventTarget {
      state = 'running';
      destination = {};
      async resume() {}
      createBuffer() { return {}; }
      createBufferSource() { return { connect() {}, start() {}, stop, onended: null }; }
      decodeAudioData(_b, ok) { ok({ duration: 9 }); }
    }
    const clips = [[], [{ no: '8', ogg: 'AA==' }]];
    const v = createPhoneVoice({
      token: 't', Ctx, setIntervalImpl: () => 0,
      fetchImpl: async () => ({ ok: true, json: async () => ({ clips: clips.shift() ?? [] }) })
    });
    await flush();
    const played = [];
    v.onPlay((no) => played.push(no));
    v.wake();
    await v.poll();
    await flush();
    expect(played).toEqual(['8']);
    expect(stop).not.toHaveBeenCalled();
    v.toggle();
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
