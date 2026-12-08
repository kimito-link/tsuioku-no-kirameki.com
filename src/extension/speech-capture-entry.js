/**
 * 話した内容を文字にする(配信ページに差し込む・全サービス共通)。
 *
 * 横の欄が「文字にする」を押したときだけ chrome.scripting.executeScript で配信タブに入る。
 * manifest の content_scripts には載せない(押さない人のページでは何も動かさない)。
 *
 * 音の取り方:
 *   page = ページの動画の音(video.captureStream() の音のトラックを SpeechRecognition.start に渡す)
 *   mic  = 自分のマイク(配信者本人のライブ向け)
 * どちらも音は Google の音声認識に送られる。PC の中だけの日本語認識は短い命令品質しかなく使わない(2026-12-07 実測)。
 * 音そのものは保存しない。文字だけを nls_speech_<lid> に残す(形の正本は speechTranscript.js)。
 */

import {
  appendSpeechSegments,
  pickSpeechVideoIndex,
  speechStorageKey,
} from '../lib/platform/speechTranscript.js';

const STATE_KEY = 'nls_speech_state';
const FLUSH_MS = 4000;
/** 1つの文がこれより長く確定しなければ区切り直す。 */
const CUT_MS = 10_000;
/** これだけ文字が来なければ「音が取れていないかも」と出す。 */
const QUIET_HINT_MS = 60_000;

/** @param {ParentNode} root @param {HTMLVideoElement[]} out */
function collectVideos(root, out) {
  for (const el of root.querySelectorAll('*')) {
    if (el instanceof HTMLVideoElement) out.push(el);
    if (el.shadowRoot) collectVideos(el.shadowRoot, out);
  }
}

/** @returns {HTMLVideoElement | null} */
function findVideo() {
  /** @type {HTMLVideoElement[]} */
  const list = [];
  collectVideos(document, list);
  const descs = list.map((v) => {
    const src = String(v.currentSrc || '');
    const sameOrigin = !src || src.startsWith('blob:') || src.startsWith(location.origin);
    return {
      area: v.clientWidth * v.clientHeight,
      playing: !v.paused && v.readyState > 2,
      adLike: /\/ads?\//i.test(src),
      hasMedia: v.readyState > 0 && (Boolean(v.srcObject) || sameOrigin),
    };
  });
  const i = pickSpeechVideoIndex(descs);
  return i >= 0 ? list[i] : null;
}

/**
 * @typedef {{ lid: string, src: 'page' | 'mic', startedAt: number, lastTextAt: number, count: number, error: string, hint: string }} RunState
 */

/** @type {{ rec: any, state: RunState, pending: object[], video: HTMLVideoElement | null, flushTimer: number, stopped: boolean, heldSince: number, heldText: string } | null} */
let run = null;

async function writeState() {
  if (!run) return;
  const s = run.state;
  const quiet = s.lastTextAt ? Date.now() - s.lastTextAt : Date.now() - s.startedAt;
  s.hint = !run.stopped && !s.error && quiet > QUIET_HINT_MS
    ? (s.src === 'page'
      ? '1分以上、文字が出ていません。ページの音が消えていたら ON にしてください。'
      : '1分以上、文字が出ていません。マイクを確かめてください。')
    : '';
  try {
    await chrome.storage.local.set({ [STATE_KEY]: { ...s, running: !run.stopped, at: Date.now() } });
  } catch {
    // 拡張が入れ替わった後は書けない。次に押されたとき作り直す。
  }
}

/** 1つの文を確定して溜める。時刻は話し始め(最初に文字が出た時)。 @param {string} text */
function commit(text) {
  if (!run) return;
  const at = run.heldSince || Date.now();
  run.heldSince = 0;
  run.heldText = '';
  /** @type {{ at: number, text: string, src: string, pos?: number }} */
  const seg = { at, text, src: run.state.src };
  const v = run.video;
  // 動画・録画は再生位置も持つ(ライブは長さが決まらないので持たない)
  if (v && Number.isFinite(v.duration) && v.duration > 0) seg.pos = Math.max(0, v.currentTime - (Date.now() - at) / 1000);
  run.pending.push(seg);
  run.state.count += 1;
  run.state.lastTextAt = Date.now();
}

async function flush() {
  if (!run) return;
  const { lid } = run.state;
  const adds = run.pending.splice(0);
  try {
    const key = speechStorageKey(lid);
    const bag = await chrome.storage.local.get(key);
    const next = appendSpeechSegments(bag[key], adds, {
      sessionFrom: run.state.startedAt,
      now: Date.now(),
      src: run.state.src,
    });
    await chrome.storage.local.set({ [key]: next });
  } catch {
    run.pending.unshift(...adds);
  }
  await writeState();
}

/** @param {string} msg */
function fail(msg) {
  if (!run) return;
  run.state.error = msg;
  stop();
}

function stop() {
  if (!run) return;
  run.stopped = true;
  clearInterval(run.flushTimer);
  try {
    run.rec?.stop();
  } catch {
    // 止まっている
  }
  void flush();
}

/** @param {any} rec */
function startRecognizer(rec) {
  if (!run) return;
  if (run.state.src === 'page') {
    const v = run.video && run.video.isConnected ? run.video : findVideo();
    if (!v) return fail('このページで再生中の動画が見つかりません。動画を再生してから押してください。');
    run.video = v;
    let track;
    try {
      track = v.captureStream().getAudioTracks()[0];
    } catch {
      return fail('このページの動画からは音を取れません。自分の配信なら「自分のマイク」を選んでください。');
    }
    if (!track) return fail('動画に音がありません。');
    rec.start(track);
  } else {
    rec.start();
  }
}

/**
 * @param {{ lid: string, src: 'page' | 'mic' }} opts
 */
function start(opts) {
  if (run && !run.stopped) stop();
  const SR = /** @type {any} */ (window).SpeechRecognition || /** @type {any} */ (window).webkitSpeechRecognition;
  const lid = String(opts?.lid || '').trim().toLowerCase();
  const src = opts?.src === 'mic' ? 'mic' : 'page';
  run = {
    rec: null,
    pending: [],
    video: null,
    flushTimer: 0,
    stopped: false,
    heldSince: 0,
    heldText: '',
    state: { lid, src, startedAt: Date.now(), lastTextAt: 0, count: 0, error: '', hint: '' },
  };
  if (!lid) return fail('配信を開いてから押してください。');
  if (typeof SR !== 'function') return fail('この Chrome では音声認識が使えません。');
  const rec = new SR();
  rec.lang = 'ja-JP';
  rec.continuous = true;
  // 確定を待つだけだと、BGM やゲーム音が続く配信では区切りが来ず、止めるまで1件も確定しない
  //   (2026-12-08 YouTube の雑談配信で40秒確定0件を実測)。途中の文字も受け取り、
  //   1つの文が CUT_MS を超えたら区切り直す(stop → 確定 → onend で入り直す)。
  rec.interimResults = true;
  rec.onresult = (/** @type {any} */ e) => {
    if (!run) return;
    for (let i = e.resultIndex; i < e.results.length; i += 1) {
      const r = e.results[i];
      const text = String(r?.[0]?.transcript || '').trim();
      if (!text) continue;
      if (!run.heldSince) run.heldSince = Date.now();
      if (r.isFinal) commit(text);
      else run.heldText = text;
    }
  };
  rec.onerror = (/** @type {any} */ e) => {
    const code = String(e?.error || '');
    if (code === 'not-allowed' || code === 'service-not-allowed') {
      fail(run?.state.src === 'mic' ? 'マイクが許可されていません。' : '音声認識が許可されていません。');
    } else if (code === 'network') {
      fail('音声認識につながりません。ネットワークを確かめてください。');
    }
    // no-speech・aborted は続ける(end で入り直す)
  };
  rec.onend = () => {
    // 区切り直し・止めたときに確定しなかった途中の文字も残す
    if (run?.heldText) commit(run.heldText);
    // 止めた後に届いた最後の文も保存する(定期の保存はもう止まっている)
    if (run?.stopped) void flush();
    // Chrome は一定時間で認識を止める。押している間は入り直す。
    if (run && !run.stopped && run.rec === rec) {
      try {
        startRecognizer(rec);
      } catch {
        fail('文字にするのが止まりました。もう一度押してください。');
      }
    }
  };
  run.rec = rec;
  try {
    startRecognizer(rec);
  } catch {
    return fail('文字にするのを始められませんでした。');
  }
  run.flushTimer = /** @type {number} */ (/** @type {unknown} */ (setInterval(() => {
    if (run && !run.stopped && run.heldSince && Date.now() - run.heldSince > CUT_MS) {
      try {
        run.rec?.stop();
      } catch {
        // 止まっている
      }
    }
    void flush();
  }, FLUSH_MS)));
  void writeState();
}

globalThis.__NLS_SPEECH__ ||= {
  start,
  stop: () => {
    stop();
    return true;
  },
  status: () => /** @type {object | null} */ (run ? { ...run.state, running: !run.stopped } : null),
};
