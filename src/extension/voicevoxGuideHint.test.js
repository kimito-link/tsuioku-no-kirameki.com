// @vitest-environment happy-dom
/**
 * voicevoxGuideHint: VOICEVOX への案内の出し方(会場・コメビュの2画面で同じ部品)。
 *   レビュー指摘(2026-12-16)の再発防止:
 *   - 会場を開いている間は出さない・数えない
 *   - 初回の吹き出し(#nlsb-first-hint)がある間は待つ
 *   - 読み上げ OFF(engineMissingLight=false)で消える・recover は戻った回数が増えたときだけ
 *   - storage 読み込み前の state を取りこぼさない
 *   - inline は <span>・同じ一言(#cvVoiceLag)は出している間だけ隠す
 */
import { afterEach, describe, expect, it } from 'vitest';
import { mountVoicevoxGuideHint } from './voicevoxGuideHint.js';

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

/** @param {Record<string, unknown>} [initial] @param {{ gate?: Promise<void> }} [opts] */
function memoryStorage(initial = {}, opts = {}) {
  const bag = { ...initial };
  return {
    async get(key) {
      if (opts.gate) await opts.gate;
      const keys = typeof key === 'string' ? [key] : Array.isArray(key) ? key : Object.keys(key || {});
      const out = {};
      for (const k of keys) if (k in bag) out[k] = bag[k];
      return out;
    },
    async set(next) {
      Object.assign(bag, next);
    },
    bag
  };
}

/** @returns {HTMLButtonElement} */
function makeButton() {
  const btn = document.createElement('button');
  document.body.appendChild(btn);
  return btn;
}

afterEach(() => {
  document.body.innerHTML = '';
  document.head.innerHTML = '';
  document.documentElement.className = '';
});

describe('voicevoxGuideHint: どこで出すか', () => {
  it('会場を開いている間は出さず、表示回数も数えない(閉じたら出す)', async () => {
    const storage = memoryStorage();
    const diag = { engineMissingLight: false, lightSpokenTotal: 0 };
    const btn = makeButton();
    const guide = mountVoicevoxGuideHint(btn, { storage, diag });
    await flush();
    const box = /** @type {HTMLElement} */ (btn.nextElementSibling);

    document.documentElement.classList.add('nlsb-venue-open');
    diag.engineMissingLight = true;
    guide.update(diag);
    diag.lightSpokenTotal = 3;
    guide.update(diag);
    expect(box.hidden).toBe(true);
    expect(diag.voicevoxGuideShownTotal).toBeUndefined();

    document.documentElement.classList.remove('nlsb-venue-open');
    guide.update(diag);
    expect(box.hidden).toBe(false);
    expect(diag.voicevoxGuideShownTotal).toBe(1);
    guide.destroy();
  });

  it('初回の吹き出し(#nlsb-first-hint)がある間は待ち、消えたら出す', async () => {
    const storage = memoryStorage();
    const diag = { engineMissingLight: true, lightSpokenTotal: 0 };
    const btn = makeButton();
    const hint = document.createElement('div');
    hint.id = 'nlsb-first-hint';
    document.body.appendChild(hint);
    const guide = mountVoicevoxGuideHint(btn, { storage, diag, avoidSelector: '#nlsb-first-hint' });
    await flush();
    const box = /** @type {HTMLElement} */ (btn.nextElementSibling);

    guide.update({ engineMissingLight: true, lightSpokenTotal: 0 });
    guide.update({ engineMissingLight: true, lightSpokenTotal: 3 });
    expect(box.hidden).toBe(true);
    expect(diag.voicevoxGuideShownTotal).toBeUndefined();

    hint.remove();
    await flush();
    expect(box.hidden).toBe(false);
    expect(diag.voicevoxGuideShownTotal).toBe(1);
    guide.destroy();
  });

  it('engineMissingLight に切り替わる前(混雑)に読んだ分は数えない', async () => {
    const storage = memoryStorage();
    const diag = { engineMissingLight: false, lightSpokenTotal: 5 };
    const btn = makeButton();
    const guide = mountVoicevoxGuideHint(btn, { storage, diag });
    await flush();
    const box = /** @type {HTMLElement} */ (btn.nextElementSibling);

    guide.update(diag);
    diag.engineMissingLight = true;
    guide.update(diag); // 基準=5
    diag.lightSpokenTotal = 7;
    guide.update(diag);
    expect(box.hidden).toBe(true);

    diag.lightSpokenTotal = 8;
    guide.update(diag);
    expect(box.hidden).toBe(false);
    guide.destroy();
  });
});

describe('voicevoxGuideHint: 消える・数える', () => {
  it('読み上げ OFF で消える・VOICEVOX に戻った回数が増えたときだけ recover を数える', async () => {
    const storage = memoryStorage();
    const diag = { engineMissingLight: true, lightSpokenTotal: 0, engineMissingRecoverTotal: 0 };
    const btn = makeButton();
    const guide = mountVoicevoxGuideHint(btn, { storage, diag });
    await flush();
    const box = /** @type {HTMLElement} */ (btn.nextElementSibling);

    diag.lightSpokenTotal = 3;
    guide.update(diag);
    expect(box.hidden).toBe(false);

    // 読み上げ OFF(戻った回数は増えていない) → 消えるだけ
    diag.engineMissingLight = false;
    guide.update(diag);
    expect(box.hidden).toBe(true);
    expect(diag.voicevoxGuideRecoverTotal).toBeUndefined();

    // もう一度不在になり3件 → 出る
    diag.engineMissingLight = true;
    diag.lightSpokenTotal = 10;
    guide.update(diag);
    diag.lightSpokenTotal = 13;
    guide.update(diag);
    expect(box.hidden).toBe(false);

    // VOICEVOX がつながって戻った(recover が増えた) → 数える
    diag.engineMissingLight = false;
    diag.engineMissingRecoverTotal = 1;
    guide.update(diag);
    expect(box.hidden).toBe(true);
    expect(diag.voicevoxGuideRecoverTotal).toBe(1);
    guide.destroy();
  });

  it('閉じたら保存して二度と出さない', async () => {
    const storage = memoryStorage();
    const diag = { engineMissingLight: true, lightSpokenTotal: 0 };
    const btn = makeButton();
    const guide = mountVoicevoxGuideHint(btn, { storage, diag });
    await flush();
    const box = /** @type {HTMLElement} */ (btn.nextElementSibling);

    diag.lightSpokenTotal = 3;
    guide.update(diag);
    expect(box.hidden).toBe(false);

    const close = /** @type {HTMLButtonElement} */ (box.querySelector('button'));
    close.click();
    expect(box.hidden).toBe(true);
    expect(diag.voicevoxGuideDismissTotal).toBe(1);
    await flush();
    expect(storage.bag.nls_voicevox_guide_seen_v1).toBe(true);

    diag.lightSpokenTotal = 9;
    guide.update(diag);
    expect(box.hidden).toBe(true);
    guide.destroy();
  });
});

describe('voicevoxGuideHint: storage と state', () => {
  it('storage を読んでいる間に来た state を取りこぼさない', async () => {
    let release = () => {};
    const gate = new Promise((resolve) => { release = () => resolve(undefined); });
    const storage = memoryStorage({}, { gate });
    const diag = { engineMissingLight: false, lightSpokenTotal: 0 };
    const btn = makeButton();
    const guide = mountVoicevoxGuideHint(btn, { storage, diag });
    const box = /** @type {HTMLElement} */ (btn.nextElementSibling);

    guide.update({ engineMissingLight: true, lightSpokenTotal: 0 });
    guide.update({ engineMissingLight: true, lightSpokenTotal: 3 });
    expect(box.hidden).toBe(true);

    release();
    await flush();
    expect(box.hidden).toBe(false);
    guide.destroy();
  });

  it('lightReadCount が無ければ state.lightSpokenTotal を使う', async () => {
    const storage = memoryStorage();
    const btn = makeButton();
    const guide = mountVoicevoxGuideHint(btn, { storage, diag: {} });
    await flush();
    const box = /** @type {HTMLElement} */ (btn.nextElementSibling);

    guide.update({ engineMissingLight: true, lightSpokenTotal: 0 });
    guide.update({ engineMissingLight: true, lightSpokenTotal: 2 });
    expect(box.hidden).toBe(true);
    guide.update({ engineMissingLight: true, lightSpokenTotal: 3 });
    expect(box.hidden).toBe(false);
    guide.destroy();
  });
});

describe('voicevoxGuideHint: コメビュ(inline)', () => {
  it('inline は <span> で、出している間だけ同じ一言(#cvVoiceLag)を隠す', async () => {
    const storage = memoryStorage();
    const diag = { engineMissingLight: true, lightSpokenTotal: 0 };
    const controls = document.createElement('span');
    controls.className = 'cv-voice-controls';
    const btn = document.createElement('button');
    btn.id = 'cvBtnVoice';
    const lag = document.createElement('span');
    lag.id = 'cvVoiceLag';
    lag.textContent = 'VOICEVOX が見つからないので…';
    controls.append(btn, lag);
    document.body.appendChild(controls);

    const guide = mountVoicevoxGuideHint(btn, { storage, diag, variant: 'inline', duplicateSelector: '#cvVoiceLag' });
    await flush();
    const box = /** @type {HTMLElement} */ (btn.nextElementSibling);

    expect(box.tagName).toBe('SPAN');
    diag.lightSpokenTotal = 3;
    guide.update(diag);
    expect(box.hidden).toBe(false);
    expect(lag.hidden).toBe(true);

    diag.engineMissingLight = false;
    guide.update(diag);
    expect(box.hidden).toBe(true);
    expect(lag.hidden).toBe(false);
    guide.destroy();
  });
});
