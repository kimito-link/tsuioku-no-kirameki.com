// @vitest-environment happy-dom
import { describe, it, expect } from 'vitest';
import { createPhoneSoundPlayer, mountPhoneSoundUi } from '../../app/live-view-sound.js';

// スマホの WEB版の効果音: AudioContext は別アプリから戻ると止まる(iPhone は interrupted)。
// 前は「最初の1回のタップ」でしか起こさず、止まったことも表示に出ないため、
// ボタンは 🔊 のまま音だけ鳴らなくなっていた。起こした直後も resume が後から効くので「タップで音」のまま残っていた。
class FakeCtx extends EventTarget {
  state = 'suspended';
  destination = {};
  resume() {
    return Promise.resolve().then(() => { this.state = 'running'; this.dispatchEvent(new Event('statechange')); });
  }
  createBuffer() { return {}; }
  createBufferSource() { return { connect() {}, start() {} }; }
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('スマホの効果音を、止まったら次のタップで起こし直す', () => {
  it('起こした後・止まった後のボタンの表示が今の状態に合う', async () => {
    localStorage.setItem('nls_phone_sound_v1', 'on');
    /** @type {FakeCtx|null} */
    let made = null;
    const Ctx = class extends FakeCtx { constructor() { super(); made = this; } };
    const player = createPhoneSoundPlayer({ Ctx, fetchImpl: () => Promise.reject(new Error('no')) });
    mountPhoneSoundUi(player);
    const btn = /** @type {HTMLButtonElement} */ (document.getElementById('lvWebSoundBtn'));
    expect(btn.textContent).toBe('🔊 タップで音');

    document.dispatchEvent(new Event('pointerdown'));
    await flush();
    expect(player.isReady()).toBe(true);
    expect(btn.textContent).toBe('🔊');

    // 別アプリへ行って戻った
    made.state = 'interrupted';
    made.dispatchEvent(new Event('statechange'));
    expect(btn.textContent).toBe('🔊 タップで音');

    // 2回目のタップでも起こす
    document.dispatchEvent(new Event('pointerdown'));
    await flush();
    expect(made.state).toBe('running');
    expect(btn.textContent).toBe('🔊');
  });
});
