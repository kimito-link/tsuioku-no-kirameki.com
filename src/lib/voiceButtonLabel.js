/**
 * voiceButtonLabel.js — v0.1.2317: 横の欄の「読み上げ」ボタンの説明(title・aria-label)を、押せるかどうかに合わせる。
 *   動画・アーカイブのページではボタンを押せなくしている(いま届くコメントが無い)のに、説明は
 *   「読み上げを止めます」のままだった。押せないあいだは押せない理由を出し、押せるようになったら元の説明へ戻す。
 *   押せなくする印: data-nl-video-voice-disabled(動画・viewerBehaviorBoardPaint.js)/ data-nl-replay-voice-disabled(アーカイブ・platformMetricChrome.js)
 *   元の説明: data-nl-voice-label(wirePanelVoiceReadingButton.js が ON/OFF に合わせて書く)
 */

export const VOICE_LABEL_VIDEO = '動画のページでは読み上げは使えません（ライブ配信で、いま届くコメントを読みます）';
export const VOICE_LABEL_REPLAY = 'アーカイブでは読み上げは使えません（ライブ配信で、いま届くコメントを読みます）';

/** @param {boolean} on */
export function voiceButtonLabelFor(on) {
  return on ? '読み上げを止めます' : '読み上げを始めます。VOICEVOX が必要です。';
}

/**
 * いまの印に合う説明を書く(同じなら触らない)。
 * @param {Element|null|undefined} btn
 */
export function syncVoiceButtonLabel(btn) {
  if (!btn || typeof btn.getAttribute !== 'function') return;
  const label = btn.hasAttribute('data-nl-video-voice-disabled')
    ? VOICE_LABEL_VIDEO
    : btn.getAttribute('data-nl-replay-voice-disabled') === '1'
      ? VOICE_LABEL_REPLAY
      : String(btn.getAttribute('data-nl-voice-label') || '');
  if (!label) return;
  if (btn.getAttribute('title') !== label) btn.setAttribute('title', label);
  if (btn.getAttribute('aria-label') !== label) btn.setAttribute('aria-label', label);
}
