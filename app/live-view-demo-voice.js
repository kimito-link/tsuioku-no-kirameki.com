/**
 * スマホ版デモ(/live-view?v=demo)の読み上げ。この端末のブラウザの声(speechSynthesis)で、デモのコメントを読む。
 *   デモは PC の VOICEVOX につながらない=PC の声は届かない。声のファイルも持たない(app/demo/voice は無い)ので、
 *   そのままでは 🗣 を押しても「読み上げ中」のまま無音だった(2026-12-05 通し確認)。
 *   読み方・人ごとの声の高さ・新しいコメントだけ読む仕組みは iPhone アプリの声(live-view-native-voice.js)をそのまま使い、
 *   声を出す所だけブラウザの speechSynthesis に差し替える。
 *
 * @module live-view-demo-voice
 */
import { createNativeSpeechVoice } from './live-view-native-voice.js';

/**
 * speechSynthesis を TextToSpeech プラグインと同じ形(speak / stop)にする。
 * @param {any} synth
 * @param {any} Utterance
 */
export function webSpeechTts(synth, Utterance) {
  return {
    /** @param {{ text: string, lang?: string, rate?: number, pitch?: number, volume?: number, voice?: number }} o */
    speak(o) {
      return new Promise((resolve) => {
        try {
          const u = new Utterance(String(o.text || ''));
          u.lang = o.lang || 'ja-JP';
          if (o.voice !== undefined) u.voice = synth.getVoices()[o.voice];
          if (Number.isFinite(o.rate)) u.rate = /** @type {number} */ (o.rate);
          if (Number.isFinite(o.pitch)) u.pitch = /** @type {number} */ (o.pitch);
          if (Number.isFinite(o.volume)) u.volume = /** @type {number} */ (o.volume);
          // 終わり・失敗のどちらでも次へ(止まったままにしない)。end が来ない端末向けに長さから見積もった上限も置く。
          let settled = false;
          const done = () => { if (!settled) { settled = true; resolve(undefined); } };
          u.onend = done;
          u.onerror = done;
          setTimeout(done, Math.max(4000, String(o.text || '').length * 400));
          synth.speak(u);
        } catch {
          resolve(undefined);
        }
      });
    },
    /** @returns {Promise<{ voices: any[] }>} */
    async getSupportedVoices() {
      return { voices: synth.getVoices() };
    },
    stop() {
      try { synth.cancel(); } catch { /* 止められなくても次は読まない */ }
      return Promise.resolve();
    }
  };
}

/**
 * デモ用の読み上げ。ブラウザに声が無ければ null(呼び出し側は今までの作りを使う)。
 * @param {{ synth?: any, Utterance?: any }} [a]
 */
export function createDemoDeviceVoice(a = {}) {
  const synth = a.synth !== undefined ? a.synth : /** @type {any} */ (globalThis).speechSynthesis;
  const Utterance = a.Utterance !== undefined ? a.Utterance : /** @type {any} */ (globalThis).SpeechSynthesisUtterance;
  if (!synth || typeof synth.speak !== 'function' || typeof Utterance !== 'function') return null;
  const tts = webSpeechTts(synth, Utterance);
  const cap = { isNativePlatform: () => true, isPluginAvailable: () => true, Plugins: { TextToSpeech: tts } };
  // Audio は渡さない: 裏で止めないための無音(data: の WAV)はアプリ用で、WEB では CSP(media-src)に止められるだけ。
  //   ブラウザの声はタップの後ならいつでも鳴るので「準備できた」は常に true。
  const v = createNativeSpeechVoice({ cap, Audio: null });
  if (!v) return null;
  return { ...v, kind: /** @type {'device'} */ ('device'), isReady: () => true };
}
