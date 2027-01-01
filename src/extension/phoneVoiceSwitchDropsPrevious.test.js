// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
import { createPhoneVoice } from '../../app/live-view-voice.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

describe('repro previous voice after switch', () => {
  it('decode that finishes after program switch does not play the previous clip', async () => {
    vi.stubGlobal('localStorage', { store: { nls_phone_voice_v1: 'on' }, getItem(k) { return this.store[k] ?? null; }, setItem(k, v) { this.store[k] = v; } });
    let pendingDecode = null;
    const started = [];
    class Ctx {
      state = 'running';
      destination = {};
      resume() {}
      createBuffer() { return {}; }
      createBufferSource() {
        const src = { connect() {}, onended: null, stop() { started.push('stop'); }, start() { started.push('start'); } };
        return src;
      }
      decodeAudioData(_b, ok) { pendingDecode = ok; }
    }
    let clips = [];
    let fetches = 0;
    const fetchImpl = async () => { fetches += 1; return { ok: true, json: async () => ({ clips }) }; };
    const v = createPhoneVoice({ token: 'tv', fetchImpl, Ctx, setIntervalImpl: () => 0 });
    const played = [];
    v.onPlay((no) => played.push(String(no)));
    v.wake();
    await sleep(20);
    const snap = (liveId, nos) => ({ phoneVoice: 'ok', commentTimelineMirror: { liveId, rows: nos.map((no) => ({ no: String(no), text: 'c' })) } });
    v.onSnapshot(snap('lv300000001', [1]));
    v.onRows([{ no: '1' }]);
    await sleep(20);
    await v.poll(); // remember
    clips = [{ no: '2', ogg: 'T2dnUw==' }];
    await v.poll();
    await sleep(10);
    const decoding = Boolean(pendingDecode);
    // switch while decode is pending
    v.onSnapshot(snap('lv300000002', [1]));
    v.onRows([{ no: '1' }]);
    if (pendingDecode) pendingDecode({ duration: 1 });
    await sleep(10);
    console.log('VOICE', JSON.stringify({ decoding, played, started, fetches, on: v.isOn(), ready: v.isReady() }));
    expect(decoding).toBe(true);
    expect(played).toEqual([]);
  });
});
