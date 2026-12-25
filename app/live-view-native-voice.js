/**
 * v0.1.1763: iPhone アプリ(mobile/・Capacitor)の中だけで使う、iPhone 内蔵の声の読み上げ(🗣)。
 *
 * ■ なぜ別にしたか
 *   live-view-voice.js は PC の VOICEVOX の声を WEB 画面の中(Web Audio)で鳴らす。アプリが裏に回ると
 *   WEB 画面の音は止まりやすく、PC の VOICEVOX が動いていないと声が無い。アプリの中では、
 *   コメントの文字を iPhone 本体の読み上げ(AVSpeechSynthesizer・@capacitor-community/text-to-speech)
 *   に渡す=画面を閉じても読み、PC の VOICEVOX が無くても読める。
 * ■ 画面を閉じても止めない仕組み
 *   読み上げ ON の間は、無音の音を WEB 画面でくり返し鳴らす(音を鳴らしているアプリは裏でも止められない。
 *   Info.plist の UIBackgroundModes=audio とセット)。これで新着の取りに行きも続く。
 * ■ 形は live-view-voice.js と同じ(isOn / isReady / pcState / toggle / wake / onSnapshot / onPlay / onChange)。
 *   加えて onRows(rows) でコメント鏡の行を受け取り、新しいコメントだけを読む(最初の1回は覚えるだけ)。
 * ■ アプリに VOICEVOX が入っている版(mobile/plugins/voicevox)では、その声で読む(live-view-voicevox.js)。
 * ■ アプリの外・プラグインが無い古いアプリでは null を返す(呼び出し側は PC の声の読み上げを使う)。
 *
 * @module live-view-native-voice
 */
import { PHONE_VOICE_QUEUE_MAX, pickNewVoiceRows } from '../src/lib/phoneVoice.js';
import { normalizeVoiceReadingBody } from '../src/lib/voiceReadingNormalize.js';
import { assignVoiceForUser } from '../src/lib/voiceAssignment.js';
import { VOICEVOX_CREDIT, VOICEVOX_VOICE_COUNT, createVoicevox } from './live-view-voicevox.js';

const STORE_KEY = 'nls_phone_voice_v1';
/** 人ごとに選んだ声(この端末の中だけ)。 */
const PEOPLE_KEY = 'nls_phone_voice_people_v1';
const PEOPLE_MAX = 300;
/** 「読まない」にした人の印。 */
const MUTED = -1;
/** 名前の無いコメントを読む声の高さと速さ。 */
const PLAIN_TONE = Object.freeze({ pitch: 1.0, rate: 1.1 });
/**
 * 人ごとの声の高さと速さ。隣の番号どうしは高さが離れるように並べる(声を変えるボタンで違いが分かるように)。
 *   iPhone は速さ 1 以上がほとんど効かない(プラグインの adjustRate)ので、聞き分けは高さと声の種類が受け持つ。
 */
const VOICE_TONES = Object.freeze([
  { pitch: 1.0, rate: 1.1 }, { pitch: 1.45, rate: 1.2 }, { pitch: 0.7, rate: 1.0 }, { pitch: 1.15, rate: 1.1 },
  { pitch: 0.85, rate: 1.2 }, { pitch: 1.6, rate: 1.1 }, { pitch: 0.92, rate: 0.9 }, { pitch: 1.3, rate: 1.0 }
]);

/**
 * 端末に入っている日本語の声の番号(speak の voice に渡す)。通信の要る声と、同じ声の重なりは外す。
 *   iPhone は同じ名前で画質違い(…（拡張）)が並ぶ。Android は名前がどれも同じで、番号の中身(voiceURI)だけが違い、
 *   …-language は「いまの既定の声」の別名。
 * @param {any} voices getSupportedVoices の voices
 * @returns {number[]}
 */
export function japaneseVoiceIndexes(voices) {
  /** @type {Map<string, number>} */
  const byVoice = new Map();
  (Array.isArray(voices) ? voices : []).forEach((v, i) => {
    const uri = String(v?.voiceURI || '');
    if (!/^ja\b/i.test(String(v?.lang || '').replace('_', '-')) || v.localService === false || uri.endsWith('-language')) return;
    const id = uri.startsWith('com.apple.') ? String(v.name).replace(/\s*[（(].*$/, '') : uri;
    if (!byVoice.has(id) || /enhanced|premium/i.test(uri)) byVoice.set(id, i);
  });
  return [...byVoice.values()];
}

/**
 * その番号の声。voices が無ければ端末の既定の声を高さだけ変えて使う。
 * @param {number} style @param {number[]} voices
 * @returns {{ pitch: number, rate: number, voice?: number }}
 */
function toneOf(style, voices) {
  const n = Math.max(1, voices.length);
  const tone = VOICE_TONES[((style % n) + Math.floor(style / n)) % VOICE_TONES.length];
  return voices.length ? { ...tone, voice: voices[style % n] } : tone;
}

/** 声の種類×高さで作れる声の数(番号は 0 から)。 @param {number[]} voices */
export const nativeVoiceStyleCount = (voices) => Math.max(1, voices.length) * VOICE_TONES.length;

/**
 * その人の声。同じ人はいつも同じ声(割り当ては PC の VOICEVOX と同じ voiceAssignment.js)。
 * @param {string} userId @param {number[]} [voices]
 */
export function nativeVoiceToneFor(userId, voices = []) {
  if (!userId) return PLAIN_TONE;
  return toneOf(defaultStyleOf(userId, nativeVoiceStyleCount(voices)), voices);
}

/** @param {string} userId @param {number} count 声の数 */
function defaultStyleOf(userId, count) {
  return assignVoiceForUser(userId, Array.from({ length: count }, (_, i) => i)).styleId;
}

/** @returns {Record<string, number>} */
function readPeople() {
  try { return JSON.parse(localStorage.getItem(PEOPLE_KEY) || '{}') || {}; } catch { return {}; }
}

/** 1件で読む最大の文字数(長文で次のコメントが何十秒も待たされないように)。 */
export const NATIVE_SPEECH_MAX_CHARS = 60;
/** 声の長さの見積もり(1文字あたり ms)。吹き出しを声に合わせる目安にだけ使う。 */
const MS_PER_CHAR = 140;
/**
 * 無音の WAV(8kHz・8bit・モノラル)を data: URL で作る。裏で止められないための「鳴らし続ける音」。
 * @param {number} [seconds]
 */
export function silentWavDataUrl(seconds = 0.5) {
  const n = Math.max(1, Math.round(8000 * seconds));
  const bytes = new Uint8Array(44 + n);
  const dv = new DataView(bytes.buffer);
  const str = (/** @type {number} */ o, /** @type {string} */ t) => { for (let i = 0; i < t.length; i += 1) bytes[o + i] = t.charCodeAt(i); };
  str(0, 'RIFF'); dv.setUint32(4, 36 + n, true); str(8, 'WAVE');
  str(12, 'fmt '); dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true);
  dv.setUint32(24, 8000, true); dv.setUint32(28, 8000, true); dv.setUint16(32, 1, true); dv.setUint16(34, 8, true);
  str(36, 'data'); dv.setUint32(40, n, true);
  bytes.fill(128, 44); // 8bit の無音は 128
  let bin = '';
  for (let i = 0; i < bytes.length; i += 1) bin += String.fromCharCode(bytes[i]);
  return `data:audio/wav;base64,${btoa(bin)}`;
}

function readStored() {
  try { return globalThis.localStorage?.getItem(STORE_KEY) ?? null; } catch { return null; }
}
/** @param {boolean} on */
function writeOn(on) {
  try { globalThis.localStorage?.setItem(STORE_KEY, on ? 'on' : 'off'); } catch { /* 覚えられなくても読める */ }
}

/**
 * 読み上げる文字にする。URL は「リンク」、w の連続は「わら」、8 の連続は「パチパチ」、長すぎる文は切る。読むものが無ければ ''。
 * @param {string} text
 */
export function speechTextForComment(text) {
  // 2026-10-28: PC の読み上げと同じ整え方(拍手の 8・同じ文字の連打も)を共有する(voiceReadingNormalize.js)。
  let t = normalizeVoiceReadingBody(text, { urlWord: 'リンク' });
  if (t.length > NATIVE_SPEECH_MAX_CHARS) t = `${t.slice(0, NATIVE_SPEECH_MAX_CHARS)} 以下略`;
  return t;
}

/**
 * @param {{ cap?: any, Audio?: any }} [a]
 * @returns {null | {
 *   kind: 'native', isOn: () => boolean, isReady: () => boolean, pcState: () => string,
 *   onByDefault: () => void, tryVoice: (userId: string) => void, changeVoice: (userId: string) => void,
 *   credit: () => string, synthRatio: () => number|null, isMuted: (userId: string) => boolean, setMuted: (userId: string, muted: boolean) => void,
 *   toggle: () => boolean, wake: () => void, onSnapshot: (j: any) => void, poll: () => Promise<void>,
 *   onRows: (rows: any[]) => number, onPlay: (f: (no: string, ms: number) => void) => void, onChange: (f: () => void) => void
 * }}
 */
export function createNativeSpeechVoice(a = {}) {
  const cap = a.cap !== undefined ? a.cap : /** @type {any} */ (globalThis).Capacitor;
  /** @type {any} */
  let tts = null;
  try {
    if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) {
      const has = typeof cap.isPluginAvailable === 'function' ? cap.isPluginAvailable('TextToSpeech') : Boolean(cap.Plugins && cap.Plugins.TextToSpeech);
      if (has) tts = (cap.Plugins && cap.Plugins.TextToSpeech) || (typeof cap.registerPlugin === 'function' ? cap.registerPlugin('TextToSpeech') : null);
    }
  } catch { tts = null; }
  if (!tts) return null;
  const voicevox = cap.isPluginAvailable?.('Voicevox') && cap.Plugins?.Voicevox ? createVoicevox(cap.Plugins.Voicevox) : null;
  const AudioCtor = a.Audio !== undefined ? a.Audio : globalThis.Audio;

  let on = readStored() === 'on';
  let people = readPeople();
  /** 端末の日本語の声。取れるまでは既定の声。 @type {number[]} */
  let voices = [];
  /** @type {Set<string>|null} null = まだ1回も見ていない(最初の1回は覚えるだけ)。 */
  let seen = null;
  /** @type {import('../src/lib/commentBeforeOpen.js').OpenState|null} */
  let open = null;
  /** @type {{ no: string, text: string, userId: string, clip?: Promise<import('./live-view-voicevox.js').VoicevoxClip> }[]} */
  let queue = [];
  let speaking = false;
  /** いま声を出している番。止めるか、別の声を聞かせると進み、前の番は続きをしない。 */
  let turn = 0;
  /** VOICEVOX を使えるかどうかが決まった(決まる前に読み始めると、同じ人の声が途中で変わる)。 */
  let voicevoxSettled = !voicevox;
  /** @type {any} */
  let keepAlive = null;
  let keepAliveOk = false;
  const listeners = new Set();
  /** @type {Set<(no: string, durationMs: number) => void>} */
  const playListeners = new Set();
  const notify = () => listeners.forEach((f) => { try { f(); } catch { /* 描き直しの失敗は無視 */ } });

  /** タップの中で呼ぶ。無音をくり返し鳴らして、裏に回っても止められないようにする。 */
  function startKeepAlive() {
    if (!AudioCtor) return;
    try {
      try {
        const session = /** @type {any} */ (globalThis.navigator)?.audioSession;
        if (session && session.type !== 'playback') session.type = 'playback';
      } catch { /* 無い端末では何もしない */ }
      if (!keepAlive) {
        keepAlive = new AudioCtor(silentWavDataUrl());
        keepAlive.loop = true;
        keepAlive.preload = 'auto';
      }
      const p = keepAlive.play();
      if (p && typeof p.then === 'function') {
        p.then(() => { keepAliveOk = true; notify(); }, () => { keepAliveOk = false; notify(); });
      } else {
        keepAliveOk = true;
      }
    } catch {
      keepAliveOk = false;
    }
  }
  function stopKeepAlive() {
    try { if (keepAlive) keepAlive.pause(); } catch { /* 止められなくても害は無い */ }
    keepAliveOk = false;
  }

  /** 声の一覧は、設定で声を足すと変わるので、読み上げを始めるたびに取り直す。 */
  async function loadVoices() {
    const app = voicevox && !voicevox.isReady() ? voicevox.load().then(() => { voicevoxSettled = true; notify(); speakNext(); }) : null;
    try { voices = japaneseVoiceIndexes((await tts.getSupportedVoices()).voices); } catch { voices = []; }
    await app;
  }
  /** 声を選ぶ前に読み込みが要るか(読み上げを切ったままでも、読むときと同じ声を選べるようにする)。 */
  const needsVoices = () => !voices.length || !voicevoxSettled;

  /** @param {string} text @param {{ pitch: number, rate: number, voice?: number }} tone */
  const say = (text, tone) => Promise.resolve(tts.speak({ text, lang: 'ja-JP', ...tone, volume: 1.0, category: 'playback', queueStrategy: 1 }));
  /** @param {string} userId */
  const toneFor = (userId) => (userId in people ? toneOf(Math.max(0, people[userId]), voices) : nativeVoiceToneFor(userId, voices));
  const voiceCount = () => (voicevox?.isReady() ? VOICEVOX_VOICE_COUNT : nativeVoiceStyleCount(voices));
  /** その人の声の番号。 @param {string} userId */
  const styleFor = (userId) => (userId in people ? Math.max(0, people[userId]) : defaultStyleOf(userId, voiceCount()));
  /** @param {{ text: string, userId: string }} item */
  async function prepare(item) {
    const vv = /** @type {NonNullable<typeof voicevox>} */ (voicevox);
    const clip = await vv.prepare(item.text, item.userId ? styleFor(item.userId) : null);
    if (!vv.isReady()) void vv.unload().catch(() => {}); // 追いつかない端末。もう作らないので、メモリを返す
    return clip;
  }
  /** @param {string} userId @param {number|null} style */
  function choose(userId, style) {
    const kept = Object.entries(people).filter(([id]) => id !== userId);
    if (style !== null) kept.push([userId, style]);
    people = Object.fromEntries(kept.slice(-PEOPLE_MAX));
    try { localStorage.setItem(PEOPLE_KEY, JSON.stringify(people)); } catch { /* 覚えられなくても、開いている間は効く */ }
  }
  /** @param {string} userId */
  const tryVoice = async (userId) => {
    if (needsVoices()) await loadVoices();
    stopSound();
    for (const item of queue) delete item.clip; // 作っておいた声も stop で消える
    void speak({ no: '', text: 'こんな声で読みます', userId });
  };

  function stopSound() {
    try { void Promise.resolve(tts.stop()).catch(() => {}); } catch { /* 止められなくても次は読まない */ }
    void voicevox?.stop().catch(() => {});
  }

  function turnOn() {
    on = true;
    writeOn(true);
    startKeepAlive();
    void loadVoices();
    notify();
  }

  /** @param {string} no @param {number} ms */
  const notifyPlay = (no, ms) => no && playListeners.forEach((f) => { try { f(no, ms); } catch { /* 知らせ先の失敗で読み上げを止めない */ } });

  /** 次の1件の声を、いまの声が鳴っている間に作っておく。 */
  function prepareNext() {
    const next = queue[0];
    if (!next || next.clip || !voicevox?.isReady()) return;
    next.clip = prepare(next);
    next.clip.catch(() => {}); // 失敗は speakVoicevox が受けて、端末の声で読む
  }

  /** VOICEVOX で読み、読めなければ端末の声で読む。 @param {typeof queue[number]} item @param {() => boolean} current */
  async function readOut(item, current) {
    if (voicevox && (item.clip || voicevox.isReady())) {
      try {
        const clip = await (item.clip || prepare(item));
        if (!current()) return;
        notifyPlay(item.no, clip.durationMs);
        prepareNext();
        await voicevox.play(clip);
        return;
      } catch {
        if (!current()) return;
      }
    }
    notifyPlay(item.no, Math.max(800, item.text.length * MS_PER_CHAR));
    // queueStrategy 1 = 前の声を切らずに後ろへ足す。category は iOS では使われない(Android 用)。
    await say(item.text, toneFor(item.userId));
  }

  /** @param {typeof queue[number]} item */
  async function speak(item) {
    const mine = (turn += 1);
    speaking = true;
    try { await readOut(item, () => mine === turn); } catch { /* 鳴らせなくても次を読む */ }
    if (mine !== turn) return;
    speaking = false;
    speakNext();
  }

  function speakNext() {
    if (speaking || !on || !voicevoxSettled) return;
    const item = queue.shift();
    if (item) void speak(item);
  }

  if (on) void loadVoices();

  return {
    kind: 'native',
    isOn: () => on,
    /** 声そのものは iPhone が出すのでいつでも鳴る。裏で続けるための無音が鳴っているかを「準備できた」とする。 */
    isReady: () => keepAliveOk,
    /** PC の VOICEVOX は使わないので、いつも 'ok'(会場の吹き出しを声に合わせてよい)。 */
    pcState: () => 'ok',
    toggle() {
      if (!on) {
        turnOn();
        return true;
      }
      on = false;
      turn += 1;
      speaking = false;
      writeOn(false);
      stopKeepAlive();
      queue = [];
      stopSound();
      notify();
      return false;
    },
    /** 自分で切ったことが無い人は、読み上げを始める。 */
    onByDefault() {
      if (!on && readStored() === null) turnOn();
    },
    tryVoice,
    /** 声のクレジット(VOICEVOX の利用規約)。VOICEVOX の声を使わなければ ''。 */
    credit: () => (voicevox?.isUsed() ? VOICEVOX_CREDIT : ''),
    /** VOICEVOX で声1秒を作るのにかかる秒。使っていなければ null。 */
    synthRatio: () => voicevox?.ratio() ?? null,
    /** その人の声を次の声に変えて、聞かせる。 @param {string} userId */
    async changeVoice(userId) {
      if (needsVoices()) await loadVoices();
      choose(userId, (styleFor(userId) + 1) % voiceCount());
      void tryVoice(userId);
    },
    /** @param {string} userId */
    isMuted: (userId) => people[userId] === MUTED,
    /** @param {string} userId @param {boolean} muted */
    setMuted(userId, muted) {
      choose(userId, muted ? MUTED : null);
      if (muted) queue = queue.filter((x) => x.userId !== userId);
    },
    /** タップの中で呼ぶ(ON のまま開いた後の最初のタップ)。 */
    wake() {
      if (!on) return;
      if (!keepAliveOk) startKeepAlive();
      if (!voices.length) void loadVoices();
    },
    onSnapshot() { /* PC の VOICEVOX の状態は使わない */ },
    /** PC の声を取りに行かない(コメントの文字は onRows で受け取る)。 */
    async poll() {},
    /** コメント鏡の行。新しいコメントだけを読む列に足す。読む列に足した件数を返す。 @param {any[]} rows */
    onRows(rows) {
      // 今の時刻は渡さない(行の時刻は PC の時計なので、この端末の時計とは比べない)。
      const r = pickNewVoiceRows({ rows, seen, open, max: PHONE_VOICE_QUEUE_MAX });
      ({ seen, open } = r);
      if (!on) return 0;
      let added = 0;
      for (const p of r.picks) {
        const text = speechTextForComment(p.text);
        if (!text || people[p.userId] === MUTED) continue;
        queue.push({ no: p.no, text, userId: p.userId });
        added += 1;
      }
      // 追いつけないときは古い方から捨てる(遅れて読むより、いまのコメントを読む)。
      if (queue.length > PHONE_VOICE_QUEUE_MAX) queue = queue.slice(-PHONE_VOICE_QUEUE_MAX);
      speakNext();
      if (speaking) prepareNext();
      return added;
    },
    onPlay: (f) => { playListeners.add(f); },
    onChange: (f) => { listeners.add(f); }
  };
}
