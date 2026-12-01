/** @vitest-environment happy-dom */
// v0.1.2317: 動画ページで押せない「読み上げ」が「読み上げを止めます」と出ていた。押せないあいだは押せない理由にする。
import { describe, expect, it } from 'vitest';
import { VOICE_LABEL_REPLAY, VOICE_LABEL_VIDEO, syncVoiceButtonLabel, voiceButtonLabelFor } from './voiceButtonLabel.js';
import { applyVideoWatchRootMark } from '../extension/viewerBehaviorBoardPaint.js';

const btn = () => {
  document.body.innerHTML = '<button id="openComeviewVoiceBtn"></button>';
  const b = /** @type {HTMLButtonElement} */ (document.getElementById('openComeviewVoiceBtn'));
  b.setAttribute('data-nl-voice-label', voiceButtonLabelFor(true));
  syncVoiceButtonLabel(b);
  return b;
};

describe('syncVoiceButtonLabel', () => {
  it('押せるときは ON/OFF の説明', () => {
    const b = btn();
    expect(b.title).toBe('読み上げを止めます');
    expect(b.getAttribute('aria-label')).toBe('読み上げを止めます');
  });
  it('動画の印 → 押せない理由。印が外れたら元へ戻る', () => {
    const b = btn();
    b.setAttribute('data-nl-video-voice-disabled', '1');
    syncVoiceButtonLabel(b);
    expect(b.title).toBe(VOICE_LABEL_VIDEO);
    expect(b.title).not.toContain('止めます');
    b.removeAttribute('data-nl-video-voice-disabled');
    syncVoiceButtonLabel(b);
    expect(b.title).toBe('読み上げを止めます');
  });
  it('アーカイブの印 → アーカイブの理由', () => {
    const b = btn();
    b.setAttribute('data-nl-replay-voice-disabled', '1');
    syncVoiceButtonLabel(b);
    expect(b.getAttribute('aria-label')).toBe(VOICE_LABEL_REPLAY);
  });
});

describe('applyVideoWatchRootMark(動画ページの印)', () => {
  it('動画ページでは押せず、説明も押せない理由。ライブに戻ると元の説明', () => {
    const b = btn();
    applyVideoWatchRootMark(document, true, 'youtube-video');
    expect(b.disabled).toBe(true);
    expect(b.title).toBe(VOICE_LABEL_VIDEO);
    applyVideoWatchRootMark(document, false);
    expect(b.disabled).toBe(false);
    expect(b.title).toBe('読み上げを止めます');
  });
});
