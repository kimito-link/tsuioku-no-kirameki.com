/**
 * voiceLightSpeaker.js — ブラウザの読み上げ(speechSynthesis・Windows では PC に入っている声)で1件読む。
 *
 * ■ 役割: voicePlayer が「VOICEVOX が追いつかない」ときに使う軽い声の口(voiceLightFallback.js が判定)。
 * ■ 使い方: createLightSpeaker() → available() / voices() / speak(text, tone)。
 *   speechSynthesis が無い場所(テスト・古い環境)では null を返す=軽い声は使わず VOICEVOX だけで読む。
 * ■ 終わりの合図(end/error)が来ないことがあるので、文字数から見積もった時間で必ず打ち切る。
 *
 * @module voiceLightSpeaker
 */
import { pickJapaneseVoices, lightVoiceToneFor } from './voiceLightFallback.js';

/** 1文字あたりの読み上げ時間の上限の見積もり(ms)。これ+余裕で打ち切る。 */
const MAX_MS_PER_CHAR = 400;
const WATCHDOG_EXTRA_MS = 5000;
/**
 * 頼んでから鳴り始めるまで待つ上限。過ぎたら 'no-start' として次へ進む。
 *   2026-12-27 会社PC の実測: 使い始めの声は 1.7〜3.7秒、9秒待っても来ないことがあった。温まれば0.3秒以内。
 *   ほかのタブが読んでいる間は、それが終わるまで始まらない。
 */
export const LIGHT_VOICE_START_TIMEOUT_MS = 12000;

/**
 * @param {{ synth?: any, Utterance?: any }} [deps]
 * @returns {null | {
 *   available: () => boolean,
 *   voices: () => any[],
 *   speak: (text: string, tone: { voiceIndex: number, pitch: number, rate: number }, hooks?: { onStart?: () => void }) => Promise<boolean>,
 *   cancel: () => void,
 *   lastError: () => string
 * }}
 */
export function createLightSpeaker(deps = {}) {
  const synth = deps.synth ?? globalThis.speechSynthesis;
  const Utterance = deps.Utterance ?? globalThis.SpeechSynthesisUtterance;
  if (!synth || typeof synth.speak !== 'function' || typeof Utterance !== 'function') return null;
  /** @type {any[]} */
  let cached = [];
  /**
   * 2026-11-09: 直前の1件が失敗した理由(SpeechSynthesisErrorEvent.error・成功なら '')。
   *   Chrome は読み込み直したあと一度もクリックしていないページでは 'not-allowed' で鳴らさない
   *   (りんくの PC で実際に無音になり、クリックで鳴り始めた)。理由を捨てると画面で案内できないので残す。
   */
  let lastError = '';
  // cancel() 後に end/error が来なくても、前の行のタイマーを残さない。
  const pending = new Set();
  const cancel = () => {
    for (const finish of pending) finish();
    try { synth.cancel(); } catch { /* no-op */ }
  };
  const refresh = () => {
    try { cached = pickJapaneseVoices(synth.getVoices?.() || []); } catch { cached = []; }
  };
  refresh();
  // 声の一覧はあとから届くことがある(Chrome は最初の getVoices() が空)。
  try { synth.addEventListener?.('voiceschanged', refresh); } catch { /* 一覧が増えなくても読める声で読む */ }
  return {
    available: () => { if (!cached.length) refresh(); return cached.length > 0; },
    voices: () => cached,
    cancel,
    lastError: () => lastError,
    speak(text, tone, hooks = {}) {
      return new Promise((resolve) => {
        if (!cached.length) refresh();
        const t = String(text || '');
        if (!t || !cached.length) { resolve(false); return; }
        let started = false;
        let done = false;
        lastError = '';
        const finish = () => { if (done) return; done = true; clearTimeout(timer); pending.delete(finish); resolve(started); };
        const u = new Utterance(t);
        u.voice = cached[tone.voiceIndex % cached.length];
        u.lang = u.voice?.lang || 'ja-JP';
        u.pitch = tone.pitch;
        u.rate = tone.rate;
        u.onstart = () => { if (done) return; started = true; clearTimeout(timer); timer = setTimeout(giveUp, t.length * MAX_MS_PER_CHAR + WATCHDOG_EXTRA_MS); try { hooks.onStart?.(); } catch { /* 吹き出し側の失敗で読みを止めない */ } };
        u.onend = finish;
        u.onerror = (/** @type {any} */ ev) => {
          if (done) return;
          const code = typeof ev?.error === 'string' ? ev.error : 'unknown';
          // 自分で止めた(cancel/割り込み)のは失敗の理由にしない。
          if (code !== 'canceled' && code !== 'interrupted') lastError = code;
          finish();
        };
        const giveUp = () => { if (!started) lastError = 'no-start'; cancel(); };
        // 読み終わりの見積もりは、鳴り始めてから数える(頼んだ時から数えると、始まりが遅い声を鳴る前に止めてしまう)。
        let timer = setTimeout(giveUp, LIGHT_VOICE_START_TIMEOUT_MS);
        pending.add(finish);
        try { synth.speak(u); } catch { lastError = 'speak-threw'; finish(); }
      });
    }
  };
}

/** 1件の PC の声がこれ以上かかったら打ち切る(終わりの合図が来ないときの保険)。 */
export const LIGHT_VOICE_LINE_CAP_MS = 20000;

/**
 * 2026-12-05: PC の声で1行読む(会場 VoicePlayer とコメビュの共通の口・正本はここ1か所)。
 *   人ごとの声(どの声・高さ・速さ)は lightVoiceToneFor。止める手段は setStop で呼び出し側に渡す。
 * @param {ReturnType<typeof createLightSpeaker>} speaker
 * @param {string} text
 * @param {string} userKey
 * @param {{ isLive?: () => boolean, onStart?: () => void, setStop?: (stop: (() => void) | null) => void }} [hooks]
 *   isLive: 鳴り始めたときにまだこの件を読んでよいか(OFF・世代替わりなら onStart を呼ばない)。
 * @returns {Promise<boolean>} 鳴り始めたか
 */
export async function speakLightVoiceLine(speaker, text, userKey, hooks = {}) {
  if (!text || !speaker) return false;
  const tone = lightVoiceToneFor(String(userKey || ''), speaker.voices().length);
  let active = true;
  let release = /** @type {(value: boolean) => void} */ (() => {});
  const cancelled = new Promise((resolve) => { release = resolve; });
  const stop = () => {
    active = false;
    try { speaker.cancel(); } catch { /* cancel 自体の失敗でも待ちを解放する */ }
    release(false);
  };
  const watchdog = setTimeout(stop, LIGHT_VOICE_LINE_CAP_MS);
  try { hooks.setStop?.(stop); } catch { /* no-op */ }
  let started = false;
  try {
    started = await Promise.race([Promise.resolve(speaker.speak(text, tone, {
      onStart: () => {
        if (!active || (hooks.isLive && !hooks.isLive())) return;
        try { hooks.onStart?.(); } catch { /* 吹き出し側の失敗で読みを止めない */ }
      }
    })), cancelled]);
  } catch { started = false; }
  active = false;
  clearTimeout(watchdog);
  try { hooks.setStop?.(null); } catch { /* no-op */ }
  return started === true;
}
