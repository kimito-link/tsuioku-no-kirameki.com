import { it, expect, vi, afterEach } from 'vitest';
import { createLightSpeaker } from './voiceLightSpeaker.js';
import { VoicePlayer } from './voicePlayer.js';
import { shouldFallbackToLightWhenEngineMissing, shouldUseLightVoice, shouldPauseVoicevoxFeed } from './voiceLightFallback.js';
import { decideVoiceLagNotice, VOICE_ENGINE_MISSING_LIGHT_TEXT, VOICE_LIGHT_BLOCKED_TEXT, VOICE_LIGHT_SILENT_TEXT } from './voiceLagNotice.js';

// 2026-12-05: VOICEVOX が起動していない(入っていない)ときも、PC の声(Windows の声)で読む。
//   VOICEVOX がつながったら、押し直さずに VOICEVOX の声へ戻る。PC の声を切っている・使えないときは今までどおり。

function wav() {
  const b = new ArrayBuffer(4844), v = new DataView(b);
  const str = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  str(0, 'RIFF'); v.setUint32(4, b.byteLength - 8, true); str(8, 'WAVE'); str(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 24000, true);
  v.setUint32(28, 48000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); str(36, 'data'); v.setUint32(40, 4800, true);
  return b;
}

/** @param {{ light?: boolean, alive?: () => boolean, speakOk?: () => boolean }} [o] */
function makePlayer(o = {}) {
  /** @type {string[]} */
  const asked = [];
  /** @type {string[]} */
  const pcSaid = [];
  /** @type {Array<[string, string]>} */
  const states = [];
  /** @type {string[]} */
  const notices = [];
  let played = 0;
  let alive = o.alive || (() => false);
  const p = new VoicePlayer({
    storage: null, isObsMode: () => false, unlockAudioConstructor: null,
    engineRetryMs: 8000,
    audioConstructor: function () {
      const handlers = new Map();
      return { duration: 0.5, currentTime: 0, play() { played += 1; setTimeout(() => handlers.get('playing')?.(), 0); setTimeout(() => handlers.get('ended')?.(), 500); return Promise.resolve(); }, pause() {}, addEventListener(k, f) { handlers.set(k, f); }, removeEventListener(k) { handlers.delete(k); } };
    },
    createObjectURL: () => 'blob:t', revokeObjectURL: () => {},
    probeVoicevoxAlive: async () => (alive() ? { ok: true, reason: '' } : { ok: false, reason: 'refused' }),
    fetchVoiceStyleIds: async () => [3], resolveVoice: () => ({ styleId: 3, speedOffset: 0 }),
    lightSpeaker: o.light === false ? null : {
      available: () => true, voices: () => [{}], cancel() {}, lastError: () => '',
      async speak(t, _tone, h) {
        if (o.speakOk && !o.speakOk()) return false;
        pcSaid.push(String(t)); h?.onStart?.(); await new Promise((r) => setTimeout(r, 300)); return true;
      }
    },
    onLoadingState: (s, r = '') => states.push([s, r]),
    onLagNotice: (t) => notices.push(String(t)),
    fetchSynthesizeVoice: async (text) => { asked.push(String(text)); await new Promise((r) => setTimeout(r, 100)); return wav(); }
  });
  return { p, asked, pcSaid, states, notices, played: () => played, setAlive: (f) => { alive = f; } };
}

afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); });

it('純関数: PC の声に切り替えるのは、設定が off でなく PC の声が使えるときだけ', () => {
  expect(shouldFallbackToLightWhenEngineMissing({ available: true, setting: 'auto' })).toBe(true);
  expect(shouldFallbackToLightWhenEngineMissing({ available: true })).toBe(true);
  expect(shouldFallbackToLightWhenEngineMissing({ available: false, setting: 'auto' })).toBe(false);
  expect(shouldFallbackToLightWhenEngineMissing({ available: true, setting: 'off' })).toBe(false);
  expect(shouldFallbackToLightWhenEngineMissing(/** @type {any} */ (null))).toBe(false);
  expect(shouldUseLightVoice({ overloaded: false, engineMissing: true, available: true })).toBe(true);
  expect(shouldUseLightVoice({ overloaded: false, engineMissing: true, available: true, setting: 'off' })).toBe(false);
  expect(shouldUseLightVoice({ overloaded: false, engineMissing: false, available: true })).toBe(false);
  expect(shouldPauseVoicevoxFeed({ overloaded: false, engineMissing: true, lightActive: true })).toBe(true);
});

it('一言: VOICEVOX が居ない間は専用の文言。クリック待ちの案内はそれより先に出す', () => {
  expect(decideVoiceLagNotice(false, { engineMissingLight: true }).text).toBe(VOICE_ENGINE_MISSING_LIGHT_TEXT);
  expect(decideVoiceLagNotice(false, { engineMissingLight: true, lightVoiceBlocked: true }).text).toBe(VOICE_LIGHT_BLOCKED_TEXT);
});

it('VOICEVOX が無いと PC の声で読み、VOICEVOX に合成は1件も頼まない', async () => {
  vi.useFakeTimers(); vi.setSystemTime(1800000000000);
  const { p, asked, pcSaid, states, notices } = makePlayer();
  const enabling = p.enable({ persist: false });
  await vi.advanceTimersByTimeAsync(10000);
  await enabling;
  expect(p.readingWanted).toBe(true);
  expect(p.enabled).toBe(true);
  expect(p.diag.engineMissingLight).toBe(true);
  expect(p.diag.engineMissingLightTotal).toBe(1);
  // 起動待ちの赤い案内(notfound)は出さず、一言で「PC の声で読んでいる」と伝える
  expect(states.some(([s]) => s === 'notfound')).toBe(false);
  expect(notices).toContain(VOICE_ENGINE_MISSING_LIGHT_TEXT);
  for (let i = 0; i < 4; i += 1) {
    p.enqueue([{ kind: 'comment', userId: 'u' + i, liveId: 'lv1', text: 'こんにちは' + i }]);
    await vi.advanceTimersByTimeAsync(1000);
  }
  expect(pcSaid.length).toBeGreaterThanOrEqual(3);
  expect(pcSaid.some((t) => t.includes('こんにちは'))).toBe(true);
  expect(asked).toEqual([]);
  // 混雑ではないので、会場の動きを軽くする判定(lightVoiceActive)には混ぜない
  expect(p.diag.lightVoiceActive).toBe(false);
  p.disable({ persist: false });
  expect(p.diag.engineMissingLight).toBe(false);
});

it('PC の声で読んでいる間に VOICEVOX を起動すると、押し直さずに VOICEVOX の声へ戻る', async () => {
  vi.useFakeTimers(); vi.setSystemTime(1800000000000);
  const { p, asked, pcSaid, states, setAlive, played, notices } = makePlayer();
  const enabling = p.enable({ persist: false });
  await vi.advanceTimersByTimeAsync(10000);
  await enabling;
  expect(p.diag.engineMissingLight).toBe(true);
  const statesBefore = states.length;
  // 見つからない間の再接続は静かに(起動待ちの演出やボタンの「準備中」を繰り返さない)
  await vi.advanceTimersByTimeAsync(20000);
  expect(states.length).toBe(statesBefore);
  expect(p.toggleBusy).toBe(false);
  setAlive(() => true);
  await vi.advanceTimersByTimeAsync(9000);
  expect(p.diag.engineMissingLight).toBe(false);
  expect(p.diag.engineMissingRecoverTotal).toBe(1);
  expect(p.enabled).toBe(true);
  expect(states[states.length - 1][0]).toBe('ready');
  expect(notices[notices.length - 1]).toBe('');
  const pcBefore = pcSaid.length;
  p.enqueue([{ kind: 'comment', userId: 'z', liveId: 'lv1', text: '戻ったあと' }]);
  await vi.advanceTimersByTimeAsync(3000);
  expect(asked.some((t) => t.includes('戻ったあと'))).toBe(true);
  expect(played()).toBeGreaterThan(0);
  expect(pcSaid.length).toBe(pcBefore);
  p.disable({ persist: false });
});

it('PC の声を切っている(設定 off)ときは今までどおり起動案内で待つ', async () => {
  vi.useFakeTimers(); vi.setSystemTime(1800000000000);
  const { p, states } = makePlayer();
  p.lightVoiceSetting = 'off';
  const enabling = p.enable({ persist: false });
  await vi.advanceTimersByTimeAsync(3000);
  await enabling;
  expect(p.enabled).toBe(false);
  expect(p.diag.engineMissingLight).not.toBe(true);
  expect(states[states.length - 1]).toEqual(['notfound', 'refused']);
  p.disable({ persist: false });
});

it('PC の声が無い環境では今までどおり起動案内で待つ', async () => {
  vi.useFakeTimers(); vi.setSystemTime(1800000000000);
  const { p, states } = makePlayer({ light: false });
  const enabling = p.enable({ persist: false });
  await vi.advanceTimersByTimeAsync(3000);
  await enabling;
  expect(p.enabled).toBe(false);
  expect(states[states.length - 1]).toEqual(['notfound', 'refused']);
  p.disable({ persist: false });
});

it('PC の声も鳴らせない(クリック待ち等)間は、待ちを溜めずに捨てて空回りしない', async () => {
  vi.useFakeTimers(); vi.setSystemTime(1800000000000);
  const { p, asked } = makePlayer({ speakOk: () => false });
  const enabling = p.enable({ persist: false });
  await vi.advanceTimersByTimeAsync(10000);
  await enabling;
  for (let i = 0; i < 8; i += 1) {
    p.enqueue([{ kind: 'comment', userId: 'u' + i, liveId: 'lv1', text: '無音' + i }]);
    await vi.advanceTimersByTimeAsync(500);
  }
  await vi.advanceTimersByTimeAsync(2000);
  expect(p.queue.length).toBe(0);
  expect(p.playing).toBe(false);
  expect(p.diag.engineMissingDropTotal).toBeGreaterThan(0);
  expect(asked).toEqual([]);
  p.disable({ persist: false });
});

it('PC の声が鳴らなくなっても、鳴るようになれば押し直さずに声が戻る(鳴らない間は画面で伝える)', async () => {
  vi.useFakeTimers(); vi.setSystemTime(1800000000000);
  let ok = false;
  const { p, pcSaid, notices } = makePlayer({ speakOk: () => ok });
  const enabling = p.enable({ persist: false });
  await vi.advanceTimersByTimeAsync(10000);
  await enabling;
  const say = async (n, tag) => {
    for (let i = 0; i < n; i += 1) {
      p.enqueue([{ kind: 'comment', userId: tag + i, liveId: 'lv1', text: tag + i }]);
      await vi.advanceTimersByTimeAsync(1000);
    }
  };
  await say(4, '無音');
  expect(p.diag.lightVoiceSilent).toBe(true);
  expect(notices.at(-1)).toBe(VOICE_LIGHT_SILENT_TEXT);
  ok = true;
  await say(70, '復帰');
  expect(pcSaid.length).toBeGreaterThan(0);
  expect(p.diag.lightVoiceSilent).toBe(false);
  expect(notices.at(-1)).toBe(VOICE_ENGINE_MISSING_LIGHT_TEXT);
  p.disable({ persist: false });
});

it('PC の声が休んでいる間に OFF にして ON に戻すと、休みを待たずに読む', async () => {
  vi.useFakeTimers(); vi.setSystemTime(1800000000000);
  let ok = false;
  const { p, pcSaid, states, notices } = makePlayer({ speakOk: () => ok });
  const enabling = p.enable({ persist: false });
  await vi.advanceTimersByTimeAsync(10000);
  await enabling;
  // 休みは鳴らないたびに倍になる。上限の60秒まで伸ばす。
  for (let i = 0; i < 120; i += 1) {
    p.enqueue([{ kind: 'comment', userId: 'm' + i, liveId: 'lv1', text: '無音' + i }]);
    await vi.advanceTimersByTimeAsync(1000);
  }
  expect(p._lightHealth.usable(Date.now())).toBe(false);
  ok = true;
  p.disable({ persist: false });
  states.length = 0;
  const again = p.enable({ persist: false });
  await vi.advanceTimersByTimeAsync(3000);
  await again;
  expect(p.enabled).toBe(true);
  expect(states.some(([s]) => s === 'notfound')).toBe(false);
  p.enqueue([{ kind: 'comment', userId: 'z', liveId: 'lv1', text: '入れ直したあと' }]);
  await vi.advanceTimersByTimeAsync(1000);
  expect(pcSaid.some((t) => t.includes('入れ直したあと'))).toBe(true);
  expect(notices.at(-1)).toBe(VOICE_ENGINE_MISSING_LIGHT_TEXT);
  p.disable({ persist: false });
});

it('鳴り始めの合図が来ない声は12秒で見切り、理由を残す', async () => {
  vi.useFakeTimers();
  let cancels = 0;
  const speaker = createLightSpeaker({
    synth: { getVoices: () => [{ name: 'a', lang: 'ja-JP', localService: true }], speak() {}, cancel() { cancels += 1; } },
    Utterance: class { constructor(t) { this.text = t; } }
  });
  const spoken = speaker.speak('こんにちは', { voiceIndex: 0, pitch: 1, rate: 1 });
  await vi.advanceTimersByTimeAsync(12000);
  expect(await spoken).toBe(false);
  expect(speaker.lastError()).toBe('no-start');
  expect(cancels).toBe(1);
});

it('鳴り始めが遅い短い文を、鳴る前に止めない(使い始めの Windows の声は数秒かかる)', async () => {
  vi.useFakeTimers();
  let cancels = 0;
  const speaker = createLightSpeaker({
    synth: {
      getVoices: () => [{ name: 'a', lang: 'ja-JP', localService: true }],
      speak(u) { setTimeout(() => u.onstart(), 9000); setTimeout(() => u.onend(), 10000); },
      cancel() { cancels += 1; }
    },
    Utterance: class { constructor(t) { this.text = t; } }
  });
  const spoken = speaker.speak('既に', { voiceIndex: 0, pitch: 1, rate: 1 });
  await vi.advanceTimersByTimeAsync(10000);
  expect(await spoken).toBe(true);
  expect(cancels).toBe(0);
});
