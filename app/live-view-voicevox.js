/**
 * アプリの中の VOICEVOX(mobile/plugins/voicevox)の声。live-view-native-voice.js が、端末の声の代わりに使う。
 *   プラグインの無い版のアプリ・動かせない端末(Android 7)・声を作るのが追いつかない端末では使わず、端末の声で読む。
 *
 * @module live-view-voicevox
 */

/** 使う声(0.vvm)。雨晴はうは利用規約に名前が無いので入れない。 */
const STYLES = Object.freeze([
  2, 0, 6, // 四国めたん ノーマル・あまあま・ツンツン
  3, 1, 7, // ずんだもん ノーマル・あまあま・ツンツン
  8 // 春日部つむぎ ノーマル
]);
const PITCHES = Object.freeze([0, 0.06, -0.06]);
const SPEED = 1.1;
/** 名前の無いコメントを読む声(ずんだもん ノーマル)。 */
const PLAIN_VOICE = STYLES.indexOf(3);
/** 利用規約のクレジット。声を出す画面に必ず出す。 */
export const VOICEVOX_CREDIT = 'VOICEVOX:四国めたん、VOICEVOX:ずんだもん、VOICEVOX:春日部つむぎ';
/** 声の種類×高さで作れる声の数(番号は 0 から)。 */
export const VOICEVOX_VOICE_COUNT = STYLES.length * PITCHES.length;

/** 声の長さに対して、作るのにかかる時間がこれを超えたら追いつかない。 */
const TOO_SLOW = 0.9;
const SPEED_SAMPLES = 5;

/** @param {number|null} voice 声の番号。null = 名前の無いコメント */
export function voicevoxToneOf(voice) {
  const n = voice === null ? PLAIN_VOICE : voice % VOICEVOX_VOICE_COUNT;
  return { styleId: STYLES[n % STYLES.length], pitch: PITCHES[Math.floor(n / STYLES.length)], speed: SPEED };
}

/**
 * @typedef {{ id: number, durationMs: number, synthMs: number }} VoicevoxClip
 * @param {any} plugin Capacitor.Plugins.Voicevox
 */
export function createVoicevox(plugin) {
  /** @type {Promise<void>|null} */
  let loading = null;
  let ready = false;
  let used = false;
  /** @type {VoicevoxClip[]} 速さを見るための、直近に作った声 */
  let recent = [];
  /** 声1秒を作るのにかかる秒。まだ1つも作っていなければ null。 */
  const ratio = () => (recent.length ? recent.reduce((s, c) => s + c.synthMs, 0) / recent.reduce((s, c) => s + c.durationMs, 0) : null);

  return {
    /** 使えるかどうかが決まるまで待つ。 */
    load() {
      loading ??= plugin.load({ threads: 2 }).then(() => { ready = true; }, () => {});
      return /** @type {Promise<void>} */ (loading);
    },
    isReady: () => ready,
    /** この声を鳴らしたか、これから鳴らす(クレジットを出す)。 */
    isUsed: () => ready || used,
    ratio,
    /** @param {string} text @param {number|null} voice @returns {Promise<VoicevoxClip>} */
    async prepare(text, voice) {
      const clip = await plugin.prepare({ text, ...voicevoxToneOf(voice) });
      recent = [...recent, clip].slice(-SPEED_SAMPLES);
      used = true;
      if (recent.length === SPEED_SAMPLES && /** @type {number} */ (ratio()) > TOO_SLOW) ready = false;
      return clip;
    },
    /** 鳴り終わるまで待つ。 @param {VoicevoxClip} clip @returns {Promise<void>} */
    play: (clip) => plugin.play({ id: clip.id }),
    /** @returns {Promise<void>} */
    stop: () => plugin.stop(),
    /** もう使わない声のメモリを返す。 @returns {Promise<void>} */
    unload: () => plugin.unload()
  };
}
