import { describe, it, expect, vi, afterEach } from 'vitest';
import { createPhoneVoice } from '../../app/live-view-voice.js';

const okJson = (clips) => ({ ok: true, json: async () => ({ clips }) });
const flush = () => new Promise((r) => setTimeout(r, 0));

// スマホの読み上げ: 音が止まっている間(別アプリから戻った直後など)に届いた声は、
// タップで音が起きても次の取得(3秒後)まで鳴らなかった。resume は後から効くため、起きた時点で鳴らす。
describe('スマホの読み上げは、音が起きたらたまっていた声をすぐ鳴らす', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('止まっている間に届いた声を、resume が効いた時点で鳴らす', async () => {
    vi.stubGlobal('localStorage', { getItem: () => 'on', setItem: () => {} });
    /** @type {() => void} */
    let wakeUp = () => {};
    class Ctx extends EventTarget {
      state = 'suspended';
      destination = {};
      resume() {
        // 端末が音を返すまで少しかかる。テストでは手で起こす。
        return new Promise((ok) => { wakeUp = () => { this.state = 'running'; this.dispatchEvent(new Event('statechange')); ok(undefined); }; });
      }
      createBuffer() { return {}; }
      createBufferSource() { return { connect() {}, start() {}, onended: null }; }
      decodeAudioData(_b, ok) { ok({ duration: 1 }); }
    }
    const fetchImpl = vi.fn()
      .mockResolvedValueOnce(okJson([]))
      .mockResolvedValueOnce(okJson([{ no: '8', ogg: 'AA==' }]));
    const v = createPhoneVoice({ token: 't', fetchImpl, Ctx, setIntervalImpl: () => 0 });
    await flush(); // 最初の取得は覚えるだけ
    const played = [];
    v.onPlay((no) => played.push(no));
    v.wake(); // タップ: resume は後から効く
    await v.poll(); // まだ止まっている間に声が届く
    expect(played).toEqual([]);
    wakeUp(); // resume が効く
    await flush();
    expect(played).toEqual(['8']);
  });
});
