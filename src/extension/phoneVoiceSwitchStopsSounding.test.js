// @vitest-environment happy-dom
import { describe, it, expect, vi } from 'vitest';
import { createPhoneVoice } from '../../app/live-view-voice.js';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
describe('playing voice after switch', () => {
  it('stops a clip that is already sounding when the program switches', async () => {
    vi.stubGlobal('localStorage', { getItem: () => 'on', setItem() {} });
    const events = [];
    class Ctx {
      state = 'running';
      destination = {};
      resume() {}
      createBuffer() { return {}; }
      createBufferSource() {
        const src = { connect() {}, onended: null, stop() { events.push('stop'); }, start() { events.push('start'); } };
        return src;
      }
      decodeAudioData(_b, ok) { ok({ duration: 1 }); }
    }
    let clips = [];
    const v = createPhoneVoice({ token: 'tv', fetchImpl: async () => ({ ok: true, json: async () => ({ clips }) }), Ctx, setIntervalImpl: () => 0 });
    v.wake();
    await sleep(20);
    const snap = (liveId, nos) => ({ phoneVoice: 'ok', commentTimelineMirror: { liveId, rows: nos.map((no) => ({ no: String(no) })) } });
    v.onSnapshot(snap('lv300000001', [1]));
    v.onRows([{ no: '1' }]);
    await v.poll();
    clips = [{ no: '2', ogg: 'T2dnUw==' }];
    await v.poll();
    await sleep(10);
    const before = events.slice();
    v.onSnapshot(snap('lv300000002', [1]));
    await sleep(10);
    console.log('PLAY', JSON.stringify({ before, after: events }));
    expect(before).toContain('start');
    expect(events).toContain('stop');
  });
});
