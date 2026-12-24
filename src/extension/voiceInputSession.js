/**
 * マイクの声を文字にする(配信ページの中で動く・全サービス共通)。
 * 使うのは Chrome の音声認識で、声は Google に送られる。始めるのは本人がマイクのボタンを押したときだけ。
 */
import { applyRecognitionResult } from '../lib/voiceComment.js';

/** 声がこれだけ途切れたら自分で止まる(切り忘れて話し声を送り続けない) */
const IDLE_STOP_MS = 15_000;

const STOPPED_TEXT = '音声入力が止まりました。もう一度押してください。';
const BLOCKED_TEXT = 'このページはマイクを使えません。ページを読み込み直してから押してください。';
/** @type {Record<string, string>} */
const ERROR_TEXT = {
  'not-allowed': 'マイクが許可されていません。アドレス欄の左のアイコンからマイクを許可してください。',
  'service-not-allowed': 'このブラウザでは音声認識を使えません。',
  'audio-capture': 'マイクが見つかりません。つないでから押してください。',
  network: '音声認識につながりませんでした。少し待ってから押してください。'
};

/**
 * @param {{ onText: (text: string) => void, onEnd: (error: string) => void }} on
 *   onText は始めてからここまでの全文(途中の言い直しも入る)。onEnd は1回だけ・error が空なら普通の終わり
 * @returns {{ stop: () => void }}
 */
export function startVoiceInputSession(on) {
  let ended = false;
  let finals = '';
  /** @type {ReturnType<typeof setTimeout> | undefined} */
  let idle;
  /** @type {any} */
  let rec = null;
  const end = (error = '') => {
    if (ended) return;
    ended = true;
    clearTimeout(idle);
    window.removeEventListener('pagehide', stop);
    rec?.abort();
    on.onEnd(error);
  };
  const stop = () => end();
  const heard = () => {
    clearTimeout(idle);
    idle = setTimeout(stop, IDLE_STOP_MS);
  };
  // TikTok の動画ページのように、サイトがマイクを止めているページがある。ページ内の移動では変わらないので、押すたびに見る
  if (/** @type {any} */ (document).featurePolicy?.allowsFeature('microphone') === false) {
    end(BLOCKED_TEXT);
    return { stop };
  }
  rec = new /** @type {any} */ (window).webkitSpeechRecognition();
  rec.lang = 'ja-JP';
  rec.continuous = true;
  rec.interimResults = true;
  rec.onstart = () => { if (!idle) heard(); }; // 許可の画面で待っているあいだは数えない
  rec.onresult = (/** @type {SpeechRecognitionEvent} */ e) => {
    if (ended) return;
    heard();
    const next = applyRecognitionResult('', finals, e);
    finals = next.sessionFinals;
    on.onText(next.display);
  };
  rec.onerror = (/** @type {{ error: string }} */ e) => {
    if (e.error !== 'no-speech') end(e.error === 'aborted' ? '' : ERROR_TEXT[e.error] || STOPPED_TEXT);
  };
  const listen = () => {
    try {
      rec.start();
    } catch {
      end(STOPPED_TEXT);
    }
  };
  rec.onend = () => { if (!ended) listen(); }; // Chrome は文の切れ目で終わるので、続きを聞く
  window.addEventListener('pagehide', stop);
  listen();
  return { stop };
}
